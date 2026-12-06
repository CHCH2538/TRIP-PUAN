import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fresh module per test: the "warned once" flag starts clear.
const load = () => import("./promptpay-cipher");
// Made here, per run: no key value is ever written down.
const hex = randomBytes(32).toString("hex");

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllEnvs());

describe("sealPromptPayId / openPromptPayId (SUC-53)", () => {
  it("with PROMPTPAY_KEY set, writes an encrypted value and reads it back", async () => {
    vi.stubEnv("PROMPTPAY_KEY", hex);
    const { sealPromptPayId, openPromptPayId } = await load();
    const sealed = sealPromptPayId("pool_wallets.promptPayId", "0812345678");
    expect(sealed).toMatch(/^v1:/);
    expect(openPromptPayId("pool_wallets.promptPayId", sealed)).toBe("0812345678");
    // Older plain rows still read, until the conversion script encrypts them.
    expect(openPromptPayId("account_promptpay.promptPayId", "0898765432")).toBe("0898765432");
  });

  it("with no key, keeps working as before: writes plain and warns once, never with the number", async () => {
    vi.stubEnv("PROMPTPAY_KEY", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { sealPromptPayId, openPromptPayId } = await load();
    expect(sealPromptPayId("pool_wallets.promptPayId", "0812345678")).toBe("0812345678");
    expect(sealPromptPayId("account_promptpay.promptPayId", "0898765432")).toBe("0898765432");
    expect(openPromptPayId("pool_wallets.promptPayId", "0812345678")).toBe("0812345678");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).toMatch(/PROMPTPAY_KEY/);
    expect(String(warn.mock.calls[0])).not.toMatch(/0812345678/);
  });

  it("in Production with no key, refuses to write rather than saving the number plain", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("PROMPTPAY_KEY", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { sealPromptPayId } = await load();
    const error = (() => {
      try {
        sealPromptPayId("pool_wallets.promptPayId", "0812345678");
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error?.message).toMatch(/PROMPTPAY_KEY/);
    expect(error?.message).not.toContain("0812345678");
    expect(warn).not.toHaveBeenCalled();
  });

  it("in Production with a key, seals as anywhere else", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("PROMPTPAY_KEY", hex);
    const { sealPromptPayId, openPromptPayId } = await load();
    const sealed = sealPromptPayId("account_promptpay.promptPayId", "0812345678");
    expect(sealed).toMatch(/^v1:/);
    expect(openPromptPayId("account_promptpay.promptPayId", sealed)).toBe("0812345678");
  });

  it("in Preview with no key, writes plain with one warning", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("PROMPTPAY_KEY", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { sealPromptPayId } = await load();
    expect(sealPromptPayId("pool_wallets.promptPayId", "0812345678")).toBe("0812345678");
    expect(sealPromptPayId("pool_wallets.promptPayId", "0898765432")).toBe("0898765432");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("passes REMOVED_PROMPTPAY_ID (SUC-54) through unchanged: never sealed, never refused, read as is", async () => {
    for (const [env, key] of [["production", hex], ["production", ""], ["preview", ""], ["", hex]] as const) {
      vi.resetModules();
      vi.stubEnv("VERCEL_ENV", env);
      vi.stubEnv("PROMPTPAY_KEY", key);
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { sealPromptPayId, openPromptPayId, REMOVED_PROMPTPAY_ID } = await load();
      expect(REMOVED_PROMPTPAY_ID).toBe("removed");
      expect(sealPromptPayId("pool_wallets.promptPayId", REMOVED_PROMPTPAY_ID)).toBe(REMOVED_PROMPTPAY_ID);
      expect(openPromptPayId("pool_wallets.promptPayId", REMOVED_PROMPTPAY_ID)).toBe(REMOVED_PROMPTPAY_ID);
    }
  });

  it("passes the Trip account's markers (SUC-86: not set yet, a bank account) through unchanged, like the removed one", async () => {
    for (const [env, key] of [["production", hex], ["production", ""], ["preview", ""], ["", hex]] as const) {
      vi.resetModules();
      vi.stubEnv("VERCEL_ENV", env);
      vi.stubEnv("PROMPTPAY_KEY", key);
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { sealPromptPayId, openPromptPayId, TRIP_ACCOUNT_NOT_SET, TRIP_ACCOUNT_IS_BANK } = await load();
      // Neither is digits: no reader can take one for a PromptPay ID.
      expect([TRIP_ACCOUNT_NOT_SET, TRIP_ACCOUNT_IS_BANK]).toEqual(["not-set", "bank"]);
      for (const marker of [TRIP_ACCOUNT_NOT_SET, TRIP_ACCOUNT_IS_BANK]) {
        expect(sealPromptPayId("pool_wallets.promptPayId", marker)).toBe(marker);
        expect(openPromptPayId("pool_wallets.promptPayId", marker)).toBe(marker);
      }
    }
  });

  it("with no key, still writes nothing but a whole plain ID", async () => {
    vi.stubEnv("PROMPTPAY_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { sealPromptPayId } = await load();
    expect(() => sealPromptPayId("pool_wallets.promptPayId", "v1:abc:def")).toThrow();
  });

  it("with a malformed key, refuses to write rather than writing plain", async () => {
    vi.stubEnv("PROMPTPAY_KEY", hex.slice(2));
    const { sealPromptPayId } = await load();
    expect(() => sealPromptPayId("pool_wallets.promptPayId", "0812345678")).toThrow(/PROMPTPAY_KEY/);
  });

  describe("PROMPTPAY_STRICT (SUC-60)", () => {
    /** The error a call throws, or undefined. */
    const thrown = (call: () => unknown) => {
      try {
        call();
      } catch (e) {
        return e as Error;
      }
    };

    it("off (unset, or anything but exactly \"on\"): an older plain value still reads as before", async () => {
      for (const off of ["", "ON", "true", "1", " on"]) {
        vi.resetModules();
        vi.stubEnv("PROMPTPAY_KEY", hex);
        vi.stubEnv("PROMPTPAY_STRICT", off);
        const { openPromptPayId } = await load();
        expect(openPromptPayId("pool_wallets.promptPayId", "0812345678")).toBe("0812345678");
      }
    });

    it("on: a plain stored value is refused with PromptPayCipherError naming the column, never the number", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      vi.stubEnv("PROMPTPAY_STRICT", "on");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { openPromptPayId } = await load();
      const { PromptPayCipherError } = await import("./promptpay-envelope");
      const error = thrown(() => openPromptPayId("account_promptpay.promptPayId", "0812345678"));
      expect(error).toBeInstanceOf(PromptPayCipherError);
      expect(error?.message).toMatch(/PROMPTPAY_STRICT/);
      expect(error?.message).not.toMatch(/0812345678|5678|\b10\b/);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0])).toContain("account_promptpay.promptPayId");
      expect(String(warn.mock.calls[0])).not.toMatch(/0812345678|5678|\b10\b/);
    });

    it("on: logs once per column, however many plain values are refused", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      vi.stubEnv("PROMPTPAY_STRICT", "on");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { openPromptPayId } = await load();
      for (const digits of ["0812345678", "0898765432", "0812345678"]) {
        expect(() => openPromptPayId("pool_wallets.promptPayId", digits)).toThrow();
      }
      expect(warn).toHaveBeenCalledTimes(1);
      expect(() => openPromptPayId("account_promptpay.promptPayId", "0812345678")).toThrow();
      expect(warn).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/0812345678|0898765432/);
    });

    it("on: an encrypted value reads as before, and REMOVED_PROMPTPAY_ID (not a number) passes through", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      vi.stubEnv("PROMPTPAY_STRICT", "on");
      const { sealPromptPayId, openPromptPayId, REMOVED_PROMPTPAY_ID } = await load();
      const sealed = sealPromptPayId("pool_wallets.promptPayId", "0812345678");
      expect(openPromptPayId("pool_wallets.promptPayId", sealed)).toBe("0812345678");
      expect(openPromptPayId("pool_wallets.promptPayId", REMOVED_PROMPTPAY_ID)).toBe(REMOVED_PROMPTPAY_ID);
    });

    it("on with no PROMPTPAY_KEY: nothing reads, plain or encrypted", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      const sealed = (await load()).sealPromptPayId("pool_wallets.promptPayId", "0812345678");
      vi.resetModules();
      vi.stubEnv("PROMPTPAY_KEY", "");
      vi.stubEnv("PROMPTPAY_STRICT", "on");
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { openPromptPayId } = await load();
      expect(() => openPromptPayId("pool_wallets.promptPayId", "0812345678")).toThrow(/PROMPTPAY_STRICT/);
      expect(() => openPromptPayId("pool_wallets.promptPayId", sealed)).toThrow(/PROMPTPAY_KEY is not set/);
    });
  });

  describe("bank account number and name (ADR 0008 §10.1)", () => {
    // Obviously fake values only: the repo is public.
    const NUMBER = "1234567890";
    const NAME = "บุญมา สมใจ";
    const NUMBER_COLUMN = "account_promptpay.bankAccountNumber";
    const NAME_COLUMN = "account_promptpay.bankAccountName";

    it("with a key, seals each under its own column and reads it back", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      const { sealBankAccountNumber, openBankAccountNumber, sealBankAccountName, openBankAccountName } = await load();
      const number = sealBankAccountNumber(NUMBER_COLUMN, NUMBER);
      const name = sealBankAccountName(NAME_COLUMN, NAME);
      expect(number).toMatch(/^v1:/);
      expect(name).toMatch(/^v1:/);
      expect(name).not.toContain(NAME);
      expect(openBankAccountNumber(NUMBER_COLUMN, number)).toBe(NUMBER);
      expect(openBankAccountName(NAME_COLUMN, name)).toBe(NAME);
      // A value moved between columns fails: in use to waiting, and the other way.
      expect(() => openBankAccountNumber("account_promptpay.pendingBankAccountNumber", number)).toThrow(/decrypted/);
      expect(() => openBankAccountName("account_promptpay.pendingBankAccountName", name)).toThrow(/decrypted/);
    });

    it("in Production with no key, refuses to save either, and the error carries neither value", async () => {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("PROMPTPAY_KEY", "");
      const { sealBankAccountNumber, sealBankAccountName, PromptPayKeyMissingError } = await load();
      for (const save of [() => sealBankAccountNumber(NUMBER_COLUMN, NUMBER), () => sealBankAccountName(NAME_COLUMN, NAME)]) {
        const error = (() => {
          try {
            save();
          } catch (e) {
            return e as Error;
          }
        })();
        expect(error).toBeInstanceOf(PromptPayKeyMissingError);
        expect(error?.message).not.toContain(NUMBER);
        expect(error?.message).not.toContain(NAME);
      }
    });

    it("in Production, a plain value in a new column is refused whatever PROMPTPAY_STRICT says, logged once by column name only", async () => {
      for (const strict of ["", "on"]) {
        vi.resetModules();
        vi.stubEnv("VERCEL_ENV", "production");
        vi.stubEnv("PROMPTPAY_KEY", hex);
        vi.stubEnv("PROMPTPAY_STRICT", strict);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        warn.mockClear();
        const { openBankAccountNumber, openBankAccountName, openPromptPayId } = await load();
        expect(() => openBankAccountNumber(NUMBER_COLUMN, NUMBER)).toThrow(/stored unencrypted/);
        expect(() => openBankAccountNumber(NUMBER_COLUMN, NUMBER)).toThrow(/stored unencrypted/);
        expect(() => openBankAccountName(NAME_COLUMN, NAME)).toThrow(/stored unencrypted/);
        expect(() => openBankAccountNumber("account_promptpay.pendingBankAccountNumber", NUMBER)).toThrow(/stored unencrypted/);
        expect(() => openBankAccountName("account_promptpay.pendingBankAccountName", NAME)).toThrow(/stored unencrypted/);
        // The waiting PromptPay ID of a Personal account is a new column too.
        expect(() => openPromptPayId("account_promptpay.pendingPromptPayId", "0812345678")).toThrow(/stored unencrypted/);
        expect(warn).toHaveBeenCalledTimes(5);
        expect(JSON.stringify(warn.mock.calls)).not.toContain(NUMBER);
        expect(JSON.stringify(warn.mock.calls)).not.toContain(NAME);
        expect(JSON.stringify(warn.mock.calls)).not.toContain("0812345678");
      }
    });

    it("in Production with strict off, the older columns still read an older plain value (their conversion is the owner's step)", async () => {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("PROMPTPAY_KEY", hex);
      const { openPromptPayId } = await load();
      expect(openPromptPayId("account_promptpay.promptPayId", "0812345678")).toBe("0812345678");
      expect(openPromptPayId("pool_wallets.pendingPromptPayId", "0812345678")).toBe("0812345678");
    });

    it("in dev and Preview with no key, saves and reads both plain, with the one warning and no value in it", async () => {
      vi.stubEnv("VERCEL_ENV", "preview");
      vi.stubEnv("PROMPTPAY_KEY", "");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      warn.mockClear();
      const { sealBankAccountNumber, openBankAccountNumber, sealBankAccountName, openBankAccountName } = await load();
      expect(openBankAccountNumber(NUMBER_COLUMN, sealBankAccountNumber(NUMBER_COLUMN, NUMBER))).toBe(NUMBER);
      expect(openBankAccountName(NAME_COLUMN, sealBankAccountName(NAME_COLUMN, NAME))).toBe(NAME);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0])).not.toContain(NUMBER);
      expect(String(warn.mock.calls[0])).not.toContain(NAME);
    });

    it("with no key, still saves nothing but a whole number and a plain name", async () => {
      vi.stubEnv("PROMPTPAY_KEY", "");
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { sealBankAccountNumber, sealBankAccountName } = await load();
      expect(() => sealBankAccountNumber(NUMBER_COLUMN, "12345-67890")).toThrow();
      expect(() => sealBankAccountName(NAME_COLUMN, "")).toThrow();
      expect(() => sealBankAccountName(NAME_COLUMN, "v1:abc:def")).toThrow();
    });

    it("with PROMPTPAY_STRICT on outside Production, a plain value is refused there too", async () => {
      vi.stubEnv("PROMPTPAY_KEY", hex);
      vi.stubEnv("PROMPTPAY_STRICT", "on");
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { openBankAccountNumber, openBankAccountName } = await load();
      expect(() => openBankAccountNumber(NUMBER_COLUMN, NUMBER)).toThrow(/PROMPTPAY_STRICT/);
      expect(() => openBankAccountName(NAME_COLUMN, NAME)).toThrow(/PROMPTPAY_STRICT/);
    });
  });

  it("refuses to read an encrypted value once the key is gone", async () => {
    vi.stubEnv("PROMPTPAY_KEY", hex);
    const sealed = (await load()).sealPromptPayId("pool_wallets.promptPayId", "0812345678");
    vi.stubEnv("PROMPTPAY_KEY", "");
    const { openPromptPayId } = await load();
    expect(() => openPromptPayId("pool_wallets.promptPayId", sealed)).toThrow(/PROMPTPAY_KEY is not set/);
  });
});
