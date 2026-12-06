import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { getMyDataFor } from "./account-export";
import { createCollection } from "./collections";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getPayFor } from "./payments";
import {
  acceptMoneyHolder,
  cancelReceivingAccountChange,
  changeReceivingAccount,
  getEffectiveReceivingAccount,
  getPoolWalletRow,
  getReceivingAccountFor,
  getReceivingAccountStatusFor,
  getWaitingReceivingAccountFor,
  receivingAccountChangeWaitsFor,
  proposeMoneyHolder,
} from "./pool-wallets";
import { TRIP_ACCOUNT_DELAY_MS } from "./receiving-account-delay";
import { archiveTrip, unarchiveTrip } from "./trip-lifecycle";
import { createTrip } from "./trips";
import { dedupeReads } from "./dedupe-reads";

/**
 * SUC-62 PR B: a replaced receiving account waits 12 hours once anything was paid (receiving-account-delay.ts).
 * During the wait payers keep the old account everywhere; it takes effect on the first read after its time,
 * exactly once; the Money holder or the Trip creator can cancel it; closing the Trip or a new Money holder
 * drops it.
 */

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator, and Money holder unless a test changes it
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const OLD = "0812345678";
const NEW = "0898765432";
const NOW = "2027-01-01T03:00:00.000Z";
const later = (ms: number) => new Date(Date.parse(NOW) + ms).toISOString();
const DUE = later(TRIP_ACCOUNT_DELAY_MS);

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const freshly = () => new Date().toISOString();
const ton = () => as({ userId: TON, name: "ต้น", signedInAt: freshly() });
const prae = () => as({ userId: PRAE, name: "แพร", signedInAt: freshly() });
const guy = () => as({ userId: GUY, name: "กาย", signedInAt: freshly() });
/** A normal session: signed in hours ago, not fresh. */
const stale = (userId: string, name: string) => as({ userId, name, signedInAt: new Date(Date.now() - 5 * 60 * 60_000).toISOString() });

const wallet = () => fake.tables("pool_wallets")[0]!;
const history = (action: string) => fake.tables("change_history").filter((c) => c.action === action);
const at = (iso: string) => vi.setSystemTime(new Date(iso));

async function trip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: OLD,
  });
  const members = fake.tables("members");
  members.push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร" });
  members.push({ $id: "m-guy", tripId, userId: GUY, name: "กาย" });
  return { tripId, tonMemberId: members[0]!.$id as string };
}

/** Something was paid: a Slip waits for the Money holder. */
const someSlip = (tripId: string) => fake.tables("slips").push({ $id: `slip-${fake.tables("slips").length}`, tripId, memberId: "m-guy", status: "waiting" });

/** A Trip account in use as its PromptPay digits (these Trips' accounts are all PromptPay). */
const digitsOf = (wallet: Awaited<ReturnType<typeof getEffectiveReceivingAccount>>) => (wallet?.account?.kind === "promptpay" ? wallet.account.id.value : undefined);
/** The account payers are sent to now, as digits. */
const effective = async (tripId: string) => digitsOf(await getEffectiveReceivingAccount(fake.db, tripId));

beforeEach(() => {
  fake = fakeTablesDb();
  vi.restoreAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  at(NOW);
});
afterEach(() => vi.useRealTimers());

describe("changing the receiving account with nothing paid yet (security 12191)", () => {
  it("takes effect at once, with its promptpay_changed row in the same change", async () => {
    const { tripId } = await trip();
    expect(await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW })).toEqual({ effectiveAt: null });
    expect(await effective(tripId)).toBe(NEW);
    expect(wallet().pendingPromptPayId ?? null).toBeNull();
    expect(history("promptpay_changed")).toHaveLength(1);
    expect(history("promptpay_change_requested")).toHaveLength(0);
    expect(fake.openTransactions()).toBe(0);
  });

  it("becomes a 12-hour wait when a Slip arrives between the write and the check after it", async () => {
    const { tripId } = await trip();
    // A Slip lands just after the change is written: the first commit is the switch.
    const db = new Proxy(fake.db, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver) as (...a: unknown[]) => Promise<unknown>;
        if (prop !== "updateTransaction") return value;
        return async (args: { commit?: boolean }) => {
          const result = await value.call(target, args);
          if (args.commit && fake.tables("slips").length === 0) someSlip(tripId);
          return result;
        };
      },
    });
    const result = await changeReceivingAccount.execute({ ...ton(), db }, { tripId, promptPayId: NEW });
    expect(result).toEqual({ effectiveAt: DUE });
    expect(wallet().promptPayId).toBe(OLD);
    expect(wallet().pendingPromptPayId).toBe(NEW);
    expect(Date.parse(wallet().pendingPromptPayEffectiveAt as string)).toBe(Date.parse(DUE));
    expect(await effective(tripId)).toBe(OLD);
    // The record says what happened: changed, put back, then asked with the wait.
    expect(fake.tables("change_history").map((c) => c.action).slice(-3)).toEqual(["promptpay_changed", "promptpay_changed", "promptpay_change_requested"]);
    expect(fake.openTransactions()).toBe(0);
  });
});

