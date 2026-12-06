import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  advanceVersionOf,
  approveAdvance,
  deleteAdvance,
  recordAdvance,
  recordAdvanceRepayment,
  recordOwnMoneyCost,
  rejectAdvance,
  updateAdvance,
  type AdvanceRow,
} from "./advances";
import { listBalancesFor } from "./balance";
import { getPayeePromptPayFor, setMyPersonalAccount } from "./account-promptpay";
import { createCollection } from "./collections";
import { dedupeReads } from "./dedupe-reads";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { bringBackMember, joinTrip, markMemberLeft } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { getPoolExpenseFor, recordPoolExpense, updatePoolExpense } from "./pool-expenses";
import { acceptMoneyHolder, changeReceivingAccount, proposeMoneyHolder } from "./pool-wallets";
import { getSettlementFor, markTransferReceived, markTransferSent, startSettlement, type SettlementView } from "./settlement";
import { recordSideExpense } from "./side-expenses";
import { archiveTrip } from "./trip-lifecycle";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { PromptPayCipherError } from "../crypto/promptpay-envelope";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const MINT = "U33333333333333333333333333333333"; // pays part, then leaves
const STRANGER = "U22222222222222222222222222222222";

let fake: ReturnType<typeof fakeTablesDb>;
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const mint = () => as({ userId: MINT, name: "มิ้นท์" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));

/** advanceVersionOf the Advance as it is now: what a screen opened just before the action would bind. */
function versionNow(expenseId: string) {
  const row = fake.tables("pool_expenses").find((r) => r.$id === expenseId)!;
  const shares = fake.tables("pool_expense_shares").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[1];
  const repaid = fake.tables("advance_repayments").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[2];
  return advanceVersionOf(row as unknown as AdvanceRow, shares, repaid);
}

/** An Advance for everyone, with the Receipt approval needs (SUC-21). */
async function advanceBy(ctx: MutationContext, tripId: string, title: string, amount: string) {
  const { expenseId } = await recordAdvance.execute(ctx, { tripId, title, amount, spentOn: "2027-01-11", categoryId: "transport", note: "", chargedTo: "all" });
  fake.tables("pool_expenses").find((e) => e.$id === expenseId)!.receiptFileId = `receipt-${expenseId}`;
  return expenseId;
}

/**
 * A Trip with every kind of money record. ต้น, แพร (Money holder), Guy, มิ้นท์; a ฿1,000 Collection.
 * - Paid: ต้น ฿200 (part), Guy ฿1,000, มิ้นท์ ฿500 (part). แพร's ฿1,000 Slip still waits.
 * - ฿1,200 ราเมน from the Pool wallet for all four.
 * - Guy's ฿400 Advance for all four, approved; ฿100 of it paid back early.
 * - Guy's ฿999 Advance waits; ต้น's ฿777 Advance was rejected.
 * - แพร's ฿200 Side expense for ต้น and herself.
 * - มิ้นท์ leaves (a Left member).
 */
async function everyRecordTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  for (const ctx of [prae(), guy(), mint()]) await joinTrip.execute(ctx, { token });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "1,000", dueDate: "2027-01-05" });
  at("2027-01-02T03:00:00Z");
  const pay = (name: string, amount: string) =>
    recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf(name), amount, receivedDate: "2027-01-02", method: "transfer" });
  await pay("ต้น", "200");
  await pay("Guy", "1,000");
  await pay("มิ้นท์", "500");
  fake.tables("payments").push({
    $id: "waiting1",
    $createdAt: "2027-01-02T04:00:00.000Z",
    tripId,
    collectionId,
    memberId: memberIdOf("แพร"),
    amountSatang: 100_000,
    status: "waiting",
    via: "slip",
  });

  at("2027-01-11T03:00:00Z");
  await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,200", spentOn: "2027-01-11", categoryId: "food", note: "", chargedTo: "all" });
  const taxi = await advanceBy(guy(), tripId, "ค่าแท็กซี่", "400");
  await approveAdvance.execute(prae(), { tripId, expenseId: taxi, version: versionNow(taxi) });
  await recordAdvanceRepayment.execute(prae(), { tripId, expenseId: taxi, amount: "100", paidOn: "2027-01-11", method: "transfer", version: versionNow(taxi) });
  await advanceBy(guy(), tripId, "รอ", "999");
  const rejected = await advanceBy(ton(), tripId, "ไม่ผ่าน", "777");
  await rejectAdvance.execute(prae(), { tripId, expenseId: rejected, reason: "ซ้ำ", version: versionNow(rejected) });
  await recordSideExpense.execute(prae(), {
    tripId,
    title: "กาแฟ",
    amount: "200",
    spentOn: "2027-01-11",
    categoryId: "food",
    note: "",
    chargedTo: "some",
    member: [memberIdOf("ต้น"), memberIdOf("แพร")],
  });
  await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
  return { tripId };
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

/** A Member side of a transfer, as `viewer` sees it. */
const member = (name: string, viewer: string) => ({ kind: "member", memberId: memberIdOf(name), displayName: name, isMe: name === viewer });

/**
 * The database, but in the first `misses` passes of reads the Pool expense shares lose a row: a write
 * landing between the reads. A pass ends with its one read of settlement_transfers.
 */
function racing(misses: number): MutationContext["db"] {
  let passes = 0;
  return new Proxy(fake.db, {
    get(target, prop, receiver) {
      if (prop !== "listRows") return Reflect.get(target, prop, receiver);
      return async (args: { tableId: string }) => {
        if (args.tableId === "settlement_transfers") passes += 1;
        const lose = args.tableId === "pool_expense_shares" && passes < misses;
        const result = await (target.listRows as (a: unknown) => Promise<{ rows: unknown[] }>)(args);
        return lose ? { ...result, rows: result.rows.slice(1) } : result;
      };
    },
  });
}

