import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  cancelMyPersonalAccountChange,
  getMyPersonalAccountFor,
  getPayeeAccountChangedFor,
  getPayeePromptPayFor,
  owesInSettlement,
  payeeReceivingMethodOf,
  removeMyPersonalAccount,
  revealPayeeAccount,
  setMyPersonalAccount,
} from "./account-promptpay";
import { getBalanceFor, listBalancesFor } from "./balance";
import { listMembersFor } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPoolExpense } from "./pool-expenses";
import { getReceivingAccountFor } from "./pool-wallets";
import { PERSONAL_ACCOUNT_DELAY_MS } from "./receiving-account-delay";
import { getSettlementFor, markTransferReceived, startSettlement, type SettlementView } from "./settlement";
import { getTripHomeFor } from "./trip-home";
import { createTrip } from "./trips";

// SUC-87, ADR 0008: a bank account as a second Receiving method of the Personal account, its 1-hour
// wait (every replace, by the owner's choice after the security review of #275), and who gets what of it. The tests ADR 0008 §10 asks for, at the data layer: §10.2 (a viewer who
// isn't an allowed payer gets no number and no full name), §10.3 (the show / copy read refuses each
// case), §10.4 (the Personal account's wait) and §10.7 (a bad bank code or number is refused).
// account-promptpay.test.ts keeps SUC-38's and SUC-48's.

// Obviously fake test values only (the repo is public): no real person, PromptPay ID or account number.
const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const OUTSIDER = "U22222222222222222222222222222222";
const PHONE = "0898765432";
const OTHER_PHONE = "0811111111";
const NATIONAL_ID = "1101700230708";
const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
const OTHER_BANK = { receivingMethod: "bank", bankCode: "014", bankAccountNumber: "098765432109", bankAccountName: "Boonma Somjai" } as const;
const HOUR = 60 * 60_000;

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
/** Signed in with LINE just now (a fresh sign-in), unless the test says otherwise. */
const signedInAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ton = () => as({ userId: TON, name: "ต้น", signedInAt: signedInAgo(0) });
const prae = (signedInAt: string | undefined = signedInAgo(0)) => as({ userId: PRAE, name: "แพร", ...(signedInAt ? { signedInAt } : {}) });
const guy = () => as({ userId: GUY, name: "กาย", signedInAt: signedInAgo(0) });
const outsider = () => as({ userId: OUTSIDER, name: "คนนอก", signedInAt: signedInAgo(0) });

/** Trip dates 3 to 7 Apr 2027: the Settling phase starts on 8 Apr (Bangkok day). */
const BEFORE = "2027-04-01T03:00:00Z";
const SETTLING = "2027-04-10T03:00:00Z";
const at = (time: string | number) => vi.setSystemTime(new Date(time));
const later = (ms: number) => at(Date.now() + ms);

/** A Trip by ต้น (Money holder) with แพร and กาย (LINE) and จูน (Name-only Member), made before it starts. */
async function trip(name = "ญี่ปุ่น") {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name, destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const members = fake.tables("members");
  const id = (who: string) => `m-${who}-${tripId.slice(-4)}`;
  members.push({ $id: id("prae"), $createdAt: "2027-04-01T03:00:01.000Z", tripId, userId: PRAE, name: "แพร", leftAt: null });
  members.push({ $id: id("guy"), $createdAt: "2027-04-01T03:00:02.000Z", tripId, userId: GUY, name: "กาย", leftAt: null });
  members.push({ $id: id("june"), $createdAt: "2027-04-01T03:00:03.000Z", tripId, userId: null, name: "จูน", leftAt: null });
  return { tripId, praeId: id("prae"), guyId: id("guy"), juneId: id("june") };
}

/** `paidBy` paid a Side expense of `satang` for `forMember` alone: paidBy +satang, forMember −satang. */
function sideExpense(tripId: string, paidBy: string, forMember: string, satang: number) {
  const id = `se-${fake.tables("side_expenses").length + 1}`;
  fake.tables("side_expenses").push({ $id: id, $createdAt: "2027-04-05T03:00:00.000Z", tripId, title: "ค่านวด", amountSatang: satang, spentOn: "2027-04-05", categoryId: "other", note: null, paidByMemberId: paidBy });
  fake.tables("side_expense_shares").push({ $id: `${id}-s`, tripId, sideExpenseId: id, memberId: forMember, amountSatang: satang });
}

/** แพร paid ฿500 for กาย: กาย owes แพร. The clock is left in the Settling phase. */
async function owed() {
  at(BEFORE);
  const ids = await trip();
  sideExpense(ids.tripId, ids.praeId, ids.guyId, 50_000);
  at(SETTLING);
  return ids;
}