describe("changing it once something was paid: a 12-hour wait", () => {
  it("keeps the old account for payers everywhere: QR, masked number and the holder's own views", async () => {
    const { tripId } = await trip();
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "5,000", dueDate: "2027-03-01" });
    someSlip(tripId);
    expect(await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW })).toEqual({ effectiveAt: DUE });

    at(later(TRIP_ACCOUNT_DELAY_MS - 1));
    expect(await effective(tripId)).toBe(OLD);
    expect(await getPayFor(guy(), tripId, collectionId, "2027-01-01")).toMatchObject({
      payload: promptPayPayload({ kind: "phone", value: OLD }, 500_000),
      holder: { maskedPromptPayId: "xxx-xxx-5678" },
    });
    expect(await getReceivingAccountFor(ton(), tripId)).toMatchObject({ masked: "xxx-xxx-5678", last4: "5678" });
    const mine = await getMyDataFor(ton());
    expect(JSON.stringify(mine)).toContain(OLD);
    expect(JSON.stringify(mine)).not.toContain(NEW);
  });

  it("no reader returns the waiting account before its time", async () => {
    const { tripId } = await trip();
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "5,000", dueDate: "2027-03-01" });
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    const reads = [
      await getEffectiveReceivingAccount(fake.db, tripId),
      await getPayFor(guy(), tripId, collectionId, "2027-01-01"),
      await getReceivingAccountFor(ton(), tripId),
      await getMyDataFor(ton()),
    ];
    for (const read of reads) {
      expect(JSON.stringify(read)).not.toContain(NEW);
      expect(JSON.stringify(read)).not.toContain("xxx-xxx-5432");
    }
  });

  it("writes promptpay_change_requested with masked values and when it takes effect, never a full number", async () => {
    const { tripId, tonMemberId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    const [row] = history("promptpay_change_requested");
    expect(row).toMatchObject({ memberId: tonMemberId, targetId: tripId });
    expect(JSON.parse(row!.fields as string)).toEqual([
      { field: "promptPayId", before: "xxx-xxx-5678", after: "xxx-xxx-5432" },
      { field: "effectiveAt", after: DUE },
    ]);
    expect(history("promptpay_changed")).toHaveLength(0);
    expect(JSON.stringify(fake.tables("change_history"))).not.toContain(NEW);
  });

  it("a second change replaces the first and restarts the 12 hours", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    at(later(6 * 60 * 60_000));
    const second = await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0811111111" });
    expect(second).toEqual({ effectiveAt: later(6 * 60 * 60_000 + TRIP_ACCOUNT_DELAY_MS) });
    at(DUE);
    expect(await effective(tripId)).toBe(OLD);
    at(second.effectiveAt!);
    expect(await effective(tripId)).toBe("0811111111");
    expect(history("promptpay_change_requested")).toHaveLength(2);
  });

  it("refuses the waiting account again as the same one (no restart by mistake)", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    const error = await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW }).catch((e: unknown) => e);
    expect((error as InvalidInputError).issues).toEqual([{ path: "promptPayId", code: "same" }]);
    expect(history("promptpay_change_requested")).toHaveLength(1);
  });

  it("takes effect at its time, exactly once, even with two readers at once", async () => {
    const { tripId, tonMemberId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    at(DUE);
    const [a, b] = await Promise.all([getEffectiveReceivingAccount(fake.db, tripId), getEffectiveReceivingAccount(fake.db, tripId)]);
    expect([digitsOf(a), digitsOf(b)]).toEqual([NEW, NEW]);
    expect(await effective(tripId)).toBe(NEW);
    const changed = history("promptpay_changed");
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ memberId: tonMemberId, targetId: tripId });
    expect(JSON.parse(changed[0]!.fields as string)).toEqual([{ field: "promptPayId", before: "xxx-xxx-5678", after: "xxx-xxx-5432" }]);
    expect(wallet()).toMatchObject({ promptPayId: NEW, pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null });
    expect(fake.openTransactions()).toBe(0);
  });

  it("on a page's deduped reads, the reader that switched it gets the new account, even if a parallel read landed mid-commit (SUC-65)", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    at(DUE);
    const page = dedupeReads(fake.db);
    // Another read on the same page, sent after the commit was asked for but before it landed: it sees the old row.
    const commit = fake.db.updateTransaction.bind(fake.db);
    const spy = vi.spyOn(fake.db, "updateTransaction").mockImplementation(async (args) => {
      if ((args as { commit?: boolean }).commit) await getPoolWalletRow(page, tripId);
      return commit(args);
    });
    try {
      expect(digitsOf(await getEffectiveReceivingAccount(page, tripId))).toBe(NEW);
    } finally {
      spy.mockRestore();
    }
  });

  it("has no early way in: not for the Trip creator, a Member, or by asking again", async () => {
    const { tripId } = await trip();
    wallet().moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    await expect(changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(changeReceivingAccount.execute(guy(), { tripId, promptPayId: NEW })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await effective(tripId)).toBe(OLD);
  });
});

