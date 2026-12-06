import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * How a PromptPay ID is kept encrypted at rest (SUC-53): AES-256-GCM, a random 12-byte IV per value,
 * and the column's name as additional data, so a value moved to the other column no longer opens.
 * Stored as `v1:<iv>:<ciphertext+tag>`, base64url. The `v1` names the key, so a later key can sit beside
 * it. A value of digits only is an older, plain one: it is read as is, until the conversion script
 * (scripts/encrypt-promptpay-ids.mjs) encrypts it. After that, PROMPTPAY_STRICT makes the app refuse
 * one instead (promptpay-cipher.ts, SUC-60).
 *
 * Only `node:crypto`, no other import, so that script can load this file with Node's type stripping.
 * The app reads and writes through promptpay-cipher.ts, which brings the key from the environment.
 */

/**
 * The columns that hold a PromptPay ID, as `table.column`. Fixed strings, never built from the schema:
 * they are bound into every encrypted value, so renaming one would make every value unreadable.
 */
export type PromptPayColumn =
  | "pool_wallets.promptPayId"
  | "pool_wallets.pendingPromptPayId"
  | "account_promptpay.promptPayId"
  // ADR 0008: a replaced Personal account's PromptPay ID, waiting to take effect.
  | "account_promptpay.pendingPromptPayId";

/** ADR 0008: the columns that hold a bank account number (digits), in use and waiting. The Trip account's since SUC-86. */
export type BankAccountNumberColumn =
  | "account_promptpay.bankAccountNumber"
  | "account_promptpay.pendingBankAccountNumber"
  | "pool_wallets.bankAccountNumber"
  | "pool_wallets.pendingBankAccountNumber";

/** ADR 0008: the columns that hold a bank account name (text), in use and waiting. The Trip account's since SUC-86. */
export type BankAccountNameColumn =
  | "account_promptpay.bankAccountName"
  | "account_promptpay.pendingBankAccountName"
  | "pool_wallets.bankAccountName"
  | "pool_wallets.pendingBankAccountName";

export type DigitsColumn = PromptPayColumn | BankAccountNumberColumn;
export type SealedColumn = DigitsColumn | BankAccountNameColumn;

/**
 * Every sealed column. `holds`: digits (a PromptPay ID, an account number) or text (an account name).
 * `alwaysSealed`: the column was added with encryption already on (ADR 0008), so it never held an older
 * plain value: in Production a plain one is refused whatever PROMPTPAY_STRICT says (promptpay-cipher.ts).
 */
export const PROMPTPAY_COLUMNS: readonly { tableId: string; key: string; column: SealedColumn; holds: "digits" | "text"; alwaysSealed?: true }[] = [
  { tableId: "pool_wallets", key: "promptPayId", column: "pool_wallets.promptPayId", holds: "digits" },
  // SUC-62: a replaced receiving account waiting to take effect. Its own column name, so it never opens
  // as the account payers pay into: it is opened and sealed again for promptPayId when it takes effect.
  { tableId: "pool_wallets", key: "pendingPromptPayId", column: "pool_wallets.pendingPromptPayId", holds: "digits" },
  { tableId: "account_promptpay", key: "promptPayId", column: "account_promptpay.promptPayId", holds: "digits" },
  // ADR 0008: the Personal account's bank account, and its Receiving method waiting to take effect. Each
  // value under its own column name: a waiting one never opens as the one in use, a number never as a name.
  { tableId: "account_promptpay", key: "bankAccountNumber", column: "account_promptpay.bankAccountNumber", holds: "digits", alwaysSealed: true },
  { tableId: "account_promptpay", key: "bankAccountName", column: "account_promptpay.bankAccountName", holds: "text", alwaysSealed: true },
  { tableId: "account_promptpay", key: "pendingPromptPayId", column: "account_promptpay.pendingPromptPayId", holds: "digits", alwaysSealed: true },
  { tableId: "account_promptpay", key: "pendingBankAccountNumber", column: "account_promptpay.pendingBankAccountNumber", holds: "digits", alwaysSealed: true },
  { tableId: "account_promptpay", key: "pendingBankAccountName", column: "account_promptpay.pendingBankAccountName", holds: "text", alwaysSealed: true },
  // SUC-86 (ADR 0008 section 2): a Trip account that is a bank account, in use and waiting. As the Personal account's.
  { tableId: "pool_wallets", key: "bankAccountNumber", column: "pool_wallets.bankAccountNumber", holds: "digits", alwaysSealed: true },
  { tableId: "pool_wallets", key: "bankAccountName", column: "pool_wallets.bankAccountName", holds: "text", alwaysSealed: true },
  { tableId: "pool_wallets", key: "pendingBankAccountNumber", column: "pool_wallets.pendingBankAccountNumber", holds: "digits", alwaysSealed: true },
  { tableId: "pool_wallets", key: "pendingBankAccountName", column: "pool_wallets.pendingBankAccountName", holds: "text", alwaysSealed: true },
];

