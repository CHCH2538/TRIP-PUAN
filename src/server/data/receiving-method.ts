import "server-only";
import { z } from "zod";
import { isBankCode, parseBankAccountName, parseBankAccountNumber } from "@/domain/bank-account";
import { parseStoredPromptPayId } from "@/domain/promptpay-id";
import { RECEIVING_METHOD_KINDS, type ReceivingMethod, type ReceivingMethodKind } from "@/domain/receiving-method";
import {
  openBankAccountName,
  openBankAccountNumber,
  openPromptPayId,
  PromptPayKeyMissingError,
  sealBankAccountName,
  sealBankAccountNumber,
} from "../crypto/promptpay-cipher";
import { TRIP_ACCOUNT_IS_BANK, TRIP_ACCOUNT_NOT_SET, type BankAccountNameColumn, type BankAccountNumberColumn, type PromptPayColumn } from "../crypto/promptpay-envelope";
import { InvalidInputError } from "./mutation";
import { hasTripAccount, isBankTripAccount, receivingAccountFields, receivingAccountOf, sealedReceivingAccount, tripPromptPayIdOf } from "./receiving-account";

/**
 * A Receiving method (ADR 0008) as a form sends it and as a row keeps it: PromptPay or a bank account,
 * one at a time. The one place that validates a sent one, writes one (every field together, the other
 * method's fields blanked) and reads one back. A Personal account uses it (account-promptpay.ts), and
 * since SUC-86 a Trip account, with its own columns (pool-wallets.ts, trips.ts).
 */

/**
 * What a form sends. `receivingMethod` absent means PromptPay, as every form before SUC-87 sends. The
 * bounds only limit what is parsed; the real checks are in domain/bank-account.ts. Never logged: issues
 * carry a path and a code only.
 */
export const receivingMethodFields = {
  receivingMethod: z.enum(RECEIVING_METHOD_KINDS).optional(),
  ...receivingAccountFields,
  bankCode: z.string().max(8).optional(),
  bankAccountNumber: z.string().max(40).optional(),
  bankAccountName: z.string().max(400).optional(),
};

type Sent = {
  receivingMethod?: ReceivingMethodKind | undefined;
  promptPayId?: string | undefined;
  promptPayQr?: string | undefined;
  bankCode?: string | undefined;
  bankAccountNumber?: string | undefined;
  bankAccountName?: string | undefined;
};

const filled = (value: string | undefined) => (value?.trim() ?? "") !== "";

/**
 * The Receiving method from what was sent, or issues:
 * - `receivingMethod`: `both` when fields of the other method came too (refused, never guessed);
 * - PromptPay: receivingAccountOf's issues on `promptPayId`;
 * - bank: `bankCode` required / unknown (not on the fixed list), `bankAccountNumber` required / invalid
 *   (not 10 to 15 digits), `bankAccountName` required / invalid (too long, or a character not allowed).
 */
export function receivingMethodOf(sent: Sent, ctx: z.RefinementCtx): ReceivingMethod {
  const issue = (path: string, code: string) => ctx.addIssue({ code: "custom", path: [path], params: { code } });
  const kind = sent.receivingMethod ?? "promptpay";
  const hasPromptPay = filled(sent.promptPayId) || filled(sent.promptPayQr);
  const hasBank = filled(sent.bankCode) || filled(sent.bankAccountNumber) || filled(sent.bankAccountName);
  if (kind === "promptpay" ? hasBank : hasPromptPay) {
    issue("receivingMethod", "both");
    return z.NEVER;
  }
  if (kind === "promptpay") {
    const digits = receivingAccountOf(sent, ctx);
    const id = typeof digits === "string" ? parseStoredPromptPayId(digits) : null;
    return id ? { kind, id } : z.NEVER;
  }
  const bankCode = sent.bankCode?.trim() ?? "";
  const number = filled(sent.bankAccountNumber) ? parseBankAccountNumber(sent.bankAccountNumber!) : null;
  const name = filled(sent.bankAccountName) ? parseBankAccountName(sent.bankAccountName!) : null;
  if (!isBankCode(bankCode)) issue("bankCode", bankCode ? "unknown" : "required");
  if (number === null) issue("bankAccountNumber", filled(sent.bankAccountNumber) ? "invalid" : "required");
  if (name === null) issue("bankAccountName", filled(sent.bankAccountName) ? "invalid" : "required");
  if (!isBankCode(bankCode) || number === null || name === null) return z.NEVER;
  return { kind, account: { bankCode, number, name } };
}

