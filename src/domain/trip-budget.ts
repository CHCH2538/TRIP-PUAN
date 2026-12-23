import type { Satang } from "./money";
import { splitEqually } from "./split";

/**
 * SUC-113 (ADR 0014): a no-pool Trip's money mode and budget. Pure: no reads, no viewer beyond an ID.
 */

/** How a no-pool Trip's new bills start: `log`, the others pay back; `treat`, they don't. */
export const MONEY_MODES = ["log", "treat"] as const;
export type MoneyMode = (typeof MONEY_MODES)[number];

export const BUDGET_TYPES = ["trip", "split", "private"] as const;
export type BudgetType = (typeof BUDGET_TYPES)[number];

/**
 * What a Side expense is on a no-pool Trip, as stored (null: the others pay back, as on a pool Trip).
 * Hidden bills are for the payer alone.
 */
export const BILL_KINDS = ["treat", "hidden_amount", "hidden_item"] as const;
export type BillKind = (typeof BILL_KINDS)[number];
export type HiddenKind = Exclude<BillKind, "treat">;

export const isHiddenKind = (kind: BillKind | null | undefined): kind is HiddenKind => kind === "hidden_amount" || kind === "hidden_item";

/** What a bill hidden now shows others: whose it is only on a split budget, where it counts in their part. */
export const hiddenKindOn = (budgetType: BudgetType | null): HiddenKind => (budgetType === "split" ? "hidden_item" : "hidden_amount");

/** The others owe their shares of it: not a treat, not hidden, and not for the payer alone. */
export function isPaidBack(bill: { kind: BillKind | null; paidByMemberId: string }, shareMemberIds: readonly string[]): boolean {
  return bill.kind === null && shareMemberIds.some((id) => id !== bill.paidByMemberId);
}

export type SpentBill = {
  paidByMemberId: string;
  satang: Satang;
  kind: BillKind | null;
  shares: ReadonlyArray<{ memberId: string; satang: Satang }>;
};

const addTo = (totals: Map<string, Satang>, memberId: string, satang: Satang) => totals.set(memberId, (totals.get(memberId) ?? 0) + satang);

/** What each Member ends up paying: the payer all of a treat or a hidden bill, each sharer their part of the rest. */
export function endsUpPaying(bills: readonly SpentBill[]): Map<string, Satang> {
  const totals = new Map<string, Satang>();
  for (const bill of bills) {
    if (bill.kind !== null) addTo(totals, bill.paidByMemberId, bill.satang);
    else for (const share of bill.shares) addTo(totals, share.memberId, share.satang);
  }
  return totals;
}

/**
 * Split budget use, as `viewerId` may see it: every bill against the people it was for, treated or not.
 * Another Member's `hidden_amount` bill is in nobody's part, only in `personalSatang`: that is what was
 * promised when it was saved. The viewer's own always counts in their own part.
 */
export function splitBudgetUse(bills: readonly SpentBill[], viewerId: string): { byMember: Map<string, Satang>; personalSatang: Satang } {
  const byMember = new Map<string, Satang>();
  let personalSatang = 0;
  for (const bill of bills) {
    if (bill.kind === "hidden_amount" && bill.paidByMemberId !== viewerId) personalSatang += bill.satang;
    else for (const share of bill.shares) addTo(byMember, share.memberId, share.satang);
  }
  return { byMember, personalSatang };
}

export type BudgetPart = { memberId: string; satang: Satang };

/**
 * Each Member's part of a split budget, in the order given. The stored parts count only when they add up
 * to the budget; otherwise (none set, someone left, a leftover value) everyone gets an equal part. With
 * parts that do add up, a Member who joined since has none yet (฿0) until the Trip creator shares it again.
 */
export function budgetParts(totalSatang: Satang, members: ReadonlyArray<{ memberId: string; satang: Satang | null }>): { parts: BudgetPart[]; isEqual: boolean } {
  if (members.length === 0) return { parts: [], isEqual: true };
  const set = members.some((m) => m.satang !== null);
  const sum = members.reduce((total, m) => total + (m.satang ?? 0), 0);
  if (set && sum === totalSatang) return { parts: members.map((m) => ({ memberId: m.memberId, satang: m.satang ?? 0 })), isEqual: false };
  return { parts: splitEqually(totalSatang, members.map((m) => m.memberId)), isEqual: true };
}
