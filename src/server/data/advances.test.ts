import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  advanceVersionOf,
  approversViewOf,
  canRecordAdvanceFor,
  approveAdvance as approveAdvanceMutation,
  deleteAdvance as deleteAdvanceMutation,
  getAdvanceFor,
  getNewAdvanceFor,
  getTakeBackFor,
  listApprovedAdvanceRecords,
  listMyAdvancesFor,
  listPendingAdvancesFor,
  recordAdvance,
  recordOwnMoneyCost,
  recordAdvanceRepayment as recordAdvanceRepaymentMutation,
  rejectAdvance as rejectAdvanceMutation,
  takeBackFromPool,
  updateAdvance as updateAdvanceMutation,
  type AdvanceRow,
} from "./advances";
import { getBalanceFor, listBalancesFor } from "./balance";
import { createCollection } from "./collections";
import { addNameOnlyMember, joinTrip, moneyRecords, removeMember } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { getPoolExpenseFor, getTopUpFor, recordPoolExpense } from "./pool-expenses";
import { getPoolLogFor } from "./pool-log";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { getTripHomeFor } from "./trip-home";
import { attachReceipt, getReceiptImageFor, waiveReceipt } from "./receipts";
import { DATABASE_ID } from "./schema";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const MINT = "U33333333333333333333333333333333"; // another plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const mint = () => as({ userId: MINT, name: "มิ้นท์" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

/** advanceVersionOf the Advance as it is now: what a screen opened just before the action would bind. */
const versionNow = (expenseId: string) => {
  const row = fake.tables("pool_expenses").find((r) => r.$id === expenseId);
  if (!row) return "0000000000000000";
  const shares = fake.tables("pool_expense_shares").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[1];
  const repaid = fake.tables("advance_repayments").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[2];
  return advanceVersionOf(row as unknown as AdvanceRow, shares, repaid);
};
/** The mutation, with the version a fresh screen would bind unless the test passes its own. */
function asSeen<Result>(m: { execute(ctx: MutationContext, rawInput: unknown): Promise<Result> }) {
  return {
    execute: (ctx: MutationContext, input: Record<string, unknown> & { expenseId: string; version?: string }) =>
      m.execute(ctx, { ...input, version: input.version ?? versionNow(input.expenseId) }),
  };
}
const approveAdvance = asSeen(approveAdvanceMutation);
const rejectAdvance = asSeen(rejectAdvanceMutation);
const updateAdvance = asSeen(updateAdvanceMutation);
const deleteAdvance = asSeen(deleteAdvanceMutation);
const recordAdvanceRepayment = asSeen(recordAdvanceRepaymentMutation);

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const advanceRow = (expenseId: string) => fake.tables("pool_expenses").find((e) => e.$id === expenseId)!;
const sharesOf = (expenseId: string) =>
  Object.fromEntries(
    fake
      .tables("pool_expense_shares")
      .filter((s) => s.expenseId === expenseId)
      .map((s) => [fake.tables("members").find((m) => m.$id === s.memberId)?.name ?? s.memberId, s.amountSatang]),
  );
const changes = () => fake.tables("change_history").filter((c) => String(c.action).startsWith("advance_"));
const closeTrip = () => {
  fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
};

/**
 * ต้น's Trip, in join order: ต้น (Trip creator), แพร (Money holder), Guy, มิ้นท์, น้อง (name-only).
 * ฿10,000 paid in by ต้น, so the Pool wallet holds ฿10,000.
 */
async function newTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await joinTrip.execute(mint(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15" });
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("ต้น"), amount: "10,000", receivedDate: "2027-01-01", method: "cash" });
  return { tripId, token };
}

const advance = (tripId: string, patch: Record<string, unknown> = {}) => ({
  tripId,
  title: "ค่าแท็กซี่",
  amount: "500",
  spentOn: "2027-01-01",
  categoryId: "transport",
  note: "",
  chargedTo: "all",
  ...patch,
});

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues;
};