/** The issue path a form shows a message at, for a problem with the whole method (`same`, `unavailable`). */
export const receivingMethodPath = (method: ReceivingMethod): string => (method.kind === "bank" ? "bankAccountNumber" : "promptPayId");

/**
 * One set of columns that holds a Receiving method: the row keys, and for each encrypted value the
 * column name bound into it. A row has one set for the method in use and one for a waiting one.
 */
export type ReceivingMethodColumns = {
  method: string;
  promptPayId: { key: string; column: PromptPayColumn };
  bankCode: string;
  bankAccountNumber: { key: string; column: BankAccountNumberColumn };
  bankAccountName: { key: string; column: BankAccountNameColumn };
};

/** `account_promptpay`: the Personal account's Receiving method in use. */
export const PERSONAL_ACCOUNT_COLUMNS: ReceivingMethodColumns = {
  method: "receivingMethod",
  promptPayId: { key: "promptPayId", column: "account_promptpay.promptPayId" },
  bankCode: "bankCode",
  bankAccountNumber: { key: "bankAccountNumber", column: "account_promptpay.bankAccountNumber" },
  bankAccountName: { key: "bankAccountName", column: "account_promptpay.bankAccountName" },
};

/** `account_promptpay`: a replaced Receiving method waiting to take effect. */
export const PERSONAL_ACCOUNT_WAITING_COLUMNS: ReceivingMethodColumns = {
  method: "pendingReceivingMethod",
  promptPayId: { key: "pendingPromptPayId", column: "account_promptpay.pendingPromptPayId" },
  bankCode: "pendingBankCode",
  bankAccountNumber: { key: "pendingBankAccountNumber", column: "account_promptpay.pendingBankAccountNumber" },
  bankAccountName: { key: "pendingBankAccountName", column: "account_promptpay.pendingBankAccountName" },
};

/** The row data that blanks a set of columns: no method there. */
export function noReceivingMethod(columns: ReceivingMethodColumns): Record<string, null> {
  return {
    [columns.method]: null,
    [columns.promptPayId.key]: null,
    [columns.bankCode]: null,
    [columns.bankAccountNumber.key]: null,
    [columns.bankAccountName.key]: null,
  };
}

/**
 * The row data that puts `method` in a set of columns: every field of it encrypted under its own column
 * name, every field of the other method blanked, all in the one write. Call it before the first write:
 * in Production with no PROMPTPAY_KEY, saving is refused (SUC-53) as an `unavailable` issue, never a crash.
 */
export function sealedReceivingMethod(mutation: string, columns: ReceivingMethodColumns, method: ReceivingMethod): Record<string, string | null> {
  const blank = noReceivingMethod(columns);
  if (method.kind === "promptpay") {
    return { ...blank, [columns.method]: method.kind, [columns.promptPayId.key]: sealedReceivingAccount(mutation, columns.promptPayId.column, method.id.value) };
  }
  try {
    return {
      ...blank,
      [columns.method]: method.kind,
      [columns.bankCode]: method.account.bankCode,
      [columns.bankAccountNumber.key]: sealBankAccountNumber(columns.bankAccountNumber.column, method.account.number),
      [columns.bankAccountName.key]: sealBankAccountName(columns.bankAccountName.column, method.account.name),
    };
  } catch (error) {
    if (error instanceof PromptPayKeyMissingError) throw new InvalidInputError(mutation, [{ path: receivingMethodPath(method), code: "unavailable" }]);
    throw error;
  }
}

/**
 * The Receiving method a row holds in a set of columns, opened, or null when there is none: nothing
 * set, a removed one, or a bank account with a field missing or a bank no longer on the list (never
 * shown in part). A row saved before SUC-87 has no method named: its PromptPay ID, when set, is it.
 * Throws as the cipher does for a value that can't be read.
 */