const stored = () => fake.tables("account_promptpay");
const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => `${i.path}: ${i.code}`);
};
/** The PromptPay ID inside the QR a payer is given, or null when they get none. */
const qrIdOf = async (ctx: MutationContext, tripId: string, payeeId: string) => {
  const view = await getPayeePromptPayFor(ctx, tripId, payeeId);
  const read = view && readPromptPayQr(view.payload);
  return read && read.ok ? read.id.value : null;
};

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  at(BEFORE);
});
afterEach(() => vi.useRealTimers());

describe("a bank account as a Receiving method (ADR 0008 §2 and §3)", () => {
  it("§10.7: refuses a bank that isn't on the list, a malformed number and a bad name, and saves nothing", async () => {
    const send = (fields: Record<string, string>) => issuesOf(setMyPersonalAccount.execute(prae(), { receivingMethod: "bank", ...fields }));
    expect(await send({})).toEqual(["bankCode: required", "bankAccountNumber: required", "bankAccountName: required"]);
    expect(await send({ ...BANK, bankCode: "999" })).toEqual(["bankCode: unknown"]);
    expect(await send({ ...BANK, bankCode: "4" })).toEqual(["bankCode: unknown"]);
    for (const number of ["123456789", "1234567890123456", "12345abcde", "+1234567890"]) {
      expect(await send({ ...BANK, bankAccountNumber: number })).toEqual(["bankAccountNumber: invalid"]);
    }
    for (const name of ["บุญมา\nสมใจ", "<b>บุญมา</b>", "ก".repeat(101)]) {
      expect(await send({ ...BANK, bankAccountName: name })).toEqual(["bankAccountName: invalid"]);
    }
    expect(stored()).toHaveLength(0);
  });

  it("refuses both methods sent together, either way round: never guessed", async () => {
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { ...BANK, promptPayId: PHONE }))).toEqual(["receivingMethod: both"]);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { receivingMethod: "promptpay", promptPayId: PHONE, bankCode: "004" }))).toEqual(["receivingMethod: both"]);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { promptPayId: PHONE, bankAccountNumber: "1234567890" }))).toEqual(["receivingMethod: both"]);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { receivingMethod: "paypal", promptPayId: PHONE }))).toEqual(["receivingMethod: invalid_value"]);
    expect(stored()).toHaveLength(0);
  });

  it("keeps the bank, the number as digits and the name, and shows its owner only the masked form", async () => {
    expect(await setMyPersonalAccount.execute(prae(), { ...BANK, bankAccountNumber: "123-4-56789-0", bankAccountName: "  บุญมา   สมใจ " })).toBe("saved");
    expect(stored()).toEqual([
      expect.objectContaining({ userId: PRAE, receivingMethod: "bank", promptPayId: null, bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" }),
    ]);
    const mine = await getMyPersonalAccountFor(prae());
    expect(mine).toEqual({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } }, waiting: null, rowWithNoMethodInUse: false });
    // §7: masked for everyone, the account's owner included.
    expect(JSON.stringify(mine)).not.toContain("123456");
    expect(JSON.stringify(mine)).not.toContain("สมใจ");
    expect(await getMyPersonalAccountFor(guy())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: false });
    expect(await getMyPersonalAccountFor(as(null))).toBeNull();
  });

  it("holds one Receiving method at a time: switching replaces, and blanks the other one's values", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    // A switch is a replace: it waits its hour (ADR 0008 §6), then takes the other one's place.
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    later(HOUR);
    expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { kind: "bank" }, waiting: null });
    expect(stored()[0]).toMatchObject({ receivingMethod: "bank", promptPayId: null, bankCode: "004", changedAt: expect.any(String) });
    expect(await setMyPersonalAccount.execute(prae(), { receivingMethod: "promptpay", promptPayId: NATIONAL_ID })).toBe("waiting");
    later(HOUR);
    expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { kind: "promptpay", idKind: "national-id", last4: "0708" }, waiting: null });
    expect(stored()[0]).toMatchObject({ receivingMethod: "promptpay", promptPayId: NATIONAL_ID, bankCode: null, bankAccountNumber: null, bankAccountName: null });
  });

  it("refuses the bank account already on file as `same`, comparing all three values", async () => {
    await setMyPersonalAccount.execute(prae(), BANK);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { ...BANK, bankAccountNumber: "12345 67890" }))).toEqual(["bankAccountNumber: same"]);
    // Another bank, another number or another name is a different account.
    expect(await setMyPersonalAccount.execute(prae(), { ...BANK, bankAccountName: "บุญมา สมจิต" })).toBe("waiting");
    expect(await setMyPersonalAccount.execute(prae(), { ...BANK, bankAccountName: "บุญมา สมจิต", bankCode: "014" })).toBe("waiting");
  });

  it("needs a fresh sign-in for a bank account and for a switch, before `same` can say anything", async () => {
    expect(await issuesOf(setMyPersonalAccount.execute(prae(signedInAgo(11)), BANK))).toEqual(["signIn: reauth"]);
    await setMyPersonalAccount.execute(prae(), BANK);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(signedInAgo(11)), BANK))).toEqual(["signIn: reauth"]);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(signedInAgo(11)), { promptPayId: PHONE }))).toEqual(["signIn: reauth"]);
    await expect(setMyPersonalAccount.execute(as(null), BANK)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("removes a bank account as it removes a PromptPay ID: every value blanked, the row kept", async () => {
    await setMyPersonalAccount.execute(prae(), BANK);
    await removeMyPersonalAccount.execute(prae(signedInAgo(60)), {});
    expect(stored()).toEqual([expect.objectContaining({ userId: PRAE, receivingMethod: null, promptPayId: null, bankCode: null, bankAccountNumber: null, bankAccountName: null })]);
    expect(await getMyPersonalAccountFor(prae())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: true });
    // A set after a removal is a replace, the same account too: it waits.
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
  });
});