/** The Pool wallet as every screen shows it. */
async function poolFigures(tripId: string) {
  const [log, home] = await Promise.all([getPoolLogFor(guy(), tripId), getTripHomeFor(guy(), tripId, "2027-01-01")]);
  return { totals: log!.totals, entries: log!.entries.map((e) => e.kind), home: home!.pool, recent: home!.recentPoolLog.map((e) => e.kind) };
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("recordAdvance", () => {
  it("lets any Member record an Advance they paid; it waits for approval, split like a Pool expense", async () => {
    const { tripId } = await newTrip();
    at("2027-01-01T05:00:00Z");
    const { expenseId } = await recordAdvance.execute(guy(), advance(tripId, { amount: "0.07", note: "สนามบิน" }));
    expect(advanceRow(expenseId)).toEqual(
      expect.objectContaining({
        tripId,
        title: "ค่าแท็กซี่",
        amountSatang: 7,
        spentOn: "2027-01-01",
        categoryId: "transport",
        note: "สนามบิน",
        recordedByMemberId: memberIdOf("Guy"),
        paidByMemberId: memberIdOf("Guy"),
        advanceStatus: "pending",
      }),
    );
    // 7 satang across 5 in join order: the first 2 take the leftover satang.
    expect(sharesOf(expenseId)).toEqual({ ต้น: 2, แพร: 2, Guy: 1, มิ้นท์: 1, น้อง: 1 });
    expect(changes()).toEqual([
      expect.objectContaining({ action: "advance_recorded", targetId: expenseId, memberId: memberIdOf("Guy"), memberName: "Guy" }),
    ]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("splits across chosen Members and checks the fields like a Pool expense", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordAdvance.execute(
      mint(),
      advance(tripId, { amount: "300", chargedTo: "some", member: [memberIdOf("มิ้นท์"), memberIdOf("Guy")] }),
    );
    expect(sharesOf(expenseId)).toEqual({ Guy: 15_000, มิ้นท์: 15_000 });
    expect(await issuesOf(recordAdvance.execute(guy(), advance(tripId, { title: " ", amount: "0", chargedTo: "some", member: [] })))).toEqual([
      { path: "title", code: "required" },
      { path: "amount", code: "too_small" },
      { path: "member", code: "too_small" },
    ]);
    // A Member of another Trip, or a category the Trip doesn't have.
    await expect(recordAdvance.execute(guy(), advance(tripId, { chargedTo: "some", member: ["m-elsewhere"] }))).rejects.toBeInstanceOf(InvalidInputError);
    await expect(recordAdvance.execute(guy(), advance(tripId, { categoryId: "c-elsewhere" }))).rejects.toBeInstanceOf(InvalidInputError);
  });

  it("is for Members of an open Trip only", async () => {
    const { tripId } = await newTrip();
    await expect(recordAdvance.execute(stranger(), advance(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordAdvance.execute(as(null), advance(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    // Archived (SUC-46): read-only like a Closed Trip.
    fake.tables("trips")[0]!.archivedAt = "2027-05-01T00:00:00.000Z";
    await expect(recordAdvance.execute(guy(), advance(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.archivedAt = null;
    closeTrip();
    await expect(recordAdvance.execute(guy(), advance(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("counts nowhere while it waits: not in the Pool wallet, Pool log, Trip home, Balances or Pool expenses", async () => {
    const { tripId } = await newTrip();
    const before = await poolFigures(tripId);
    const balancesBefore = await listBalancesFor(guy(), tripId);
    const { expenseId } = await recordAdvance.execute(guy(), advance(tripId, { amount: "20,000" }));
    expect(await poolFigures(tripId)).toEqual(before);
    expect(await listBalancesFor(guy(), tripId)).toEqual(balancesBefore);
    // A ฿20,000 Pool expense would be a Shortfall; a waiting Advance is not.
    expect(await getTopUpFor(ton(), tripId)).toBeNull();
    // It is not a Pool expense: the Pool expense screen doesn't open it.
    expect(await getPoolExpenseFor(ton(), tripId, expenseId)).toBeNull();
  });

  it("makes the payer a Member with money recorded: they can't be removed", async () => {
    const { tripId } = await newTrip();
    const mintId = memberIdOf("มิ้นท์");
    expect(await moneyRecords.hasMoneyRecorded(fake.db, tripId, mintId)).toBe(false);
    // Charged to someone else only: mint has no share, but paid it.
    await recordAdvance.execute(mint(), advance(tripId, { chargedTo: "some", member: [memberIdOf("Guy")] }));
    expect(await moneyRecords.hasMoneyRecorded(fake.db, tripId, mintId)).toBe(true);
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

/** A Receipt or a waiver on the row, as SUC-21's attachReceipt and waiveReceipt leave it. */
const withReceipt = (expenseId: string) => {
  advanceRow(expenseId).receiptFileId = "receipt-file-1";
};
const withWaiver = (expenseId: string) => {
  advanceRow(expenseId).receiptWaivedAt = "2027-01-03T02:00:00.000Z";
};

/**
 * A waiting Advance whose payer holds the money now: recorded before the role reached them, as the
 * Money holder can no longer record one (ADR 0009 section 5, "pending when this ships").
 */
async function holderPaidAdvance(tripId: string, who: MutationContext, patch: Record<string, unknown> = {}) {
  const wallet = fake.tables("pool_wallets")[0]!;
  const holder = wallet.moneyHolderMemberId;
  wallet.moneyHolderMemberId = null;
  try {
    return (await recordAdvance.execute(who, advance(tripId, patch))).expenseId;
  } finally {
    wallet.moneyHolderMemberId = holder;
  }
}

/** Guy's ฿500 Advance, split across all 5 Members, with a Receipt, waiting. */
async function guysAdvance(tripId: string, patch: Record<string, unknown> = {}) {
  const { expenseId } = await recordAdvance.execute(guy(), advance(tripId, patch));
  withReceipt(expenseId);
  return expenseId;
}

/** A db whose first read of `rowId` runs `change` right after: something moved between authorize and run. */
function changesAfterFirstRead(rowId: string, change: () => void): MutationContext["db"] {
  const db = fake.db;
  let reads = 0;
  return new Proxy(db, {
    get(target, key, receiver) {
      if (key !== "getRow") return Reflect.get(target, key, receiver);
      return async (args: { tableId: string; rowId: string }) => {
        // A copy: what this read saw stays as it was, like a real database read.
        const row = { ...(await target.getRow(args as never)) };
        if (args.rowId === rowId && ++reads === 1) change();
        return row;
      };
    },
  });
}

describe("approveAdvance and rejectAdvance", () => {
  // ADR 0009 section 5, test 17.
  it("lets only the Money holder decide: not the Trip creator, another Member, the payer or anyone outside the Trip", async () => {
    const { tripId } = await newTrip();
    const a = await guysAdvance(tripId);
    const b = await guysAdvance(tripId);
    // ต้น is the Trip creator and not the Money holder; มิ้นท์ is another Member; Guy paid it.
    for (const who of [ton(), mint(), guy(), stranger(), as(null)]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId: a })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectAdvance.execute(who, { tripId, expenseId: a, reason: "ไม่ใช่" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(a).advanceStatus).toBe("pending");
    expect(changes().filter((c) => c.action !== "advance_recorded")).toEqual([]);

    await approveAdvance.execute(prae(), { tripId, expenseId: a });
    await rejectAdvance.execute(prae(), { tripId, expenseId: b, reason: "ซ้ำ" });
    expect(advanceRow(a)).toEqual(expect.objectContaining({ advanceStatus: "approved", decidedByMemberId: memberIdOf("แพร"), decidedByName: "แพร" }));
    expect(advanceRow(b)).toEqual(expect.objectContaining({ advanceStatus: "rejected", decidedByMemberId: memberIdOf("แพร") }));
    expect(changes().filter((c) => c.action === "advance_approved").map((c) => c.targetId)).toEqual([a]);
    // Decided already: not again.
    await expect(rejectAdvance.execute(prae(), { tripId, expenseId: a, reason: "ไม่ใช่" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(approveAdvance.execute(prae(), { tripId, expenseId: a })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("refuses a Left member, the Money holder included (SUC-26)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    for (const [name, who] of [["มิ้นท์", mint()], ["แพร", prae()]] as const) {
      fake.tables("members").find((m) => m.$id === memberIdOf(name))!.leftAt = "2027-01-02T03:00:00.000Z";
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectAdvance.execute(who, { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
  });

  it("never lets anyone decide their own Advance", async () => {
    const { tripId } = await newTrip();
    const { expenseId: tons } = await recordAdvance.execute(ton(), advance(tripId));
    withReceipt(tons);
    await expect(approveAdvance.execute(ton(), { tripId, expenseId: tons })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(rejectAdvance.execute(ton(), { tripId, expenseId: tons, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    // The Trip creator's Advance waits for the Money holder, like any Member's.
    await approveAdvance.execute(prae(), { tripId, expenseId: tons });
    expect(advanceRow(tons)).toEqual(expect.objectContaining({ advanceStatus: "approved", decidedByMemberId: memberIdOf("แพร") }));
  });

  // ADR 0009 section 5, test 18.
  it("checks the role again in run: someone who stopped being the Money holder after authorize is refused", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    for (const decide of [approveAdvance, rejectAdvance]) {
      fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("แพร");
      // The role moves to ต้น right after authorize read the Advance.
      const db = changesAfterFirstRead(expenseId, () => {
        fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
      });
      const run = decide.execute({ actor: { userId: PRAE, name: "แพร" }, db }, { tripId, expenseId, reason: "x" });
      await expect(run).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    expect(fake.openTransactions()).toBe(0);
  });

  // ADR 0009 section 5, test 18: nothing on an Advance names its approver, so it moves with the role.
  it("moves a waiting Advance to the new Money holder, also one recorded before they joined", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "เขาใหญ่", destination: "Khao Yai", startDate: "2027-04-03", endDate: "2027-04-05" },
      look: { code: "KYI", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites")[0]!.token as string;
    await joinTrip.execute(guy(), { token });
    const expenseId = await guysAdvance(tripId);
    // แพร joins after the Advance was recorded, then takes the role over from ต้น.
    at("2027-01-02T04:00:00Z");
    await joinTrip.execute(prae(), { token });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });

    await expect(approveAdvance.execute(ton(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await listPendingAdvancesFor(prae(), tripId))!.map((a) => [a.expenseId, a.canDecide])).toEqual([[expenseId, true]]);
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ advanceStatus: "approved", decidedByMemberId: memberIdOf("แพร") }));
  });

  it("refuses approval without a Receipt or a waiver; rejecting needs neither", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordAdvance.execute(guy(), advance(tripId));
    expect(await issuesOf(approveAdvance.execute(prae(), { tripId, expenseId }))).toEqual([{ path: "receipt", code: "receipt-required" }]);
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    withReceipt(expenseId);
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId).advanceStatus).toBe("approved");

    const { expenseId: waived } = await recordAdvance.execute(guy(), advance(tripId));
    withWaiver(waived);
    await approveAdvance.execute(prae(), { tripId, expenseId: waived });
    expect(advanceRow(waived).advanceStatus).toBe("approved");

    const { expenseId: bare } = await recordAdvance.execute(guy(), advance(tripId));
    await rejectAdvance.execute(prae(), { tripId, expenseId: bare, reason: "ไม่มีใบเสร็จ" });
    expect(advanceRow(bare).advanceStatus).toBe("rejected");
  });

  it("checks the Receipt again in run: one removed after authorize stops the approval", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const db = changesAfterFirstRead(expenseId, () => {
      advanceRow(expenseId).receiptFileId = null;
    });
    const error = await approveAdvance.execute({ actor: { userId: PRAE, name: "แพร" }, db }, { tripId, expenseId }).catch((e: unknown) => e);
    // The Receipt is part of what the approver saw, so the version check refuses it first.
    expect((error as InvalidInputError).issues).toEqual([{ path: "version", code: "changed" }]);
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
  });

  it("asks a reason of 1–200 characters to reject, and keeps it", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    expect(await issuesOf(rejectAdvance.execute(prae(), { tripId, expenseId, reason: "  " }))).toEqual([{ path: "reason", code: "required" }]);
    expect(await issuesOf(rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ก".repeat(201) }))).toEqual([{ path: "reason", code: "too_long" }]);
    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: " ไม่ได้ไปด้วยกัน " });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ advanceStatus: "rejected", rejectReason: "ไม่ได้ไปด้วยกัน" }));
    expect(changes().at(-1)).toEqual(expect.objectContaining({ action: "advance_rejected", reason: "ไม่ได้ไปด้วยกัน" }));
  });

  it("decides once when approve and reject race: the second is refused and nothing is half-written", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const results = await Promise.allSettled([
      approveAdvance.execute(prae(), { tripId, expenseId }),
      rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ซ้ำ" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toBeInstanceOf(ForbiddenError);
    const decisions = changes().filter((c) => c.action === "advance_approved" || c.action === "advance_rejected");
    expect(decisions).toHaveLength(1);
    expect(advanceRow(expenseId).advanceStatus).toBe(decisions[0]!.action === "advance_approved" ? "approved" : "rejected");
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses every decision on a Closed Trip, and on a Pool expense", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const { expenseId: poolExpense } = await recordPoolExpense.execute(ton(), advance(tripId));
    await expect(approveAdvance.execute(prae(), { tripId, expenseId: poolExpense })).rejects.toBeInstanceOf(ForbiddenError);
    closeTrip();
    await expect(approveAdvance.execute(prae(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(rejectAdvance.execute(prae(), { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("updateAdvance and deleteAdvance", () => {
  it("lets only the payer change a waiting Advance", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    for (const who of [ton(), prae(), mint(), stranger()]) {
      await expect(updateAdvance.execute(who, { ...advance(tripId, { amount: "1" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "0.05", chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("ต้น")] }), expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ amountSatang: 5, advanceStatus: "pending" }));
    expect(sharesOf(expenseId)).toEqual({ ต้น: 3, Guy: 2 });
    expect(changes().at(-1)).toEqual(expect.objectContaining({ action: "advance_updated", targetId: expenseId }));
    await deleteAdvance.execute(guy(), { tripId, expenseId });
    expect(fake.tables("pool_expenses")).toEqual([]);
    expect(fake.tables("pool_expense_shares")).toEqual([]);
    expect(changes().at(-1)).toEqual(expect.objectContaining({ action: "advance_deleted", targetId: expenseId }));
  });

  it("sends a rejected Advance its payer edits back to wait; the payer can also delete it", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ยอดผิด" });
    // Nothing changed: it stays rejected.
    await updateAdvance.execute(guy(), { ...advance(tripId), expenseId });
    expect(advanceRow(expenseId).advanceStatus).toBe("rejected");
    await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "450" }), expenseId });
    expect(advanceRow(expenseId)).toEqual(
      expect.objectContaining({ amountSatang: 45_000, advanceStatus: "pending", rejectReason: null, decidedByMemberId: null }),
    );
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId).advanceStatus).toBe("approved");

    const other = await guysAdvance(tripId);
    await rejectAdvance.execute(prae(), { tripId, expenseId: other, reason: "ซ้ำ" });
    await deleteAdvance.execute(guy(), { tripId, expenseId: other });
    expect(fake.tables("pool_expenses").some((e) => e.$id === other)).toBe(false);
  });

  // ADR 0009 section 5, test 21 (PM, Jira SUC-84 12352 point 12).
  it("once approved, lets only the Money holder change it: not the Trip creator, and the payer can't any more", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    await approveAdvance.execute(prae(), { tripId, expenseId });
    for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
      await expect(updateAdvance.execute(who, { ...advance(tripId, { amount: "9,999" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(expenseId).amountSatang).toBe(50_000);
    await updateAdvance.execute(prae(), { ...advance(tripId, { amount: "400" }), expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ amountSatang: 40_000, advanceStatus: "approved" }));
    await deleteAdvance.execute(prae(), { tripId, expenseId });
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("never lets the payer change their own approved Advance, also once they hold the money", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("Guy");
    // Guy paid it and holds the money now; แพร and ต้น hold no role that changes it.
    for (const who of [guy(), prae(), ton()]) {
      await expect(updateAdvance.execute(who, { ...advance(tripId, { amount: "9,999" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await getAdvanceFor(guy(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDelete: false, form: null }));
    expect(advanceRow(expenseId).amountSatang).toBe(50_000);
  });

  it("checks the role again in run: an edit or delete by someone who stopped being the Money holder after authorize is refused", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    const changesToTry = [
      (ctx: MutationContext) => updateAdvance.execute(ctx, { ...advance(tripId, { amount: "9,999" }), expenseId }),
      (ctx: MutationContext) => deleteAdvance.execute(ctx, { tripId, expenseId }),
    ];
    for (const change of changesToTry) {
      fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("แพร");
      // The role moves to ต้น right after authorize read the Advance.
      const db = changesAfterFirstRead(expenseId, () => {
        fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
      });
      await expect(change({ actor: { userId: PRAE, name: "แพร" }, db })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ amountSatang: 50_000, advanceStatus: "approved" }));
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses the payer's edit when it was approved after authorize (checked again in run)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const db = changesAfterFirstRead(expenseId, () => {
      advanceRow(expenseId).advanceStatus = "approved";
    });
    const ctx = { actor: { userId: GUY, name: "Guy" }, db };
    await expect(updateAdvance.execute(ctx, { ...advance(tripId, { amount: "9,999" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(advanceRow(expenseId).amountSatang).toBe(50_000);
  });

  it("refuses every change on a Closed Trip", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    closeTrip();
    await expect(updateAdvance.execute(guy(), { ...advance(tripId, { amount: "1" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteAdvance.execute(guy(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

/** Guy's approved ฿500 Advance. */
async function approvedAdvance(tripId: string) {
  const expenseId = await guysAdvance(tripId);
  await approveAdvance.execute(prae(), { tripId, expenseId });
  return expenseId;
}

const repay = (tripId: string, expenseId: string, amount: string, paidOn = "2027-01-01") => ({ tripId, expenseId, amount, paidOn, method: "transfer" });

describe("an approved Advance", () => {
  it("is not money out of the Pool wallet: the Pool log and Trip home are unchanged", async () => {
    const { tripId } = await newTrip();
    const before = await poolFigures(tripId);
    await approvedAdvance(tripId);
    expect(await poolFigures(tripId)).toEqual(before);
  });

  it("counts in Balances (SUC-24): the payer is owed it, and each Member owes their share", async () => {
    const { tripId } = await newTrip();
    await approvedAdvance(tripId);
    // Guy's ฿500 split across 5: ฿100 each. Guy: +500 − 100.
    const { balances, poolSatang } = (await listBalancesFor(guy(), tripId))!;
    expect(Object.fromEntries([...balances].map(([id, b]) => [fake.tables("members").find((m) => m.$id === id)!.name, b.balanceSatang]))).toEqual({
      ต้น: 990_000,
      แพร: -10_000,
      Guy: 40_000,
      มิ้นท์: -10_000,
      น้อง: -10_000,
    });
    // Still adds up to the Pool wallet, which the Advance didn't touch.
    expect([...balances.values()].reduce((sum, b) => sum + b.balanceSatang!, 0)).toBe(poolSatang);
  });

  it("gives Balances only approved Advances, with their shares and repayments", async () => {
    const { tripId } = await newTrip();
    const approved = await approvedAdvance(tripId);
    await guysAdvance(tripId, { amount: "999" }); // waiting
    const rejected = await recordAdvance.execute(mint(), advance(tripId, { amount: "777" }));
    await rejectAdvance.execute(prae(), { tripId, expenseId: rejected.expenseId, reason: "ไม่ใช่" });
    await recordAdvanceRepayment.execute(prae(), repay(tripId, approved, "120"));

    const records = await listApprovedAdvanceRecords(fake.db, tripId);
    expect(records.advances.map((a) => a.$id)).toEqual([approved]);
    expect(records.shares.map((s) => s.amountSatang)).toEqual([10_000, 10_000, 10_000, 10_000, 10_000]);
    expect(records.repayments.map((r) => [r.memberId, r.amountSatang])).toEqual([[memberIdOf("Guy"), 12_000]]);
  });
});

describe("recordAdvanceRepayment", () => {
  it("keeps how it was paid and the note, and shows both on the Advance", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), { ...repay(tripId, expenseId, "100"), method: "cash", note: "  ให้ที่ล็อบบี้ " });
    expect(fake.tables("advance_repayments")[0]).toMatchObject({ method: "cash", note: "ให้ที่ล็อบบี้" });
    expect(JSON.parse(String(changes().at(-1)!.fields))).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "method", after: "cash" }), expect.objectContaining({ field: "note", after: "ให้ที่ล็อบบี้" })]),
    );
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.advance.repayments[0]).toMatchObject({ method: "cash", note: "ให้ที่ล็อบบี้" });

    // A repayment from before method was stored shows without it.
    const row = fake.tables("advance_repayments")[0]!;
    delete row.method;
    delete row.note;
    const old = (await getAdvanceFor(guy(), tripId, expenseId))!.advance.repayments[0]!;
    expect(old).not.toHaveProperty("method");
    expect(old).not.toHaveProperty("note");
  });

  it("cancels a Money holder request still waiting, with one row (SUC-86)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    fake.tables("pool_wallets")[0]!.pendingHolderMemberId = memberIdOf("Guy");
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "100"));
    expect(fake.tables("pool_wallets")[0]!.pendingHolderMemberId).toBeNull();
    expect(fake.tables("change_history").filter((c) => c.action === "holder_request_cancelled")).toEqual([
      expect.objectContaining({ tripId, targetId: memberIdOf("Guy"), memberId: memberIdOf("Guy") }),
    ]);
  });

  it("needs how it was paid, and a note of at most 200 characters", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), { ...repay(tripId, expenseId, "100"), method: undefined }))).toContainEqual(expect.objectContaining({ path: "method" }));
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), { ...repay(tripId, expenseId, "100"), method: "card" }))).toContainEqual(expect.objectContaining({ path: "method" }));
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), { ...repay(tripId, expenseId, "100"), note: "x".repeat(201) }))).toContainEqual(expect.objectContaining({ path: "note" }));
    expect(fake.tables("advance_repayments")).toHaveLength(0);
  });

  it("is money out of the Pool wallet, in the Pool log and on the Trip home", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    at("2027-01-02T05:00:00Z");
    const { repaymentId, owedSatang } = await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "200", "2027-01-02"));
    expect(owedSatang).toBe(30_000);
    expect(fake.tables("advance_repayments")).toEqual([
      expect.objectContaining({
        $id: repaymentId,
        tripId,
        expenseId,
        memberId: memberIdOf("Guy"),
        amountSatang: 20_000,
        paidOn: "2027-01-02",
        recordedByMemberId: memberIdOf("แพร"),
        method: "transfer",
        note: null,
      }),
    ]);
    expect(changes().at(-1)).toEqual(expect.objectContaining({ action: "advance_repaid", targetId: expenseId }));

    const log = (await getPoolLogFor(guy(), tripId))!;
    expect(log.totals).toEqual({ inSatang: 1_000_000, outSatang: 20_000, poolSatang: 980_000, shortfallSatang: 0 });
    expect(log.entries[0]).toEqual({
      kind: "advanceRepayment",
      entryId: repaymentId,
      at: "2027-01-02T05:00:00.000Z",
      satang: 20_000,
      expenseId,
      title: "ค่าแท็กซี่",
      member: { memberId: memberIdOf("Guy"), displayName: "Guy", isViewer: true },
      recordedByName: "แพร",
      isEdited: false,
    });
    expect(log.filterOptions.directions).toEqual(["in", "out"]);
    expect((await getPoolLogFor(guy(), tripId, { dir: "out" }))!.entries.map((e) => e.entryId)).toEqual([repaymentId]);
    expect((await getPoolLogFor(guy(), tripId, { member: memberIdOf("Guy") }))!.entries.map((e) => e.entryId)).toEqual([repaymentId]);
    expect((await getPoolLogFor(guy(), tripId, { q: "แท็กซี่" }))!.entries.map((e) => e.entryId)).toEqual([repaymentId]);
    // Not spending: a category filter leaves it out.
    expect((await getPoolLogFor(guy(), tripId, { category: "transport" }))!.entries).toEqual([]);

    const home = (await getTripHomeFor(guy(), tripId, "2027-01-02"))!;
    expect(home.pool).toEqual(expect.objectContaining({ walletSatang: 980_000, collectedSatang: 1_000_000 }));
    expect(home.recentPoolLog[0]!.kind).toBe("advanceRepayment");
  });

  it("is for the Money holder only, on an approved Advance of an open Trip", async () => {
    const { tripId } = await newTrip();
    const waiting = await guysAdvance(tripId);
    await expect(recordAdvanceRepayment.execute(prae(), repay(tripId, waiting, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    const expenseId = await approvedAdvance(tripId);
    for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
      await expect(recordAdvanceRepayment.execute(who, repay(tripId, expenseId, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    }
    closeTrip();
    await expect(recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("advance_repayments")).toEqual([]);
  });

  it("never pays back more than is still owed, over several repayments", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "500.01")))).toEqual([
      { path: "amount", code: "more_than_owed" },
    ]);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "300"));
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "200.01")))).toEqual([
      { path: "amount", code: "more_than_owed" },
    ]);
    const { owedSatang } = await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "200"));
    expect(owedSatang).toBe(0);
    await expect(recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "0.01"))).rejects.toBeInstanceOf(InvalidInputError);
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "", "2027-01-02")))).toEqual([
      { path: "amount", code: "required" },
      { path: "paidOn", code: "future" },
    ]);
  });

  it("lets only one of two repayments at once through, so together they never pass what is owed", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    const results = await Promise.allSettled([
      recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "400")),
      recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "400")),
    ]);
    expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(fake.tables("advance_repayments").map((r) => r.amountSatang)).toEqual([40_000]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("keeps the Advance from being deleted, or edited below what was paid back", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "300"));
    expect(await issuesOf(deleteAdvance.execute(prae(), { tripId, expenseId }))).toEqual([{ path: "expenseId", code: "repaid" }]);
    expect(await issuesOf(updateAdvance.execute(prae(), { ...advance(tripId, { amount: "299.99" }), expenseId }))).toEqual([
      { path: "amount", code: "below_repaid" },
    ]);
    await updateAdvance.execute(prae(), { ...advance(tripId, { amount: "300" }), expenseId });
    expect(advanceRow(expenseId).amountSatang).toBe(30_000);
  });
});