export function openReceivingMethod(columns: ReceivingMethodColumns, row: Record<string, unknown>): ReceivingMethod | null {
  const text = (key: string) => (typeof row[key] === "string" && row[key] !== "" ? (row[key] as string) : null);
  if (text(columns.method) === "bank") {
    const bankCode = text(columns.bankCode);
    const number = text(columns.bankAccountNumber.key);
    const name = text(columns.bankAccountName.key);
    if (!isBankCode(bankCode) || !number || !name) return null;
    return {
      kind: "bank",
      account: {
        bankCode,
        number: openBankAccountNumber(columns.bankAccountNumber.column, number),
        name: openBankAccountName(columns.bankAccountName.column, name),
      },
    };
  }
  const stored = text(columns.promptPayId.key);
  const id = stored ? parseStoredPromptPayId(openPromptPayId(columns.promptPayId.column, stored)) : null;
  return id ? { kind: "promptpay", id } : null;
}

// ---------------------------------------------------------------- the Trip account (SUC-86, ADR 0008)

/** `pool_wallets`: the Trip account's Receiving method in use. */
export const TRIP_ACCOUNT_COLUMNS: ReceivingMethodColumns = {
  method: "receivingMethod",
  promptPayId: { key: "promptPayId", column: "pool_wallets.promptPayId" },
  bankCode: "bankCode",
  bankAccountNumber: { key: "bankAccountNumber", column: "pool_wallets.bankAccountNumber" },
  bankAccountName: { key: "bankAccountName", column: "pool_wallets.bankAccountName" },
};

/** `pool_wallets`: a replaced Trip account waiting to take effect (SUC-62). */
export const TRIP_ACCOUNT_WAITING_COLUMNS: ReceivingMethodColumns = {
  method: "pendingReceivingMethod",
  promptPayId: { key: "pendingPromptPayId", column: "pool_wallets.pendingPromptPayId" },
  bankCode: "pendingBankCode",
  bankAccountNumber: { key: "pendingBankAccountNumber", column: "pool_wallets.pendingBankAccountNumber" },
  bankAccountName: { key: "pendingBankAccountName", column: "pool_wallets.pendingBankAccountName" },
};

/**
 * The row data for a Trip with no Trip account yet (ADR 0008 section 5): the marker in the required
 * `promptPayId` column, no method, no bank field. Only createTrip writes it: a set account is replaced,
 * never removed.
 */
export const NO_TRIP_ACCOUNT_YET: Record<string, string | null> = { ...noReceivingMethod(TRIP_ACCOUNT_COLUMNS), promptPayId: TRIP_ACCOUNT_NOT_SET };

/**
 * The row data that puts `method` in use as a Trip account: sealedReceivingMethod's, with the bank
 * marker in the required `promptPayId` column when it is a bank account. Call it before the first write.
 */
export function sealedTripAccount(mutation: string, method: ReceivingMethod): Record<string, string | null> {
  const data = sealedReceivingMethod(mutation, TRIP_ACCOUNT_COLUMNS, method);
  return method.kind === "bank" ? { ...data, promptPayId: TRIP_ACCOUNT_IS_BANK } : data;
}

/**
 * The Trip account a `pool_wallets` row holds in use, opened, or null when there is none to pay into:
 * not set yet, removed, or a bank account that can't be read whole. What `promptPayId` holds decides
 * (receiving-account.ts): a PromptPay ID there is the account, whatever else the row says, so a row
 * saved before SUC-86 reads exactly as it did. Throws as the cipher does for a value that can't be read.
 */
export function openTripAccount(row: Record<string, unknown>): ReceivingMethod | null {
  const stored = row.promptPayId;
  if (typeof stored !== "string" || !hasTripAccount(stored)) return null;
  if (isBankTripAccount(stored)) return row.receivingMethod === "bank" ? openReceivingMethod(TRIP_ACCOUNT_COLUMNS, row) : null;
  const id = tripPromptPayIdOf(stored);
  return id ? { kind: "promptpay", id } : null;
}
