import { formatBaht, parseBaht } from "@/domain/money";
import type { BudgetType } from "@/domain/trip-budget";
import type { Strings } from "@/strings";

/** SUC-113: the budget as a form holds it: one of the four kinds, and baht as typed. */
export type BudgetChoice = { type: "none" | BudgetType; amount: string };
export const NO_BUDGET: BudgetChoice = { type: "none", amount: "" };

export type BudgetError = "required" | "invalid" | "too_small";

/** What stops the sheet's button. The server checks it again (newBudget). A private budget can wait. */
export function budgetError({ type, amount }: BudgetChoice): BudgetError | null {
  if (type === "none") return null;
  if (!amount.trim()) return type === "private" ? null : "required";
  const satang = parseBaht(amount);
  return satang === null ? "invalid" : satang === 0 ? "too_small" : null;
}

/** What a form sends for it: nothing for "no budget". */
export const budgetSent = ({ type, amount }: BudgetChoice) => (type === "none" ? null : { type, amount });

/** The budget row's words: "ไม่ตั้ง", "งบรวมของทริป · ฿20,000". */
export function budgetRowText({ type, amount }: BudgetChoice, t: Strings["tripMoney"]["budget"]): string {
  if (type === "none") return t.none;
  const satang = amount.trim() ? parseBaht(amount) : null;
  return satang ? `${t.types[type].label} · ${formatBaht(satang)}` : t.types[type].label;
}