describe("what the viewer saw (security #128)", () => {
  it("refuses an approval after the payer raised the amount, and approves only the amount seen", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const seen = (await getAdvanceFor(ton(), tripId, expenseId))!.version;
    await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "5,000" }), expenseId });
    expect(await issuesOf(approveAdvance.execute(prae(), { tripId, expenseId, version: seen }))).toEqual([{ path: "version", code: "changed" }]);
    expect(await issuesOf(rejectAdvance.execute(prae(), { tripId, expenseId, version: seen, reason: "x" }))).toEqual([{ path: "version", code: "changed" }]);
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    // Opened again, it shows the new amount, and that is what gets approved.
    const fresh = (await getAdvanceFor(ton(), tripId, expenseId))!;
    expect(fresh.advance.satang).toBe(500_000);
    await approveAdvance.execute(prae(), { tripId, expenseId, version: fresh.version });
    expect(advanceRow(expenseId)).toMatchObject({ advanceStatus: "approved", amountSatang: 500_000 });
  });

  it("refuses an edit, delete or pay-back of an approved Advance that changed since it was opened", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    const seen = (await getAdvanceFor(prae(), tripId, expenseId))!.version;
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "100"));
    const changed = [{ path: "version", code: "changed" }];
    expect(await issuesOf(updateAdvance.execute(prae(), { ...advance(tripId, { amount: "50" }), expenseId, version: seen }))).toEqual(changed);
    expect(await issuesOf(deleteAdvance.execute(prae(), { tripId, expenseId, version: seen }))).toEqual(changed);
    expect(await issuesOf(recordAdvanceRepayment.execute(prae(), { ...repay(tripId, expenseId, "100"), version: seen }))).toEqual(changed);
    expect(fake.tables("advance_repayments")).toHaveLength(1);
    expect(advanceRow(expenseId).amountSatang).toBe(50_000);
  });

  it("checks what was seen inside the decision's transaction: an edit saved just before it opens is refused (audit L6)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const seen = versionNow(expenseId);
    // The payer's edit lands after the decision read the Advance, just as its transaction opens.
    let opened = 0;
    const db = new Proxy(fake.db, {
      get(target, key, receiver) {
        if (key !== "createTransaction") return Reflect.get(target, key, receiver);
        return async () => {
          if (++opened === 1) advanceRow(expenseId).amountSatang = 500_000;
          return target.createTransaction();
        };
      },
    });
    const approve = approveAdvanceMutation.execute({ actor: { userId: PRAE, name: "แพร" }, db }, { tripId, expenseId, version: seen });
    expect(await issuesOf(approve)).toEqual([{ path: "version", code: "changed" }]);
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    expect(changes().filter((c) => c.action === "advance_approved")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
    // Opened again, the new amount is what gets approved.
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId)).toMatchObject({ advanceStatus: "approved", amountSatang: 500_000 });
  });

  it("refuses a version that isn't one", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    expect(await issuesOf(approveAdvance.execute(prae(), { tripId, expenseId, version: "" }))).toEqual([expect.objectContaining({ path: "version" })]);
  });
});