/** True for a column that never held an older plain value (see PROMPTPAY_COLUMNS). */
export const isAlwaysSealedColumn = (column: SealedColumn): boolean => PROMPTPAY_COLUMNS.some((c) => c.column === column && c.alwaysSealed === true);

/**
 * SUC-54: what pool_wallets.promptPayId holds on a Closed Trip once its Money holder deleted their
 * account. Not a number: never encrypted, never refused, read back as is (it parses as no PromptPay).
 */
export const REMOVED_PROMPTPAY_ID = "removed";

/**
 * SUC-86 (ADR 0008 sections 2 and 5): what pool_wallets.promptPayId holds on a Trip created with no Trip
 * account yet, until its Money holder sets the first one. Not a number, as REMOVED_PROMPTPAY_ID.
 */
export const TRIP_ACCOUNT_NOT_SET = "not-set";

/**
 * SUC-86 (ADR 0008 section 2): what pool_wallets.promptPayId holds while the Trip account is a bank
 * account (the column is required; the account is in the bank columns). Not a number either.
 */
export const TRIP_ACCOUNT_IS_BANK = "bank";

/**
 * True for the three fixed values pool_wallets.promptPayId holds in place of a PromptPay ID. They carry
 * no data: never encrypted, never refused, never opened, masked, shown or paid to. What each means is
 * read in one place: src/server/data/receiving-account.ts.
 */
export const isTripAccountMarker = (stored: string): boolean =>
  stored === REMOVED_PROMPTPAY_ID || stored === TRIP_ACCOUNT_NOT_SET || stored === TRIP_ACCOUNT_IS_BANK;

/** PROMPTPAY_KEY: 32 random bytes as 64 hex characters (`openssl rand -hex 32`). */
export const PROMPTPAY_KEY_FORMAT = /^[0-9a-fA-F]{64}$/;

/** The longest encrypted value: a 15-digit e-Wallet ID. Every promptPayId column must fit it. */
export const SEALED_PROMPTPAY_ID_MAX_LENGTH = 62;

/**
 * ADR 0008: the longest text that is sealed, in UTF-8 bytes: a bank account name of 100 characters of at
 * most 3 bytes each (domain/bank-account.ts). Sealed, it is at most SEALED_TEXT_MAX_LENGTH characters:
 * "v1:" + 16 (the IV) + ":" + 422 (300 bytes and the 16-byte tag, base64url). Every text column must fit it.
 */
export const SEALED_TEXT_MAX_BYTES = 300;
export const SEALED_TEXT_MAX_LENGTH = 442;

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PLAIN = /^\d{1,15}$/;
const SEALED = /^(v\d+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)$/;

/** Never carries the value or the key: safe to log. */
export class PromptPayCipherError extends Error {
  override name = "PromptPayCipherError";
}

/** An older value saved before encryption: digits only. */
export const isPlainPromptPayId = (stored: string): boolean => PLAIN.test(stored);

