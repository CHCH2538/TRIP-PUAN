import "server-only";
import { readPromptPayKeyEnv } from "../env";
import {
  decryptPromptPayId,
  decryptText,
  encryptPromptPayId,
  encryptText,
  isAlwaysSealedColumn,
  isPlainPromptPayId,
  isSealedValue,
  isTripAccountMarker,
  PromptPayCipherError,
  REMOVED_PROMPTPAY_ID,
  TRIP_ACCOUNT_IS_BANK,
  TRIP_ACCOUNT_NOT_SET,
  type BankAccountNameColumn,
  type BankAccountNumberColumn,
  type DigitsColumn,
  type PromptPayColumn,
  type SealedColumn,
} from "./promptpay-envelope";

/**
 * Every PromptPay ID the app writes or reads goes through here (SUC-53): `sealPromptPayId` just
 * before a value is written to a promptPayId column, `openPromptPayId` on a stored value before it is
 * compared, masked or put in a QR. Encrypted values are random each time, so stored values are never
 * compared with each other or with input: always the opened digits.
 *
 * With PROMPTPAY_KEY set, writes are encrypted (promptpay-envelope.ts). Without it, in dev and Preview,
 * the app keeps working as before SUC-53: it writes the plain digits and warns once. In Production
 * (VERCEL_ENV "production") a write with no key throws instead: a number is never saved plain there
 * (security, #187). Never logs a number or the key.
 *
 * PROMPTPAY_STRICT exactly "on" (SUC-60): reads refuse a value still stored plain, as unreadable. The
 * owner turns it on in Production once the conversion script has left no plain value. Writes don't change.
 *
 * ADR 0008: a bank account number and a bank account name go through here too, each under its own
 * column name (`sealBankAccountNumber`, `sealBankAccountName` and their `open…`). Those columns, and
 * the waiting PromptPay ID of a Personal account, were added with encryption already on: in Production
 * a plain value in one of them is refused whatever PROMPTPAY_STRICT says (`isAlwaysSealedColumn`).
 *
 * REMOVED_PROMPTPAY_ID (SUC-54) is not a number: the PromptPay functions pass it through unchanged. So
 * are the Trip account's two other markers (SUC-86: TRIP_ACCOUNT_NOT_SET, TRIP_ACCOUNT_IS_BANK).
 */

export { REMOVED_PROMPTPAY_ID, TRIP_ACCOUNT_IS_BANK, TRIP_ACCOUNT_NOT_SET };

/** In Production with no PROMPTPAY_KEY: saving is refused. Writers show it as a message (sealedReceivingAccount). */
export class PromptPayKeyMissingError extends PromptPayCipherError {
  override name = "PromptPayKeyMissingError";
}

let warnedNoKey = false;

/** With no key, outside Production: the value is saved as it is, with one warning for the server instance. */
function plainWithWarning(plain: string): string {
  if (!warnedNoKey) {
    warnedNoKey = true;
    console.warn("PROMPTPAY_KEY is not set: PromptPay IDs and bank account details are saved unencrypted (SUC-53)");
  }
  return plain;
}

/** Columns already logged as holding a refused plain value, on this server instance. */
const warnedPlainRefused = new Set<SealedColumn>();

/**
 * Refuses a stored value that is not encrypted, when it must be: with PROMPTPAY_STRICT on (SUC-60), and
 * in Production for a column that never held a plain value (ADR 0008). Logged once per column, with the
 * column's name only. `what` names the kind of value, never the value.
 */
function refusePlain(column: SealedColumn, isPlain: boolean, what: string) {
  if (!isPlain) return;
  const { PROMPTPAY_STRICT: strict, VERCEL_ENV } = readPromptPayKeyEnv();
  const why = strict ? "PROMPTPAY_STRICT is on" : VERCEL_ENV === "production" && isAlwaysSealedColumn(column) ? "this column is always encrypted in Production" : null;
  if (!why) return;
  if (!warnedPlainRefused.has(column)) {
    warnedPlainRefused.add(column);
    console.warn(`${what} refused: stored unencrypted in ${column} while ${why} (SUC-60, ADR 0008)`);
  }
  throw new PromptPayCipherError(`${what} in ${column} is stored unencrypted and ${why}`);
}

function sealDigits(column: DigitsColumn, digits: string, what: string): string {
  const { PROMPTPAY_KEY: key, VERCEL_ENV } = readPromptPayKeyEnv();
  if (key) return encryptPromptPayId(key, column, digits);
  if (VERCEL_ENV === "production") throw new PromptPayKeyMissingError(`PROMPTPAY_KEY is not set in Production: a ${what} can't be saved`);
  if (!isPlainPromptPayId(digits)) throw new PromptPayCipherError(`Only a ${what} of digits can be saved`);
  return plainWithWarning(digits);
}

function openDigits(column: DigitsColumn, stored: string, what: string): string {
  refusePlain(column, isPlainPromptPayId(stored), what);
  return decryptPromptPayId(readPromptPayKeyEnv().PROMPTPAY_KEY, column, stored);
}

/** The value to store for a PromptPay ID (digits): encrypted when a key is set, else (not in Production) the digits. */
export function sealPromptPayId(column: PromptPayColumn, digits: string): string {
  if (isTripAccountMarker(digits)) return digits;
  return sealDigits(column, digits, "PromptPay ID");
}

/**
 * The PromptPay ID (digits) in a stored value, encrypted or an older plain one. Throws if unreadable.
 * With PROMPTPAY_STRICT on (SUC-60, after the conversion), an older plain value is unreadable too:
 * refused with PromptPayCipherError, and logged once per column with the column's name only.
 */
export function openPromptPayId(column: PromptPayColumn, stored: string): string {
  if (isTripAccountMarker(stored)) return stored;
  return openDigits(column, stored, "PromptPay ID");
}

/** ADR 0008: the value to store for a bank account number (digits). As sealPromptPayId, under its own column. */
export function sealBankAccountNumber(column: BankAccountNumberColumn, digits: string): string {
  return sealDigits(column, digits, "bank account number");
}

/** ADR 0008: the bank account number (digits) in a stored value. Throws if unreadable, or plain where it must not be. */
export function openBankAccountNumber(column: BankAccountNumberColumn, stored: string): string {
  return openDigits(column, stored, "Bank account number");
}

/** ADR 0008: the value to store for a bank account name: encrypted when a key is set, else (not in Production) the name. */
export function sealBankAccountName(column: BankAccountNameColumn, name: string): string {
  const { PROMPTPAY_KEY: key, VERCEL_ENV } = readPromptPayKeyEnv();
  if (key) return encryptText(key, column, name);
  if (VERCEL_ENV === "production") throw new PromptPayKeyMissingError("PROMPTPAY_KEY is not set in Production: a bank account name can't be saved");
  // The same checks as the cipher makes: nothing empty, nothing that reads back as an encrypted value.
  if (name.length === 0 || isSealedValue(name)) throw new PromptPayCipherError("Only a plain bank account name can be saved");
  return plainWithWarning(name);
}

/** ADR 0008: the bank account name in a stored value. Throws if unreadable, or plain where it must not be. */
export function openBankAccountName(column: BankAccountNameColumn, stored: string): string {
  refusePlain(column, !isSealedValue(stored), "Bank account name");
  return decryptText(readPromptPayKeyEnv().PROMPTPAY_KEY, column, stored);
}