describe("an Advance's Receipt (security #128)", () => {
  it("the Money holder never pays back their own Advance early", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    // Guy takes the role over after แพร approved his Advance.
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("Guy");
    await expect(recordAdvanceRepayment.execute(guy(), repay(tripId, expenseId, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.canRepay).toBe(false);
  });

  // The Receipt image rule reads seesUnapprovedAdvance: the payer, the Money holder and the Trip creator.
  it("shows its photo to other Members only once approved", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    const bucket = fakeSlipImages();
    bucket.files.set("receipt-file-1", new Uint8Array([1]));
    const photo = (who: MutationContext) => getReceiptImageFor(who, bucket.images, tripId, expenseId);
    for (const who of [guy(), ton(), prae()]) expect(await photo(who)).toBeInstanceOf(Uint8Array);
    for (const who of [mint(), stranger(), as(null)]) expect(await photo(who)).toBeNull();
    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ไม่ใช่ของทริป" });
    expect(await photo(mint())).toBeNull();
    // Someone who held the money once and doesn't now sees it no more than any Member.
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    expect(await photo(prae())).toBeNull();
    expect(await photo(ton())).toBeInstanceOf(Uint8Array);
    advanceRow(expenseId).advanceStatus = "approved";
    for (const who of [mint(), prae()]) expect(await photo(who)).toBeInstanceOf(Uint8Array);
  });

  it("is locked once approved: nobody replaces or waives it", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    const jpeg = new Uint8Array(await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).jpeg().toBuffer());
    for (const who of [guy(), ton(), prae()]) {
      await expect(attachReceipt({ images: fakeSlipImages().images }).execute(who, { tripId, expenseId, image: jpeg })).rejects.toBeInstanceOf(ForbiddenError);
    }
    advanceRow(expenseId).receiptFileId = null;
    await expect(waiveReceipt.execute(ton(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("is never waived by the Advance's own payer", async () => {
    const { tripId } = await newTrip();
    const expenseId = await holderPaidAdvance(tripId, prae());
    await expect(waiveReceipt.execute(prae(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await waiveReceipt.execute(ton(), { tripId, expenseId });
    expect(advanceRow(expenseId).receiptWaivedAt).toBeTruthy();
  });
});

describe("listPendingAdvancesFor", () => {
  it("lists the waiting Advances, oldest first: the Money holder's to decide, the Trip creator's only to read", async () => {
    const { tripId } = await newTrip();
    at("2027-01-01T05:00:00Z");
    const { expenseId: first } = await recordAdvance.execute(mint(), advance(tripId, { title: "ข้าว", note: "มื้อเช้า" }));
    at("2027-01-01T06:00:00Z");
    const second = await guysAdvance(tripId, { chargedTo: "some", member: [memberIdOf("Guy")] });
    await approvedAdvance(tripId);
    const own = await holderPaidAdvance(tripId, prae());

    const list = (await listPendingAdvancesFor(prae(), tripId))!;
    expect(list.map((a) => a.expenseId)).toEqual([first, second, own]);
    expect(list[0]).toEqual({
      expenseId: first,
      title: "ข้าว",
      satang: 50_000,
      spentOn: "2027-01-01",
      category: expect.objectContaining({ categoryId: "transport" }),
      note: "มื้อเช้า",
      paidBy: { memberId: memberIdOf("มิ้นท์"), displayName: "มิ้นท์" },
      recordedAt: "2027-01-01T05:00:00.000Z",
      shareCount: 5,
      chargedToAll: true,
      canDecide: true,
      hasReceiptOrWaiver: false,
      shares: expect.arrayContaining([{ memberId: memberIdOf("มิ้นท์"), satang: 10_000 }]),
      receipt: null,
      receiptWaived: false,
      version: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
    expect(list[1]).toEqual(expect.objectContaining({ shareCount: 1, chargedToAll: false, hasReceiptOrWaiver: true }));
    // Her own: listed, but nobody can approve it while she holds the money.
    expect(list[2]).toEqual(expect.objectContaining({ canDecide: false, paidBy: expect.objectContaining({ isViewer: true }) }));
    // The Trip creator reads every one and decides none: S14 and the Trip home count only `canDecide`.
    expect((await listPendingAdvancesFor(ton(), tripId))!.map((a) => [a.expenseId, a.canDecide])).toEqual([
      [first, false],
      [second, false],
      [own, false],
    ]);

    for (const who of [guy(), mint(), stranger(), as(null)]) expect(await listPendingAdvancesFor(who, tripId)).toBeNull();
    closeTrip();
    expect(await listPendingAdvancesFor(prae(), tripId)).toBeNull();
  });

  // What the Trip home shows as "waiting for you": the Advances the viewer may decide.
  it("counts as waiting for the viewer only what the Money holder may decide, and follows the role", async () => {
    const { tripId } = await newTrip();
    await guysAdvance(tripId);
    await recordAdvance.execute(mint(), advance(tripId));
    await holderPaidAdvance(tripId, prae());
    const waitingFor = async (who: MutationContext) => ((await listPendingAdvancesFor(who, tripId)) ?? []).filter((a) => a.canDecide).length;
    expect(await Promise.all([prae(), ton(), guy(), mint()].map(waitingFor))).toEqual([2, 0, 0, 0]);
    // ต้น takes the role: all three are now theirs, แพร's own included.
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    expect(await Promise.all([prae(), ton(), guy(), mint()].map(waitingFor))).toEqual([0, 3, 0, 0]);
    // Once the Money holder decided the last one, S14 still opens for them, so the toast has somewhere to land.
    for (const a of (await listPendingAdvancesFor(ton(), tripId))!) await rejectAdvance.execute(ton(), { tripId, expenseId: a.expenseId, reason: "x" });
    expect(await listPendingAdvancesFor(ton(), tripId)).toEqual([]);
  });
});

describe("listMyAdvancesFor", () => {
  it("lists the viewer's own Advances, newest first, in every status, with what is paid back", async () => {
    const { tripId } = await newTrip();
    at("2027-01-01T05:00:00Z");
    const waiting = await guysAdvance(tripId, { title: "ข้าว", chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("มิ้นท์")] });
    at("2027-01-01T06:00:00Z");
    const rejected = await guysAdvance(tripId, { title: "ขนม" });
    await rejectAdvance.execute(prae(), { tripId, expenseId: rejected, reason: "ไม่ใช่ของทริป" });
    at("2027-01-01T07:00:00Z");
    const partly = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, partly, "100"));
    at("2027-01-01T08:00:00Z");
    const paidBack = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, paidBack, "500"));
    // Someone else's, and a Pool expense: never Guy's.
    await recordAdvance.execute(mint(), advance(tripId));
    await recordPoolExpense.execute(ton(), advance(tripId));

    const list = (await listMyAdvancesFor(guy(), tripId))!;
    expect(list.map((a) => a.expenseId)).toEqual([paidBack, partly, rejected, waiting]);
    const guy_ = { memberId: memberIdOf("Guy"), displayName: "Guy", isViewer: true };
    expect(list[3]).toEqual({
      expenseId: waiting,
      title: "ข้าว",
      satang: 50_000,
      category: expect.objectContaining({ categoryId: "transport" }),
      paidBy: guy_,
      recordedAt: "2027-01-01T05:00:00.000Z",
      shareCount: 2,
      status: "pending",
      ownMoney: false,
      repaidSatang: 0,
    });
    expect(list[2]).toEqual(expect.objectContaining({ status: "rejected", repaidSatang: 0, shareCount: 5 }));
    expect(list[1]).toEqual(expect.objectContaining({ status: "approved", repaidSatang: 10_000 }));
    expect(list[0]).toEqual(expect.objectContaining({ status: "approved", repaidSatang: 50_000 }));
  });

  it("never lists another Member's Advance, not even to the Trip creator or the Money holder", async () => {
    const { tripId } = await newTrip();
    const waiting = await guysAdvance(tripId);
    const rejected = await guysAdvance(tripId);
    await rejectAdvance.execute(prae(), { tripId, expenseId: rejected, reason: "ยอดผิด" });
    await approvedAdvance(tripId);
    const { expenseId: tons } = await recordAdvance.execute(ton(), advance(tripId));

    expect((await listMyAdvancesFor(ton(), tripId))!.map((a) => a.expenseId)).toEqual([tons]);
    expect(await listMyAdvancesFor(prae(), tripId)).toEqual([]);
    expect(await listMyAdvancesFor(mint(), tripId)).toEqual([]);
    expect((await listMyAdvancesFor(guy(), tripId))!.map((a) => a.expenseId)).toEqual(expect.arrayContaining([waiting, rejected]));
  });

  it("is null for anyone who isn't a Member, and still lists them, read-only, once the Trip is Closed", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    for (const who of [stranger(), as(null)]) expect(await listMyAdvancesFor(who, tripId)).toBeNull();
    expect(await listMyAdvancesFor(guy(), "not a trip id!")).toBeNull();

    closeTrip();
    expect((await listMyAdvancesFor(guy(), tripId))!.map((a) => a.expenseId)).toEqual([expenseId]);
    expect(await canRecordAdvanceFor(guy(), tripId)).toBe(false);
  });

  it("still lists a Left member's own Advances, read-only: they may record no new one (SUC-26)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    expect(await canRecordAdvanceFor(guy(), tripId)).toBe(true);
    fake.tables("members").find((m) => m.$id === memberIdOf("Guy"))!.leftAt = "2027-01-02T03:00:00.000Z";

    const list = (await listMyAdvancesFor(guy(), tripId))!;
    expect(list.map((a) => a.expenseId)).toEqual([expenseId]);
    expect(list[0]!.paidBy).toEqual(expect.objectContaining({ isViewer: true, isLeft: true }));
    expect(await canRecordAdvanceFor(guy(), tripId)).toBe(false);
  });
});

describe("getAdvanceFor and getNewAdvanceFor", () => {
  it("shows a waiting Advance to its payer, the Money holder and the Trip creator only, with what each may do", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordAdvance.execute(guy(), advance(tripId));
    expect(await getAdvanceFor(mint(), tripId, expenseId)).toBeNull();
    expect(await getAdvanceFor(stranger(), tripId, expenseId)).toBeNull();
    const mine = (await getAdvanceFor(guy(), tripId, expenseId))!;
    expect(mine.advance).toEqual(expect.objectContaining({ status: "pending", satang: 50_000, owedSatang: 50_000, repayments: [], chargedToAll: true }));
    expect(mine).toEqual(expect.objectContaining({ canEdit: true, canDelete: true, canDecide: false, canRepay: false, hasReceiptOrWaiver: false }));
    expect(await getAdvanceFor(prae(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDecide: true, canWaiveReceipt: true }));
    // The Trip creator reads it and may waive its Receipt, but doesn't decide it (PM, Jira SUC-84 12352 point 13).
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDecide: false, canWaiveReceipt: true }));
    await waiveReceipt.execute(ton(), { tripId, expenseId });
    expect(advanceRow(expenseId).receiptWaivedAt).toBeTruthy();

    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ยอดผิด" });
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.advance.decision).toEqual({ byName: "แพร", at: expect.any(String), reason: "ยอดผิด" });
    expect((await getAdvanceFor(ton(), tripId, expenseId))!.advance.status).toBe("rejected");
    expect(await getAdvanceFor(mint(), tripId, expenseId)).toBeNull();
  });

  it("shows an approved Advance to every Member; the Money holder may pay it back", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "100"));
    expect(await getAdvanceFor(mint(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canRepay: false }));
    expect(await getAdvanceFor(guy(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDelete: false }));
    const holder = (await getAdvanceFor(prae(), tripId, expenseId))!;
    expect(holder).toEqual(expect.objectContaining({ canEdit: true, canDelete: false, canRepay: true }));
    expect(holder.advance).toEqual(expect.objectContaining({ owedSatang: 40_000, repayments: [expect.objectContaining({ satang: 10_000 })] }));
    // A Pool expense's ID is not an Advance.
    const { expenseId: poolExpense } = await recordPoolExpense.execute(ton(), advance(tripId));
    expect(await getAdvanceFor(ton(), tripId, poolExpense)).toBeNull();
  });

  it("gives the form to any Member of an open Trip", async () => {
    const { tripId } = await newTrip();
    const form = (await getNewAdvanceFor(guy(), tripId))!;
    expect(form.members.map((m) => m.displayName)).toEqual(["ต้น", "แพร", "Guy", "มิ้นท์", "น้อง"]);
    expect(form.defaultCategoryId).toBe("food");
    expect(form).toEqual(expect.objectContaining({ approvers: { kind: "holder", name: "แพร" }, isCreatorOrHolder: false }));
    expect(await canRecordAdvanceFor(guy(), tripId)).toBe(true);
    expect(await getNewAdvanceFor(stranger(), tripId)).toBeNull();
    expect(await canRecordAdvanceFor(stranger(), tripId)).toBe(false);
    closeTrip();
    expect(await getNewAdvanceFor(guy(), tripId)).toBeNull();
    expect(await canRecordAdvanceFor(guy(), tripId)).toBe(false);
  });

  it("names who approves: the Money holder, never the Trip creator, and nobody for the Money holder's own", async () => {
    const { tripId } = await newTrip();
    const holder = (name: string) => ({ kind: "holder", name });
    expect((await getNewAdvanceFor(ton(), tripId))!).toEqual(expect.objectContaining({ approvers: holder("แพร"), isCreatorOrHolder: true }));
    expect((await getNewAdvanceFor(prae(), tripId))!.approvers).toEqual({ kind: "payerHoldsMoney" });
    const expenseId = await guysAdvance(tripId);
    for (const who of [guy(), ton(), prae()]) expect((await getAdvanceFor(who, tripId, expenseId))!.approvers).toEqual(holder("แพร"));
    // The role moves: so does the name, on the form and on the Advance that was already waiting.
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    expect((await getNewAdvanceFor(ton(), tripId))!.approvers).toEqual({ kind: "payerHoldsMoney" });
    expect((await getNewAdvanceFor(prae(), tripId))!.approvers).toEqual(holder("ต้น"));
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.approvers).toEqual(holder("ต้น"));
  });

  // ADR 0009 sections 2 and 5, test 40: the words differ on a Trip with no Trip account yet, the rule doesn't.
  it("names the Trip creator as holding the money for now on a Trip with no Trip account yet", () => {
    const member = (id: string, name: string, userId: string | null) => ({ $id: id, name, userId }) as Parameters<typeof approversViewOf>[1][number];
    const members = [member("m1", "ต้น", TON), member("m2", "แพร", PRAE), member("m3", "Guy", GUY)];
    const later = { creatorUserId: TON, holderId: "m1", hasTripAccount: false };
    expect(approversViewOf("m3", members, later)).toEqual({ kind: "creatorForNow", name: "ต้น" });
    // Their own can't be approved, whatever the Trip account says.
    expect(approversViewOf("m1", members, later)).toEqual({ kind: "payerHoldsMoney" });
    // A Trip account is set, or the Money holder is someone the Trip creator handed the role to: the chosen Money holder.
    expect(approversViewOf("m3", members, { ...later, hasTripAccount: true })).toEqual({ kind: "holder", name: "ต้น" });
    expect(approversViewOf("m3", members, { creatorUserId: TON, holderId: "m1" })).toEqual({ kind: "holder", name: "ต้น" });
    expect(approversViewOf("m3", members, { ...later, holderId: "m2" })).toEqual({ kind: "holder", name: "แพร" });
    // No Money holder who can act: nobody, and never a name.
    expect(approversViewOf("m3", members, { ...later, holderId: null })).toEqual({ kind: "nobody" });
    expect(approversViewOf("m3", [member("m1", "ต้น", null), members[2]!], later)).toEqual({ kind: "nobody" });
  });

  it("says nobody can approve an Advance in a Trip of one Member: its payer holds the money", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "เดี่ยว", destination: "Chiang Mai", startDate: "2027-04-03", endDate: "2027-04-05" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
    expect((await getNewAdvanceFor(ton(), tripId))!.approvers).toEqual({ kind: "payerHoldsMoney" });
    const expenseId = await holderPaidAdvance(tripId, ton());
    withReceipt(expenseId);
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ approvers: { kind: "payerHoldsMoney" }, canDecide: false }));
    await expect(approveAdvance.execute(ton(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances).toEqual([]);
  });

  it("gives the detail what its screen needs: the edit form, the Receipt and who may attach or waive it", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordAdvance.execute(guy(), advance(tripId, { note: "สนามบิน" }));
    const mine = (await getAdvanceFor(guy(), tripId, expenseId))!;
    expect(mine.viewer).toEqual({ memberId: memberIdOf("Guy"), displayName: "Guy", isViewer: true });
    expect(mine.advance).toEqual(expect.objectContaining({ isEdited: false, receipt: null, receiptWaiver: null, isIncomplete: true }));
    expect(mine).toEqual(expect.objectContaining({ canAttachReceipt: true, canWaiveReceipt: false }));
    expect(mine.form).toEqual(
      expect.objectContaining({
        initial: { title: "ค่าแท็กซี่", satang: 50_000, spentOn: "2027-01-01", categoryId: "transport", note: "สนามบิน", chargedTo: "all" },
        canAddCategory: false,
      }),
    );
    expect(mine.form!.members.map((m) => m.displayName)).toEqual(["ต้น", "แพร", "Guy", "มิ้นท์", "น้อง"]);
    const holder = (await getAdvanceFor(prae(), tripId, expenseId))!;
    expect(holder).toEqual(expect.objectContaining({ canWaiveReceipt: true, canAttachReceipt: true, form: null }));

    await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "450" }), expenseId });
    withReceipt(expenseId);
    const edited = (await getAdvanceFor(prae(), tripId, expenseId))!;
    expect(edited.advance).toEqual(
      expect.objectContaining({ isEdited: true, receipt: { imageSrc: `/api/trips/${tripId}/expenses/${expenseId}/receipt` }, isIncomplete: false }),
    );
    expect(edited.canWaiveReceipt).toBe(false);

    // Approved: the Receipt is what it was approved on.
    await approveAdvance.execute(prae(), { tripId, expenseId });
    for (const who of [guy(), ton(), prae()]) {
      expect(await getAdvanceFor(who, tripId, expenseId)).toEqual(expect.objectContaining({ canAttachReceipt: false, canWaiveReceipt: false }));
    }
    // Only the Money holder edits it now; the Trip creator gets no form.
    expect((await getAdvanceFor(prae(), tripId, expenseId))!.form).toEqual(expect.objectContaining({ canAddCategory: true }));
    expect((await getAdvanceFor(ton(), tripId, expenseId))!.form).toBeNull();
  });

  it("says who paid each repayment back", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "100"));
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.advance.repayments).toEqual([
      { repaymentId: expect.any(String), satang: 10_000, paidOn: "2027-01-01", recordedBy: { memberId: memberIdOf("แพร"), displayName: "แพร" }, method: "transfer" },
    ]);
  });
});

describe("what the screens get back", () => {
  it("updateAdvance says when an edit sent a rejected Advance back to wait", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    expect(await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "400" }), expenseId })).toEqual({ resubmitted: false });
    await rejectAdvance.execute(prae(), { tripId, expenseId, reason: "ยอดผิด" });
    expect(await updateAdvance.execute(guy(), { ...advance(tripId, { amount: "450" }), expenseId })).toEqual({ resubmitted: true });
  });

  it("deleteAdvance hands back the Receipt photo to remove", async () => {
    const { tripId } = await newTrip();
    const expenseId = await guysAdvance(tripId);
    expect(await deleteAdvance.execute(guy(), { tripId, expenseId })).toEqual({ receiptFileId: "receipt-file-1" });
    const { expenseId: bare } = await recordAdvance.execute(guy(), advance(tripId));
    expect(await deleteAdvance.execute(guy(), { tripId, expenseId: bare })).toEqual({ receiptFileId: null });
  });

  it("listPendingAdvancesFor gives S14 each share and the Receipt facts", async () => {
    const { tripId } = await newTrip();
    const withPhoto = await guysAdvance(tripId, { amount: "0.07", chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("ต้น")] });
    const { expenseId: waived } = await recordAdvance.execute(mint(), advance(tripId));
    withWaiver(waived);
    const [first, second] = (await listPendingAdvancesFor(ton(), tripId))!;
    expect(first).toEqual(
      expect.objectContaining({
        expenseId: withPhoto,
        shares: [
          { memberId: memberIdOf("ต้น"), satang: 4 },
          { memberId: memberIdOf("Guy"), satang: 3 },
        ],
        receipt: { imageSrc: `/api/trips/${tripId}/expenses/${withPhoto}/receipt` },
        receiptWaived: false,
      }),
    );
    expect(second).toEqual(expect.objectContaining({ expenseId: waived, receipt: null, receiptWaived: true }));
  });
});

/**
 * ADR 0009 section 5. ต้น's Trip as a new Trip starts: ต้น is Trip creator and Money holder; แพร, Guy,
 * มิ้นท์ joined; น้อง is name-only. Nobody else has a role, and "never the payer" wins over every rule.
 */
