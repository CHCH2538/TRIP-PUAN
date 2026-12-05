import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  convertPlainPromptPayIds,
  decryptPromptPayId,
  encryptPromptPayId,
  REMOVED_PROMPTPAY_ID,
  SEALED_PROMPTPAY_ID_MAX_LENGTH,
} from "./promptpay-envelope";

// Keys are made here, per run: no key value is ever written down.
const key = randomBytes(32);
const POOL = "pool_wallets.promptPayId";
const ACCOUNT = "account_promptpay.promptPayId";
const PENDING = "pool_wallets.pendingPromptPayId";

describe("encryptPromptPayId / decryptPromptPayId (SUC-53)", () => {
  it("round-trips a phone number, a national ID and a 15-digit e-Wallet ID", () => {
    for (const digits of ["0812345678", "1101700230708", "123456789012345"]) {
      const sealed = encryptPromptPayId(key, POOL, digits);
      expect(sealed).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
      expect(sealed).not.toContain(digits);
      expect(decryptPromptPayId(key, POOL, sealed)).toBe(digits);
    }
  });

  it("gives a different value each time for the same number (a random IV)", () => {
    expect(encryptPromptPayId(key, POOL, "0812345678")).not.toBe(encryptPromptPayId(key, POOL, "0812345678"));
  });

  it("refuses to open with a wrong key, and the error names neither the number nor the key", () => {
    const sealed = encryptPromptPayId(key, POOL, "0812345678");
    const error = (() => {
      try {
        decryptPromptPayId(randomBytes(32), POOL, sealed);
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error?.name).toBe("PromptPayCipherError");
    expect(error?.message).not.toContain("0812345678");
    expect(error?.message).not.toContain(key.toString("hex"));
  });

  it("refuses a tampered value: a changed byte, a cut-off tag, a swapped IV", () => {
    const sealed = encryptPromptPayId(key, POOL, "0812345678");
    const [, iv, data] = sealed.split(":") as [string, string, string];
    const bytes = Buffer.from(data, "base64url");
    bytes[0] = bytes[0]! ^ 1;
    expect(() => decryptPromptPayId(key, POOL, `v1:${iv}:${bytes.toString("base64url")}`)).toThrow(/decrypted/);
    expect(() => decryptPromptPayId(key, POOL, `v1:${iv}:${data.slice(0, -4)}`)).toThrow();
    const otherIv = randomBytes(12).toString("base64url");
    expect(() => decryptPromptPayId(key, POOL, `v1:${otherIv}:${data}`)).toThrow(/decrypted/);
  });

  it("won't open a value moved from the other column", () => {
    const sealed = encryptPromptPayId(key, ACCOUNT, "0812345678");
    expect(() => decryptPromptPayId(key, POOL, sealed)).toThrow(/decrypted/);
    expect(decryptPromptPayId(key, ACCOUNT, sealed)).toBe("0812345678");
  });

  it("reads an older plain value as is, with a key or without one", () => {
    expect(decryptPromptPayId(key, POOL, "0812345678")).toBe("0812345678");
    expect(decryptPromptPayId(undefined, ACCOUNT, "123456789012345")).toBe("123456789012345");
  });

  it("refuses an encrypted value when no key is set", () => {
    const sealed = encryptPromptPayId(key, POOL, "0812345678");
    expect(() => decryptPromptPayId(undefined, POOL, sealed)).toThrow(/PROMPTPAY_KEY is not set/);
  });

  it("refuses a key version it doesn't know, and anything in no known form", () => {
    const [, iv, data] = encryptPromptPayId(key, POOL, "0812345678").split(":") as [string, string, string];
    expect(() => decryptPromptPayId(key, POOL, `v2:${iv}:${data}`)).toThrow(/unknown key version \(v2\)/);
    for (const junk of ["", "08-1234-5678", "v1:", "v1:abc", "x:y:z", "1234567890123456"]) {
      expect(() => decryptPromptPayId(key, POOL, junk)).toThrow();
    }
  });

  it("encrypts only a plain ID of digits, never an encrypted one again, and only with a 32-byte key", () => {
    const sealed = encryptPromptPayId(key, POOL, "0812345678");
    expect(() => encryptPromptPayId(key, POOL, sealed)).toThrow();
    expect(() => encryptPromptPayId(key, POOL, "")).toThrow();
    expect(() => encryptPromptPayId(randomBytes(16), POOL, "0812345678")).toThrow(/32 bytes/);
  });

  it("fits the longest ID, a 15-digit e-Wallet ID, in SEALED_PROMPTPAY_ID_MAX_LENGTH", () => {
    expect(encryptPromptPayId(key, POOL, "123456789012345")).toHaveLength(SEALED_PROMPTPAY_ID_MAX_LENGTH);
  });
});

describe("convertPlainPromptPayIds: scripts/encrypt-promptpay-ids.mjs (SUC-53)", () => {
  // The page queries as node-appwrite's Query builds them (the script passes Query itself).
  const query = {
    limit: (n: number) => JSON.stringify({ method: "limit", values: [n] }),
    cursorAfter: (id: string) => JSON.stringify({ method: "cursorAfter", values: [id] }),
  };
  let fake = fakeTablesDb();
  const run = (write: boolean, withKey: Buffer | undefined = key) =>
    convertPlainPromptPayIds({ db: fake.db, query, databaseId: "tp", key: withKey, write });
  const pool = () => fake.tables("pool_wallets");
  const account = () => fake.tables("account_promptpay");

  beforeEach(() => {
    fake = fakeTablesDb();
    // 120 plain wallets (more than one page), one already encrypted.
    for (let i = 0; i < 120; i++) pool().push({ $id: `w${i}`, promptPayId: `08${String(i).padStart(8, "0")}` });
    pool().push({ $id: "w-sealed", promptPayId: encryptPromptPayId(key, POOL, "0898765432") });
    account().push({ $id: "a1", userId: "u1", promptPayId: "0811111111" });
    account().push({ $id: "a2", userId: "u2", promptPayId: null });
  });

  it("by default only counts: nothing is written", async () => {
    const before = JSON.stringify([pool(), account()]);
    expect(await run(false)).toEqual([
      { column: POOL, rows: 121, empty: 0, plain: 120, encrypted: 1, unreadable: 0, converted: 0, changedMeanwhile: 0 },
      { column: PENDING, rows: 121, empty: 121, plain: 0, encrypted: 0, unreadable: 0, converted: 0, changedMeanwhile: 0 },
      { column: ACCOUNT, rows: 2, empty: 1, plain: 1, encrypted: 0, unreadable: 0, converted: 0, changedMeanwhile: 0 },
    ]);
    expect(JSON.stringify([pool(), account()])).toBe(before);
  });

  it("a dry run with a key also checks every encrypted value opens with it", async () => {
    const [poolCounts] = await run(false, randomBytes(32));
    expect(poolCounts).toMatchObject({ encrypted: 1, unreadable: 1 });
  });

  it("with --write, encrypts every plain value in place, each still holding its number; a second run finds none", async () => {
    const [poolCounts, , accountCounts] = await run(true);
    expect(poolCounts).toMatchObject({ plain: 120, converted: 120 });
    expect(accountCounts).toMatchObject({ plain: 1, converted: 1 });
    expect(decryptPromptPayId(key, POOL, pool()[7]!.promptPayId as string)).toBe("0800000007");
    expect(decryptPromptPayId(key, ACCOUNT, account()[0]!.promptPayId as string)).toBe("0811111111");
    expect(decryptPromptPayId(key, POOL, pool()[120]!.promptPayId as string)).toBe("0898765432");
    expect(account()[1]!.promptPayId).toBeNull();
    expect(await run(true)).toEqual([
      expect.objectContaining({ plain: 0, encrypted: 121, converted: 0 }),
      expect.objectContaining({ plain: 0, encrypted: 0, converted: 0 }),
      expect.objectContaining({ plain: 0, encrypted: 1, converted: 0 }),
    ]);
  });

  it("leaves a row the app changed between the read and the write", async () => {
    const getRow = fake.db.getRow.bind(fake.db);
    fake.db.getRow = (async (params: { tableId: string; rowId: string }) => {
      const row = await getRow(params as never);
      return params.rowId === "a1" ? { ...row, promptPayId: "0822222222" } : row;
    }) as unknown as typeof fake.db.getRow;
    const [, , accountCounts] = await run(true);
    expect(accountCounts).toMatchObject({ converted: 0, changedMeanwhile: 1 });
    expect(account()[0]!.promptPayId).toBe("0811111111");
  });

  it("counts a removed number (SUC-54's REMOVED_PROMPTPAY_ID) as empty, never unreadable, and leaves it", async () => {
    pool().push({ $id: "w-removed", promptPayId: REMOVED_PROMPTPAY_ID });
    const [poolCounts] = await run(true);
    expect(poolCounts).toMatchObject({ rows: 122, empty: 1, unreadable: 0, converted: 120 });
    expect(pool().at(-1)!.promptPayId).toBe(REMOVED_PROMPTPAY_ID);
  });

  it("encrypts a waiting account (SUC-62) under its own column, so it never opens as the account in use", async () => {
    pool()[0]!.pendingPromptPayId = "0833333333";
    const [, pendingCounts] = await run(true);
    expect(pendingCounts).toMatchObject({ plain: 1, converted: 1 });
    const sealed = pool()[0]!.pendingPromptPayId as string;
    expect(decryptPromptPayId(key, PENDING, sealed)).toBe("0833333333");
    expect(() => decryptPromptPayId(key, POOL, sealed)).toThrow(/decrypted/);
  });

  it("refuses to write without a key", async () => {
    const noKey = convertPlainPromptPayIds({ db: fake.db, query, databaseId: "tp", key: undefined, write: true });
    await expect(noKey).rejects.toThrow(/PROMPTPAY_KEY/);
    expect(pool()[0]!.promptPayId).toBe("0800000000");
  });
});
