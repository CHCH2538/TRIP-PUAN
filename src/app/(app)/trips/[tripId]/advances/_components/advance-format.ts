// Pure helpers shared by the Advance screens (no "use client": rows, detail and sheets all use them).
import { Check, CircleCheckBig, Clock, X, type LucideIcon } from "lucide-react";
import type { PillVariant } from "@/components/tp";
import type { Satang } from "@/domain/money";
import type { ApproversView } from "@/server/data/advances";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import type { ExpenseActionResult } from "../../expenses/_components/types";
import type { Advance, AdvanceState } from "./types";

/** What is paid back so far, and what the Pool wallet still owes the payer. 0 and the whole amount until approved. */
export function advancePaidBack(advance: Pick<Advance, "satang" | "decision">): { paidSatang: Satang; owedSatang: Satang } {
  const paidSatang = advance.decision.status === "approved" ? advance.decision.paybacks.reduce((sum, p) => sum + p.satang, 0) : 0;
  return { paidSatang, owedSatang: Math.max(0, advance.satang - paidSatang) };
}

/** Which of the five ways it reads. */
export function advanceState(advance: Pick<Advance, "satang" | "decision">): AdvanceState {
  const { decision } = advance;
  if (decision.status !== "approved") return decision.status;
  const { paidSatang, owedSatang } = advancePaidBack(advance);
  if (paidSatang === 0) return "approved";
  return owedSatang === 0 ? "paidBack" : "partlyPaidBack";
}

/**
 * The pill for each state: a word with its own icon, never colour alone. Waiting is an outline clock,
 * counted is solid ink, rejected is tomato.
 */
export const ADVANCE_PILL: Record<AdvanceState, { variant: PillVariant; icon: LucideIcon }> = {
  pending: { variant: "wait", icon: Clock },
  approved: { variant: "paid", icon: Check },
  partlyPaidBack: { variant: "paid", icon: Check },
  paidBack: { variant: "paid", icon: CircleCheckBig },
  rejected: { variant: "alert", icon: X },
};

/** Nobody can approve this waiting Advance: its payer holds the Trip's money, or no Money holder can act. */
export function cantBeApproved(approvers: ApproversView): boolean {
  return approvers.kind === "payerHoldsMoney" || approvers.kind === "nobody";
}

/**
 * The one line on who approves a waiting Advance (ADR 0009 section 5): the form's help line for its
 * payer, the detail's explanation for the payer (`mine`) or for anyone else. It names the Money holder,
 * or the Trip creator who holds the money for now on a Trip with no Trip account yet.
 */
export function approversLine(approvers: ApproversView, where: { form: true } | { form?: false; payerName: string; mine: boolean }): string {
  const t = getStrings().advances;
  const e = t.detail.explain;
  if (approvers.kind === "nobody") return t.cantApprove;
  if (approvers.kind === "payerHoldsMoney") {
    return where.form || where.mine ? e.pendingMinePayerHoldsMoney : format(e.pendingPayerHoldsMoney, { payer: where.payerName });
  }
  const { name } = approvers;
  const forNow = approvers.kind === "creatorForNow";
  if (where.form) return forNow ? format(t.form.helpCreatorForNow, { creator: name }) : format(t.form.help, { holder: name });
  if (where.mine) return format(e.pendingMine, { approvers: name });
  return forNow ? format(e.pendingCreatorForNow, { creator: name }) : format(e.pending, { holder: name });
}

/** "บีม" or "บีม (ฉัน)". */
export function payerLabel(member: { displayName: string; isViewer?: boolean }): string {
  return member.isViewer ? format(getStrings().advances.viewer, { name: member.displayName }) : member.displayName;
}

/**
 * Why an Advance action can't go on, if it can't: the Trip was Closed, the viewer may no longer do it,
 * or the Advance changed after the screen was opened (`invalid` / `version` / `changed`).
 */
export function advanceBlock(state: ExpenseActionResult | null): "closed" | "forbidden" | "changed" | null {
  if (!state || state.ok) return null;
  if (state.error === "closed" || state.error === "forbidden") return state.error;
  if (state.error === "invalid" && state.issues.some((i) => i.path === "version")) return "changed";
  return null;
}