function checkKey(key: Buffer) {
  if (key.length !== 32) throw new PromptPayCipherError("PromptPay key must be 32 bytes");
}

/** True for a value in the encrypted form (whatever its key version). */
export const isSealedValue = (stored: string): boolean => SEALED.test(stored);

function seal(key: Buffer, column: SealedColumn, plain: string): string {
  checkKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(column, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}:${iv.toString("base64url")}:${data.toString("base64url")}`;
}

/** Opens a value in the encrypted form. `what` names the kind of value in errors, never the value itself. */
function open(key: Buffer | undefined, column: SealedColumn, stored: string, what: string): string {
  const parts = SEALED.exec(stored);
  if (!parts) throw new PromptPayCipherError(`Stored ${what} is in no known form`);
  const [, version, ivText, dataText] = parts as unknown as [string, string, string, string];
  if (version !== VERSION) throw new PromptPayCipherError(`${what} uses an unknown key version (${version})`);
  if (!key) throw new PromptPayCipherError(`${what} is encrypted but PROMPTPAY_KEY is not set`);
  checkKey(key);
  const iv = Buffer.from(ivText, "base64url");
  const data = Buffer.from(dataText, "base64url");
  if (iv.length !== IV_BYTES || data.length <= TAG_BYTES) throw new PromptPayCipherError(`Stored ${what} is damaged`);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(column, "utf8"));
    decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
    return Buffer.concat([decipher.update(data.subarray(0, data.length - TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    throw new PromptPayCipherError(`${what} could not be decrypted: wrong key, or the value was changed`);
  }
}

/** Encrypts a PromptPay ID or a bank account number (digits only) for `column` with the current key version. */
export function encryptPromptPayId(key: Buffer, column: DigitsColumn, digits: string): string {
  // Only a whole, plain ID is encrypted: never an already-encrypted value, never anything else.
  if (!isPlainPromptPayId(digits)) throw new PromptPayCipherError("Only a PromptPay ID of digits can be encrypted");
  return seal(key, column, digits);
}

/**
 * The PromptPay ID (digits) a stored value holds: an older plain value as is, an encrypted one opened
 * with `key`. Throws PromptPayCipherError for a value that can't be read: no key, a wrong key, a value
 * changed or moved from another column, an unknown key version, or anything else. Never guesses.
 */
export function decryptPromptPayId(key: Buffer | undefined, column: DigitsColumn, stored: string): string {
  if (isPlainPromptPayId(stored)) return stored;
  const digits = open(key, column, stored, "PromptPay ID");
  if (!isPlainPromptPayId(digits)) throw new PromptPayCipherError("Stored PromptPay ID is damaged");
  return digits;
}

/** Text that may be sealed: not empty, at most SEALED_TEXT_MAX_BYTES, and not itself in the encrypted form. */
const isSealableText = (text: string): boolean => text.length > 0 && Buffer.byteLength(text, "utf8") <= SEALED_TEXT_MAX_BYTES && !isSealedValue(text);

/** ADR 0008: encrypts a bank account name for `column`, in the same envelope and with the same key. */
export function encryptText(key: Buffer, column: BankAccountNameColumn, text: string): string {
  if (!isSealableText(text)) throw new PromptPayCipherError("Only a short plain text can be encrypted");
  return seal(key, column, text);
}

/**
 * The text a stored value holds: an encrypted one opened with `key`; one not in the encrypted form as
 * is (dev and Preview with no key: promptpay-cipher.ts refuses it in Production). Throws as
 * decryptPromptPayId does.
 */
export function decryptText(key: Buffer | undefined, column: BankAccountNameColumn, stored: string): string {
  if (!isSealedValue(stored)) return stored;
  const text = open(key, column, stored, "sealed text");
  if (!isSealableText(text)) throw new PromptPayCipherError("Stored sealed text is damaged");
  return text;
}

// ---------------------------------------------------------------- the conversion of older plain rows

type StoredRow = { $id: string; [column: string]: unknown };

/** The TablesDB calls the conversion makes. The script passes node-appwrite's TablesDB; tests the fake. */
export type ConversionDb = {
  listRows(params: { databaseId: string; tableId: string; queries: string[] }): Promise<{ rows: StoredRow[] }>;
  getRow(params: { databaseId: string; tableId: string; rowId: string }): Promise<StoredRow>;
  updateRow(params: { databaseId: string; tableId: string; rowId: string; data: Record<string, string> }): Promise<unknown>;
};

/** The paging queries: node-appwrite's Query. */
export type PageQuery = { limit(limit: number): string; cursorAfter(rowId: string): string };

/** Counts only: never a value. */
export type ConversionCounts = {
  column: SealedColumn;
  rows: number;
  /** No number set: a removed one, or one of the Trip account's markers (isTripAccountMarker). */
  empty: number;
  plain: number;
  encrypted: number;
  /** Encrypted, but it doesn't open with the given key (checked only when a key is given). */
  unreadable: number;
  converted: number;
  /** Plain when listed, different by the time it was to be written (the app changed it): left alone. */
  changedMeanwhile: number;
};

const PAGE = 100;

/**
 * Finds every PromptPay ID still stored plain and, with `write`, encrypts it in place with `key`
 * (scripts/encrypt-promptpay-ids.mjs). Without `write` it only counts. Each value is re-read just
 * before it is written and left alone if it changed; each encrypted value is checked to open back to
 * the same number before it is written. Safe to run again: encrypted values are skipped.
 */
export async function convertPlainPromptPayIds(options: {
  db: ConversionDb;
  query: PageQuery;
  databaseId: string;
  key: Buffer | undefined;
  write: boolean;
}): Promise<ConversionCounts[]> {
  const { db, query, databaseId, key, write } = options;
  if (write && !key) throw new PromptPayCipherError("Converting needs PROMPTPAY_KEY");
  const all: ConversionCounts[] = [];
  for (const { tableId, key: field, column, holds } of PROMPTPAY_COLUMNS) {
    // A column of digits: an older plain value is digits. A column of text: anything not yet encrypted.
    const isPlain = holds === "digits" ? isPlainPromptPayId : (value: string) => !isSealedValue(value);
    const encrypt = (using: Buffer, value: string) =>
      holds === "digits" ? encryptPromptPayId(using, column as DigitsColumn, value) : encryptText(using, column as BankAccountNameColumn, value);
    const decrypt = (using: Buffer, value: string) =>
      holds === "digits" ? decryptPromptPayId(using, column as DigitsColumn, value) : decryptText(using, column as BankAccountNameColumn, value);
    const counts: ConversionCounts = { column, rows: 0, empty: 0, plain: 0, encrypted: 0, unreadable: 0, converted: 0, changedMeanwhile: 0 };
    let cursor: string | undefined;
    for (;;) {
      const queries = [query.limit(PAGE), ...(cursor ? [query.cursorAfter(cursor)] : [])];
      const { rows } = await db.listRows({ databaseId, tableId, queries });
      for (const row of rows) {
        counts.rows++;
        const value = row[field];
        if (typeof value !== "string" || value === "" || isTripAccountMarker(value)) {
          counts.empty++;
        } else if (!isPlain(value)) {
          counts.encrypted++;
          if (key) {
            try {
              decrypt(key, value);
            } catch {
              counts.unreadable++;
            }
          }
        } else {
          counts.plain++;
          if (write && key) {
            const sealed = encrypt(key, value);
            if (decrypt(key, sealed) !== value) throw new PromptPayCipherError("Encryption check failed");
            const now = await db.getRow({ databaseId, tableId, rowId: row.$id });
            if (now[field] !== value) {
              counts.changedMeanwhile++;
              continue;
            }
            await db.updateRow({ databaseId, tableId, rowId: row.$id, data: { [field]: sealed } });
            counts.converted++;
          }
        }
      }
      if (rows.length < PAGE) break;
      cursor = rows.at(-1)!.$id;
    }
    all.push(counts);
  }
  return all;
}
