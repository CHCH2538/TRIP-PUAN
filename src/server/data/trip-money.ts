import "server-only";
import { Query } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { MONEY_MODES, type BudgetType, type MoneyMode } from "@/domain/trip-budget";
import { listRepaymentRows } from "./advance-repayments";
import { actorMemberRow, creatorOfOpenTrip, listCollectionRows, listMemberRows, writerMemberRow } from "./collections";
import { memberBahtAmount, targetAmount } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { hasAnyPayment } from "./payments";
import { inTransaction, inTripOrder, listAllExpenseRows, memberRef, mustFitOneTransaction, type ExpenseMember, type MemberRow } from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { listTripSlipRows } from "./slips";
import { currentParts } from "./trip-spending";
import { acceptsChanges, creatorOfTrip, getTripRecord, newBudget, rowId } from "./trips";

/**
 * SUC-113 (ADR 0014): a Trip's money mode and budget after it was created. The Trip creator changes both;
 * a private budget is each Member's own, and nobody else ever reads it.
 *
 * Neither change writes a Change history row: that would need a new value in the live `action` column.
 * No bill changes when the budget does (side-expense-visibility.ts keeps what each was saved with).
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

const invalid = (mutation: string, path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);
const updateTrip = (db: Db, tripId: string, data: Record<string, unknown>, transactionId?: string) =>
  db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId, data, transactionId });
const updateMember = (db: Db, memberId: string, budgetSatang: Satang | null, transactionId?: string) =>
  db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId, data: { budgetSatang }, transactionId });

/** Anything of the Pool wallet is recorded: a Collection, a payment, a Slip, a Pool expense, an Advance or a pay-back. */
async function hasPoolRecords(db: Db, tripId: string): Promise<boolean> {
  const [collections, payment, slips, expenses, repayments] = await Promise.all([
    listCollectionRows(db, tripId),
    hasAnyPayment(db, tripId),
    listTripSlipRows(db, tripId),
    listAllExpenseRows(db, tripId),
    listRepaymentRows(db, tripId),
  ]);
  return payment || [collections, slips, expenses, repayments].some((rows) => rows.length > 0);
}

/**
 * The Trip creator turns the pool on, off, or changes how new bills start. On: any time before the
 * Settlement, and the Trip then works as one made with "decide later" (nobody holds money yet). Off: only
 * while nothing of the Pool wallet is recorded (`moneyMode` / `pool_used`), asked again after the write as
 * acceptMoneyHolder does. A request to be Money holder still open is dropped with it.
 */
export const setTripMoneyMode = defineMutation({
  name: "setTripMoneyMode",
  input: z.object({ tripId: rowId, moneyMode: z.enum(["pool", ...MONEY_MODES]) }),
  authorize: async (ctx, input) => (await creatorOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId, moneyMode }): Promise<void> => {
    const { db } = ctx;
    const name = setTripMoneyMode.name;
    const [me, trip] = await Promise.all([creatorOfOpenTrip(ctx, tripId), getTripRecord(db, tripId)]);
    if (!me || !trip) throw new ForbiddenError(name);
    const next: MoneyMode | null = moneyMode === "pool" ? null : moneyMode;
    if (next === trip.moneyMode) return;
    const turnsOff = trip.moneyMode === null;
    if (turnsOff && (await hasPoolRecords(db, tripId))) throw invalid(name, "moneyMode", "pool_used");
    await updateTrip(db, tripId, { moneyMode: next });
    if (!turnsOff) return;
    if (await hasPoolRecords(db, tripId)) {
      await updateTrip(db, tripId, { moneyMode: null });
      throw invalid(name, "moneyMode", "pool_used");
    }
    await dropHolderRequest(db, tripId);
  },
});

async function dropHolderRequest(db: Db, tripId: string): Promise<void> {
  const { rows } = await db.listRows({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, queries: [Query.equal("tripId", tripId), Query.limit(1)], total: false });
  const wallet = rows[0] as (typeof rows)[number] & { pendingHolderMemberId?: string | null };
  if (wallet?.pendingHolderMemberId) {
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: { pendingHolderMemberId: null } });
  }
}

/** The Trip creator of a no-pool Trip that takes changes. The budget can change in the Settlement too: it moves no money. */
async function budgetSetter(ctx: Ctx, tripId: string) {
  const [trip, me] = await Promise.all([creatorOfTrip(ctx, tripId), writerMemberRow(ctx, tripId)]);
  return trip && me && acceptsChanges(trip) && trip.moneyMode !== null ? { trip, me } : null;
}

/**
 * The Trip creator sets, changes or removes the budget. `parts` (a split one only): each Member's part,
 * which must add up to the budget; left out, everyone gets an equal part, now and as Members join. With
 * "private", `amount` is the creator's own. Changing the type clears every Member's stored amount in the
 * same transaction, so a private budget never shows up as someone's part, nor the other way round.
 */
