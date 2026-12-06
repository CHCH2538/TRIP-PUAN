import type { MyAdvance } from "@/server/data/advances";
import type { AdvanceRepaymentEntry } from "@/server/data/pool-log";
import type { AdvancePaybackEntry } from "../pool-log/_components/types";
import type { AdvanceRowData, AdvanceState } from "./_components/types";

/** An Advance's detail (SUC-22). `from` sends its Back to where the person came from. */
export const advanceHref = (tripId: string, advanceId: string, from?: "home" | "approvals" | "pool-log") =>
  `/trips/${encodeURIComponent(tripId)}/advances/${encodeURIComponent(advanceId)}${from ? `?from=${from}` : ""}`;

/** "สำรองจ่ายของฉัน" (Trip home and its list page). */
export const myAdvancesPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/advances`;

/** The viewer's own Advance as its list row: paid back in part or in full comes from what was repaid. */
export function myAdvanceRowData(advance: MyAdvance): AdvanceRowData {
  const { status, satang, repaidSatang } = advance;
  const state: AdvanceState =
    status !== "approved" ? status : repaidSatang === 0 ? "approved" : repaidSatang >= satang ? "paidBack" : "partlyPaidBack";
  return {
    advanceId: advance.expenseId,
    title: advance.title,
    satang,
    paidBy: advance.paidBy,
    category: advance.category,
    shareCount: advance.shareCount,
    state,
    ...(advance.ownMoney && { ownMoney: true }),
  };
}

/**
 * The data layer's early Advance repayment as the Pool log row the UI draws: money out, opening the
 * Advance. How it was paid back isn't stored yet, so the row leaves it out.
 */
export function advancePaybackEntry(entry: AdvanceRepaymentEntry, href: string): AdvancePaybackEntry {
  return {
    kind: "advancePayback",
    entryId: entry.entryId,
    at: entry.at,
    satang: entry.satang,
    advanceId: entry.expenseId,
    member: entry.member,
    title: entry.title,
    isEdited: entry.isEdited,
    href,
  };
}