/** The day after the Trip ends (12 Jan): the Settling phase. */
const settling = () => at("2027-01-13T03:00:00Z");
const rowsOf = (table: string, tripId: string) => fake.tables(table).filter((r) => r.tripId === tripId);
const actions = (tripId: string) => rowsOf("change_history", tripId).map((r) => r.action as string);
const viewOf = async (ctx: MutationContext, tripId: string) => (await getSettlementFor(ctx, tripId)) as SettlementView;
const todoOf = (view: SettlementView) => view.transfers.filter((t) => t.status === "todo");

describe("getSettlementFor", () => {
  // Worked by hand from everyRecordTrip (satang):
  // ต้น   20,000 in − (30,000 + 10,000 + 10,000) shares                           = −30,000
  // แพร   10,000 for others − (30,000 + 10,000) shares                            = −30,000
  // Guy   100,000 in + 40,000 Advance − 10,000 paid back − (30,000 + 10,000)       =  90,000
  // มิ้นท์ 50,000 in − (30,000 + 10,000)                                           =  10,000
  // Pool wallet: 170,000 in − (120,000 ราเมน + 10,000 paid back) out              =  40,000
  // แพร holds the ฿400, so her position is −30,000 − 40,000 = −70,000. The greedy: แพร pays Guy
  // ฿700, ต้น pays Guy ฿200, ต้น pays มิ้นท์ ฿100. แพร's own −฿300 is netted in, so she shows as herself.
  it("before it starts: the transfers that clear every Balance, for a Trip with every kind of record", async () => {
    const { tripId } = await everyRecordTrip();
    const view = await viewOf(guy(), tripId);
    expect(view).toEqual({
      tripName: expect.any(String),
      started: false,
      startedAt: null,
      settled: false,
      settledAt: null,
      recalculatedOn: null,
      version: expect.stringMatching(/^[0-9a-f]{16}$/),
      canStart: false,
      starterNames: ["ต้น", "แพร"],
      transfers: [
        { transferId: expect.stringMatching(/^[0-9a-f]{24}$/), from: member("แพร", "Guy"), to: member("Guy", "Guy"), satang: 70_000, status: "todo", receiverHasPromptPay: false },
        { transferId: expect.any(String), from: member("ต้น", "Guy"), to: member("Guy", "Guy"), satang: 20_000, status: "todo", receiverHasPromptPay: false },
        { transferId: expect.any(String), from: member("ต้น", "Guy"), to: member("มิ้นท์", "Guy"), satang: 10_000, status: "todo", receiverHasPromptPay: false },
      ],
    });
    expect(new Set(view.transfers.map((t) => t.transferId)).size).toBe(3);

    // Paid, the transfers bring every Balance to zero, the Money holder's after paying out the Pool wallet.
    const summary = (await listBalancesFor(guy(), tripId))!;
    const left = new Map([...summary.balances].map(([memberId, b]) => [memberId, b.balanceSatang ?? 0]));
    left.set(memberIdOf("แพร"), left.get(memberIdOf("แพร"))! - (summary.poolSatang - summary.shortfallSatang));
    for (const { from, to, satang } of view.transfers) {
      if (from.kind !== "member" || to.kind !== "member") throw new Error("no Pool side here");
      left.set(from.memberId, left.get(from.memberId)! + satang);
      left.set(to.memberId, left.get(to.memberId)! - satang);
    }
    expect([...left.values()]).toEqual([0, 0, 0, 0]);
  });

  it("leaves an Advance still waiting for approval out, until it is approved", async () => {
    const { tripId } = await everyRecordTrip();
    const before = await viewOf(ton(), tripId);
    const waiting = fake.tables("pool_expenses").find((e) => e.title === "รอ")!.$id;
    expect(before.transfers.reduce((sum, t) => sum + t.satang, 0)).toBe(100_000);

    await approveAdvance.execute(prae(), { tripId, expenseId: waiting, version: versionNow(waiting) });
    const after = await viewOf(ton(), tripId);
    expect(after.transfers).not.toEqual(before.transfers);
    expect(after.version).not.toBe(before.version);
  });

  it("is for the Trip's Members only, a Left member included; null for anyone else", async () => {
    const { tripId } = await everyRecordTrip();
    expect(await getSettlementFor(mint(), tripId)).not.toBeNull();
    expect(await getSettlementFor(stranger(), tripId)).toBeNull();
    expect(await getSettlementFor(as(null), tripId)).toBeNull();
    expect(await getSettlementFor(guy(), "not a row id!")).toBeNull();
  });

  it("says who may start it: the Trip creator and the Money holder, in the Settling phase only", async () => {
    const { tripId } = await everyRecordTrip();
    expect((await viewOf(ton(), tripId)).canStart).toBe(false);
    settling();
    expect((await viewOf(ton(), tripId)).canStart).toBe(true);
    expect((await viewOf(prae(), tripId)).canStart).toBe(true);
    expect((await viewOf(guy(), tripId)).canStart).toBe(false);
    await startSettlement.execute(ton(), { tripId });
    expect((await viewOf(ton(), tripId)).canStart).toBe(false);
  });

  it("reads again once when the records changed between its reads, and logs only the Trip ID", async () => {
    const { tripId } = await everyRecordTrip();
    const steady = await getSettlementFor(guy(), tripId);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await getSettlementFor({ actor: guy().actor, db: racing(1) }, tripId)).toEqual(steady);
    expect(errors.mock.calls).toEqual([[`Settlement reads disagreed: trip=${tripId}`]]);
    errors.mockRestore();
  });

  it("reads again for real on a page's database that reads once per request (SUC-65)", async () => {
    const { tripId } = await everyRecordTrip();
    const steady = await getSettlementFor(guy(), tripId);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await getSettlementFor({ actor: guy().actor, db: dedupeReads(racing(1)) }, tripId)).toEqual(steady);
    errors.mockRestore();
  });

  it("asks to try again when the second read disagrees too, logging no amount", async () => {
    const { tripId } = await everyRecordTrip();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await getSettlementFor({ actor: guy().actor, db: racing(2) }, tripId)).toEqual({ tryAgain: true });
    expect(errors.mock.calls).toEqual([[`Settlement reads disagreed: trip=${tripId}`], [`Settlement reads disagreed: trip=${tripId}`]]);
    errors.mockRestore();
  });
});

