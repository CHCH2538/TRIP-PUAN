import "server-only";
import { isHiddenKind, type BillKind } from "@/domain/trip-budget";
import type { Satang } from "@/domain/money";

/**
 * SUC-113 (ADR 0014): the one step that turns stored Side expenses into what one Member may see. Every
 * read that shows a Side expense, on a screen, in a total or to an AI app, goes through it; the rows
 * themselves are only for calculations that show nothing of a hidden bill.
 *
 * A hidden bill is for its payer alone. The payer sees all of it. Everyone else sees the amount, and
 * with `hidden_item` also whose it is; never the title, category, note, day or ID (an ID carries the time
 * it was made). What is shown follows the kind stored when it was saved, never the Trip's budget now.
 */

type Row = { paidByMemberId: string; amountSatang: number; kind?: BillKind | null };

/** What everyone but the payer sees of a hidden bill. `ownerMemberId` only when that was the promise. */
export type HiddenBill = { satang: Satang; ownerMemberId: string | null };

/** True when `viewerId` may not see what this bill is: hidden, and someone else's. */
export const isHiddenFrom = (row: Pick<Row, "paidByMemberId" | "kind">, viewerId: string): boolean => isHiddenKind(row.kind) && row.paidByMemberId !== viewerId;

/**
 * The rows as `viewerId` may see them: whole ones in the order given, and the rest as HiddenBill, largest
 * first (the order they were made in would say something about them).
 */
export function asSeenBy<T extends Row>(rows: readonly T[], viewerId: string): { visible: T[]; hidden: HiddenBill[] } {
  const visible: T[] = [];
  const hidden: HiddenBill[] = [];
  for (const row of rows) {
    if (!isHiddenFrom(row, viewerId)) visible.push(row);
    else hidden.push({ satang: row.amountSatang, ownerMemberId: row.kind === "hidden_item" ? row.paidByMemberId : null });
  }
  return { visible, hidden: hidden.toSorted((a, b) => b.satang - a.satang || (a.ownerMemberId ?? "").localeCompare(b.ownerMemberId ?? "")) };
}
