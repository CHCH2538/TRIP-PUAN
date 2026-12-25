import "server-only";
import type { Models } from "node-appwrite";
import type { Satang } from "@/domain/money";
import type { RepaymentRow } from "./advance-repayments";
import { getCollectionRow, isLeftMember, listMemberRows, listPaymentRows, owedSatangOf, standingOf } from "./collections";
import type { MutationContext } from "./mutation";
import { onBehalfOf } from "./on-behalf";
import type { ExpenseRow } from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsSlips } from "./settlement";
import { getSidePaymentRow, moveHistoryRowIdOf } from "./side-payment-rows";
import { getPaymentRow, getSlipRow } from "./slips";
import { getTripRecord, type TripRecord } from "./trips";

/**
 * What the bot's 1:1 payment messages say (SUC-116), read from the records after the change is saved: never
 * from the request. Null when the record isn't (or is no longer) in the state the message is about, so a
 * payment undone a second later says nothing.
 *
 * Reads only, and only for src/server/line/payment-notices.ts: no screen and no request gets these. They hold
 * LINE user IDs, which never leave the server except as the address of the push.
 */

type Db = MutationContext["db"];
type MemberRow = Awaited<ReturnType<typeof listMemberRows>>[number];

/** `userId` null: a Name-only Member, or an account that was deleted. Nobody to send to. */
export type NoticePerson = { memberId: string; userId: string | null; name: string };
type TripFacts = Pick<TripRecord, "id" | "name" | "look">;
type CollectionFacts = { id: string; number: number; name: string | null };

const personOf = (members: readonly MemberRow[], memberId: string): NoticePerson | null => {
  const row = members.find((m) => m.$id === memberId);
  return row ? { memberId, userId: row.userId, name: row.name } : null;
};