/**
 * ต้น (Trip creator and Money holder), Guy and มิ้นท์, ฿300 Pool expense each, so only the Pool wallet
 * moves money. "left": each paid ฿500, so ฿600 is left; "short": each paid ฿100, so ฿600 is short.
 */
async function poolOnlyTrip(kind: "left" | "short", promptPayId = "0812345678") {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId,
  });
  const token = fake.tables("invites")[0]!.token as string;
  for (const ctx of [guy(), mint()]) await joinTrip.execute(ctx, { token });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "500", dueDate: "2027-01-05" });
  at("2027-01-02T03:00:00Z");
  for (const name of ["ต้น", "Guy", "มิ้นท์"]) {
    await recordPayment.execute(ton(), { tripId, collectionId, memberId: memberIdOf(name), amount: kind === "left" ? "500" : "100", receivedDate: "2027-01-02", method: "cash" });
  }
  await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2027-01-02", categoryId: "other", note: "", chargedTo: "all" });
  return { tripId };
}

describe("the Pool wallet as a side of a transfer", () => {
  it("pays out what is left when the Money holder's own money is not netted in", async () => {
    // Everyone +฿200; the Pool wallet holds ฿600, ฿200 of it ต้น's own: the Pool pays Guy and มิ้นท์ ฿200 each.
    const { tripId } = await poolOnlyTrip("left");
    const view = await viewOf(guy(), tripId);
    const pool = { kind: "pool", holderName: "ต้น", holderIsMe: false };
    // Equal amounts: their order follows the (random) memberIds.
    expect(view.transfers.map(({ from, to, satang }) => ({ from, to, satang }))).toEqual(
      expect.arrayContaining([
        { from: pool, to: member("Guy", "Guy"), satang: 20_000 },
        { from: pool, to: member("มิ้นท์", "Guy"), satang: 20_000 },
      ]),
    );
    expect(view.transfers).toHaveLength(2);
    expect((await viewOf(ton(), tripId)).transfers[0]!.from).toEqual({ ...pool, holderIsMe: true });
  });

  it("is paid back a Shortfall, into the Pool wallet's receiving account, with a QR for the exact amount", async () => {
    // Everyone −฿200; ต้น covered the ฿600 Shortfall, ฿200 of it his own share: Guy and มิ้นท์ pay the Pool ฿200 each.
    const { tripId } = await poolOnlyTrip("short");
    settling();
    await startSettlement.execute(ton(), { tripId });
    const view = await viewOf(guy(), tripId);
    const pool = { kind: "pool", holderName: "ต้น", holderIsMe: false };
    // Equal amounts: their order follows the (random) memberIds.
    expect(todoOf(view)).toHaveLength(2);
    expect(todoOf(view)).toEqual(
      expect.arrayContaining([
        {
          transferId: expect.any(String),
          from: member("Guy", "Guy"),
          to: pool,
          satang: 20_000,
          status: "todo",
          receiverHasPromptPay: true,
          qr: { masked: "xxx-xxx-5678", last4: "5678", payload: promptPayPayload({ kind: "phone", value: "0812345678" }, 20_000) },
        },
        { transferId: expect.any(String), from: member("มิ้นท์", "Guy"), to: pool, satang: 20_000, status: "todo", receiverHasPromptPay: true },
      ]),
    );
  });

  // Security's LOW 2 on #284: the mask of a national ID ends "70-8", so its last 4 digits can't be cut
  // from the masked form. A fake number with a valid check digit.
  it("a Trip account that is a national ID number: the QR carries its last 4 digits as digits", async () => {
    const { tripId } = await poolOnlyTrip("short", "1101700230708");
    settling();
    await startSettlement.execute(ton(), { tripId });
    const mine = todoOf(await viewOf(guy(), tripId)).find((t) => t.qr);
    expect(mine?.qr).toEqual({ masked: "x-xxxx-xxxx0-70-8", last4: "0708", payload: promptPayPayload({ kind: "national-id", value: "1101700230708" }, 20_000) });
  });

  it("gives no QR into the Pool wallet once the Trip is archived: paying follows acceptsChanges (SUC-57 L1)", async () => {
    const { tripId } = await poolOnlyTrip("short");
    settling();
    await startSettlement.execute(ton(), { tripId });
    await archiveTrip.execute(ton(), { tripId });
    const view = await viewOf(guy(), tripId);
    expect(todoOf(view)).toHaveLength(2);
    expect(view.transfers.filter((t) => t.qr)).toEqual([]);
  });
});

