import { assertSatang, type Satang } from "./money";
import { splitEqually, type Share } from "./split";

/**
 * A Trip with no Pool wallet in use (SUC-113, ADR 0014). Nobody pays in: Members log what they paid as
 * Side expenses, with an optional budget. Pure: no react, next or server imports.
 */

/**
 * How a Trip without a pool starts each new bill's "pay me back" switch: "log" on (the others owe their
 * share), "treat" off (one person pays for everyone). A Trip with a pool has no money mode.
 */
export const MONEY_MODES = ["log", "treat"] as const;
export type MoneyMode = (typeof MONEY_MODES)[number];

/**
 * "trip": one amount for the whole Trip, for everyone to see. "split": the same, with a part for each
 * Member that everyone sees. "private": each Member's own amount, shown to them alone. None: no budget.
 */
export const BUDGET_TYPES = ["trip", "split", "private"] as const;
export type BudgetType = (typeof BUDGET_TYPES)[number];

export type NoPool = { moneyMode: MoneyMode; budgetType: BudgetType | null; budgetSatang: Satang | null };

/**
 * What a Side expense is, beyond "the others pay their share back" (none):
 * - "treat": the payer pays for everyone in it. Nobody owes anything.
 * - "hidden_amount", "hidden_item": only for its payer, who hid it. Others see the amount, and with
 *   "hidden_item" whose it was too. Which one is fixed when it is saved, from the budget type then, so a
 *   bill keeps what its switch promised if the budget type changes later.
 */
export const SIDE_EXPENSE_KINDS = ["treat", "hidden_amount", "hidden_item"] as const;
export type SideExpenseKind = (typeof SIDE_EXPENSE_KINDS)[number];

export const isHiddenKind = (kind: SideExpenseKind | null | undefined): kind is "hidden_amount" | "hidden_item" =>
  kind === "hidden_amount" || kind === "hidden_item";

/** What hiding a bill keeps from the others now: a split budget shows whose it was, any other shows the amount only. */
export const hiddenKindFor = (budgetType: BudgetType | null): "hidden_amount" | "hidden_item" => (budgetType === "split" ? "hidden_item" : "hidden_amount");

export type Bill = { paidByMemberId: string; satang: Satang; kind?: SideExpenseKind | null; shares: readonly Share[] };

/** True when someone owes the payer for it: not a treat, and not a bill only for the payer. */
export const isOwedBack = (bill: Pick<Bill, "paidByMemberId" | "kind"> & { shares: ReadonlyArray<{ memberId: string }> }): boolean =>
  !bill.kind && bill.shares.some((s) => s.memberId !== bill.paidByMemberId);

/**
 * Each Member's part of a split budget. A Member with an amount of their own has that; whatever is left
 * of the total is divided equally between the others, in the order given (never below 0). `leftToShare`:
 * what nobody has, or minus what was given out beyond the total.
 */
export function budgetParts(
  totalSatang: Satang,
  members: ReadonlyArray<{ memberId: string; budgetSatang: Satang | null }>,
): { parts: Map<string, Satang>; leftToShare: number } {
  assertSatang(totalSatang);
  const own = members.filter((m) => m.budgetSatang !== null);
  const equal = members.filter((m) => m.budgetSatang === null);
  const given = own.reduce((sum, m) => sum + m.budgetSatang!, 0);
  const rest = Math.max(0, totalSatang - given);
  const equalParts = equal.length > 0 ? splitEqually(rest, equal.map((m) => m.memberId)) : [];
  const parts = new Map<string, Satang>([...own.map((m) => [m.memberId, m.budgetSatang!] as const), ...equalParts.map((s) => [s.memberId, s.satang] as const)]);
  return {
    parts: new Map(members.map((m) => [m.memberId, parts.get(m.memberId) ?? 0])),
    leftToShare: totalSatang - [...parts.values()].reduce((sum, satang) => sum + satang, 0),
  };
}

/** What a Member used: their share of every bill, whoever paid. This is what counts against a split budget. */
export function usedBy(memberId: string, bills: readonly Bill[]): Satang {
  return bills.reduce((sum, bill) => sum + (bill.shares.find((s) => s.memberId === memberId)?.satang ?? 0), 0);
}

/**
 * What the Trip costs a Member: their share of bills that are paid back, and the whole of each bill they
 * treat others to. A share someone else treats them to costs nothing. This is what counts against a
 * private budget.
 */
export function costTo(memberId: string, bills: readonly Bill[]): Satang {
  return bills.reduce((sum, bill) => {
    if (bill.kind === "treat") return sum + (bill.paidByMemberId === memberId ? bill.satang : 0);
    return sum + (bill.shares.find((s) => s.memberId === memberId)?.satang ?? 0);
  }, 0);
}
