import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import { as, fake, GUY, guy, memberIdOf, PRAE, resetSlipTrip, setup, TON } from "@/test/slip-trip";
import { getMyPersonalAccountFor, setMyPersonalAccount } from "./account-promptpay";
import { sealBankAccountName, sealBankAccountNumber } from "../crypto/promptpay-cipher";
import { PromptPayCipherError } from "../crypto/promptpay-envelope";
import { InvalidInputError } from "./mutation";
import { getPayFor } from "./payments";
import { acceptMoneyHolder, changeReceivingAccount, getReceivingAccountFor, proposeMoneyHolder } from "./pool-wallets";
import { createTrip } from "./trips";

/**
 * SUC-53 through the real mutations and reads, with PROMPTPAY_KEY set: every PromptPay ID is written
 * encrypted, and everything that compares, masks or pays one still works, on new rows and on older
 * plain rows alike.
 */

// Made here, per run: no key value is ever written down.
const hex = randomBytes(32).toString("hex");
const SEALED = /^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/;

/** แพร (the Money holder after setup), signed in with LINE just now (SUC-48's fresh sign-in). */
const praeFresh = () => as({ userId: PRAE, name: "แพร", signedInAt: new Date().toISOString() });
const guyFresh = () => as({ userId: GUY, name: "กาย", signedInAt: new Date().toISOString() });
const wallet = () => fake.tables("pool_wallets")[0]!;
const codesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
};