describe("startSettlement", () => {
  it("is refused before the Settling phase, to a plain Member, a Left member or anyone else, and on an archived Trip", async () => {
    const { tripId } = await everyRecordTrip();
    await expect(startSettlement.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    settling();
    for (const ctx of [guy(), mint(), stranger(), as(null)]) {
      await expect(startSettlement.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await archiveTrip.execute(ton(), { tripId });
    await expect(startSettlement.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf("settlements", tripId)).toEqual([]);
  });

  it("starts once, by the Trip creator or the Money holder, with a Change history row; starting again does nothing", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    expect(await startSettlement.execute(prae(), { tripId })).toEqual({ alreadyStarted: false });
    expect(await startSettlement.execute(ton(), { tripId })).toEqual({ alreadyStarted: true });
    expect(rowsOf("settlements", tripId)).toEqual([
      expect.objectContaining({ $id: tripId, startedAt: "2027-01-13T03:00:00.000Z", startedByMemberId: memberIdOf("แพร"), settledAt: null }),
    ]);
    expect(actions(tripId).filter((a) => a.startsWith("settlement_"))).toEqual(["settlement_started"]);
    expect(await viewOf(guy(), tripId)).toEqual(expect.objectContaining({ started: true, startedAt: "2027-01-13T03:00:00.000Z", settled: false }));
  });

  it("two starts at once leave one Settlement", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    const results = await Promise.all([startSettlement.execute(ton(), { tripId }), startSettlement.execute(prae(), { tripId })]);
    expect(results.map((r) => r.alreadyStarted).toSorted()).toEqual([false, true]);
    expect(rowsOf("settlements", tripId)).toHaveLength(1);
    expect(actions(tripId).filter((a) => a === "settlement_started")).toHaveLength(1);
  });

  it("checks again, just before writing, that the actor still runs the Trip's money", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    // แพร is the Money holder when authorize reads it, and Guy is by the time run reads it.
    let walletReads = 0;
    const db = new Proxy(fake.db, {
      get(target, prop, receiver) {
        if (prop !== "listRows") return Reflect.get(target, prop, receiver);
        return async (args: { tableId: string }) => {
          const result = await (target.listRows as (a: unknown) => Promise<unknown>)(args);
          if (args.tableId === "pool_wallets" && ++walletReads === 1) fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("Guy");
          return result;
        };
      },
    });
    await expect(startSettlement.execute({ actor: prae().actor, db }, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf("settlements", tripId)).toEqual([]);
  });

  it("is settled at once when nobody owes anything", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    settling();
    await startSettlement.execute(ton(), { tripId });
    expect(rowsOf("settlements", tripId)[0]).toEqual(expect.objectContaining({ settledAt: "2027-01-13T03:00:00.000Z" }));
    expect(actions(tripId).filter((a) => a.startsWith("settlement_"))).toEqual(["settlement_started", "settlement_settled"]);
    expect(await viewOf(ton(), tripId)).toEqual(expect.objectContaining({ started: true, settled: true, transfers: [] }));
  });

  it("asks to try again when its reads disagree twice, and writes nothing", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = await startSettlement.execute({ actor: ton().actor, db: racing(2) }, { tripId }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidInputError);
    expect((error as InvalidInputError).issues).toEqual([{ path: "settlement", code: "try_again" }]);
    expect(rowsOf("settlements", tripId)).toEqual([]);
    errors.mockRestore();
  });
});

describe("the receiver's PromptPay in the Settlement (through SUC-38's getPayeePromptPayFor)", () => {
  const GUY_PHONE = "0812345678";
  const GUY_ID = { kind: "phone", value: GUY_PHONE } as const;
  const qrs = (view: SettlementView) => view.transfers.filter((t) => t.qr);
  /** everyRecordTrip, Settling; Guy has set his own PromptPay, มิ้นท์ hasn't. */
  async function settlingTrip() {
    const { tripId } = await everyRecordTrip();
    settling();
    await setMyPersonalAccount.execute(signedInJustNow(guy()), { promptPayId: GUY_PHONE });
    return { tripId };
  }

  it("goes only to the payer of a transfer, only once started, and only for a receiver who has one", async () => {
    const { tripId } = await settlingTrip();
    expect(qrs(await viewOf(ton(), tripId))).toEqual([]);

    await startSettlement.execute(ton(), { tripId });
    const tons = await viewOf(ton(), tripId);
    expect(tons.transfers.map((t) => ({ to: (t.to as { displayName: string }).displayName, hasIt: t.receiverHasPromptPay, qr: t.qr }))).toEqual([
      // Not ต้น's to pay: whether Guy has one is not his to know.
      { to: "Guy", hasIt: false, qr: undefined },
      // ต้น's own transfer to Guy: the QR carries its amount, so the bank app fills it in.
      { to: "Guy", hasIt: true, qr: { masked: "xxx-xxx-5678", last4: "5678", payload: promptPayPayload(GUY_ID, 20_000) } },
      { to: "มิ้นท์", hasIt: false, qr: undefined },
    ]);
    expect(qrs(await viewOf(prae(), tripId))).toEqual([expect.objectContaining({ satang: 70_000, qr: { masked: "xxx-xxx-5678", last4: "5678", payload: promptPayPayload(GUY_ID, 70_000) } })]);
    // The receiver, and anyone else, never gets it.
    for (const ctx of [guy(), mint()]) expect(qrs(await viewOf(ctx, tripId))).toEqual([]);
  });

  it("is never given outside the Settling phase", async () => {
    const { tripId } = await settlingTrip();
    await startSettlement.execute(ton(), { tripId });
    expect(qrs((await getSettlementFor(ton(), tripId, { today: "2027-01-12" })) as SettlementView)).toEqual([]);
  });

  it("stops once the transfer is received: SUC-38's gate counts the received transfers too", async () => {
    const { tripId } = await settlingTrip();
    await startSettlement.execute(ton(), { tripId });
    const view = await viewOf(ton(), tripId);
    expect(await getPayeePromptPayFor(ton(), tripId, memberIdOf("Guy"))).not.toBeNull();
    const toGuy = view.transfers.find((t) => t.qr)!;
    await markTransferReceived.execute(guy(), { tripId, transferId: toGuy.transferId, version: view.version });
    expect(await getPayeePromptPayFor(ton(), tripId, memberIdOf("Guy"))).toBeNull();
    expect(qrs(await viewOf(ton(), tripId))).toEqual([]);
  });

  it("with PROMPTPAY_STRICT on (SUC-60), a PromptPay still stored plain is refused: the Settlement doesn't load, no QR, no number", async () => {
    // Saved before the conversion: no key here, so every number in this Trip is stored plain.
    const { tripId } = await settlingTrip();
    await startSettlement.execute(ton(), { tripId });
    vi.stubEnv("PROMPTPAY_STRICT", "on");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const error = await getSettlementFor(ton(), tripId).catch((e: unknown) => e);
      // The same refusal as a value that won't open: the screen shows S20 ((app)/error.tsx), not a QR.
      expect(error).toBeInstanceOf(PromptPayCipherError);
      expect((error as Error).message).not.toMatch(/\d{4}/);
      await expect(getPayeePromptPayFor(ton(), tripId, memberIdOf("Guy"))).rejects.toBeInstanceOf(PromptPayCipherError);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/0812345678|0898765432|5678|5432/);
    } finally {
      vi.unstubAllEnvs();
      warn.mockRestore();
    }
    // Off again: read as before.
    expect(qrs(await viewOf(ton(), tripId))).toHaveLength(1);
  });

  it("SUC-38's gate gives nothing while the reads disagree, logging only the Trip ID", async () => {
    const { tripId } = await settlingTrip();
    await startSettlement.execute(ton(), { tripId });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await getPayeePromptPayFor({ actor: ton().actor, db: racing(Infinity) }, tripId, memberIdOf("Guy"))).toBeNull();
    expect(new Set(errors.mock.calls.flat())).toEqual(new Set([`Settlement reads disagreed: trip=${tripId}`]));
    errors.mockRestore();
  });
});