describe("when the Trip creator is also the Money holder", () => {
  async function tonHoldsTheMoney() {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "เขาใหญ่", destination: "Khao Yai", startDate: "2027-04-03", endDate: "2027-04-05" },
      look: { code: "KYI", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites")[0]!.token as string;
    for (const who of [prae(), guy(), mint()]) await joinTrip.execute(who, { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
    return { tripId };
  }
  const balancesOf = async (tripId: string) => {
    const { balances } = (await listBalancesFor(guy(), tripId))!;
    return Object.fromEntries([...balances].map(([id, b]) => [fake.tables("members").find((m) => m.$id === id)!.name, b.balanceSatang]));
  };

  it("approves another Member's Advance through the same rule, and it counts in Balances", async () => {
    const { tripId } = await tonHoldsTheMoney();
    const expenseId = await guysAdvance(tripId);
    const waiting = await balancesOf(tripId);
    for (const who of [guy(), prae(), mint(), stranger(), as(null)]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await balancesOf(tripId)).toEqual(waiting);
    await approveAdvance.execute(ton(), { tripId, expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ advanceStatus: "approved", decidedByMemberId: memberIdOf("ต้น"), decidedByName: "ต้น" }));
    // Guy's ฿500 split across 5: ฿100 each. Guy: +500 - 100; everyone else -100.
    expect(await balancesOf(tripId)).toEqual({ ต้น: -10_000, แพร: -10_000, Guy: 40_000, มิ้นท์: -10_000, น้อง: -10_000 });
  });

  it("leaves their own Advance with nobody to approve or reject it: it waits and counts for nobody", async () => {
    const { tripId } = await tonHoldsTheMoney();
    const before = await balancesOf(tripId);
    const expenseId = await holderPaidAdvance(tripId, ton());
    withReceipt(expenseId);
    for (const who of [ton(), prae(), guy(), mint(), stranger(), as(null)]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectAdvance.execute(who, { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(advanceRow(expenseId).advanceStatus).toBe("pending");
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances).toEqual([]);
    expect(await balancesOf(tripId)).toEqual(before);
    expect(changes().map((c) => c.action)).toEqual(["advance_recorded"]);
  });

  it("offers nobody the approve or reject button on it, and says why", async () => {
    const { tripId } = await tonHoldsTheMoney();
    const expenseId = await holderPaidAdvance(tripId, ton());
    withReceipt(expenseId);
    // The payer: sees it, edits and deletes it, never decides it.
    expect((await listPendingAdvancesFor(ton(), tripId))!.map((a) => [a.expenseId, a.canDecide])).toEqual([[expenseId, false]]);
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(
      expect.objectContaining({ canDecide: false, canEdit: true, canDelete: true, approvers: { kind: "payerHoldsMoney" } }),
    );
    // Every other Member has neither role: no S14, and the Advance stays out of sight until it counts.
    const bucket = fakeSlipImages();
    bucket.files.set("receipt-file-1", new Uint8Array([1]));
    for (const who of [prae(), guy(), mint(), stranger()]) {
      expect(await listPendingAdvancesFor(who, tripId)).toBeNull();
      expect(await getAdvanceFor(who, tripId, expenseId)).toBeNull();
      expect(await getReceiptImageFor(who, bucket.images, tripId, expenseId)).toBeNull();
    }
    expect(await getReceiptImageFor(ton(), bucket.images, tripId, expenseId)).toBeInstanceOf(Uint8Array);
  });

  it("lets the payer delete it, the way out the screen names", async () => {
    const { tripId } = await tonHoldsTheMoney();
    const expenseId = await holderPaidAdvance(tripId, ton());
    await deleteAdvance.execute(ton(), { tripId, expenseId });
    expect(fake.tables("pool_expenses").filter((e) => e.$id === expenseId)).toEqual([]);
  });

  it("can't be approved once the role moves to its payer either, and can again once it moves on", async () => {
    const { tripId } = await tonHoldsTheMoney();
    const expenseId = await guysAdvance(tripId);
    const wallet = fake.tables("pool_wallets")[0]!;
    wallet.moneyHolderMemberId = memberIdOf("Guy");
    for (const who of [ton(), guy(), prae()]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    // The Trip creator still reads it, and is told nobody can approve it.
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ canDecide: false, approvers: { kind: "payerHoldsMoney" } }));
    expect((await listPendingAdvancesFor(ton(), tripId))!.map((a) => a.canDecide)).toEqual([false]);
    expect((await listPendingAdvancesFor(guy(), tripId))!.map((a) => a.canDecide)).toEqual([false]);
    wallet.moneyHolderMemberId = memberIdOf("แพร");
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId).advanceStatus).toBe("approved");
  });
});

/**
 * ADR 0009 section 5, "Advances that are pending when this ships": the rule applies to them from the
 * deploy, with no data change, because nothing on an Advance names its approver. These rows are written
 * straight into the tables with the fields recordAdvance stored under the old rule (Trip creator or
 * Money holder approves; any other Member when the payer is both).
 */