beforeEach(() => {
  vi.stubEnv("PROMPTPAY_KEY", hex);
  resetSlipTrip();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("PromptPay IDs encrypted at rest (SUC-53)", () => {
  it("stores the receiving account encrypted when the Trip is made and when a new Money holder accepts", async () => {
    await setup();
    // setup(): ต้น made the Trip with 0812345678, then แพร accepted with 0898765432.
    expect(wallet().promptPayId).toMatch(SEALED);
    expect(JSON.stringify(fake.tables("pool_wallets"))).not.toMatch(/0812345678|0898765432/);
  });

  it("the Pay screen's QR still pays the Money holder's number, masked on screen", async () => {
    const { tripId, collectionId } = await setup();
    const view = await getPayFor(guy(), tripId, collectionId, "2027-01-05");
    expect(view).toMatchObject({ state: "owes", holder: { maskedPromptPayId: "xxx-xxx-5432" } });
    const payload = (view as { payload: string }).payload;
    expect(readPromptPayQr(payload)).toMatchObject({ ok: true, id: { value: "0898765432" } });
  });

  it("changing the receiving account compares the opened number: the same one is `same`, a new one is stored encrypted", async () => {
    const { tripId } = await setup();
    expect(await codesOf(changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "089-876-5432" }))).toEqual(["same"]);
    await changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0811111111" });
    expect(wallet().promptPayId).toMatch(SEALED);
    expect(await getReceivingAccountFor(praeFresh(), tripId)).toMatchObject({ kind: "phone", last4: "1111" });
    // The Change history keeps the masked numbers, before and after.
    const change = fake.tables("change_history").find((c) => c.action === "promptpay_changed")!;
    expect(JSON.stringify(change.fields ?? change)).toContain("xxx-xxx-5432");
    expect(JSON.stringify(change.fields ?? change)).toContain("xxx-xxx-1111");
  });

  it("an older plain row still reads, pays and compares, and the next change encrypts it", async () => {
    const { tripId, collectionId } = await setup();
    wallet().promptPayId = "0898765432";
    const view = await getPayFor(guy(), tripId, collectionId, "2027-01-05");
    expect(readPromptPayQr((view as { payload: string }).payload)).toMatchObject({ ok: true, id: { value: "0898765432" } });
    expect(await codesOf(changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0898765432" }))).toEqual(["same"]);
    await changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0811111111" });
    expect(wallet().promptPayId).toMatch(SEALED);
  });

  it("a person's own PromptPay is stored encrypted, read back masked, and the same number again is `same`", async () => {
    await setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0898765432" });
    const row = fake.tables("account_promptpay")[0]!;
    expect(row.promptPayId).toMatch(SEALED);
    expect(await getMyPersonalAccountFor(guyFresh())).toMatchObject({ method: { idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" } });
    expect(await codesOf(setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0898765432" }))).toEqual(["same"]);
    // An older plain row compares the same way.
    row.promptPayId = "0898765432";
    expect(await codesOf(setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0898765432" }))).toEqual(["same"]);
    // A replace waits (ADR 0008 §6): the new number is kept encrypted, under its own column.
    expect(await setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0811111111" })).toBe("waiting");
    expect(fake.tables("account_promptpay")[0]!.pendingPromptPayId).toMatch(SEALED);
    expect(JSON.stringify(fake.tables("account_promptpay"))).not.toContain("0811111111");
  });

  describe("a Personal account's bank account (ADR 0008 §2, §10.1)", () => {
    // Obviously fake values only: the repo is public.
    const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
    const account = () => fake.tables("account_promptpay")[0]!;

    it("stores the number and the name encrypted, the bank code plain; reads back masked; the same account again is `same`", async () => {
      await setMyPersonalAccount.execute(guyFresh(), BANK);
      expect(account()).toMatchObject({ receivingMethod: "bank", bankCode: "004", promptPayId: null });
      expect(account().bankAccountNumber).toMatch(SEALED);
      expect(account().bankAccountName).toMatch(SEALED);
      expect(JSON.stringify(fake.tables("account_promptpay"))).not.toMatch(/1234567890|บุญมา|สมใจ/);
      expect(await getMyPersonalAccountFor(guyFresh())).toEqual({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } }, waiting: null, rowWithNoMethodInUse: false });
      expect(await codesOf(setMyPersonalAccount.execute(guyFresh(), BANK))).toEqual(["same"]);
    });

    it("a value moved to another column is refused: the number as the name, a waiting value as the one in use", async () => {
      await setMyPersonalAccount.execute(guyFresh(), BANK);
      const { bankAccountNumber, bankAccountName } = account();
      Object.assign(account(), { bankAccountNumber: bankAccountName, bankAccountName: bankAccountNumber });
      await expect(getMyPersonalAccountFor(guyFresh())).rejects.toThrow(/decrypted/);
      Object.assign(account(), {
        bankAccountNumber: sealBankAccountNumber("account_promptpay.pendingBankAccountNumber", "1234567890"),
        bankAccountName: sealBankAccountName("account_promptpay.pendingBankAccountName", "บุญมา สมใจ"),
      });
      await expect(getMyPersonalAccountFor(guyFresh())).rejects.toThrow(/decrypted/);
    });

    it("in Production, a plain value in a bank column is refused whatever PROMPTPAY_STRICT says", async () => {
      await setMyPersonalAccount.execute(guyFresh(), BANK);
      vi.stubEnv("VERCEL_ENV", "production");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      expect(await getMyPersonalAccountFor(guyFresh())).toMatchObject({ method: { kind: "bank" } });
      account().bankAccountNumber = "1234567890";
      await expect(getMyPersonalAccountFor(guyFresh())).rejects.toBeInstanceOf(PromptPayCipherError);
      account().bankAccountNumber = sealBankAccountNumber("account_promptpay.bankAccountNumber", "1234567890");
      account().bankAccountName = "บุญมา สมใจ";
      await expect(getMyPersonalAccountFor(guyFresh())).rejects.toBeInstanceOf(PromptPayCipherError);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/1234567890|7890|บุญมา|สมใจ/);
    });

    it("in Production with no PROMPTPAY_KEY, saving one is refused with a message and nothing is written", async () => {
      vi.stubEnv("PROMPTPAY_KEY", "");
      vi.stubEnv("VERCEL_ENV", "production");
      const error = await setMyPersonalAccount.execute(guyFresh(), BANK).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidInputError);
      expect((error as InvalidInputError).issues).toEqual([{ path: "bankAccountNumber", code: "unavailable" }]);
      expect(fake.tables("account_promptpay")).toEqual([]);
    });
  });

  describe("in Production with no PROMPTPAY_KEY: refused with a message, nothing written", () => {
    /** Every table these four writes touch, as it stands. */
    const snapshot = () =>
      JSON.stringify(["trips", "members", "pool_wallets", "change_history", "invites", "account_promptpay"].map((t) => fake.tables(t)));
    const issuesOf = async (promise: Promise<unknown>) => {
      const error = await promise.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidInputError);
      return (error as InvalidInputError).issues;
    };
    const UNAVAILABLE = [{ path: "promptPayId", code: "unavailable" }];

    /** setup() and a saved own PromptPay as they'd be before the switch, then Production with no key. */
    async function before() {
      vi.stubEnv("PROMPTPAY_KEY", "");
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const ids = await setup();
      await setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0811111111" });
      vi.stubEnv("VERCEL_ENV", "production");
      return ids;
    }

    it("making a Trip", async () => {
      await before();
      const was = snapshot();
      const making = createTrip.execute(guyFresh(), {
        details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-05-01", endDate: "2027-05-03" },
        look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
        promptPayId: "0822222222",
      });
      expect(await issuesOf(making)).toEqual(UNAVAILABLE);
      expect(snapshot()).toBe(was);
    });

    it("accepting the Money holder role", async () => {
      const { tripId } = await before();
      vi.stubEnv("VERCEL_ENV", "");
      await proposeMoneyHolder.execute(as({ userId: TON, name: "ต้น" }), { tripId, memberId: memberIdOf("กาย") });
      vi.stubEnv("VERCEL_ENV", "production");
      const was = snapshot();
      expect(await issuesOf(acceptMoneyHolder.execute(guyFresh(), { tripId, promptPayId: "0822222222" }))).toEqual(UNAVAILABLE);
      expect(snapshot()).toBe(was);
    });

    it("changing the receiving account", async () => {
      const { tripId } = await before();
      const was = snapshot();
      expect(await issuesOf(changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0822222222" }))).toEqual(UNAVAILABLE);
      expect(snapshot()).toBe(was);
    });

    it("setting or changing your own PromptPay", async () => {
      await before();
      const was = snapshot();
      expect(await issuesOf(setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0822222222" }))).toEqual(UNAVAILABLE);
      expect(await issuesOf(setMyPersonalAccount.execute(praeFresh(), { promptPayId: "0822222222" }))).toEqual(UNAVAILABLE);
      expect(snapshot()).toBe(was);
    });

    it("outside Production, the same writes still save plain with no key", async () => {
      const { tripId } = await before();
      vi.stubEnv("VERCEL_ENV", "preview");
      await changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0822222222" });
      expect(wallet().promptPayId).toBe("0822222222");
    });
  });

  it("with PROMPTPAY_STRICT on (SUC-60): encrypted rows read, pay and compare; a plain row left behind is refused, never paid", async () => {
    const { tripId, collectionId } = await setup();
    await setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0811111111" });
    vi.stubEnv("PROMPTPAY_STRICT", "on");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const view = await getPayFor(guy(), tripId, collectionId, "2027-01-05");
    expect(readPromptPayQr((view as { payload: string }).payload)).toMatchObject({ ok: true, id: { value: "0898765432" } });
    expect(await getMyPersonalAccountFor(guyFresh())).toMatchObject({ method: { last4: "1111" } });
    expect(await codesOf(changeReceivingAccount.execute(praeFresh(), { tripId, promptPayId: "0898765432" }))).toEqual(["same"]);

    wallet().promptPayId = "0898765432";
    fake.tables("account_promptpay")[0]!.promptPayId = "0811111111";
    const refused = await getPayFor(guy(), tripId, collectionId, "2027-01-05").catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PromptPayCipherError);
    await expect(getMyPersonalAccountFor(guyFresh())).rejects.toBeInstanceOf(PromptPayCipherError);
    expect((refused as Error).message).not.toMatch(/0898765432|5432/);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/0898765432|0811111111|5432|1111/);
  });

  it("a value copied from the other column is refused, never paid", async () => {
    const { tripId, collectionId } = await setup();
    await setMyPersonalAccount.execute(guyFresh(), { promptPayId: "0811111111" });
    wallet().promptPayId = fake.tables("account_promptpay")[0]!.promptPayId;
    await expect(getPayFor(guy(), tripId, collectionId, "2027-01-05")).rejects.toThrow(/decrypted/);
  });
});