describe("cancelReceivingAccountChange", () => {
  async function waiting() {
    const t = await trip();
    wallet().moneyHolderMemberId = "m-prae";
    someSlip(t.tripId);
    await changeReceivingAccount.execute(prae(), { tripId: t.tripId, promptPayId: NEW });
    return t;
  }

  it("lets the Money holder cancel with a normal session; the old account stays after the time", async () => {
    const { tripId } = await waiting();
    await cancelReceivingAccountChange.execute(stale(PRAE, "แพร"), { tripId });
    expect(wallet().pendingPromptPayId).toBeNull();
    at(DUE);
    expect(await effective(tripId)).toBe(OLD);
    expect(history("promptpay_changed")).toHaveLength(0);
  });

  it("lets the Trip creator cancel too, and names who cancelled in the Change history", async () => {
    const { tripId, tonMemberId } = await waiting();
    await cancelReceivingAccountChange.execute(stale(TON, "ต้น"), { tripId });
    const [row] = history("promptpay_change_cancelled");
    expect(row).toMatchObject({ memberId: tonMemberId, memberName: "ต้น", targetId: tripId });
    expect(JSON.parse(row!.fields as string)).toEqual([{ field: "pendingPromptPayId", before: "xxx-xxx-5432" }]);
  });

  it("refuses other Members, outsiders and nobody signed in, and when nothing waits", async () => {
    const { tripId } = await waiting();
    await expect(cancelReceivingAccountChange.execute(guy(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cancelReceivingAccountChange.execute(as({ userId: "U99999999999999999999999999999999", name: "x" }), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cancelReceivingAccountChange.execute(as(null), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().pendingPromptPayId).toBe(NEW);
    await cancelReceivingAccountChange.execute(prae(), { tripId });
    await expect(cancelReceivingAccountChange.execute(prae(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(history("promptpay_change_cancelled")).toHaveLength(1);
  });

  it("can't cancel one that already took effect", async () => {
    const { tripId } = await waiting();
    at(DUE);
    await expect(cancelReceivingAccountChange.execute(prae(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await effective(tripId)).toBe(NEW);
  });
});

describe("getWaitingReceivingAccountFor: what the banners show (last 4 digits only)", () => {
  it("shows every Member the waiting account's last 4, the old one's, when and who asked; cancel only for the Money holder and the Trip creator", async () => {
    const { tripId } = await trip();
    wallet().moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    const seen = { last4: "5432", oldLast4: "5678", effectiveAt: DUE, requestedAt: NOW, requestedByName: "แพร", holderName: "แพร", creatorName: "ต้น", holderIsCreator: false };
    expect(await getWaitingReceivingAccountFor(guy(), tripId)).toEqual({ ...seen, canCancel: false });
    expect(await getWaitingReceivingAccountFor(prae(), tripId)).toEqual({ ...seen, canCancel: true });
    expect(await getWaitingReceivingAccountFor(ton(), tripId)).toEqual({ ...seen, canCancel: true });
    expect(JSON.stringify(await getWaitingReceivingAccountFor(guy(), tripId))).not.toMatch(/\d{5,}/);
  });

  it("is null for outsiders, when nothing waits, and once it took effect", async () => {
    const { tripId } = await trip();
    expect(await getWaitingReceivingAccountFor(ton(), tripId)).toBeNull();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    expect(await getWaitingReceivingAccountFor(as({ userId: "U99999999999999999999999999999999", name: "x" }), tripId)).toBeNull();
    at(DUE);
    expect(await getWaitingReceivingAccountFor(guy(), tripId)).toBeNull();
    expect(await effective(tripId)).toBe(NEW);
  });

  it("receivingAccountChangeWaitsFor tells the Money holder whether a change would wait now", async () => {
    const { tripId } = await trip();
    expect(await receivingAccountChangeWaitsFor(ton(), tripId)).toBe(false);
    someSlip(tripId);
    expect(await receivingAccountChangeWaitsFor(ton(), tripId)).toBe(true);
    expect(await receivingAccountChangeWaitsFor(guy(), tripId)).toBe(false);
  });
});

describe("a waiting account is dropped", () => {
  it("when the Trip closes before it takes effect", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    fake.tables("trips")[0]!.closedAt = later(60_000);
    at(DUE);
    expect(await effective(tripId)).toBe(OLD);
    expect(history("promptpay_changed")).toHaveLength(0);
  });

  it("when a new Money holder takes over before it takes effect", async () => {
    const { tripId } = await trip();
    someSlip(tripId); // a waiting Slip: the Money holder can still change (moneyHolderLock), the account waits
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0822222222" });
    expect(wallet()).toMatchObject({ pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null });
    at(DUE);
    expect(await effective(tripId)).toBe("0822222222");
  });

  it("when the Trip is archived before it takes effect: bringing it back keeps the old account (SUC-72)", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await archiveTrip.execute(ton(), { tripId });
    expect(wallet()).toMatchObject({ promptPayId: OLD, pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null });
    at(DUE);
    await unarchiveTrip.execute(ton(), { tripId });
    expect(await effective(tripId)).toBe(OLD);
    expect(wallet()).toMatchObject({ pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null });
    expect(history("promptpay_changed")).toHaveLength(0);
    expect(fake.openTransactions()).toBe(0);
  });

  it("but archiving after its time keeps it: it had already taken effect, read or not (SUC-72)", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    at(DUE);
    await archiveTrip.execute(ton(), { tripId });
    await unarchiveTrip.execute(ton(), { tripId });
    expect(await effective(tripId)).toBe(NEW);
    expect(history("promptpay_changed")).toHaveLength(1);
    expect(fake.openTransactions()).toBe(0);
  });

  it("when a Trip archived before SUC-72 still holds one, bringing it back drops it", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    fake.tables("trips")[0]!.archivedAt = later(60_000); // archived by the code before this fix
    at(DUE);
    await unarchiveTrip.execute(ton(), { tripId });
    expect(await effective(tripId)).toBe(OLD);
    expect(wallet()).toMatchObject({ pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null });
    expect(history("promptpay_changed")).toHaveLength(0);
  });

  it("when the Money holder changed some other way, it never takes effect for the new one", async () => {
    const { tripId } = await trip();
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    wallet().moneyHolderMemberId = "m-prae";
    at(DUE);
    expect(await effective(tripId)).toBe(OLD);
  });
});

describe("getReceivingAccountStatusFor: the banner on the Trip's money screens (SUC-62 PR C §4)", () => {
  it("a change with no wait: every Member sees who changed it, the last 4 and when, for 24 hours", async () => {
    const { tripId } = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    expect(await getReceivingAccountStatusFor(guy(), tripId)).toEqual({ waiting: null, recent: { name: "ต้น", last4: "5432", changedAt: NOW } });
    at(later(24 * 60 * 60_000 - 1));
    expect((await getReceivingAccountStatusFor(guy(), tripId)).recent).not.toBeNull();
    at(later(24 * 60 * 60_000));
    expect(await getReceivingAccountStatusFor(guy(), tripId)).toEqual({ waiting: null, recent: null });
  });

  it("while a new account waits, only the wait: never both", async () => {
    const { tripId } = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0822222222" });
    someSlip(tripId);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    const status = await getReceivingAccountStatusFor(guy(), tripId);
    expect(status.waiting).toMatchObject({ last4: "5432", oldLast4: "2222" });
    expect(status.recent).toBeNull();
  });

  it("nothing for someone outside the Trip", async () => {
    const { tripId } = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    expect(await getReceivingAccountStatusFor(as({ userId: "U99999999999999999999999999999999", name: "x" }), tripId)).toEqual({ waiting: null, recent: null });
  });
});