/** everyRecordTrip, Settling, started: แพร → Guy ฿700, ต้น → Guy ฿200, ต้น → มิ้นท์ ฿100. */
async function started() {
  const { tripId } = await everyRecordTrip();
  settling();
  await startSettlement.execute(ton(), { tripId });
  const view = await viewOf(ton(), tripId);
  const idOf = (from: string, to: string) =>
    view.transfers.find((t) => (t.from as { displayName: string }).displayName === from && (t.to as { displayName: string }).displayName === to)!.transferId;
  return { tripId, version: view.version, idOf };
}

describe("recalculatedOn: the Bangkok day of the latest money-record change after the Settlement started", () => {
  /** The ฿1,200 ราเมน, edited to ฿1,500 for all four. */
  const editRamen = async (tripId: string) => {
    const expenseId = fake.tables("pool_expenses").find((e) => e.title === "ราเมน")!.$id;
    const { version } = (await getPoolExpenseFor(prae(), tripId, expenseId))!;
    return updatePoolExpense.execute(prae(), { tripId, expenseId, version, title: "ราเมน", amount: "1,500", spentOn: "2027-01-11", categoryId: "food", note: "", chargedTo: "all" });
  };

  it("is null before it starts, and with no money record changed since", async () => {
    const { tripId } = await everyRecordTrip();
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
    // Every record in the Trip was made before the start.
    settling();
    await startSettlement.execute(ton(), { tripId });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
  });

  it("is null for an edit made before the start", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    await editRamen(tripId);
    at("2027-01-13T04:00:00Z");
    await startSettlement.execute(ton(), { tripId });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
  });

  it("is the Bangkok day of a Pool expense edited after the start", async () => {
    const { tripId } = await started();
    // 18:30 UTC on the 14th is 01:30 on the 15th in Bangkok.
    at("2027-01-14T18:30:00Z");
    await editRamen(tripId);
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-15");
  });

  it("takes the latest money-record change", async () => {
    const { tripId } = await started();
    at("2027-01-14T03:00:00Z");
    await editRamen(tripId);
    at("2027-01-16T03:00:00Z");
    await recordSideExpense.execute(guy(), { tripId, title: "กาแฟ", amount: "100", spentOn: "2027-01-12", categoryId: "food", note: "", chargedTo: "some", member: [memberIdOf("ต้น")] });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-16");
  });

  it("ignores an Advance recorded or rejected after the start: a waiting or rejected one moves no Balance", async () => {
    const { tripId } = await started();
    at("2027-01-14T03:00:00Z");
    const expenseId = await advanceBy(guy(), tripId, "ค่าเรือ", "300");
    expect(actions(tripId)).toContain("advance_recorded");
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ซ้ำ", version: versionNow(expenseId) });
    expect(actions(tripId).filter((a) => a === "advance_rejected")).toHaveLength(2);
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
  });

  it("counts an Advance approved after the start", async () => {
    const { tripId } = await started();
    at("2027-01-14T03:00:00Z");
    const expenseId = await advanceBy(guy(), tripId, "ค่าเรือ", "300");
    at("2027-01-15T03:00:00Z");
    await approveAdvance.execute(prae(), { tripId, expenseId, version: versionNow(expenseId) });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-15");
  });

  // SUC-84, ADR 0009 test 25: an own-money cost moves a Balance at once, so each of its three actions counts.
  it("counts an own-money cost recorded, edited and deleted after the start", async () => {
    const { tripId } = await started();
    const cost = { tripId, title: "มัดจำ", amount: "400", spentOn: "2027-01-11", categoryId: "stay", note: "", chargedTo: "all" };
    at("2027-01-14T03:00:00Z");
    const { expenseId } = await recordOwnMoneyCost.execute(prae(), cost);
    expect(actions(tripId)).toContain("own_money_cost_added");
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-14");
    at("2027-01-15T03:00:00Z");
    await updateAdvance.execute(prae(), { ...cost, amount: "450", expenseId, version: versionNow(expenseId) });
    expect(actions(tripId)).toContain("own_money_cost_edited");
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-15");
    at("2027-01-16T03:00:00Z");
    await deleteAdvance.execute(prae(), { tripId, expenseId, version: versionNow(expenseId) });
    expect(actions(tripId)).toContain("own_money_cost_deleted");
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-16");
  });

  // SUC-84, ADR 0009 test 25: `pool_take_back` is in the same list. takeBackFromPool refuses once the
  // Settlement has started, so only a take-back saved in the same instant as the start lands here.
  it("counts a take-back that raced the start: it moves the payer's Balance and the Pool wallet", async () => {
    const { tripId } = await started();
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
    fake.tables("change_history").push({
      $id: "take-back-race",
      $createdAt: "2027-01-15T03:00:00.000Z",
      tripId,
      memberId: memberIdOf("แพร"),
      action: "pool_take_back",
      targetId: "take-back-race",
      fields: "[]",
      reason: null,
    });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-15");
  });

  it("counts a payment voided after the start: one that raced it moves a Balance (SUC-56 M5)", async () => {
    const { tripId } = await started();
    // voidPayment refuses once the Settlement has started, so only a void that raced the start lands here.
    fake.tables("change_history").push({
      $id: "void-race",
      $createdAt: "2027-01-15T03:00:00.000Z",
      tripId,
      memberId: memberIdOf("แพร"),
      action: "payment_voided",
      targetId: "p-race",
      fields: "[]",
      reason: null,
    });
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBe("2027-01-15");
  });

  it("ignores what moves no Balance: Settlement marks, PromptPay changes, Left members", async () => {
    const { tripId, version, idOf } = await started();
    at("2027-01-14T03:00:00Z");
    await markTransferReceived.execute(guy(), { tripId, transferId: idOf("แพร", "Guy"), version });
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    // Changing it needs a fresh LINE sign-in (SUC-48): signed in just now.
    await changeReceivingAccount.execute(as({ userId: PRAE, name: "แพร", signedInAt: new Date().toISOString() }), { tripId, promptPayId: "0811111111" });
    // SUC-62: money was paid, so the new account waits 12 hours (a request, not yet a change).
    expect(actions(tripId)).toEqual(expect.arrayContaining(["settlement_transfer_received", "member_brought_back", "promptpay_change_requested"]));
    expect((await viewOf(guy(), tripId)).recalculatedOn).toBeNull();
  });
});

