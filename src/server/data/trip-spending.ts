import "server-only";
import type { Satang } from "@/domain/money";
import { spendingTotals, type SpendingTotals } from "@/domain/spending";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { budgetParts, endsUpPaying, isHiddenKind, splitBudgetUse, type SpentBill } from "@/domain/trip-budget";
import { actorMemberRow, isLeftMember, listMemberRows } from "./collections";
import type { MutationContext } from "./mutation";
import { inTripOrder, listCategories, memberRef, type ExpenseMember, type MemberRow } from "./pool-expenses";
import { listSideExpenseRows, listSideExpenseShareRowsOfTrip } from "./side-expenses";
import { acceptsChanges, getTripRecord, rowId, type TripRecord } from "./trips";

/**
 * SUC-113 (ADR 0014): what a no-pool Trip has spent and how that stands against its budget, as one Member
 * may see it. Another Member's hidden bill counts in the totals and in one "personal" figure, never under
 * a category, a day or (unless that was the promise) a person. A private budget is only ever the viewer's own.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

/** Going over blocks nothing: `spentSatang` can pass `satang`. */
export type BudgetView =
  | { type: "trip"; satang: Satang; spentSatang: Satang }
  | {
      type: "split";
      satang: Satang;
      spentSatang: Satang;
      /** In Trip order. A Left member is here only when bills count against them. */
      members: Array<{ member: ExpenseMember; satang: Satang; spentSatang: Satang }>;
      /** Others' bills hidden before the budget was split: in nobody's part. */
      personalSatang: Satang;
    }
  /** The viewer's own: null until they set one. `spentSatang` is what they end up paying. */
  | { type: "private"; satang: Satang | null; spentSatang: Satang };

export type TripSpendingView = {
  /** Every bill, hidden ones included. */
  totalSatang: Satang;
  budget: BudgetView | null;
  /** Without any hidden bill, the viewer's own included: those are `personalSatang`. */
  charts: SpendingTotals & { personalSatang: Satang };
};

/** For a Member already read and checked (the Trip home); getTripSpendingFor is the gated read. */
export async function tripSpendingOf(db: Ctx["db"], trip: TripRecord, me: Pick<MemberRow, "$id">): Promise<TripSpendingView> {
  const [rows, shares, memberRows, categories] = await Promise.all([
    listSideExpenseRows(db, trip.id),
    listSideExpenseShareRowsOfTrip(db, trip.id),
    listMemberRows(db, trip.id),
    listCategories(db, trip.id),
  ]);
  const sharesOf = Map.groupBy(shares, (s) => s.sideExpenseId);
  const bills = rows.map(
    (row): SpentBill => ({
      paidByMemberId: row.paidByMemberId,
      satang: row.amountSatang,
      kind: row.kind ?? null,
      shares: (sharesOf.get(row.$id) ?? []).map((s) => ({ memberId: s.memberId, satang: s.amountSatang })),
    }),
  );
  const sum = (list: readonly { amountSatang: number }[]) => list.reduce((total, row) => total + row.amountSatang, 0);
  const totalSatang = sum(rows);
  return {
    totalSatang,
    budget: budgetViewOf(trip, bills, totalSatang, inTripOrder(memberRows as MemberRow[]), me.$id),
    charts: {
      ...spendingTotals(
        rows.filter((row) => !isHiddenKind(row.kind)),
        categories,
        trip,
        "other",
      ),
      personalSatang: sum(rows.filter((row) => isHiddenKind(row.kind))),
    },
  };
}

function budgetViewOf(trip: TripRecord, bills: readonly SpentBill[], totalSatang: Satang, members: readonly MemberRow[], viewerId: string): BudgetView | null {
  const { budget } = trip;
  if (!budget) return null;
  if (budget.type === "private") {
    const own = members.find((m) => m.$id === viewerId)?.budgetSatang ?? null;
    return { type: "private", satang: own, spentSatang: endsUpPaying(bills).get(viewerId) ?? 0 };
  }
  if (budget.satang === null) return null;
  if (budget.type === "trip") return { type: "trip", satang: budget.satang, spentSatang: totalSatang };
  const { byMember, personalSatang } = splitBudgetUse(bills, viewerId);
  const parts = new Map(currentParts(budget.satang, members).parts.map((p) => [p.memberId, p.satang]));
  return {
    type: "split",
    satang: budget.satang,
    spentSatang: totalSatang,
    members: members
      .filter((m) => parts.has(m.$id) || byMember.has(m.$id))
      .map((m) => ({ member: memberRef(m.$id, members, viewerId), satang: parts.get(m.$id) ?? 0, spentSatang: byMember.get(m.$id) ?? 0 })),
    personalSatang,
  };
}

/** The parts of a split budget now, among the Members who haven't left. */
export const currentParts = (totalSatang: Satang, members: readonly MemberRow[]) =>
  budgetParts(
    totalSatang,
    members.filter((m) => !isLeftMember(m)).map((m) => ({ memberId: m.$id, satang: m.budgetSatang ?? null })),
  );

export type SpendingTabView = TripSpendingView & {
  phase: ReturnType<typeof tripPhaseInfo>["phase"];
  /** The viewer may set their own private budget here. */
  canSetOwnBudget: boolean;
};

/** The figures of the รายจ่าย tab, for the Members of a no-pool Trip only (null for anyone else, and on a pool Trip). */
export async function getTripSpendingFor(ctx: Ctx, tripId: string): Promise<SpendingTabView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [me, trip] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(ctx.db, tripId)]);
  if (!me || !trip || trip.moneyMode === null) return null;
  return {
    ...(await tripSpendingOf(ctx.db, trip, me)),
    phase: tripPhaseInfo(trip, bangkokToday()).phase,
    canSetOwnBudget: trip.budget?.type === "private" && acceptsChanges(trip) && !isLeftMember(me),
  };
}