describe("Advances stored before the Money holder rule", () => {
  const DB = { databaseId: DATABASE_ID };
  let stored = 0;
  /** A ฿500 Advance by `payer`, split across all 5 Members, with a Receipt, as the old rule left it. */
  async function storedAdvance(tripId: string, payer: string, status: Record<string, unknown> = { advanceStatus: "pending" }) {
    const expenseId = `stored-${++stored}`;
    const payerId = memberIdOf(payer);
    await fake.db.createRow({
      ...DB,
      tableId: "pool_expenses",
      rowId: expenseId,
      data: {
        tripId,
        title: "ค่าแท็กซี่",
        amountSatang: 50_000,
        spentOn: "2027-01-01",
        categoryId: "transport",
        note: "",
        recordedByMemberId: payerId,
        paidByMemberId: payerId,
        receiptFileId: "receipt-file-1",
        ...status,
      },
    });
    for (const m of fake.tables("members").filter((m) => m.tripId === tripId)) {
      await fake.db.createRow({ ...DB, tableId: "pool_expense_shares", rowId: `${expenseId}-${m.$id}`.slice(0, 36), data: { tripId, expenseId, memberId: m.$id, amountSatang: 10_000 } });
    }
    return expenseId;
  }
  /** ต้น's Trip with no second role: ต้น is Trip creator and Money holder. */
  async function tripWhereTonIsBoth() {
    const { tripId } = await newTrip();
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    return tripId;
  }

  it("paid by a Member with neither role: only the Money holder approves now, the Trip creator no longer can", async () => {
    const { tripId } = await newTrip();
    const expenseId = await storedAdvance(tripId, "Guy");
    await expect(approveAdvance.execute(ton(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(rejectAdvance.execute(ton(), { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ canDecide: false, approvers: { kind: "holder", name: "แพร" } }));
    await approveAdvance.execute(prae(), { tripId, expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ advanceStatus: "approved", decidedByMemberId: memberIdOf("แพร") }));
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances.map((a) => a.amountSatang)).toEqual([50_000]);
  });

  it("paid by the person who is both, waiting for any other Member: nobody approves it; they delete it", async () => {
    const tripId = await tripWhereTonIsBoth();
    const expenseId = await storedAdvance(tripId, "ต้น");
    for (const who of [ton(), prae(), guy(), mint()]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectAdvance.execute(who, { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ canDecide: false, canDelete: true, approvers: { kind: "payerHoldsMoney" } }));
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances).toEqual([]);
    await deleteAdvance.execute(ton(), { tripId, expenseId });
    expect(fake.tables("pool_expenses").filter((e) => e.$id === expenseId)).toEqual([]);
  });

  it("paid by a Money holder who is not the Trip creator, waiting for the Trip creator: the same", async () => {
    const { tripId } = await newTrip();
    const expenseId = await storedAdvance(tripId, "แพร");
    for (const who of [ton(), prae(), guy(), mint()]) {
      await expect(approveAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectAdvance.execute(who, { tripId, expenseId, reason: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    for (const who of [ton(), prae()]) {
      expect(await getAdvanceFor(who, tripId, expenseId)).toEqual(expect.objectContaining({ canDecide: false, approvers: { kind: "payerHoldsMoney" } }));
    }
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances).toEqual([]);
    await deleteAdvance.execute(prae(), { tripId, expenseId });
    expect(fake.tables("pool_expenses").filter((e) => e.$id === expenseId)).toEqual([]);
  });

  it("keeps one the Trip creator approved under the old rule approved and counted", async () => {
    const { tripId } = await newTrip();
    const decided = { advanceStatus: "approved", decidedByMemberId: memberIdOf("ต้น"), decidedByName: "ต้น", decidedAt: "2026-12-01T03:00:00.000Z" };
    const expenseId = await storedAdvance(tripId, "Guy", decided);
    expect((await listApprovedAdvanceRecords(fake.db, tripId)).advances.map((a) => a.amountSatang)).toEqual([50_000]);
    expect((await getAdvanceFor(mint(), tripId, expenseId))!.advance).toEqual(expect.objectContaining({ status: "approved" }));
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining(decided));
  });
});

// ---------------------------------------------------------------- SUC-84 PR 2: own-money costs (ADR 0009 sections 1 to 3)

/** A ฿600 own-money cost, split across all 5 Members: ฿120 each. */
const ownCost = (tripId: string, patch: Record<string, unknown> = {}) => advance(tripId, { title: "มัดจำที่พัก", amount: "600", categoryId: "stay", ...patch });
const balanceByName = async (tripId: string) => {
  const { balances } = (await listBalancesFor(guy(), tripId))!;
  return Object.fromEntries([...balances].map(([id, b]) => [fake.tables("members").find((m) => m.$id === id)!.name, b.balanceSatang]));
};
/** แพร (the Money holder) records an own-money cost. */
async function praesCost(tripId: string, patch: Record<string, unknown> = {}) {
  const { expenseId } = await recordOwnMoneyCost.execute(prae(), ownCost(tripId, patch));
  return expenseId;
}
const ownChanges = () => fake.tables("change_history").filter((c) => String(c.action).startsWith("own_money_cost_"));
const holderIs = (name: string) => {
  fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf(name);
};

describe("recordOwnMoneyCost", () => {
  // Tests 1, 3 and 4.
  // Balance breakdown: the cost reads as the Member's own money, for the payer and for each Member who shares it.
  it("is named own money in the Balance breakdown, for the payer and for those who share it, and an Advance is not", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    const own = (await getBalanceFor(prae(), tripId, memberIdOf("แพร")))!.items.find((i) => i.kind === "advance");
    expect(own).toMatchObject({ kind: "advance", satang: 60_000, advance: { expenseId, ownMoney: true, shareCount: 5 } });
    const share = (await getBalanceFor(guy(), tripId, memberIdOf("Guy")))!.items.find((i) => i.kind === "advanceShare");
    expect(share).toMatchObject({ kind: "advanceShare", satang: 12_000, advance: { expenseId, ownMoney: true, paidByName: "แพร" } });
    // An ordinary approved Advance keeps its Advance words: no flag.
    const plain = await approvedAdvance(tripId);
    const item = (await getBalanceFor(guy(), tripId, memberIdOf("Guy")))!.items.find((i) => i.kind === "advanceShare" && i.advance.expenseId === plain);
    expect(item).toBeTruthy();
    expect(item!.kind === "advanceShare" && item!.advance.ownMoney).toBeUndefined();
  });

  it("records the Money holder's own-money cost as theirs; it counts at once, with nobody to approve it", async () => {
    const { tripId } = await newTrip();
    const poolBefore = await poolFigures(tripId);
    at("2027-01-01T05:00:00Z");
    const { expenseId } = await recordOwnMoneyCost.execute(prae(), ownCost(tripId, { note: "จ่ายเงินสด" }));
    expect(advanceRow(expenseId)).toEqual(
      expect.objectContaining({
        tripId,
        title: "มัดจำที่พัก",
        amountSatang: 60_000,
        categoryId: "stay",
        note: "จ่ายเงินสด",
        recordedByMemberId: memberIdOf("แพร"),
        paidByMemberId: memberIdOf("แพร"),
        advanceStatus: "approved",
        ownMoney: true,
      }),
    );
    // Nobody decided it.
    for (const key of ["decidedByMemberId", "decidedByName", "decidedAt", "rejectReason"]) expect(advanceRow(expenseId)[key] ?? null).toBeNull();
    expect(sharesOf(expenseId)).toEqual({ ต้น: 12_000, แพร: 12_000, Guy: 12_000, มิ้นท์: 12_000, น้อง: 12_000 });
    // Counts at once: the payer is owed it, each Member owes a share. The Pool wallet doesn't move.
    expect(await balanceByName(tripId)).toEqual({ ต้น: 988_000, แพร: 48_000, Guy: -12_000, มิ้นท์: -12_000, น้อง: -12_000 });
    // The Pool log lists it as a row, which adds to no total and to neither direction; the Trip home shows nothing new.
    const after = await poolFigures(tripId);
    expect(after.entries).toEqual(["ownMoneyCost", ...poolBefore.entries]);
    expect({ ...after, entries: poolBefore.entries }).toEqual(poolBefore);
    expect(ownChanges()).toEqual([expect.objectContaining({ action: "own_money_cost_added", targetId: expenseId, memberId: memberIdOf("แพร") })]);
    expect(fake.openTransactions()).toBe(0);
  });

  // Test 2.
  it("is for the current Money holder only: not the Trip creator, a Member, a Left holder or a stranger", async () => {
    const { tripId } = await newTrip();
    for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
      await expect(recordOwnMoneyCost.execute(who, ownCost(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    }
    fake.tables("members").find((m) => m.$id === memberIdOf("แพร"))!.leftAt = "2027-01-02T03:00:00.000Z";
    await expect(recordOwnMoneyCost.execute(prae(), ownCost(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")).toEqual([]);
    fake.tables("members").find((m) => m.$id === memberIdOf("แพร"))!.leftAt = null;
    closeTrip();
    await expect(recordOwnMoneyCost.execute(prae(), ownCost(tripId))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("checks the role again in run: someone who stopped being the Money holder after authorize is refused", async () => {
    const { tripId } = await newTrip();
    // The role moves to ต้น right after authorize read the Trip's roles.
    let reads = 0;
    const db = new Proxy(fake.db, {
      get(target, key, receiver) {
        if (key !== "listRows") return Reflect.get(target, key, receiver);
        return async (args: { tableId: string }) => {
          const result = await target.listRows(args as never);
          if (args.tableId === "pool_wallets" && ++reads === 1) holderIs("ต้น");
          return result;
        };
      },
    });
    const run = recordOwnMoneyCost.execute({ actor: { userId: PRAE, name: "แพร" }, db }, ownCost(tripId));
    await expect(run).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  // Test 3.
  it("takes the payer, the status and the flag from the server: an input that names one is refused", async () => {
    const { tripId } = await newTrip();
    for (const extra of [{ paidByMemberId: memberIdOf("Guy") }, { advanceStatus: "pending" }, { ownMoney: false }, { recordedByMemberId: memberIdOf("Guy") }]) {
      await expect(recordOwnMoneyCost.execute(prae(), { ...ownCost(tripId), ...extra })).rejects.toBeInstanceOf(InvalidInputError);
    }
    expect(fake.tables("pool_expenses")).toEqual([]);
    // The fields are checked like a Pool expense's.
    expect(await issuesOf(recordOwnMoneyCost.execute(prae(), ownCost(tripId, { amount: "0" })))).toEqual([expect.objectContaining({ path: "amount" })]);
  });

  // Test 1: only recordOwnMoneyCost sets the flag.
  it("sets the flag nowhere else: no Advance becomes an own-money cost, and an own-money cost stays one", async () => {
    const { tripId } = await newTrip();
    const advanceId = await approvedAdvance(tripId);
    await updateAdvance.execute(prae(), { ...advance(tripId, { amount: "400" }), expenseId: advanceId });
    expect(advanceRow(advanceId).ownMoney ?? null).toBeNull();
    const costId = await praesCost(tripId);
    await updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "700" }), expenseId: costId });
    expect(advanceRow(costId)).toEqual(expect.objectContaining({ ownMoney: true, advanceStatus: "approved", paidByMemberId: memberIdOf("แพร") }));
  });

  // Test 6.
  it("is the Money holder's way in: recordAdvance refuses the current Money holder, and everyone else still records one", async () => {
    const { tripId } = await newTrip();
    const issues = await issuesOf(recordAdvance.execute(prae(), advance(tripId)));
    expect(issues).toEqual([{ path: "paidBy", code: "money_holder" }]);
    expect(fake.tables("pool_expenses")).toEqual([]);
    await recordAdvance.execute(ton(), advance(tripId));
    await recordAdvance.execute(guy(), advance(tripId));
    expect(fake.tables("pool_expenses")).toHaveLength(2);
  });

  // Test 40: a "decide later" Trip, where the Trip creator holds the role.
  it("lets the Trip creator record one as the current Money holder when they hold the role", async () => {
    const { tripId } = await newTrip();
    holderIs("ต้น");
    const { expenseId } = await recordOwnMoneyCost.execute(ton(), ownCost(tripId));
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ ownMoney: true, advanceStatus: "approved", paidByMemberId: memberIdOf("ต้น") }));
    // แพร, no longer the holder, can't; and ต้น can't record an Advance of their own.
    await expect(recordOwnMoneyCost.execute(prae(), ownCost(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordAdvance.execute(ton(), advance(tripId))).rejects.toBeInstanceOf(InvalidInputError);
    // They approve another Member's Advance, as before.
    const guys = await guysAdvance(tripId);
    await approveAdvance.execute(ton(), { tripId, expenseId: guys });
    expect(advanceRow(guys).advanceStatus).toBe("approved");
  });

  // Test 5: every Member sees it.
  it("shows every Member the cost and its Receipt, and a stranger nothing", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    for (const who of [ton(), guy(), mint()]) {
      const view = await getAdvanceFor(who, tripId, expenseId);
      expect(view).toEqual(expect.objectContaining({ canDecide: false, canRepay: false, canEdit: false, canDelete: false }));
      expect(view!.advance).toEqual(expect.objectContaining({ status: "approved", ownMoney: true, receipt: null, paidBy: expect.objectContaining({ displayName: "แพร" }) }));
    }
    expect(await getAdvanceFor(stranger(), tripId, expenseId)).toBeNull();
    const bucket = fakeSlipImages();
    bucket.files.set("receipt-file-1", new Uint8Array([1]));
    expect(await getReceiptImageFor(guy(), bucket.images, tripId, expenseId)).toBeNull();
    withReceipt(expenseId);
    expect(await getReceiptImageFor(guy(), bucket.images, tripId, expenseId)).toBeInstanceOf(Uint8Array);
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.advance.receipt).not.toBeNull();
    expect((await listMyAdvancesFor(prae(), tripId))![0]).toEqual(expect.objectContaining({ expenseId, ownMoney: true, status: "approved" }));
  });

  // Test 7.
  it("takes its Receipt after it counts, and nobody waives it", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    const jpeg = new Uint8Array(await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).jpeg().toBuffer());
    expect((await getAdvanceFor(prae(), tripId, expenseId))!.canAttachReceipt).toBe(true);
    const bucket = fakeSlipImages();
    await attachReceipt({ images: bucket.images }).execute(prae(), { tripId, expenseId, image: jpeg });
    expect(advanceRow(expenseId).receiptFileId).toBeTruthy();
    // Once it has a Receipt, nobody replaces it: not even the payer (the photo is wrong: delete and record again).
    await expect(attachReceipt({ images: bucket.images }).execute(prae(), { tripId, expenseId, image: jpeg })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getAdvanceFor(prae(), tripId, expenseId))!.canAttachReceipt).toBe(false);
    // Nobody waives it, the payer least.
    advanceRow(expenseId).receiptFileId = null;
    await expect(waiveReceipt.execute(prae(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(waiveReceipt.execute(ton(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    // An Advance approved from the waiting state is still locked.
    const approved = await approvedAdvance(tripId);
    await expect(attachReceipt({ images: bucket.images }).execute(guy(), { tripId, expenseId: approved, image: jpeg })).rejects.toBeInstanceOf(ForbiddenError);
  });

  // Security #292: attaching follows the edit rule, so it never reaches someone barred from changing the cost.
  describe("its Receipt is attached only by whoever may change the cost (security #292)", () => {
    const jpegOf = async () => new Uint8Array(await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).jpeg().toBuffer());
    const attach = async (who: MutationContext, tripId: string, expenseId: string) =>
      attachReceipt({ images: fakeSlipImages().images }).execute(who, { tripId, expenseId, image: await jpegOf() });

    it("while the payer holds the money: the payer alone; not the Trip creator, not another Member", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
        await expect(attach(who, tripId, expenseId)).rejects.toBeInstanceOf(ForbiddenError);
        expect(advanceRow(expenseId).receiptFileId ?? null).toBeNull();
      }
      expect((await getAdvanceFor(ton(), tripId, expenseId))!.canAttachReceipt).toBe(false);
      await attach(prae(), tripId, expenseId);
      expect(advanceRow(expenseId).receiptFileId).toBeTruthy();
    });

    it("after the role moved: the Trip creator and the new Money holder; not the former holder who paid, not another Member", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      holderIs("Guy");
      for (const who of [prae(), mint(), stranger()]) {
        await expect(attach(who, tripId, expenseId)).rejects.toBeInstanceOf(ForbiddenError);
      }
      expect((await getAdvanceFor(prae(), tripId, expenseId))!.canAttachReceipt).toBe(false);
      expect((await getAdvanceFor(ton(), tripId, expenseId))!.canAttachReceipt).toBe(true);
      await attach(guy(), tripId, expenseId);
      expect(advanceRow(expenseId).receiptFileId).toBeTruthy();
    });

    it("once it has a Receipt it is not replaced by anyone, the old photo stays, and no change is written", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      await attach(prae(), tripId, expenseId);
      const kept = advanceRow(expenseId).receiptFileId;
      const changes = fake.tables("change_history").length;
      holderIs("Guy");
      for (const who of [prae(), ton(), guy(), mint()]) {
        await expect(attach(who, tripId, expenseId)).rejects.toBeInstanceOf(ForbiddenError);
      }
      expect(advanceRow(expenseId).receiptFileId).toBe(kept);
      expect(fake.tables("change_history")).toHaveLength(changes);
    });
  });

  // Section 3: who edits and deletes while the payer holds the money.
  it("is changed by its payer alone while they hold the money: not the Trip creator, not another Member", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
      await expect(updateAdvance.execute(who, { ...ownCost(tripId, { amount: "1" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteAdvance.execute(who, { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await getAdvanceFor(ton(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDelete: false }));
    expect(await getAdvanceFor(prae(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: true, canDelete: true }));
  });

  // Test 9.
  it("writes each edit and delete into the Change history, naming each changed field, in the same transaction", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    await updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "700", title: "มัดจำโรงแรม" }), expenseId });
    expect(advanceRow(expenseId)).toEqual(expect.objectContaining({ amountSatang: 70_000, advanceStatus: "approved", ownMoney: true }));
    expect(ownChanges().map((c) => c.action)).toEqual(["own_money_cost_added", "own_money_cost_edited"]);
    const edited = JSON.parse(ownChanges()[1]!.fields as string) as Array<{ field: string; before?: unknown; after?: unknown; memberId?: string }>;
    expect(edited).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "title", before: "มัดจำที่พัก", after: "มัดจำโรงแรม" }),
        expect.objectContaining({ field: "amountSatang", before: 60_000, after: 70_000 }),
      ]),
    );
    // The row names whose cost it is, for the screen to name the payer.
    expect(edited).toContainEqual({ field: "payer", memberId: memberIdOf("แพร") });
    await deleteAdvance.execute(prae(), { tripId, expenseId });
    const last = ownChanges().at(-1)!;
    expect(last).toEqual(expect.objectContaining({ action: "own_money_cost_deleted", targetId: expenseId }));
    expect(JSON.parse(last.fields as string)).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "amountSatang", before: 70_000 }), { field: "payer", memberId: memberIdOf("แพร") }]),
    );
    expect(changes().filter((c) => ["advance_updated", "advance_deleted"].includes(String(c.action)))).toEqual([]);
    expect(fake.tables("pool_expenses")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  // Test 9 (the take-back half; PR 3 writes the rows, one stands in here).
  it("can't be deleted once any of it was taken back, nor lowered below that; exactly that amount is allowed", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    await fake.db.createRow({
      databaseId: DATABASE_ID,
      tableId: "advance_repayments",
      rowId: "taken-1",
      data: { tripId, expenseId, memberId: memberIdOf("แพร"), amountSatang: 25_000, paidOn: "2027-01-02", recordedByMemberId: memberIdOf("แพร") },
    });
    await expect(deleteAdvance.execute(prae(), { tripId, expenseId })).rejects.toMatchObject({ issues: [{ path: "expenseId", code: "repaid" }] });
    expect(await issuesOf(updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "249.99" }), expenseId }))).toEqual([{ path: "amount", code: "below_repaid" }]);
    await updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "250" }), expenseId });
    expect(advanceRow(expenseId).amountSatang).toBe(25_000);
  });

  // Tests 8 and 35: the role moves.
  it("after the role moves: the old holder's cost still counts, and only the Trip creator or the new holder changes it, never the payer", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    holderIs("Guy");
    // Still counted in the old holder's Balance.
    expect((await balanceByName(tripId))["แพร"]).toBe(48_000);
    // The payer can't change it any more; ต้น (Trip creator) and Guy (the Money holder) can; a plain Member can't.
    await expect(updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "9,999" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteAdvance.execute(prae(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateAdvance.execute(mint(), { ...ownCost(tripId, { amount: "9,999" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getAdvanceFor(prae(), tripId, expenseId)).toEqual(expect.objectContaining({ canEdit: false, canDelete: false, canRepay: false }));
    // The new holder can't pay it back early.
    await expect(recordAdvanceRepayment.execute(guy(), repay(tripId, expenseId, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getAdvanceFor(guy(), tripId, expenseId))!.canRepay).toBe(false);
    await updateAdvance.execute(ton(), { ...ownCost(tripId, { amount: "500" }), expenseId });
    // The edit by someone else names the payer.
    const edit = ownChanges().at(-1)!;
    expect(edit).toEqual(expect.objectContaining({ action: "own_money_cost_edited", memberId: memberIdOf("ต้น") }));
    expect(JSON.parse(edit.fields as string)).toContainEqual({ field: "payer", memberId: memberIdOf("แพร") });
    await deleteAdvance.execute(guy(), { tripId, expenseId });
    expect(ownChanges().at(-1)).toEqual(expect.objectContaining({ action: "own_money_cost_deleted", memberId: memberIdOf("Guy") }));
  });

  // Test 35.
  it("never lets a payer who is also the Trip creator change their own cost once the role moved on", async () => {
    const { tripId } = await newTrip();
    holderIs("ต้น");
    const { expenseId } = await recordOwnMoneyCost.execute(ton(), ownCost(tripId));
    // While ต้น holds the money, only ต้น (the payer) changes it.
    await expect(updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "1" }), expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    holderIs("แพร");
    for (const change of [
      () => updateAdvance.execute(ton(), { ...ownCost(tripId, { amount: "9,999" }), expenseId }),
      () => deleteAdvance.execute(ton(), { tripId, expenseId }),
    ]) {
      await expect(change()).rejects.toBeInstanceOf(ForbiddenError);
    }
    await updateAdvance.execute(prae(), { ...ownCost(tripId, { amount: "100" }), expenseId });
    expect(advanceRow(expenseId).amountSatang).toBe(10_000);
  });

  it("is never paid back early, also not by a Money holder who is not its payer", async () => {
    const { tripId } = await newTrip();
    const expenseId = await praesCost(tripId);
    holderIs("ต้น");
    await expect(recordAdvanceRepayment.execute(ton(), repay(tripId, expenseId, "1"))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("advance_repayments")).toEqual([]);
  });
});

// ---------------------------------------------------------------- SUC-84 PR 3: the take-back (ADR 0009 sections 4 and 6)

describe("takeBackFromPool", () => {
  const ZERO_VERSION = "0000000000000000";
  /** The version a screen the person just opened would bind (getTakeBackFor), or one that matches nothing. */
  const seenBy = async (who: MutationContext, tripId: string) => (await getTakeBackFor(who, tripId))?.version ?? ZERO_VERSION;
  const takeBack = async (who: MutationContext, tripId: string, amount: string, version?: string) =>
    takeBackFromPool.execute(who, { tripId, amount, version: version ?? (await seenBy(who, tripId)) });
  const takeBackRows = () => fake.tables("advance_repayments").filter((r) => r.takeBackId);
  const takeBackChanges = () => fake.tables("change_history").filter((c) => c.action === "pool_take_back");
  const praeActor = { userId: PRAE, name: "แพร" };
  /** A cost row written straight into the table: amount in satang, older ones first (`at` moves the clock). */
  async function storeCost(tripId: string, id: string, amountSatang: number, payer = "แพร") {
    await fake.db.createRow({
      databaseId: DATABASE_ID,
      tableId: "pool_expenses",
      rowId: id,
      data: {
        tripId,
        title: id,
        amountSatang,
        spentOn: "2027-01-01",
        categoryId: "stay",
        note: "",
        recordedByMemberId: memberIdOf(payer),
        paidByMemberId: memberIdOf(payer),
        advanceStatus: "approved",
        ownMoney: true,
      },
    });
  }
  /** A take-back row as the data layer writes it (what an edit or delete that slipped past the guard would leave under it). */
  async function storeTakeBack(tripId: string, rowId: string, expenseId: string, amountSatang: number) {
    await fake.db.createRow({
      databaseId: DATABASE_ID,
      tableId: "advance_repayments",
      rowId,
      data: { tripId, expenseId, memberId: memberIdOf("แพร"), amountSatang, paidOn: "2027-01-02", recordedByMemberId: memberIdOf("แพร"), takeBackId: rowId },
    });
  }
  const startSettlement = (tripId: string) =>
    fake.db.createRow({ databaseId: DATABASE_ID, tableId: "settlements", rowId: tripId, data: { tripId, startedAt: "2027-01-10T00:00:00.000Z", startedByMemberId: memberIdOf("ต้น") } });
  /** The Pool wallet down to `leftSatang` (below 0: a Shortfall): a Pool expense takes the rest of the ฿10,000. */
  const spendPoolDownTo = async (tripId: string, leftSatang: number) =>
    recordPoolExpense.execute(prae(), advance(tripId, { title: "ค่าที่พัก", amount: ((1_000_000 - leftSatang) / 100).toFixed(2) }));

  // Test 10.
  describe("the most allowed (test 10)", () => {
    it("is what the Pool owes, when the Pool wallet holds more", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 60_000, walletSatang: 1_000_000, mostSatang: 60_000, limit: "owed" });
      await expect(takeBack(prae(), tripId, "600.01")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      expect(takeBackRows()).toEqual([]);
      await takeBack(prae(), tripId, "600");
      expect(takeBackRows().map((r) => r.amountSatang)).toEqual([60_000]);
    });

    it("is what the Pool wallet holds, when that is less", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      await spendPoolDownTo(tripId, 30_000);
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 60_000, walletSatang: 30_000, mostSatang: 30_000, limit: "wallet" });
      await expect(takeBack(prae(), tripId, "300.01")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      await takeBack(prae(), tripId, "300");
      // The Pool wallet is 0 and still owes the rest: no Shortfall made by the take-back.
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 30_000, walletSatang: 0, mostSatang: 0 });
      expect((await getPoolLogFor(guy(), tripId))!.totals).toMatchObject({ poolSatang: 0, shortfallSatang: 0 });
    });

    it("is 0 while there is a Shortfall", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      await spendPoolDownTo(tripId, -50_000);
      expect((await getPoolLogFor(guy(), tripId))!.totals.shortfallSatang).toBe(50_000);
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ walletSatang: 0, mostSatang: 0 });
      await expect(takeBack(prae(), tripId, "0.01")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      expect(takeBackRows()).toEqual([]);
    });

    it("is exact to the satang: the whole amount goes through, one satang over is refused", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId, { amount: "600.07" });
      await expect(takeBack(prae(), tripId, "600.08")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      await takeBack(prae(), tripId, "600.07");
      expect(takeBackRows().map((r) => r.amountSatang)).toEqual([60_007]);
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
    });

    it("takes the amount as the person typed it only: nothing under 1 satang, no text that isn't an amount", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      for (const amount of ["0", "0.001", "", "abc", "-5"]) {
        await expect(takeBack(prae(), tripId, amount)).rejects.toBeInstanceOf(InvalidInputError);
      }
      expect(takeBackRows()).toEqual([]);
    });
  });

  // Test 12.
  it("covers the oldest costs first: three costs with odd satang, rows that add up to the amount, none over what its cost is owed (test 12)", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T03:00:00Z");
    await storeCost(tripId, "cost-a", 10_001);
    at("2027-01-02T04:00:00Z");
    await storeCost(tripId, "cost-b", 20_003);
    at("2027-01-02T05:00:00Z");
    await storeCost(tripId, "cost-c", 30_005);
    at("2027-01-03T05:00:00Z");
    const result = await takeBack(prae(), tripId, "450.04");
    const rows = takeBackRows();
    expect(rows.map((r) => [r.expenseId, r.amountSatang])).toEqual([
      ["cost-a", 10_001],
      ["cost-b", 20_003],
      ["cost-c", 15_000],
    ]);
    expect(rows.reduce((sum, r) => sum + (r.amountSatang as number), 0)).toBe(45_004);
    // One take-back: the rows share its ID, which is also its Change history row's.
    expect(new Set(rows.map((r) => r.takeBackId))).toEqual(new Set([result.takeBackId]));
    expect(rows.every((r) => r.memberId === memberIdOf("แพร") && r.recordedByMemberId === memberIdOf("แพร") && r.paidOn === "2027-01-03")).toBe(true);
    // The rest, in a second go: the costs are covered oldest first again, from what is still owed.
    await takeBack(prae(), tripId, "150.05");
    expect(takeBackRows().slice(3).map((r) => [r.expenseId, r.amountSatang])).toEqual([["cost-c", 15_005]]);
    expect(await getTakeBackFor(prae(), tripId)).toBeNull();
  });

  // Test 13.
  describe("a double tap (test 13)", () => {
    it("stores one take-back when the same call arrives twice: the second carries the old version and is refused as changed", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      await takeBack(prae(), tripId, "200", version);
      await expect(takeBack(prae(), tripId, "200", version)).rejects.toMatchObject({ issues: [{ path: "version", code: "changed" }] });
      expect(takeBackRows().map((r) => r.amountSatang)).toEqual([20_000]);
      expect(takeBackChanges()).toHaveLength(1);
    });

    it("stores one when two calls arrive at the same moment: the second finds its Change history row ID taken and rolls back", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      const results = await Promise.allSettled([takeBack(prae(), tripId, "200", version), takeBack(prae(), tripId, "200", version)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toBeInstanceOf(ForbiddenError);
      expect(takeBackRows().map((r) => r.amountSatang)).toEqual([20_000]);
      expect(takeBackChanges()).toHaveLength(1);
      expect(fake.openTransactions()).toBe(0);
    });

    it("refuses a version that isn't one", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      await expect(takeBackFromPool.execute(prae(), { tripId, amount: "1", version: "nope" })).rejects.toMatchObject({ issues: [{ path: "version" }] });
    });
  });

  // Test 14 (the fake database alone is not proof: the PR links Appwrite's own words).
  describe("an edit or a delete of a covered cost at the same moment (test 14)", () => {
    /** Runs `change` as the take-back writes its first row, i.e. after it read the costs and before it commits. */
    const duringTakeBack = (change: () => void) => {
      let fired = false;
      return new Proxy(fake.db, {
        get(target, key, receiver) {
          if (key !== "createRow") return Reflect.get(target, key, receiver);
          return async (args: { tableId: string }) => {
            const result = await target.createRow(args as never);
            if (args.tableId === "advance_repayments" && !fired) {
              fired = true;
              change();
            }
            return result;
          };
        },
      });
    };

    it("refuses the take-back when the cost was lowered after it was read: nothing is stored, no cost ends below what was taken", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      const db = duringTakeBack(() => {
        advanceRow(expenseId).amountSatang = 10_000;
      });
      await expect(takeBackFromPool.execute({ actor: praeActor, db }, { tripId, amount: "600", version })).rejects.toMatchObject({ issues: [{ path: "version", code: "changed" }] });
      expect(takeBackRows()).toEqual([]);
      expect(takeBackChanges()).toEqual([]);
      expect(fake.openTransactions()).toBe(0);
    });

    it("refuses the take-back when the cost was deleted after it was read: no cost is deleted with a take-back on it", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      const db = duringTakeBack(() => {
        const rows = fake.tables("pool_expenses");
        rows.splice(
          rows.findIndex((r) => r.$id === expenseId),
          1,
        );
      });
      await expect(takeBackFromPool.execute({ actor: praeActor, db }, { tripId, amount: "600", version })).rejects.toMatchObject({ issues: [{ path: "version", code: "changed" }] });
      expect(takeBackRows()).toEqual([]);
      expect(fake.openTransactions()).toBe(0);
    });

    it("stages an update on each covered cost in its own transaction, so a later edit or delete of it changes a staged row (Appwrite refuses that commit)", async () => {
      const { tripId } = await newTrip();
      at("2027-01-02T03:00:00Z");
      await storeCost(tripId, "cost-a", 10_000);
      at("2027-01-02T04:00:00Z");
      await storeCost(tripId, "cost-b", 20_000);
      at("2027-01-02T05:00:00Z");
      await storeCost(tripId, "cost-c", 30_000);
      const staged: Array<{ tableId: string; rowId: string; transactionId?: string }> = [];
      const db = new Proxy(fake.db, {
        get(target, key, receiver) {
          if (key !== "updateRow") return Reflect.get(target, key, receiver);
          return async (args: { tableId: string; rowId: string; transactionId?: string }) => {
            staged.push(args);
            return target.updateRow(args as never);
          };
        },
      });
      await takeBackFromPool.execute({ actor: praeActor, db }, { tripId, amount: "450", version: await seenBy(prae(), tripId) });
      // a and b are covered in full, c in part: all three are staged.
      expect(staged.filter((s) => s.tableId === "pool_expenses").map((s) => s.rowId).toSorted()).toEqual(["cost-a", "cost-b", "cost-c"]);
      expect(staged.every((s) => s.transactionId)).toBe(true);
    });
  });

  // Test 15.
  it("writes one Pool log row and one Change history row per take-back, however many costs it covers (test 15)", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T03:00:00Z");
    await storeCost(tripId, "cost-a", 10_000);
    at("2027-01-02T04:00:00Z");
    await storeCost(tripId, "cost-b", 20_000);
    at("2027-01-03T05:00:00Z");
    const { takeBackId } = await takeBack(prae(), tripId, "250");
    expect(takeBackRows()).toHaveLength(2);
    expect(takeBackChanges()).toEqual([expect.objectContaining({ $id: takeBackId, targetId: takeBackId, memberId: memberIdOf("แพร"), action: "pool_take_back" })]);
    expect(JSON.parse(takeBackChanges()[0]!.fields as string)).toEqual([
      { field: "amountSatang", after: 25_000, memberId: memberIdOf("แพร") },
      { field: "covered", after: ["cost-a", "cost-b"] },
    ]);
    const log = (await getPoolLogFor(guy(), tripId))!;
    expect(log.entries.filter((e) => e.kind === "takeBack")).toEqual([
      expect.objectContaining({ entryId: takeBackId, satang: 25_000, member: expect.objectContaining({ memberId: memberIdOf("แพร") }) }),
    ]);
    // Money out of the Pool wallet: in the "out" total and the wallet, once.
    expect(log.totals).toMatchObject({ outSatang: 25_000, poolSatang: 975_000 });
    expect(fake.openTransactions()).toBe(0);
    // The Money holder lock is on afterwards: the role can't be given to anyone else.
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("Guy") })).rejects.toBeInstanceOf(ForbiddenError);
  });

  // Test 16.
  describe("only the current Money holder, only their own costs (test 16)", () => {
    it("refuses the Trip creator who is not the Money holder, a Member, a stranger and a signed-out call", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      for (const who of [ton(), guy(), mint(), stranger(), as(null)]) {
        await expect(takeBackFromPool.execute(who, { tripId, amount: "1", version })).rejects.toBeInstanceOf(ForbiddenError);
        expect(await getTakeBackFor(who, tripId)).toBeNull();
      }
      expect(takeBackRows()).toEqual([]);
    });

    it("refuses a Trip that no longer accepts changes, and a Left holder", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      closeTrip();
      await expect(takeBackFromPool.execute(prae(), { tripId, amount: "1", version })).rejects.toBeInstanceOf(ForbiddenError);
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
      fake.tables("trips")[0]!.closedAt = null;
      fake.tables("members").find((m) => m.$id === memberIdOf("แพร"))!.leftAt = "2027-01-05T00:00:00.000Z";
      await expect(takeBackFromPool.execute(prae(), { tripId, amount: "1", version })).rejects.toBeInstanceOf(ForbiddenError);
      expect(takeBackRows()).toEqual([]);
    });

    it("has no input that names a Member, a cost, a date or a payer", async () => {
      const { tripId } = await newTrip();
      const expenseId = await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      for (const extra of [{ memberId: memberIdOf("Guy") }, { expenseId }, { paidOn: "2027-01-01" }, { paidByMemberId: memberIdOf("Guy") }, { takeBackId: "x" }]) {
        await expect(takeBackFromPool.execute(prae(), { tripId, amount: "1", version, ...extra })).rejects.toBeInstanceOf(InvalidInputError);
      }
      expect(takeBackRows()).toEqual([]);
    });

    it("checks the role again in run: someone who stopped being the Money holder after authorize is refused", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      let reads = 0;
      const db = new Proxy(fake.db, {
        get(target, key, receiver) {
          if (key !== "listRows") return Reflect.get(target, key, receiver);
          return async (args: { tableId: string }) => {
            const result = await target.listRows(args as never);
            if (args.tableId === "pool_wallets" && ++reads === 1) holderIs("ต้น");
            return result;
          };
        },
      });
      await expect(takeBackFromPool.execute({ actor: praeActor, db }, { tripId, amount: "100", version })).rejects.toBeInstanceOf(ForbiddenError);
      expect(takeBackRows()).toEqual([]);
    });

    it("never covers another Member's costs: after the role moves, the old holder's cost is nobody's to take back", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      holderIs("Guy");
      const version = await seenBy(guy(), tripId);
      // The new holder is owed nothing; the old holder isn't the holder.
      expect(await getTakeBackFor(guy(), tripId)).toBeNull();
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
      await expect(takeBackFromPool.execute(guy(), { tripId, amount: "1", version })).rejects.toBeInstanceOf(InvalidInputError);
      await expect(takeBackFromPool.execute(prae(), { tripId, amount: "1", version })).rejects.toBeInstanceOf(ForbiddenError);
      expect(takeBackRows()).toEqual([]);
    });
  });

  // Test 36.
  describe("what is owed is the plain sum (test 36)", () => {
    it("lets an excess taken back on one cost come off what can still be taken; no single cost is floored", async () => {
      const { tripId } = await newTrip();
      at("2027-01-02T03:00:00Z");
      await storeCost(tripId, "cost-a", 10_000);
      at("2027-01-02T04:00:00Z");
      await storeCost(tripId, "cost-b", 100_000);
      // An edit that slipped below what was taken back: cost-a is ฿100 with ฿600 taken, so it stands at minus ฿500.
      await storeTakeBack(tripId, "t-0", "cost-a", 60_000);
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 50_000, mostSatang: 50_000 });
      await expect(takeBack(prae(), tripId, "500.01")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      await takeBack(prae(), tripId, "500");
      // Taken from cost-b only: cost-a is not owed anything.
      expect(takeBackRows().slice(1).map((r) => [r.expenseId, r.amountSatang])).toEqual([["cost-b", 50_000]]);
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
    });

    it("is 0 when the sum is below 0", async () => {
      const { tripId } = await newTrip();
      await storeCost(tripId, "cost-a", 10_000);
      await storeTakeBack(tripId, "t-0", "cost-a", 70_000);
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
      await expect(takeBack(prae(), tripId, "0.01")).rejects.toBeInstanceOf(InvalidInputError);
      expect(takeBackRows()).toHaveLength(1);
    });

    it("counts a take-back row whose cost was deleted: in the Pool wallet's out, the payer's Balance and what is owed, the same in every read", async () => {
      const { tripId } = await newTrip();
      await storeCost(tripId, "cost-a", 100_000);
      // A take-back of ฿200 on a cost that was then deleted: only its row is left.
      await storeTakeBack(tripId, "t-0", "cost-gone", 20_000);
      const [log, home, balances, view] = await Promise.all([
        getPoolLogFor(guy(), tripId),
        getTripHomeFor(guy(), tripId, "2027-01-01"),
        listBalancesFor(guy(), tripId),
        getTakeBackFor(prae(), tripId),
      ]);
      // The Pool wallet: ฿10,000 in, ฿200 out, in every read.
      expect(log!.totals).toMatchObject({ outSatang: 20_000, poolSatang: 980_000 });
      expect(home!.pool.walletSatang).toBe(980_000);
      expect(balances!.poolSatang).toBe(980_000);
      expect(view).toMatchObject({ walletSatang: 980_000, owedSatang: 80_000 });
      // The payer's Balance: ฿1,000 for the cost less the ฿200 taken back, which counts with its cost gone.
      expect((await balanceByName(tripId))["แพร"]).toBe(80_000);
      // Still shown as its row in the Pool log, and in the box: the costs less every take-back row.
      expect(log!.entries.filter((e) => e.kind === "takeBack")).toEqual([expect.objectContaining({ satang: 20_000 })]);
      expect(log!.owed).toEqual([expect.objectContaining({ satang: 80_000 })]);
      // The Balance row says its cost is gone (SUC-97); a take-back whose cost exists does not.
      expect((await getBalanceFor(prae(), tripId, memberIdOf("แพร")))!.items.find((i) => i.kind === "takeBack")).toMatchObject({ satang: 20_000, costGone: true });
    });

    it("keeps `most` to the oldest 49 costs still owed: one cost at minus ฿500 and 49 newer of ฿100 give ฿4,400, and ฿4,401 is refused", async () => {
      const { tripId } = await newTrip();
      at("2027-01-02T00:00:00Z");
      await storeCost(tripId, "cost-00", 10_000);
      await storeTakeBack(tripId, "t-0", "cost-00", 60_000);
      for (let i = 1; i <= 49; i++) {
        at(`2027-01-02T00:${String(i).padStart(2, "0")}:00Z`);
        await storeCost(tripId, `cost-${String(i).padStart(2, "0")}`, 10_000);
      }
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 440_000, mostSatang: 440_000 });
      await expect(takeBack(prae(), tripId, "4,401")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      await takeBack(prae(), tripId, "4,400");
      // 44 costs, each in full, oldest first; the first one (owed nothing) takes none.
      const rows = takeBackRows().slice(1);
      expect(rows).toHaveLength(44);
      expect(rows.every((r) => r.amountSatang === 10_000)).toBe(true);
      expect(rows[0]!.expenseId).toBe("cost-01");
    });

    it("with more than 49 costs still owed, takes at most what the oldest 49 are owed; the rest in a second go", async () => {
      const { tripId } = await newTrip();
      for (let i = 1; i <= 60; i++) {
        at(new Date(Date.UTC(2027, 0, 2, 0, i)).toISOString());
        await storeCost(tripId, `cost-${String(i).padStart(2, "0")}`, 10_000);
      }
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 600_000, mostSatang: 490_000, limit: "covered" });
      await expect(takeBack(prae(), tripId, "4,900.01")).rejects.toMatchObject({ issues: [{ path: "amount", code: "more_than_most" }] });
      await takeBack(prae(), tripId, "4,900");
      expect(takeBackRows()).toHaveLength(49);
      expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 110_000, mostSatang: 110_000, limit: "owed" });
      await takeBack(prae(), tripId, "1,100");
      expect(takeBackRows()).toHaveLength(60);
      expect(await getTakeBackFor(prae(), tripId)).toBeNull();
    });
  });

  // The Balance breakdown (section 6): one item per take-back, a minus on the payer's Balance; not an "Advance paid back".
  it("is one item in the payer's Balance breakdown however many costs it covers, and the totals count it as paid back before the Settlement", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T03:00:00Z");
    await storeCost(tripId, "cost-a", 10_000);
    at("2027-01-02T04:00:00Z");
    await storeCost(tripId, "cost-b", 20_000);
    at("2027-01-03T05:00:00Z");
    const { takeBackId } = await takeBack(prae(), tripId, "250");
    const view = (await getBalanceFor(guy(), tripId, memberIdOf("แพร")))!;
    expect(view.items.filter((i) => i.kind === "takeBack")).toEqual([expect.objectContaining({ itemId: takeBackId, satang: 25_000 })]);
    expect(view.items.filter((i) => i.kind === "payback")).toEqual([]);
    expect(view.totals.repaidSatang).toBe(25_000);
  });

  // Test 37.
  describe("once the Settlement has started (test 37)", () => {
    it("is refused with its own code, and nothing is written", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      await startSettlement(tripId);
      await expect(takeBackFromPool.execute(prae(), { tripId, amount: "100", version })).rejects.toMatchObject({ issues: [{ path: "settlement", code: "started" }] });
      expect(takeBackRows()).toEqual([]);
      expect(takeBackChanges()).toEqual([]);
    });

    it("tells only someone who may take back: another Member is just not allowed", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      await startSettlement(tripId);
      await expect(takeBackFromPool.execute(guy(), { tripId, amount: "100", version: ZERO_VERSION })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("is refused too when the Settlement starts between authorize and run, and nothing is written", async () => {
      const { tripId } = await newTrip();
      await praesCost(tripId);
      const version = await seenBy(prae(), tripId);
      let started = false;
      const db = new Proxy(fake.db, {
        get(target, key, receiver) {
          if (key !== "getRow") return Reflect.get(target, key, receiver);
          return async (args: { tableId: string }) => {
            // The first read of the Settlement is authorize's: it finds none, and the Settlement starts right after.
            if (args.tableId === "settlements" && !started) {
              started = true;
              try {
                return await target.getRow(args as never);
              } finally {
                await startSettlement(tripId);
              }
            }
            return target.getRow(args as never);
          };
        },
      });
      await expect(takeBackFromPool.execute({ actor: praeActor, db }, { tripId, amount: "100", version })).rejects.toMatchObject({ issues: [{ path: "settlement", code: "started" }] });
      expect(takeBackRows()).toEqual([]);
      expect(takeBackChanges()).toEqual([]);
      expect(fake.openTransactions()).toBe(0);
    });
  });

  // Tests 22 and 24 with the take-back step: ADR section 6's worked example, as literal figures.
  it("moves the Balances as the ADR's worked example says, and they add up to the Pool wallet (tests 22 and 24)", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites")[0]!.token as string;
    await joinTrip.execute(prae(), { token });
    await joinTrip.execute(guy(), { token });
    // A = แพร (Money holder), B = ต้น, C = Guy.
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
    const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "1,000", dueDate: "2027-01-15" });
    for (const who of ["ต้น", "แพร", "Guy"]) {
      await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf(who), amount: "1,000", receivedDate: "2027-01-01", method: "cash" });
    }
    await recordPoolExpense.execute(prae(), advance(tripId, { title: "ค่าที่พัก", amount: "900", categoryId: "stay" }));
    await recordOwnMoneyCost.execute(prae(), ownCost(tripId));
    // Before the take-back: A is owed the ฿600 on top of what they paid in and share.
    expect(await balanceByName(tripId)).toEqual({ ต้น: 50_000, แพร: 110_000, Guy: 50_000 });
    expect((await getPoolLogFor(guy(), tripId))!.totals.poolSatang).toBe(210_000);
    expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 60_000, mostSatang: 60_000 });
    await takeBack(prae(), tripId, "400");
    expect(await balanceByName(tripId)).toEqual({ ต้น: 50_000, แพร: 70_000, Guy: 50_000 });
    expect((await getPoolLogFor(guy(), tripId))!.totals).toMatchObject({ poolSatang: 170_000, outSatang: 130_000 });
    // The Balances add up to the Pool wallet.
    expect(Object.values(await balanceByName(tripId)).reduce((sum, b) => Number(sum) + Number(b), 0)).toBe(170_000);
    expect(await getTakeBackFor(prae(), tripId)).toMatchObject({ owedSatang: 20_000, walletSatang: 170_000, mostSatang: 20_000 });
  });
});