export const setTripBudget = defineMutation({
  name: "setTripBudget",
  input: z.object({ tripId: rowId, budget: newBudget.nullable(), parts: z.record(rowId, memberBahtAmount).optional() }),
  authorize: async (ctx, input) => (await budgetSetter(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId, budget, parts }): Promise<void> => {
    const { db } = ctx;
    const name = setTripBudget.name;
    const [now, rows] = await Promise.all([budgetSetter(ctx, tripId), listMemberRows(db, tripId)]);
    if (!now) throw new ForbiddenError(name);
    const members = rows as MemberRow[];
    const type: BudgetType | null = budget?.type ?? null;
    const isSameType = type === (now.trip.budget?.type ?? null);

    const amounts = new Map<string, Satang | null>();
    if (type === "private") {
      if (!isSameType) for (const m of members) amounts.set(m.$id, null);
      amounts.set(now.me.$id, budget!.amount);
    } else {
      for (const m of members) amounts.set(m.$id, null);
      if (type === "split" && parts) {
        const active = members.filter((m) => !m.leftAt);
        const ids = Object.keys(parts);
        if (ids.length !== active.length || active.some((m) => !(m.$id in parts))) throw invalid(name, "parts", "members_changed");
        if (ids.reduce((sum, id) => sum + parts[id]!, 0) !== budget!.amount) throw invalid(name, "parts", "not_equal_to_budget");
        // Equal parts are stored as none, so they stay equal when someone joins.
        const equal = new Map(currentParts(budget!.amount!, active.map((m) => ({ ...m, budgetSatang: null }))).parts.map((p) => [p.memberId, p.satang]));
        if (ids.some((id) => parts[id] !== equal.get(id))) for (const id of ids) amounts.set(id, parts[id]!);
      }
    }
    const changed = members.filter((m) => amounts.has(m.$id) && (m.budgetSatang ?? null) !== amounts.get(m.$id));
    mustFitOneTransaction(name, 1 + changed.length);
    await inTransaction(db, async (transactionId) => {
      await updateTrip(db, tripId, { budgetType: type, budgetSatang: type === "private" ? null : (budget?.amount ?? null) }, transactionId);
      for (const m of changed) await updateMember(db, m.$id, amounts.get(m.$id)!, transactionId);
    });
  },
});

/** A Member sets their own private budget, or removes it (an empty amount). Only while the Trip's budget is "private". */
export const setMyBudget = defineMutation({
  name: "setMyBudget",
  input: z.object({ tripId: rowId, amount: targetAmount }),
  authorize: async (ctx, input) => (await privateBudgetMember(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId, amount }): Promise<void> => {
    const me = await privateBudgetMember(ctx, tripId);
    if (!me) throw new ForbiddenError(setMyBudget.name);
    await updateMember(ctx.db, me.$id, amount);
    // The creator may have changed the type in between: a private amount must not stay to be read as a part.
    if (!(await privateBudgetMember(ctx, tripId))) {
      await updateMember(ctx.db, me.$id, null);
      throw new ForbiddenError(setMyBudget.name);
    }
  },
});

async function privateBudgetMember(ctx: Ctx, tripId: string) {
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId)]);
  return trip && me && acceptsChanges(trip) && trip.budget?.type === "private" ? me : null;
}

/** What Trip settings shows of the money choice and the budget, for any Member. */
export type TripMoneyView = {
  /** null: the pool is on. */
  moneyMode: MoneyMode | null;
  /** The Trip creator, on a Trip that takes changes and whose Settlement has not started. */
  canChangeMode: boolean;
  /** Something of the Pool wallet is recorded, so the pool can't be turned off. */
  isPoolUsed: boolean;
  /** `satang`: the Trip's, or with "private" the viewer's own (null: not set). */
  budget: { type: BudgetType; satang: Satang | null } | null;
  /** The Trip creator of a no-pool Trip that takes changes. */
  canChangeBudget: boolean;
  /** Any Member while the budget is private and the Trip takes changes. */
  canSetOwnBudget: boolean;
  /** Who a split budget is shared between, and each part now (equal until the creator edits them). */
  members: Array<{ member: ExpenseMember; satang: Satang | null }>;
};

export async function getTripMoneyFor(ctx: Ctx, tripId: string): Promise<TripMoneyView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const [me, trip] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(db, tripId)]);
  if (!me || !trip) return null;
  const [rows, creator, setter, isPoolUsed] = await Promise.all([
    listMemberRows(db, tripId),
    creatorOfOpenTrip(ctx, tripId),
    budgetSetter(ctx, tripId),
    trip.moneyMode === null ? hasPoolRecords(db, tripId) : false,
  ]);
  const members = inTripOrder(rows as MemberRow[]);
  const { budget } = trip;
  // Read only for a split budget: with "private" these columns hold what each Member keeps to themselves.
  const parts = budget?.type === "split" && budget.satang !== null ? currentParts(budget.satang, members).parts : null;
  return {
    moneyMode: trip.moneyMode,
    canChangeMode: creator !== null,
    isPoolUsed,
    budget: budget?.type === "private" ? { type: "private", satang: members.find((m) => m.$id === me.$id)?.budgetSatang ?? null } : budget,
    canChangeBudget: setter !== null,
    canSetOwnBudget: budget?.type === "private" && acceptsChanges(trip) && !me.leftAt,
    members: members
      .filter((m) => !m.leftAt)
      .map((m) => ({ member: memberRef(m.$id, members, me.$id), satang: parts?.find((p) => p.memberId === m.$id)?.satang ?? null })),
  };
}