describe("markTransferSent: the payer's heads-up", () => {
  it("only the payer may send it, and it shows to everyone as sent, with when; it closes nothing", async () => {
    const { tripId, version, idOf } = await started();
    const transferId = idOf("แพร", "Guy");
    for (const ctx of [guy(), ton(), mint(), stranger(), as(null)]) {
      await expect(markTransferSent.execute(ctx, { tripId, transferId, version })).rejects.toBeInstanceOf(ForbiddenError);
    }
    at("2027-01-13T04:00:00Z");
    await markTransferSent.execute(prae(), { tripId, transferId, version });
    for (const ctx of [guy(), ton()]) {
      expect((await viewOf(ctx, tripId)).transfers.find((t) => t.transferId === transferId)).toEqual(
        expect.objectContaining({ status: "sent", sentAt: "2027-01-13T04:00:00.000Z" }),
      );
    }
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);
    // The receiver still confirms it, with the same version: a heads-up changes no transfer.
    const after = await viewOf(guy(), tripId);
    expect(after.version).toBe(version);
    await markTransferReceived.execute(guy(), { tripId, transferId, version });
    expect((await viewOf(guy(), tripId)).transfers[0]).toEqual(expect.objectContaining({ status: "received", sentAt: "2027-01-13T04:00:00.000Z" }));
  });

  it("both marks check again in run: a Trip archived after authorize read it is `closed`, and nothing is stored", async () => {
    const { tripId, version, idOf } = await started();
    for (const [mutation, ctx, transferId] of [
      [markTransferSent, ton(), idOf("ต้น", "Guy")],
      [markTransferReceived, guy(), idOf("ต้น", "Guy")],
    ] as const) {
      // authorize reads the Settlement once; by the time run reads the Trip, it is archived.
      let reads = 0;
      const db = new Proxy(fake.db, {
        get(target, prop, receiver) {
          if (prop !== "listRows") return Reflect.get(target, prop, receiver);
          return async (args: { tableId: string }) => {
            const result = await (target.listRows as (a: unknown) => Promise<unknown>)(args);
            if (args.tableId === "settlement_transfers" && ++reads === 1) fake.tables("trips").find((t) => t.$id === tripId)!.archivedAt = new Date().toISOString();
            return result;
          };
        },
      });
      const refused = await mutation.execute({ actor: ctx.actor, db }, { tripId, transferId, version }).catch((e: unknown) => e);
      expect((refused as InvalidInputError).issues).toEqual([{ path: "trip", code: "closed" }]);
      fake.tables("trips").find((t) => t.$id === tripId)!.archivedAt = null;
    }
    expect(rowsOf("settlement_sent", tripId)).toEqual([]);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);
  });

  it("is refused to a payer who is a Left member", async () => {
    // Guy records a ฿300 coffee he paid for มิ้นท์ alone: now มิ้นท์ (Left) owes Guy.
    const { tripId } = await started();
    await recordSideExpense.execute(guy(), { tripId, title: "กาแฟ", amount: "300", spentOn: "2027-01-12", categoryId: "food", note: "", chargedTo: "some", member: [memberIdOf("มิ้นท์")] });
    const view = await viewOf(mint(), tripId);
    const mine = view.transfers.find((t) => t.from.kind === "member" && t.from.isMe)!;
    expect(mine).toBeDefined();
    await expect(markTransferSent.execute(mint(), { tripId, transferId: mine.transferId, version: view.version })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf("settlement_sent", tripId)).toEqual([]);
  });

  it("a double tap stores one heads-up and keeps its first time", async () => {
    const { tripId, version, idOf } = await started();
    const input = { tripId, transferId: idOf("ต้น", "Guy"), version };
    at("2027-01-13T04:00:00Z");
    await markTransferSent.execute(ton(), input);
    at("2027-01-13T04:05:00Z");
    await markTransferSent.execute(ton(), input);
    expect(rowsOf("settlement_sent", tripId)).toEqual([expect.objectContaining({ sentAt: "2027-01-13T04:00:00.000Z" })]);
  });

  it("no longer counts once a record changes the transfer's amount", async () => {
    const { tripId, version, idOf } = await started();
    await markTransferSent.execute(ton(), { tripId, transferId: idOf("ต้น", "Guy"), version });
    await recordSideExpense.execute(guy(), { tripId, title: "กาแฟ", amount: "100", spentOn: "2027-01-12", categoryId: "food", note: "", chargedTo: "some", member: [memberIdOf("ต้น")] });
    const now = (await viewOf(guy(), tripId)).transfers.find((t) => t.transferId === idOf("ต้น", "Guy"))!;
    expect(now).toEqual(expect.objectContaining({ satang: 30_000, status: "todo" }));
    expect(now.sentAt).toBeUndefined();
    // Sent again for the new amount: it counts again, with the new time, still one row.
    at("2027-01-13T05:00:00Z");
    await markTransferSent.execute(ton(), { tripId, transferId: idOf("ต้น", "Guy"), version: (await viewOf(ton(), tripId)).version });
    expect((await viewOf(guy(), tripId)).transfers.find((t) => t.transferId === idOf("ต้น", "Guy"))).toEqual(
      expect.objectContaining({ satang: 30_000, status: "sent", sentAt: "2027-01-13T05:00:00.000Z" }),
    );
    expect(rowsOf("settlement_sent", tripId)).toHaveLength(1);
  });

  it("comes back `changed` on an old version, and `closed` on an archived Trip", async () => {
    const { tripId, version, idOf } = await started();
    await markTransferReceived.execute(guy(), { tripId, transferId: idOf("แพร", "Guy"), version });
    const stale = await markTransferSent.execute(ton(), { tripId, transferId: idOf("ต้น", "Guy"), version }).catch((e: unknown) => e);
    expect((stale as InvalidInputError).issues).toEqual([{ path: "version", code: "changed" }]);
    await archiveTrip.execute(ton(), { tripId });
    const closedTrip = await markTransferSent
      .execute(ton(), { tripId, transferId: idOf("ต้น", "Guy"), version: (await viewOf(ton(), tripId)).version })
      .catch((e: unknown) => e);
    expect((closedTrip as InvalidInputError).issues).toEqual([{ path: "trip", code: "closed" }]);
    expect(rowsOf("settlement_sent", tripId)).toEqual([]);
  });
});