describe("§10.4: the Personal account's wait (ADR 0008 §6)", () => {
  it("is 1 hour", () => {
    expect(PERSONAL_ACCOUNT_DELAY_MS).toBe(HOUR);
  });

  it("a first set never waits, while someone owes them too: the payer gets it at once", async () => {
    const { tripId, praeId } = await owed();
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE })).toBe("saved");
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
  });

  it("a replace with nobody owing them waits 1 hour too", async () => {
    const { tripId, guyId } = await owed();
    // Nobody owes กาย anything.
    await setMyPersonalAccount.execute(guy(), { promptPayId: OTHER_PHONE });
    expect(await setMyPersonalAccount.execute(guy(), BANK)).toBe("waiting");
    expect(await getMyPersonalAccountFor(guy())).toMatchObject({ method: { kind: "promptpay", last4: "1111" }, waiting: { method: { kind: "bank" }, effectiveAt: new Date(Date.parse(SETTLING) + HOUR).toISOString() } });
    expect(stored()[0]).toMatchObject({ promptPayId: OTHER_PHONE, pendingReceivingMethod: "bank" });
    later(HOUR);
    expect(await getMyPersonalAccountFor(guy())).toMatchObject({ method: { kind: "bank" }, waiting: null });
    expect(await qrIdOf(prae(), tripId, guyId)).toBeNull();
  });

  it("a replace by a person in no Trip at all waits 1 hour", async () => {
    await setMyPersonalAccount.execute(outsider(), { promptPayId: PHONE });
    expect(await setMyPersonalAccount.execute(outsider(), BANK)).toBe("waiting");
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: { kind: "promptpay" }, waiting: { method: { kind: "bank" } } });
  });

  it("the wait is the same in every phase of their Trips: before Settling, Closed, and after a Trip's dates change", async () => {
    const { tripId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    // During the Trip: nobody is asked to pay anybody yet.
    at("2027-04-05T03:00:00Z");
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NATIONAL_ID })).toBe("waiting");
    await cancelMyPersonalAccountChange.execute(prae(), {});
    // The Trip's dates are moved, so it is no longer in its Settling phase.
    at(SETTLING);
    Object.assign(fake.tables("trips").find((t) => t.$id === tripId)!, { startDate: "2027-05-03", endDate: "2027-05-07" });
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NATIONAL_ID })).toBe("waiting");
    await cancelMyPersonalAccountChange.execute(prae(), {});
    // Closed.
    fake.tables("trips").find((t) => t.$id === tripId)!.closedAt = "2027-04-09T00:00:00.000Z";
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NATIONAL_ID })).toBe("waiting");
    expect(stored()[0]).toMatchObject({ promptPayId: PHONE, pendingPromptPayId: NATIONAL_ID });
  });

  // Security's HIGH on #275: under the first rule ("only while someone owes them") this replace took
  // effect at once, because the person's own record decided "owed".
  it("deleting their own Side expense does not switch the wait off: the replace waits, and payers keep the old account", async () => {
    const { tripId, praeId, guyId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);

    // แพร (or someone signed in as her) deletes the Side expense she paid: now nobody owes her.
    const expenses = fake.tables("side_expenses").splice(0);
    const shares = fake.tables("side_expense_shares").splice(0);
    expect(await qrIdOf(guy(), tripId, praeId)).toBeNull();
    // ... replaces the account ...
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: OTHER_PHONE })).toBe("waiting");
    // ... and records it again: กาย owes her as before.
    fake.tables("side_expenses").push(...expenses);
    fake.tables("side_expense_shares").push(...shares);

    // กาย is still sent to the account that was in use, for the whole hour, and แพร can still cancel.
    later(HOUR - 1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
    expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { last4: "5432" }, waiting: { method: { last4: "1111" } } });
    expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toBeNull();
    expect(await owesInSettlement(fake.db, tripId, guyId, praeId)).toBe(true);
    later(1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(OTHER_PHONE);
    // From then, the payer is told the account changed.
    expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toEqual({ holderName: "แพร", changedOn: "2027-04-10" });
  });

  it("deciding the wait reads no Trip data at all: only the person's own account row", async () => {
    await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    const read = new Set<string>();
    const db = new Proxy(fake.db, {
      get(target, prop, receiver) {
        const value: unknown = Reflect.get(target, prop, receiver);
        if (typeof value !== "function" || !["listRows", "getRow"].includes(String(prop))) return value;
        return (args: { tableId: string }) => {
          read.add(args.tableId);
          return (value as (a: unknown) => unknown).call(target, args);
        };
      },
    });
    expect(await setMyPersonalAccount.execute({ actor: prae().actor, db }, BANK)).toBe("waiting");
    expect([...read]).toEqual(["account_promptpay"]);
  });

  it("a replace while someone owes them waits 1 hour: payers keep the old account, then get the new one", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NATIONAL_ID })).toBe("waiting");
    const effectiveAt = new Date(Date.parse(SETTLING) + HOUR).toISOString();

    // The method in use is untouched; the new one sits in the waiting columns.
    expect(stored()[0]).toMatchObject({ receivingMethod: "promptpay", promptPayId: PHONE, pendingReceivingMethod: "promptpay", pendingPromptPayId: NATIONAL_ID, pendingEffectiveAt: effectiveAt });
    expect(stored()[0]!.changedAt ?? null).toBeNull();
    expect(await getMyPersonalAccountFor(prae())).toEqual({
      method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" },
      waiting: { method: { kind: "promptpay", idKind: "national-id", masked: expect.any(String), last4: "0708" }, effectiveAt },
      rowWithNoMethodInUse: false,
    });

    // During the wait: the old account everywhere, and no "account changed" notice yet.
    later(HOUR - 1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "promptpay", last4: "5432" } });
    expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toBeNull();
    expect(stored()[0]).toMatchObject({ promptPayId: PHONE, pendingPromptPayId: NATIONAL_ID });

    // Its time has come: the next read puts it in use, and payers are told it changed, from then.
    later(1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(NATIONAL_ID);
    expect(stored()[0]).toMatchObject({ receivingMethod: "promptpay", promptPayId: NATIONAL_ID, changedAt: effectiveAt, pendingReceivingMethod: null, pendingPromptPayId: null, pendingEffectiveAt: null });
    expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { last4: "0708" }, waiting: null });
    expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toEqual({ holderName: "แพร", changedOn: "2027-04-10" });
  });

  it("the person's own screen puts a due change in use too, not only a payer's read", async () => {
    await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await setMyPersonalAccount.execute(prae(), BANK);
    later(HOUR);
    expect(await getMyPersonalAccountFor(prae())).toEqual({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } }, waiting: null, rowWithNoMethodInUse: false });
    expect(stored()[0]).toMatchObject({ receivingMethod: "bank", promptPayId: null, bankAccountNumber: "1234567890", pendingBankAccountNumber: null, pendingBankAccountName: null, pendingBankCode: null });
  });

  it("a switch of Receiving method is a replace: it waits, each way", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    expect(stored()[0]).toMatchObject({ receivingMethod: "promptpay", promptPayId: PHONE, bankCode: null, pendingReceivingMethod: "bank", pendingBankCode: "004", pendingBankAccountNumber: "1234567890", pendingBankAccountName: "บุญมา สมใจ" });
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
    later(HOUR);
    // A bank account has no QR: the payer gets the masked bank details.
    expect(await qrIdOf(guy(), tripId, praeId)).toBeNull();
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank", account: { last4: "7890" } }, payload: null });
    expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toEqual({ holderName: "แพร", changedOn: "2027-04-10" });

    expect(await setMyPersonalAccount.execute(prae(), { receivingMethod: "promptpay", promptPayId: OTHER_PHONE })).toBe("waiting");
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank" } });
    later(HOUR);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(OTHER_PHONE);
  });

  it("remove-then-set can't skip the wait: the new account waits, and meanwhile payers get none", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toBeNull();
    expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: null, waiting: { method: { kind: "bank" } } });
    later(HOUR);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank" } });
  });

  it("says whether it removed anything, so the bot only tells a person when something went (SUC-96)", async () => {
    expect(await removeMyPersonalAccount.execute(outsider(), {})).toBe("nothing");
    await setMyPersonalAccount.execute(outsider(), { promptPayId: PHONE });
    expect(await removeMyPersonalAccount.execute(outsider(), {})).toBe("removed");
    expect(await removeMyPersonalAccount.execute(outsider(), {})).toBe("nothing");
  });

  it("remove-then-set waits with nobody owing them too: a removed row is still a row", async () => {
    await setMyPersonalAccount.execute(outsider(), { promptPayId: PHONE });
    await removeMyPersonalAccount.execute(outsider(), {});
    expect(await setMyPersonalAccount.execute(outsider(), { promptPayId: PHONE })).toBe("waiting");
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: null, waiting: { method: { kind: "promptpay", last4: "5432" } } });
    later(HOUR);
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: { kind: "promptpay", last4: "5432" }, waiting: null });
  });

  // The designer's review of #286: the person's own screen says, before the save, that a set after a
  // remove will wait. Security allowed their own view one more fact for it, and nothing else: a row is on
  // file and no method is in use.
  it("the person's own view says when a row is on file with no method in use, and nothing more of it", async () => {
    // No row: a first set, which does not wait.
    expect(await getMyPersonalAccountFor(outsider())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: false });
    // A method in use.
    await setMyPersonalAccount.execute(outsider(), { promptPayId: PHONE });
    expect(await getMyPersonalAccountFor(outsider())).toEqual({ method: expect.objectContaining({ last4: "5432" }), waiting: null, rowWithNoMethodInUse: false });
    // A method in use and another waiting.
    await setMyPersonalAccount.execute(outsider(), BANK);
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: { last4: "5432" }, waiting: { method: { kind: "bank" } }, rowWithNoMethodInUse: false });
    // Blanked by a remove: the row stays, so the next set is a replace.
    await removeMyPersonalAccount.execute(outsider(), {});
    const removed = await getMyPersonalAccountFor(outsider());
    expect(removed).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: true });
    // Nothing of the removed account, and no time: the three keys and no other.
    expect(Object.keys(removed!).sort()).toEqual(["method", "rowWithNoMethodInUse", "waiting"]);
    // Only a waiting method after a remove: still none in use. Another set would still be a replace
    // and still wait, and meanwhile payers still see no account, so it is still true.
    expect(await setMyPersonalAccount.execute(outsider(), BANK)).toBe("waiting");
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: null, waiting: { method: { kind: "bank" } }, rowWithNoMethodInUse: true });
    // Once the waiting one is in use, it is an account on file again.
    later(HOUR);
    expect(await getMyPersonalAccountFor(outsider())).toMatchObject({ method: { kind: "bank" }, waiting: null, rowWithNoMethodInUse: false });
    // Their own view only: another person's says nothing of this row.
    expect(await getMyPersonalAccountFor(guy())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: false });
    expect(await getMyPersonalAccountFor(as(null))).toBeNull();
  });

  it("a second replace during the wait takes the waiting one's place and starts the hour again", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await setMyPersonalAccount.execute(prae(), BANK);
    // The one already waiting, and the one in use, are both `same`.
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), BANK))).toEqual(["bankAccountNumber: same"]);
    expect(await issuesOf(setMyPersonalAccount.execute(prae(), { promptPayId: PHONE }))).toEqual(["promptPayId: same"]);
    later(30 * 60_000);
    expect(await setMyPersonalAccount.execute(prae(), OTHER_BANK)).toBe("waiting");
    expect(stored()[0]).toMatchObject({ pendingBankCode: "014", pendingBankAccountNumber: "098765432109", pendingBankAccountName: "Boonma Somjai" });
    later(HOUR - 1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
    later(1);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank", account: { bankCode: "014", last4: "2109", shortName: "Boonma S." } } });
  });

  it("once nobody owes them any more, a replace still waits, in the place of the one that waited", async () => {
    const { tripId, praeId, guyId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await setMyPersonalAccount.execute(prae(), BANK);
    // กาย paid for แพร in turn: settled up.
    sideExpense(tripId, guyId, praeId, 50_000);
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NATIONAL_ID })).toBe("waiting");
    expect(stored()[0]).toMatchObject({ promptPayId: PHONE, pendingReceivingMethod: "promptpay", pendingPromptPayId: NATIONAL_ID, pendingBankAccountNumber: null });
  });

  describe("cancel", () => {
    it("the person cancels with a normal session: the account in use stays, for good", async () => {
      const { tripId, praeId } = await owed();
      await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
      await setMyPersonalAccount.execute(prae(), BANK);
      // No sign-in time at all (an old session): cancelling only keeps the account already in use.
      expect(await cancelMyPersonalAccountChange.execute(prae(signedInAgo(600)), {})).toBe("cancelled");
      expect(stored()[0]).toMatchObject({ promptPayId: PHONE, pendingReceivingMethod: null, pendingBankCode: null, pendingBankAccountNumber: null, pendingBankAccountName: null, pendingEffectiveAt: null });
      later(2 * HOUR);
      expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
      expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { kind: "promptpay", last4: "5432" }, waiting: null });
      expect(await getPayeeAccountChangedFor(guy(), tripId, praeId)).toBeNull();
    });

    it("only their own: nobody else's cancel touches it, and a signed-out person is refused", async () => {
      await owed();
      await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
      await setMyPersonalAccount.execute(prae(), BANK);
      expect(await cancelMyPersonalAccountChange.execute(guy(), {})).toBe("nothing");
      expect(await cancelMyPersonalAccountChange.execute(ton(), { userId: PRAE })).toBe("nothing");
      await expect(cancelMyPersonalAccountChange.execute(as(null), {})).rejects.toBeInstanceOf(ForbiddenError);
      expect(stored()[0]).toMatchObject({ pendingReceivingMethod: "bank" });
    });

    it("is too late once its time has come: the new account is in use", async () => {
      await owed();
      await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
      await setMyPersonalAccount.execute(prae(), BANK);
      later(HOUR);
      expect(await cancelMyPersonalAccountChange.execute(prae(), {})).toBe("nothing");
      expect(await getMyPersonalAccountFor(prae())).toMatchObject({ method: { kind: "bank" }, waiting: null });
    });

    it("with nothing waiting, changes nothing", async () => {
      await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
      expect(await cancelMyPersonalAccountChange.execute(prae(), {})).toBe("nothing");
      expect(await cancelMyPersonalAccountChange.execute(outsider(), {})).toBe("nothing");
      expect(stored()).toEqual([expect.objectContaining({ promptPayId: PHONE })]);
    });
  });

  it("after a cancel, the next set waits the full hour, however long ago the cancel was", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await setMyPersonalAccount.execute(prae(), BANK);
    later(50 * 60_000);
    await cancelMyPersonalAccountChange.execute(prae(), {});
    // Ten days on: no time already waited, and no time since the cancel, counts toward the hour.
    later(240 * HOUR);
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    expect(stored()[0]).toMatchObject({ pendingEffectiveAt: new Date(Date.now() + PERSONAL_ACCOUNT_DELAY_MS).toISOString() });
    later(HOUR - 1);
    expect(await qrIdOf(guy(), tripId, praeId)).toBe(PHONE);
    later(1);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank" } });
  });

  it("after a remove, the next set waits the full hour, however long ago the remove was", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await removeMyPersonalAccount.execute(prae(), {});
    later(240 * HOUR);
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    expect(stored()[0]).toMatchObject({ pendingEffectiveAt: new Date(Date.now() + PERSONAL_ACCOUNT_DELAY_MS).toISOString() });
    later(HOUR - 1);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toBeNull();
    later(1);
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toMatchObject({ method: { kind: "bank" } });
  });

  it("removing during the wait removes the waiting account too: nothing takes effect later", async () => {
    const { tripId, praeId } = await owed();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
    await setMyPersonalAccount.execute(prae(), BANK);
    await removeMyPersonalAccount.execute(prae(), {});
    later(2 * HOUR);
    expect(await getMyPersonalAccountFor(prae())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: true });
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toBeNull();
  });
});

