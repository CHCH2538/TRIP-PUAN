import "server-only";
import { createHash } from "node:crypto";
import { Query, type Models } from "node-appwrite";
import { effectiveStatusOf, isAwaitingMoneyStatus, isLiveStatus, type SidePaymentStatus } from "@/domain/side-payments";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { getSettlementRow } from "./settlement-row";

/**
 * The rows of Side payments (SUC-85, ADR 0010) and the reads of them. A Side payment is the one record;
 * each Side expense in it is an item row whose fixed ID is the lock. The mutations are in side-payments.ts.
 */

type Db = Pick<MutationContext, "db">["db"];

export type SidePaymentRow = Models.Row & {
  tripId: string;
  /** The sender: the Member who owes and transfers. */
  fromMemberId: string;
  /** The receiver: the Member who paid the Side expenses. */
  toMemberId: string;
  amountSatang: number;
  itemCount: number;
  status: SidePaymentStatus;
  /** How many moves it has had: every move writes its Change history row with a fixed ID from it. */
  step: number;
  sentAt?: string | null;
  notReceivedAt?: string | null;
  confirmedAt?: string | null;
  confirmedByMemberId?: string | null;
};

export type SidePaymentItemRow = Models.Row & { tripId: string; paymentId: string; sideExpenseId: string; fromMemberId: string; amountSatang: number };

const ROW_LIMIT = 5000;

/** A short fixed ID from its parts: hex, so a valid row ID. */
const fixedId = (...parts: string[]) => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);

/**
 * THE LOCK (ADR 0010 section 2): an item's row ID is fixed by the Side expense and the sender, so a second
 * Side payment for the same two writes the same ID and gets a 409.
 */
export const itemRowIdOf = (sideExpenseId: string, senderMemberId: string): string => fixedId("side-payment-item", sideExpenseId, senderMemberId);

/** The Change history row of a move: fixed by the Side payment and the step it moves from, so two moves at once collide. */
export const moveHistoryRowIdOf = (paymentId: string, fromStep: number): string => `${paymentId}-${fromStep + 1}`;

export async function getSidePaymentRow(db: Db, tripId: string, paymentId: string): Promise<SidePaymentRow | null> {
  try {
    const row = await db.getRow<SidePaymentRow>({ databaseId: DATABASE_ID, tableId: TABLES.sideExpensePayments, rowId: paymentId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export async function listSidePaymentRows(db: Db, tripId: string): Promise<SidePaymentRow[]> {
  const { rows } = await db.listRows<SidePaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpensePayments,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

export async function listItemRowsOf(db: Db, paymentId: string): Promise<SidePaymentItemRow[]> {
  const { rows } = await db.listRows<SidePaymentItemRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpensePaymentItems,
    queries: [Query.equal("paymentId", paymentId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

export async function listItemRowsOfTrip(db: Db, tripId: string): Promise<SidePaymentItemRow[]> {
  const { rows } = await db.listRows<SidePaymentItemRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpensePaymentItems,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

export async function listItemRowsOfSideExpense(db: Db, tripId: string, sideExpenseId: string): Promise<SidePaymentItemRow[]> {
  const { rows } = await db.listRows<SidePaymentItemRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpensePaymentItems,
    queries: [Query.equal("tripId", tripId), Query.equal("sideExpenseId", sideExpenseId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/**
 * The lock (ADR 0010 section 2): true while any item of this Side expense, by any sender, is in a Side
 * payment that is live by effectiveStatusOf (not cancelled, and not unconfirmed once the Settlement row
 * exists). Locked: delete, a change of the amount, a change of who shares it.
 */
export async function isSideExpenseLocked(db: Db, tripId: string, sideExpenseId: string): Promise<boolean> {
  const items = await listItemRowsOfSideExpense(db, tripId, sideExpenseId);
  if (items.length === 0) return false;
  const [started, { rows: payments }] = await Promise.all([
    getSettlementRow(db, tripId).then((row) => row !== null),
    db.listRows<SidePaymentRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.sideExpensePayments,
      queries: [Query.equal("$id", [...new Set(items.map((i) => i.paymentId))]), Query.limit(ROW_LIMIT)],
      total: false,
    }),
  ]);
  return payments.some((p) => isLiveStatus(effectiveStatusOf(p.status, started)));
}

/**
 * The gate's second way in (ADR 0010 section 3): the sender has a Side payment to this receiver that is
 * to_pay or sent, by effectiveStatusOf, so never once the Settlement row exists.
 */
export async function hasOpenSidePayment(db: Db, tripId: string, fromMemberId: string, toMemberId: string): Promise<boolean> {
  const [started, payments] = await Promise.all([getSettlementRow(db, tripId).then((row) => row !== null), listSidePaymentRows(db, tripId)]);
  return payments.some((p) => p.fromMemberId === fromMemberId && p.toMemberId === toMemberId && isAwaitingMoneyStatus(effectiveStatusOf(p.status, started)));
}

/** The Side payments that count in the Balances: confirmed by effectiveStatusOf, the same function as the lock and the gate. */
export function countedSidePayments(payments: readonly SidePaymentRow[], settlementStarted: boolean): SidePaymentRow[] {
  return payments.filter((p) => effectiveStatusOf(p.status, settlementStarted) === "confirmed");
}