describe("markTransferReceived", () => {
  it("only the receiver may mark it, never the payer or anyone else", async () => {
    const { tripId, version, idOf } = await started();
    const transferId = idOf("แพร", "Guy");
    for (const ctx of [prae(), ton(), mint(), stranger(), as(null)]) {
      await expect(markTransferReceived.execute(ctx, { tripId, transferId, version })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);
  });

  it("a receiver who is a Left member may mark it: it only lowers what they are owed", async () => {
    const { tripId, version, idOf } = await started();
    const transferId = idOf("ต้น", "มิ้นท์");
    // Their screen shows it as theirs to receive (the sheet's role comes from isMe).
    expect((await viewOf(mint(), tripId)).transfers.find((t) => t.transferId === transferId)!.to).toEqual(member("มิ้นท์", "มิ้นท์"));
    await markTransferReceived.execute(mint(), { tripId, transferId, version });
    expect(rowsOf("settlement_transfers", tripId)).toEqual([
      expect.objectContaining({ fromMemberId: memberIdOf("ต้น"), toMemberId: memberIdOf("มิ้นท์"), amountSatang: 10_000, receivedByMemberId: memberIdOf("มิ้นท์") }),
    ]);
  });

  it("a Left member may not mark a transfer they don't receive", async () => {
    const { tripId, version, idOf } = await started();
    await expect(markTransferReceived.execute(mint(), { tripId, transferId: idOf("ต้น", "Guy"), version })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);
  });

  it("settles with a Left member's transfer received by them", async () => {
    const { tripId, idOf } = await started();
    const receive = async (ctx: MutationContext, from: string, to: string) =>
      markTransferReceived.execute(ctx, { tripId, transferId: idOf(from, to), version: (await viewOf(ctx, tripId)).version });
    await receive(guy(), "แพร", "Guy");
    await receive(guy(), "ต้น", "Guy");
    expect((await receive(mint(), "ต้น", "มิ้นท์")).settled).toBe(true);
  });

  it("is refused before the Settlement starts", async () => {
    const { tripId } = await everyRecordTrip();
    settling();
    const view = await viewOf(guy(), tripId);
    await expect(markTransferReceived.execute(guy(), { tripId, transferId: view.transfers[0]!.transferId, version: view.version })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("stores the received transfer and a Change history row; the rest stays as it was", async () => {
    const { tripId, version, idOf } = await started();
    at("2027-01-13T05:00:00Z");
    const { transferId, settled } = await markTransferReceived.execute(guy(), { tripId, transferId: idOf("แพร", "Guy"), version });
    expect(settled).toBe(false);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([
      expect.objectContaining({
        $id: transferId,
        fromMemberId: memberIdOf("แพร"),
        toMemberId: memberIdOf("Guy"),
        amountSatang: 70_000,
        receivedAt: "2027-01-13T05:00:00.000Z",
        receivedByMemberId: memberIdOf("Guy"),
      }),
    ]);
    expect(rowsOf("change_history", tripId).find((r) => r.action === "settlement_transfer_received")).toEqual(
      expect.objectContaining({ targetId: transferId, memberId: memberIdOf("Guy") }),
    );
    const view = await viewOf(guy(), tripId);
    expect(view.transfers.map((t) => [(t.from as { displayName: string }).displayName, (t.to as { displayName: string }).displayName, t.satang, t.status])).toEqual([
      ["แพร", "Guy", 70_000, "received"],
      ["ต้น", "Guy", 20_000, "todo"],
      ["ต้น", "มิ้นท์", 10_000, "todo"],
    ]);
    expect(view.transfers[0]).toEqual(expect.objectContaining({ transferId, receivedAt: "2027-01-13T05:00:00.000Z" }));
  });

  it("comes back `changed` for an old version or a transfer that is no longer there, and stores nothing", async () => {
    const { tripId, version, idOf } = await started();
    await markTransferReceived.execute(guy(), { tripId, transferId: idOf("แพร", "Guy"), version });
    for (const input of [
      // The version from before the first one was received.
      { tripId, transferId: idOf("ต้น", "Guy"), version },
      // Already received: it is no longer one to make.
      { tripId, transferId: idOf("แพร", "Guy"), version: (await viewOf(guy(), tripId)).version },
    ]) {
      const error = await markTransferReceived.execute(guy(), input).catch((e: unknown) => e);
      expect((error as InvalidInputError).issues).toEqual([{ path: "version", code: "changed" }]);
    }
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(1);
  });

  it("a double tap stores the transfer once and gives the same answer", async () => {
    const { tripId, version, idOf } = await started();
    const input = { tripId, transferId: idOf("แพร", "Guy"), version };
    const [first, second] = await Promise.all([markTransferReceived.execute(guy(), input), markTransferReceived.execute(guy(), input)]);
    expect(second).toEqual(first);
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(1);
    expect(actions(tripId).filter((a) => a === "settlement_transfer_received")).toHaveLength(1);
  });

  it("keeps a received transfer when a record changes, and works out the rest again", async () => {
    const { tripId, version, idOf } = await started();
    await markTransferReceived.execute(guy(), { tripId, transferId: idOf("ต้น", "Guy"), version });
    // Then Guy records a ฿100 coffee he paid for ต้น: ต้น owes Guy ฿100 more.
    await recordSideExpense.execute(guy(), {
      tripId,
      title: "กาแฟ",
      amount: "100",
      spentOn: "2027-01-12",
      categoryId: "food",
      note: "",
      chargedTo: "some",
      member: [memberIdOf("ต้น")],
    });
    const view = await viewOf(guy(), tripId);
    const rows = view.transfers.map((t) => [(t.from as { displayName: string }).displayName, (t.to as { displayName: string }).displayName, t.satang, t.status]);
    expect(rows.slice(0, 2)).toEqual([
      ["ต้น", "Guy", 20_000, "received"],
      ["แพร", "Guy", 70_000, "todo"],
    ]);
    // Equal amounts: their order follows the (random) memberIds.
    expect(rows.slice(2)).toEqual(
      expect.arrayContaining([
        ["ต้น", "Guy", 10_000, "todo"],
        ["ต้น", "มิ้นท์", 10_000, "todo"],
      ]),
    );
    // The same two Members again: a new transfer, which Guy can receive too.
    const again = view.transfers.find((t, i) => i > 0 && t.status === "todo" && t.satang === 10_000 && (t.to as { displayName: string }).displayName === "Guy")!;
    const { transferId } = await markTransferReceived.execute(guy(), { tripId, transferId: again.transferId, version: view.version });
    expect(transferId).not.toBe(view.transfers[0]!.transferId);
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(2);
  });

  it("settles the Settlement when the last transfer is received", async () => {
    const { tripId, idOf } = await started();
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    const receive = async (ctx: MutationContext, from: string, to: string) =>
      markTransferReceived.execute(ctx, { tripId, transferId: idOf(from, to), version: (await viewOf(ctx, tripId)).version });
    expect((await receive(guy(), "แพร", "Guy")).settled).toBe(false);
    expect((await receive(guy(), "ต้น", "Guy")).settled).toBe(false);
    at("2027-01-14T03:00:00Z");
    expect((await receive(mint(), "ต้น", "มิ้นท์")).settled).toBe(true);
    expect(rowsOf("settlements", tripId)[0]).toEqual(expect.objectContaining({ settledAt: "2027-01-14T03:00:00.000Z" }));
    expect(actions(tripId).filter((a) => a === "settlement_settled")).toHaveLength(1);
    expect(await viewOf(ton(), tripId)).toEqual(expect.objectContaining({ settled: true, settledAt: "2027-01-14T03:00:00.000Z" }));
  });

  it("writes no settled mark when the Trip closed just after the last transfer was stored (SUC-57 I4)", async () => {
    const { tripId, idOf } = await started();
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    const receive = async (ctx: MutationContext, from: string, to: string, db = fake.db) =>
      markTransferReceived.execute({ actor: ctx.actor, db }, { tripId, transferId: idOf(from, to), version: (await viewOf(ctx, tripId)).version });
    await receive(guy(), "แพร", "Guy");
    await receive(guy(), "ต้น", "Guy");
    // closeTrip lands right after the last transfer's transaction commits, before the settled mark is written.
    const closing = new Proxy(fake.db, {
      get(target, prop, receiver) {
        if (prop !== "updateTransaction") return Reflect.get(target, prop, receiver);
        return async (args: { commit?: boolean }) => {
          const result = await (target.updateTransaction as (a: unknown) => Promise<unknown>)(args);
          if (args.commit) fake.tables("trips").find((t) => t.$id === tripId)!.closedAt ??= new Date().toISOString();
          return result;
        };
      },
    });
    expect((await receive(mint(), "ต้น", "มิ้นท์", closing)).settled).toBe(false);
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(3);
    expect(rowsOf("settlements", tripId)[0]).toEqual(expect.objectContaining({ settledAt: null }));
    expect(actions(tripId)).not.toContain("settlement_settled");
  });

  it("comes back `closed` on an archived Trip, and `try_again` when its reads disagree twice", async () => {
    const { tripId, version, idOf } = await started();
    const transferId = idOf("แพร", "Guy");
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Every pass disagrees, authorize's and run's alike.
    const raced = await markTransferReceived.execute({ actor: guy().actor, db: racing(Infinity) }, { tripId, transferId, version }).catch((e: unknown) => e);
    expect((raced as InvalidInputError).issues).toEqual([{ path: "settlement", code: "try_again" }]);
    errors.mockRestore();
    await archiveTrip.execute(ton(), { tripId });
    const error = await markTransferReceived.execute(guy(), { tripId, transferId, version }).catch((e: unknown) => e);
    expect((error as InvalidInputError).issues).toEqual([{ path: "trip", code: "closed" }]);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);
  });
});