describe("what leaves the server (ADR 0008 §7)", () => {
  /** กาย owes แพร, in the Settling phase; แพร has a bank account. */
  async function owedToBank() {
    const ids = await owed();
    await setMyPersonalAccount.execute(prae(), BANK);
    return ids;
  }

  it("§10.2: the payer's page gets the bank, the last 4 digits and a shortened name: no number, no full name, no QR", async () => {
    const { tripId, praeId } = await owedToBank();
    const view = await payeeReceivingMethodOf(guy(), tripId, praeId);
    expect(view).toEqual({ payee: { memberId: praeId, displayName: "แพร" }, method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } }, payload: null });
    expect(JSON.stringify(view)).not.toContain("123456");
    expect(JSON.stringify(view)).not.toContain("สมใจ");
  });

  it("§10.2: anyone who isn't a payer of that person gets nothing at all", async () => {
    const { tripId, praeId, guyId } = await owedToBank();
    // ต้น owes แพร nothing; แพร herself; a non-Member; nobody signed in.
    for (const ctx of [ton(), prae(), outsider(), as(null)]) expect(await payeeReceivingMethodOf(ctx, tripId, praeId)).toBeNull();
    // กาย is owed nothing, so nobody gets his.
    await setMyPersonalAccount.execute(guy(), OTHER_BANK);
    expect(await payeeReceivingMethodOf(prae(), tripId, guyId)).toBeNull();
    // Outside the Settling phase, on an archived Trip, and for bad IDs.
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId, "2027-04-05")).toBeNull();
    expect(await payeeReceivingMethodOf(guy(), "bad id!", praeId)).toBeNull();
    expect(await payeeReceivingMethodOf(guy(), tripId, "bad id!")).toBeNull();
    fake.tables("trips").find((t) => t.$id === tripId)!.archivedAt = "2027-04-09T00:00:00.000Z";
    expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toBeNull();
  });

  it("§10.2: no other Trip read carries the account number or the account name, for any viewer", async () => {
    const { tripId, praeId } = await owedToBank();
    await startSettlement.execute(ton(), { tripId });
    for (const viewer of [ton(), prae(), guy()]) {
      const reads = await Promise.all([
        listMembersFor(viewer, tripId),
        getBalanceFor(viewer, tripId, praeId),
        listBalancesFor(viewer, tripId),
        getTripHomeFor(viewer, tripId),
        getReceivingAccountFor(viewer, tripId),
        getSettlementFor(viewer, tripId),
        getMyPersonalAccountFor(viewer),
      ]);
      const text = JSON.stringify(reads);
      expect(text).not.toContain("1234567890");
      expect(text).not.toContain("บุญมา สมใจ");
      expect(text).not.toContain("สมใจ");
    }
    // The Settlement read (which an AI app's tool reads too) says only that no PromptPay QR is there.
    const view = (await getSettlementFor(guy(), tripId)) as SettlementView;
    expect(view.transfers.map((t) => ({ hasPromptPay: t.receiverHasPromptPay, qr: t.qr }))).toEqual([{ hasPromptPay: false, qr: undefined }]);
  });

  describe("§10.3: the show / copy read (revealPayeeAccount)", () => {
    it("gives the payer the whole number and account name, once the Settlement has started", async () => {
      const { tripId, praeId } = await owedToBank();
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
      await startSettlement.execute(ton(), { tripId });
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "bank", number: "1234567890", name: "บุญมา สมใจ" });
    });

    it("gives a PromptPay mobile number, and never a national ID number (that one is paid by QR only)", async () => {
      const { tripId, praeId } = await owed();
      await setMyPersonalAccount.execute(prae(), { promptPayId: PHONE });
      await startSettlement.execute(ton(), { tripId });
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "promptpay", number: PHONE });
      fake.tables("account_promptpay")[0]!.promptPayId = NATIONAL_ID;
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
      // The QR still pays it.
      expect(await qrIdOf(guy(), tripId, praeId)).toBe(NATIONAL_ID);
    });

    it("refuses everyone who doesn't owe that person right now", async () => {
      const { tripId, praeId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      for (const ctx of [ton(), prae(), outsider(), as(null)]) expect(await revealPayeeAccount(ctx, tripId, praeId)).toBeNull();
      expect(await revealPayeeAccount(guy(), "bad id!", praeId)).toBeNull();
      expect(await revealPayeeAccount(guy(), tripId, "bad id!")).toBeNull();
    });

    // Security's LOW 3 on #284.
    it("refuses a Member ID from another Trip, whichever Trip is named", async () => {
      const { tripId, praeId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      at(BEFORE);
      const other = await trip("เกาหลี");
      at(SETTLING);
      expect(other.praeId).not.toBe(praeId);
      expect(await revealPayeeAccount(guy(), tripId, praeId)).not.toBeNull();
      // แพร is a Member of both, and กาย owes her only in the first.
      expect(await revealPayeeAccount(guy(), tripId, other.praeId)).toBeNull();
      expect(await revealPayeeAccount(guy(), other.tripId, praeId)).toBeNull();
      expect(await revealPayeeAccount(guy(), other.tripId, other.praeId)).toBeNull();
    });

    it("a Member who left still owes and is still owed: the transfer stands, so the payer still gets the account", async () => {
      const { tripId, praeId, guyId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      const members = fake.tables("members");
      // The payer left.
      members.find((m) => m.$id === guyId)!.leftAt = "2027-04-09T03:00:00.000Z";
      expect(await owesInSettlement(fake.db, tripId, guyId, praeId)).toBe(true);
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "bank", number: "1234567890", name: "บุญมา สมใจ" });
      // The receiver left too.
      members.find((m) => m.$id === praeId)!.leftAt = "2027-04-09T03:00:00.000Z";
      expect(await owesInSettlement(fake.db, tripId, guyId, praeId)).toBe(true);
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "bank", number: "1234567890", name: "บุญมา สมใจ" });
      // Nobody else gains anything by it.
      for (const ctx of [ton(), prae(), outsider()]) expect(await revealPayeeAccount(ctx, tripId, praeId)).toBeNull();
    });

    it("refuses once the transfer is received", async () => {
      const { tripId, praeId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      const view = (await getSettlementFor(prae(), tripId)) as SettlementView;
      expect(await revealPayeeAccount(guy(), tripId, praeId)).not.toBeNull();
      await markTransferReceived.execute(prae(), { tripId, transferId: view.transfers[0]!.transferId, version: view.version });
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
      expect(await payeeReceivingMethodOf(guy(), tripId, praeId)).toBeNull();
    });

    it("refuses on a Closed Trip, on an archived Trip, and outside the Settling phase", async () => {
      const { tripId, praeId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      const tripRow = fake.tables("trips").find((t) => t.$id === tripId)!;
      expect(await revealPayeeAccount(guy(), tripId, praeId, "2027-04-05")).toBeNull();
      tripRow.archivedAt = "2027-04-11T00:00:00.000Z";
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
      tripRow.archivedAt = null;
      expect(await revealPayeeAccount(guy(), tripId, praeId)).not.toBeNull();
      tripRow.closedAt = "2027-04-11T00:00:00.000Z";
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
    });

    it("never gives a waiting account: the one in use, until the hour is up", async () => {
      const { tripId, praeId } = await owedToBank();
      await startSettlement.execute(ton(), { tripId });
      expect(await setMyPersonalAccount.execute(prae(), OTHER_BANK)).toBe("waiting");
      later(HOUR - 1);
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "bank", number: "1234567890", name: "บุญมา สมใจ" });
      later(1);
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toEqual({ kind: "bank", number: "098765432109", name: "Boonma Somjai" });
    });

    it("gives nothing for a Name-only Member, or a person with no account set", async () => {
      const { tripId, praeId, guyId, juneId } = await owed();
      sideExpense(tripId, juneId, guyId, 10_000);
      await startSettlement.execute(ton(), { tripId });
      expect(await revealPayeeAccount(guy(), tripId, juneId)).toBeNull();
      expect(await revealPayeeAccount(guy(), tripId, praeId)).toBeNull();
    });
  });

  describe("§7.2: a transfer to the Money holder as the Pool wallet is paid into the Trip account, never their Personal account", () => {
    const tonId = (tripId: string) => fake.tables("members").find((m) => m.tripId === tripId && m.userId === TON)!.$id as string;

    /** A ฿900 Pool expense with nothing collected: a Shortfall ต้น covered, so everyone else pays the Pool (ต้น holds it). */
    async function owesThePool() {
      at(BEFORE);
      const ids = await trip();
      await recordPoolExpense.execute(ton(), { tripId: ids.tripId, title: "ที่พัก", amount: "900", spentOn: "2027-04-01", categoryId: "other", note: "", chargedTo: "all" });
      await setMyPersonalAccount.execute(ton(), BANK);
      at(SETTLING);
      await startSettlement.execute(ton(), { tripId: ids.tripId });
      return { ...ids, tonId: tonId(ids.tripId) };
    }

    it("refuses every gated read of the holder's Personal account, and the payer still gets the Trip account's QR", async () => {
      const { tripId, tonId, guyId } = await owesThePool();
      const view = (await getSettlementFor(guy(), tripId)) as SettlementView;
      const mine = view.transfers.find((t) => t.from.kind === "member" && t.from.isMe)!;
      expect(mine.to).toMatchObject({ kind: "pool" });
      // The Trip account (createTrip's PromptPay), with the amount: not ต้น's own bank account.
      expect(mine.qr?.masked).toBe("xxx-xxx-5678");

      expect(await revealPayeeAccount(guy(), tripId, tonId)).toBeNull();
      expect(await payeeReceivingMethodOf(guy(), tripId, tonId)).toBeNull();
      expect(await getPayeePromptPayFor(guy(), tripId, tonId)).toBeNull();
      expect(await getPayeeAccountChangedFor(guy(), tripId, tonId)).toBeNull();
      expect(await owesInSettlement(fake.db, tripId, guyId, tonId)).toBe(false);
    });

    it("still gives the holder's Personal account for money owed to them personally (no Pool money in it)", async () => {
      at(BEFORE);
      const { tripId, guyId } = await trip();
      // ต้น paid a Side expense for กาย with his own money: the Pool wallet is empty, so ต้น is owed as himself.
      sideExpense(tripId, tonId(tripId), guyId, 50_000);
      await setMyPersonalAccount.execute(ton(), BANK);
      at(SETTLING);
      await startSettlement.execute(ton(), { tripId });
      expect(await revealPayeeAccount(guy(), tripId, tonId(tripId))).toEqual({ kind: "bank", number: "1234567890", name: "บุญมา สมใจ" });
    });
  });
});
