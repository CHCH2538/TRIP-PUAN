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
export type PromptPayColumn = "pool_wallets.promptPayId" | "pool_wallets.pendingPromptPayId" | "account_promptpay.promptPayId";

export const PROMPTPAY_COLUMNS: readonly { tableId: string; key: "promptPayId" | "pendingPromptPayId"; column: PromptPayColumn }[] = [
  { tableId: "pool_wallets", key: "promptPayId", column: "pool_wallets.promptPayId" },
  // SUC-62: a replaced receiving account waiting to take effect. Its own column name, so it never opens
  // as the account payers pay into: it is opened and sealed again for promptPayId when it takes effect.
  { tableId: "pool_wallets", key: "pendingPromptPayId", column: "pool_wallets.pendingPromptPayId" },
  { tableId: "account_promptpay", key: "promptPayId", column: "account_promptpay.promptPayId" },
];

/**
 * SUC-54: what pool_wallets.promptPayId holds on a Closed Trip once its Money holder deleted their
 * account. Not a number: never encrypted, never refused, read back as is (it parses as no PromptPay).
 */
export const REMOVED_PROMPTPAY_ID = "removed";

/** PROMPTPAY_KEY: 32 random bytes as 64 hex characters (`openssl rand -hex 32`). */
export const PROMPTPAY_KEY_FORMAT = /^[0-9a-fA-F]{64}$/;

/** The longest encrypted value: a 15-digit e-Wallet ID. Every promptPayId column must fit it. */
export const SEALED_PROMPTPAY_ID_MAX_LENGTH = 62;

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

/** Encrypts a PromptPay ID (digits only) for `column` with the current key version. */
export function encryptPromptPayId(key: Buffer, column: PromptPayColumn, digits: string): string {
  checkKey(key);
  // Only a whole, plain ID is encrypted: never an already-encrypted value, never anything else.
  if (!isPlainPromptPayId(digits)) throw new PromptPayCipherError("Only a PromptPay ID of digits can be encrypted");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(column, "utf8"));
  const data = Buffer.concat([cipher.update(digits, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}:${iv.toString("base64url")}:${data.toString("base64url")}`;
}

/**
 * The PromptPay ID (digits) a stored value holds: an older plain value as is, an encrypted one opened
 * with `key`. Throws PromptPayCipherError for a value that can't be read: no key, a wrong key, a value
 * changed or moved from another column, an unknown key version, or anything else. Never guesses.
 */
export function decryptPromptPayId(key: Buffer | undefined, column: PromptPayColumn, stored: string): string {
  if (isPlainPromptPayId(stored)) return stored;
  const parts = SEALED.exec(stored);
  if (!parts) throw new PromptPayCipherError("Stored PromptPay ID is in no known form");
  const [, version, ivText, dataText] = parts as unknown as [string, string, string, string];
  if (version !== VERSION) throw new PromptPayCipherError(`PromptPay ID uses an unknown key version (${version})`);
  if (!key) throw new PromptPayCipherError("PromptPay ID is encrypted but PROMPTPAY_KEY is not set");
  checkKey(key);
  const iv = Buffer.from(ivText, "base64url");
  const data = Buffer.from(dataText, "base64url");
  if (iv.length !== IV_BYTES || data.length <= TAG_BYTES) throw new PromptPayCipherError("Stored PromptPay ID is damaged");
  let digits: string;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(column, "utf8"));
    decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
    digits = Buffer.concat([decipher.update(data.subarray(0, data.length - TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    throw new PromptPayCipherError("PromptPay ID could not be decrypted: wrong key, or the value was changed");
  }
  if (!isPlainPromptPayId(digits)) throw new PromptPayCipherError("Stored PromptPay ID is damaged");
  return digits;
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
  column: PromptPayColumn;
  rows: number;
  /** No number set: a removed one, or REMOVED_PROMPTPAY_ID (SUC-54). */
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
  for (const { tableId, key: field, column } of PROMPTPAY_COLUMNS) {
    const counts: ConversionCounts = { column, rows: 0, empty: 0, plain: 0, encrypted: 0, unreadable: 0, converted: 0, changedMeanwhile: 0 };
    let cursor: string | undefined;
    for (;;) {
      const queries = [query.limit(PAGE), ...(cursor ? [query.cursorAfter(cursor)] : [])];
      const { rows } = await db.listRows({ databaseId, tableId, queries });
      for (const row of rows) {
        counts.rows++;
        const value = row[field];
        if (typeof value !== "string" || value === "" || value === REMOVED_PROMPTPAY_ID) {
          counts.empty++;
        } else if (!isPlainPromptPayId(value)) {
          counts.encrypted++;
          if (key) {
            try {
              decryptPromptPayId(key, column, value);
            } catch {
              counts.unreadable++;
            }
          }
        } else {
          counts.plain++;
          if (write && key) {
            const sealed = encryptPromptPayId(key, column, value);
            if (decryptPromptPayId(key, column, sealed) !== value) throw new PromptPayCipherError("Encryption check failed");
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