async function rowOf<Row extends Models.Row & { tripId: string }>(db: Db, tripId: string, tableId: string, rowId: string): Promise<Row | null> {
  try {
    const row = await db.getRow<Row>({ databaseId: DATABASE_ID, tableId, rowId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

const tripAndMembers = (db: Db, tripId: string) => Promise.all([getTripRecord(db, tripId), listMemberRows(db, tripId)]);

/**
 * Who hears that `toMemberId` was paid: them, or, when they are a Name-only Member, the Trip creator who
 * confirms for them (SUC-82). When any Member may confirm there is no one person to tell, so nobody is told.
 */
function receiverOf(trip: TripRecord, members: readonly MemberRow[], t: { fromMemberId: string; toMemberId: string }): { to: NoticePerson; onBehalfOf: string | null } | null {
  const receiver = personOf(members, t.toMemberId);
  if (!receiver) return null;
  if (receiver.userId) return { to: receiver, onBehalfOf: null };
  const behalf = onBehalfOf(trip, members, t);
  const creator = behalf?.by === "creator" ? personOf(members, behalf.memberIds[0]!) : null;
  return creator ? { to: creator, onBehalfOf: receiver.name } : null;
}

// ---------------------------------------------------------------- Slips

/** A Slip that waits for its Money holder. `owedSatang`: what they still owed when they sent it; null with no Collection. */
export async function slipSentFacts(db: Db, tripId: string, slipId: string) {
  const [[trip, members], slip] = await Promise.all([tripAndMembers(db, tripId), getSlipRow(db, slipId)]);
  if (!trip || !slip || slip.tripId !== tripId || slip.status !== "waiting") return null;
  const payer = personOf(members, slip.memberId);
  const to = personOf(members, slip.holderMemberId);
  if (!payer || !to) return null;
  const [collection, payment] = await Promise.all([collectionOf(db, tripId, slip.collectionId), getPaymentRow(db, slip.paymentId)]);
  return { trip: trip as TripFacts, payer, to, collection, owedSatang: payment?.amountSatang ?? null };
}

async function collectionOf(db: Db, tripId: string, collectionId: string | null): Promise<CollectionFacts | null> {
  const row = collectionId ? await getCollectionRow(db, tripId, collectionId) : null;
  return row && { id: row.$id, number: row.number, name: row.name };
}

/** A decided Slip, for the Member who sent it. */
export async function slipDecidedFacts(db: Db, tripId: string, slipId: string, status: "confirmed" | "rejected") {
  const [[trip, members], slip] = await Promise.all([tripAndMembers(db, tripId), getSlipRow(db, slipId)]);
  if (!trip || !slip || slip.tripId !== tripId || slip.status !== status || !slip.decidedByMemberId) return null;
  const to = personOf(members, slip.memberId);
  const by = personOf(members, slip.decidedByMemberId);
  if (!to || !by) return null;
  const collection = await collectionOf(db, tripId, slip.collectionId);
  return { trip: trip as TripFacts, to, by, slip, collection, isLeft: members.some((m) => m.$id === to.memberId && isLeftMember(m)) };
}

export async function slipConfirmedFacts(db: Db, tripId: string, slipId: string) {
  const facts = await slipDecidedFacts(db, tripId, slipId, "confirmed");
  const payment = facts && (await getPaymentRow(db, facts.slip.paymentId));
  if (!facts || payment?.status !== "confirmed") return null;
  let leftSatang: Satang = 0;
  const row = facts.collection && (await getCollectionRow(db, tripId, facts.collection.id));
  if (row) {
    const [owed, payments] = await Promise.all([owedSatangOf(db, row, facts.to.memberId), listPaymentRows(db, row.$id)]);
    leftSatang = standingOf(owed, payments.filter((p) => p.memberId === facts.to.memberId)).remainingSatang;
  }
  return { ...facts, amountSatang: payment.amountSatang as Satang, leftSatang };
}

export async function slipRejectedFacts(db: Db, tripId: string, slipId: string) {
  const facts = await slipDecidedFacts(db, tripId, slipId, "rejected");
  if (!facts?.slip.rejectReason) return null;
  // A new Slip is refused once the Settlement started and from a Left member: the message then doesn't ask for one.
  return { ...facts, reason: facts.slip.rejectReason, canResend: !facts.isLeft && (await acceptsSlips(db, tripId)) };
}

// ---------------------------------------------------------------- Side payments

export async function sidePaymentSentFacts(db: Db, tripId: string, paymentId: string) {
  const [[trip, members], payment] = await Promise.all([tripAndMembers(db, tripId), getSidePaymentRow(db, tripId, paymentId)]);
  if (!trip || payment?.status !== "sent") return null;
  const payer = personOf(members, payment.fromMemberId);
  const receiver = receiverOf(trip, members, payment);
  if (!payer || !receiver) return null;
  return { trip: trip as TripFacts, payer, ...receiver, amountSatang: payment.amountSatang as Satang, itemCount: payment.itemCount };
}

/** A Side payment the receiver's side confirmed, or sent back as not received, for its sender. */
export async function sidePaymentAnsweredFacts(db: Db, tripId: string, paymentId: string, answer: "confirmed" | "not_received") {
  const [[trip, members], payment] = await Promise.all([tripAndMembers(db, tripId), getSidePaymentRow(db, tripId, paymentId)]);
  if (!trip || !payment) return null;
  if (answer === "confirmed" ? payment.status !== "confirmed" : payment.status !== "to_pay" || !payment.notReceivedAt) return null;
  // Who sent it back is only in the Change history: the row of the move that led to this step.
  const byMemberId =
    answer === "confirmed"
      ? payment.confirmedByMemberId
      : (await rowOf<Models.Row & { tripId: string; memberId: string }>(db, tripId, TABLES.changeHistory, moveHistoryRowIdOf(paymentId, payment.step - 1)))?.memberId;
  const to = personOf(members, payment.fromMemberId);
  const by = byMemberId ? personOf(members, byMemberId) : null;
  const receiver = personOf(members, payment.toMemberId);
  if (!to || !by || !receiver) return null;
  return {
    trip: trip as TripFacts,
    to,
    by,
    onBehalfOf: by.memberId === receiver.memberId ? null : receiver.name,
    amountSatang: payment.amountSatang as Satang,
    itemCount: payment.itemCount,
    notReceivedAt: payment.notReceivedAt ?? null,
  };
}

// ---------------------------------------------------------------- Settlement transfers

type TransferRow = Models.Row & { tripId: string; fromMemberId: string; toMemberId: string; amountSatang: Satang; receivedByMemberId?: string };

/** A payer's heads-up that still stands. The receiver may be the Money holder, for a transfer into the Pool wallet. */
export async function transferSentFacts(db: Db, tripId: string, rowId: string) {
  const [[trip, members], sent, received] = await Promise.all([
    tripAndMembers(db, tripId),
    rowOf<TransferRow>(db, tripId, TABLES.settlementSent, rowId),
    rowOf<TransferRow>(db, tripId, TABLES.settlementTransfers, rowId),
  ]);
  if (!trip || !sent || received) return null;
  const payer = personOf(members, sent.fromMemberId);
  const receiver = receiverOf(trip, members, sent);
  if (!payer || !receiver) return null;
  // The row's ID is the transfer's and how many between the two were received before (settlement.ts).
  return { trip: trip as TripFacts, payer, ...receiver, amountSatang: sent.amountSatang, transferId: rowId.replace(/-\d+$/, "") };
}

export async function transferReceivedFacts(db: Db, tripId: string, rowId: string) {
  const [[trip, members], row] = await Promise.all([tripAndMembers(db, tripId), rowOf<TransferRow>(db, tripId, TABLES.settlementTransfers, rowId)]);
  if (!trip || !row?.receivedByMemberId) return null;
  const to = personOf(members, row.fromMemberId);
  const by = personOf(members, row.receivedByMemberId);
  return to && by ? { trip: trip as TripFacts, to, by, amountSatang: row.amountSatang } : null;
}

// ---------------------------------------------------------------- an Advance paid back

export async function advanceRepaidFacts(db: Db, tripId: string, repaymentId: string) {
  const [[trip, members], repayment] = await Promise.all([tripAndMembers(db, tripId), rowOf<RepaymentRow>(db, tripId, TABLES.advanceRepayments, repaymentId)]);
  // A take-back is the Money holder paying themselves.
  if (!trip || !repayment || repayment.takeBackId) return null;
  const to = personOf(members, repayment.memberId);
  const payer = personOf(members, repayment.recordedByMemberId);
  const advance = await rowOf<ExpenseRow>(db, tripId, TABLES.poolExpenses, repayment.expenseId);
  if (!to || !payer || !advance) return null;
  return { trip: trip as TripFacts, to, payer, amountSatang: repayment.amountSatang as Satang, expenseId: advance.$id, title: advance.title };
}