// SUC-97: a pay-back saved in the same instant as its Advance's delete (ADR 0009 section 4: every pay-back row counts).
describe("a pay-back whose Advance was deleted at the same moment (SUC-97)", () => {
  it("still counts in the Balances, which add up to the Pool wallet less the Shortfall, as the Pool log counts it", async () => {
    const { tripId } = await newTrip();
    const expenseId = await approvedAdvance(tripId);
    await recordAdvanceRepayment.execute(prae(), repay(tripId, expenseId, "300"));
    // The delete that slipped past the "repaid" guard: the Advance and its shares are gone, the pay-back row is left.
    for (const [table, key] of [["pool_expenses", "$id"], ["pool_expense_shares", "expenseId"]] as const) {
      const rows = fake.tables(table);
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i]![key] === expenseId) rows.splice(i, 1);
    }
    expect(fake.tables("advance_repayments")).toHaveLength(1);
    const [log, balances] = await Promise.all([getPoolLogFor(guy(), tripId), listBalancesFor(guy(), tripId)]);
    expect(log!.totals).toMatchObject({ outSatang: 30_000, poolSatang: 970_000, shortfallSatang: 0 });
    expect(balances!.poolSatang).toBe(970_000);
    const sum = [...balances!.balances.values()].reduce((total, b) => total + (b.balanceSatang ?? 0), 0);
    expect(sum).toBe(balances!.poolSatang - balances!.shortfallSatang);
    // Its row in the Member's Balance keeps its amount; the title is empty, so the screen shows the fallback.
    const row = (await getBalanceFor(guy(), tripId, memberIdOf("Guy")))!.items.find((i) => i.kind === "payback" || i.kind === "takeBack");
    expect(row).toMatchObject({ kind: "payback", satang: 30_000, advance: { title: "" } });
  });
});
