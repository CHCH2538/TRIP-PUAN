import "server-only";
import { z } from "zod";
import { maskPromptPayId, parsePromptPayId, parseStoredPromptPayId, type MaskedPromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import { openPromptPayId, PromptPayKeyMissingError, REMOVED_PROMPTPAY_ID, sealPromptPayId, TRIP_ACCOUNT_IS_BANK, TRIP_ACCOUNT_NOT_SET } from "../crypto/promptpay-cipher";
import { isTripAccountMarker, type PromptPayColumn } from "../crypto/promptpay-envelope";
import { InvalidInputError } from "./mutation";

/**
 * The Money holder's receiving account as a form sends it (SUC-48): typed (`promptPayId`) or the text
 * of their own bank QR (`promptPayQr`), never both. The QR text is untrusted: the server parses it
 * itself (CRC, PromptPay AID, mobile number or national ID) and keeps only the PromptPay ID. Neither
 * value is ever logged; issues carry a path and a code only.
 */
export const receivingAccountFields = {
  promptPayId: z.string().max(40).optional(),
  /** A real payment code is well under this; a bound on what is parsed. */
  promptPayQr: z.string().max(512).optional(),
};

/**
 * A Trip's stored receiving account (`pool_wallets.promptPayId`, sealed or plain) as a PromptPay ID, or
 * null when there is none there. The one way to read it, and the one place the column's markers are
 * told apart (ADR 0008 section 2); none of them is ever opened, paid to, masked or shown:
 * - REMOVED_PROMPTPAY_ID (SUC-54): a Closed Trip whose Money holder deleted their account;
 * - TRIP_ACCOUNT_NOT_SET (SUC-86): a Trip created with no Trip account yet (hasTripAccount);
 * - TRIP_ACCOUNT_IS_BANK (SUC-86): the Trip account is a bank account, kept in the bank columns
 *   (isBankTripAccount; opened by receiving-method.ts's openTripAccount).
 */
export function tripPromptPayIdOf(stored: string): PromptPayId | null {
  if (isTripAccountMarker(stored)) return null;
  return parseStoredPromptPayId(openPromptPayId("pool_wallets.promptPayId", stored));
}

/**
 * SUC-86: whether a Trip has a Trip account to pay into, from `pool_wallets.promptPayId` alone. False
 * for a Trip created with none yet and for a removed one. Nothing is opened: THE gate for starting a
 * Collection and for every surface that would show a number (ADR 0008 section 5).
 */
export const hasTripAccount = (stored: string): boolean => stored !== TRIP_ACCOUNT_NOT_SET && stored !== REMOVED_PROMPTPAY_ID;

/**
 * SUC-86: no Trip account was ever set on this Trip, so setting one now is a first set, with no wait
 * (receiving-account-delay.ts). Anything else on file, a removed one too, makes the next set a replace.
 */
export const isTripAccountNeverSet = (stored: string): boolean => stored === TRIP_ACCOUNT_NOT_SET;

/** SUC-86: the Trip account is a bank account, kept in the wallet's bank columns. */
export const isBankTripAccount = (stored: string): boolean => stored === TRIP_ACCOUNT_IS_BANK;

/** A PromptPay ID (digits, already opened) as the only form that may leave the database: masked. */
export function maskedAccountOf(digits: string): MaskedPromptPayId | null {
  const id = isTripAccountMarker(digits) ? null : parseStoredPromptPayId(digits);
  return id ? maskPromptPayId(id) : null;
}

/**
 * The value to write for a PromptPay ID (digits), through promptpay-cipher.ts. Call it before the
 * first write. In Production with no PROMPTPAY_KEY, saving is refused (SUC-53): an issue on
 * `promptPayId` with code `unavailable`, which every form shows as "try again later", never a crash.
 */
export function sealedReceivingAccount(mutation: string, column: PromptPayColumn, digits: string): string {
  try {
    return sealPromptPayId(column, digits);
  } catch (error) {
    if (error instanceof PromptPayKeyMissingError) throw new InvalidInputError(mutation, [{ path: "promptPayId", code: "unavailable" }]);
    throw error;
  }
}

type Sent = { promptPayId?: string | undefined; promptPayQr?: string | undefined };

/**
 * The PromptPay ID (digits only) from what was sent, or an issue on `promptPayId`:
 * required, both (typed and QR together: refused, never guessed), invalid (typed), or
 * qr-not-payment / qr-not-promptpay / qr-damaged.
 */
export function receivingAccountOf(sent: Sent, ctx: z.RefinementCtx): string {
  const typed = sent.promptPayId?.trim() ?? "";
  const qr = sent.promptPayQr?.trim() ?? "";
  const issue = (code: string) => {
    ctx.addIssue({ code: "custom", path: ["promptPayId"], params: { code } });
    return z.NEVER;
  };
  if (typed && qr) return issue("both");
  if (qr) {
    const read = readPromptPayQr(qr);
    return read.ok ? read.id.value : issue(`qr-${read.reason}`);
  }
  if (!typed) return issue("required");
  return parsePromptPayId(typed)?.value ?? issue("invalid");
}
