import "server-only";
import { createHash } from "node:crypto";
import { ID } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { bangkokToday } from "@/domain/trip-phase";
import { addChange } from "./change-history";
import { cancelHolderRequestOnLock } from "./holder-request-lock";
import { actorMemberRow, getCollectionFor, listCollectionRows, listMemberRows, writerMemberRow } from "./collections";
import { bahtAmount } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsSlips } from "./settlement";
import { listPaymentRowsOfTrip } from "./pool-log";
import { getPaymentRow, getSlipRow, getWalletRow, listTripSlipRows, slipImageSrc, type SlipRow } from "./slips";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * The Money holder's side of Slips (SUC-13, S14): the queue, confirming the amount received, and
 * rejecting with a reason. Every write re-reads the Money holder inside `run`. Nothing from a Slip is
 * ever logged.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

const invalid = (mutation: string, path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);

/**
 * The Money holder deciding a waiting Slip of an open Trip, with no holder change pending. Read again
 * inside every `run`, just before writing: the holder may have changed since `authorize`.
 */
async function decision(ctx: Ctx, tripId: string, slipId: string) {
  if (!ctx.actor) return null;
  const [trip, me, wallet, slip] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    writerMemberRow(ctx, tripId),
    getWalletRow(ctx.db, tripId),
    getSlipRow(ctx.db, slipId),
  ]);
  if (!trip || !acceptsChanges(trip) || !me || !wallet || !slip || slip.tripId !== tripId || slip.status !== "waiting") return null;
  if (wallet.moneyHolderMemberId !== me.$id || wallet.pendingHolderMemberId) return null;
  // A Collection's Slip holds a waiting payment; a Slip with no Collection gets its payment on confirm.
  const payment = await getPaymentRow(ctx.db, slip.paymentId);
  if (slip.collectionId ? !payment || payment.status !== "waiting" : payment !== null) return null;
  // Rejecting stays open when the sender is gone, to clear the queue; confirming does not (SUC-56 M3).
  const senderIsMember = (await listMemberRows(ctx.db, tripId)).some((m) => m.$id === slip.memberId);
  return { me, wallet, slip, payment, senderIsMember };
}

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/** The change history row of a Slip's confirm: one per Slip, ever. */
const confirmChangeId = (slipId: string) => `${slipId}-confirm`;

/**
 * The holder must say they found the money: the holder changed, nothing was owed to compare with, or
 * the QR could not be read, so neither reuse nor anything else about the transfer was checked.
 */
const needsBankCheck = (slip: SlipRow) => slip.holderChanged || !slip.collectionId || slip.qrStatus === "unreadable";

/**
 * S14 amount: the Money holder confirms the amount that reached their bank account. It starts at what
 * is owed (the QR carries no amount): less leaves the Member part paid, more is recorded in full and
 * the excess stays in their Balance. Only the current Money holder, only for a Slip sent to them; a
 * flagged Slip (the holder changed after the Collection was made) needs `checkedBank: true`, and so
 * does a Slip with no Collection, whose whole amount goes to the Member's Balance.
 */
export const confirmSlip = defineMutation({
  name: "confirmSlip",
  input: z.object({ tripId: rowId, slipId: rowId, amount: bahtAmount, checkedBank: z.boolean().default(false) }),
  authorize: async (ctx, input) => (await decision(ctx, input.tripId, input.slipId)) !== null,
  run: async (ctx, input): Promise<{ paymentId: string; memberId: string; amountSatang: Satang }> => {
    const { db } = ctx;
    const now = await decision(ctx, input.tripId, input.slipId);
    // The Slip was sent to someone who is no longer the Money holder: it stays waiting.
    if (!now || now.slip.holderMemberId !== now.wallet.moneyHolderMemberId) throw new ForbiddenError("confirmSlip");
    // The sender was removed from the Trip: no payment for someone who isn't in it. The holder can reject.
    if (!now.senderIsMember) throw invalid("confirmSlip", "amount", "member_removed");
    // The Settlement started since it was sent (SUC-56 M4): it can only be rejected now.
    if (!(await acceptsSlips(db, input.tripId))) throw invalid("confirmSlip", "amount", "settling");
    if (needsBankCheck(now.slip) && !input.checkedBank) throw invalid("confirmSlip", "checkedBank", "required");
    const { me, slip, payment } = now;
    const decidedAt = new Date().toISOString();
    const confirmed = { status: "confirmed", amountSatang: input.amount, method: "transfer", recordedByMemberId: me.$id, confirmedAt: decidedAt };
    const paymentId = payment?.$id ?? ID.unique();
    const { $id: transactionId } = await db.createTransaction();
    try {
      // First, one confirm per Slip: a second (a double submit) reuses this row ID, fails and rolls back.
      await addChange(
        db,
        {
          rowId: confirmChangeId(slip.$id),
          memberName: me.name,
          tripId: input.tripId,
          memberId: me.$id,
          action: "payment_confirmed",
          targetId: paymentId,
          fields: [
            { field: "amountSatang", after: input.amount, memberId: slip.memberId },
            { field: "via", after: "slip" },
            ...(slip.qrStatus === "unreadable" ? [{ field: "qrStatus", after: "unreadable" }] : []),
            ...(needsBankCheck(slip) ? [{ field: "checkedBank", after: "yes" }] : []),
          ],
        },
        transactionId,
      );
      if (payment) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: paymentId, data: confirmed, transactionId });
      } else {
        const data = { ...confirmed, tripId: input.tripId, collectionId: null, memberId: slip.memberId, via: "slip", receivedDate: bangkokToday(), slipId: slip.$id };
        await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: paymentId, data, transactionId });
      }
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.slips,
        rowId: slip.$id,
        data: { status: "confirmed", paymentId, decidedByMemberId: me.$id, decidedByName: me.name.slice(0, 80), decidedAt },
        transactionId,
      });
      await cancelHolderRequestOnLock(db, input.tripId, transactionId);
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      // Confirmed already (a double submit): refused like any Slip that isn't waiting.
      if (isConflict(error)) throw new ForbiddenError("confirmSlip");
      throw error;
    }
    return { paymentId, memberId: slip.memberId, amountSatang: input.amount };
  },
});

/** The Change history row of a Slip's reject: one per Slip, named by a hash so the row never holds the Slip's ID. */
const rejectChangeId = (slipId: string) => createHash("sha256").update(`${slipId}|reject`).digest("hex").slice(0, 36);

const rejectReason = z.string().transform((text, ctx) => {
  const reason = text.trim();
  const code = !reason ? "required" : reason.length > 200 ? "too_long" : null;
  if (!code) return reason;
  ctx.addIssue({ code: "custom", message: code, params: { code } });
  return z.NEVER;
});

/**
 * S14 reject: the Money holder says no, with a reason (1–200 characters) only the sender sees. Nothing
 * is counted: the waiting payment goes. The Slip itself keeps who, when and why; the Change history
 * (SUC-61) gets slip_rejected with who rejected whose Slip, never the reason nor the Slip's ID (its
 * image's file ID). The Slip keeps its QR, so the same transfer can't be sent again.
 */
export const rejectSlip = defineMutation({
  name: "rejectSlip",
  input: z.object({ tripId: rowId, slipId: rowId, reason: rejectReason }),
  authorize: async (ctx, input) => (await decision(ctx, input.tripId, input.slipId)) !== null,
  run: async (ctx, input): Promise<{ memberId: string }> => {
    const { db } = ctx;
    const now = await decision(ctx, input.tripId, input.slipId);
    if (!now) throw new ForbiddenError("rejectSlip");
    const { me, slip, payment } = now;
    const { $id: transactionId } = await db.createTransaction();
    try {
      if (payment) await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: payment.$id, transactionId });
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.slips,
        rowId: slip.$id,
        data: {
          status: "rejected",
          paymentId: null,
          decidedByMemberId: me.$id,
          decidedByName: me.name.slice(0, 80),
          decidedAt: new Date().toISOString(),
          rejectReason: input.reason,
        },
        transactionId,
      });
      // One reject per Slip: a second at the same moment reuses this row ID, fails and rolls back.
      await addChange(
        db,
        { rowId: rejectChangeId(slip.$id), tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "slip_rejected", targetId: slip.memberId },
        transactionId,
      );
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      if (isConflict(error)) throw new ForbiddenError("rejectSlip");
      throw error;
    }
    return { memberId: slip.memberId };
  },
});

// ---------------------------------------------------------------- reads

/** One Slip in the Money holder's queue (S14). */
export type SlipToReview = {
  slipId: string;
  memberName: string;
  /** Null: sent with no Collection open. Confirmed, the whole amount goes to the Member's Balance. */
  collection: { id: string; number: number; name: string | null } | null;
  /** What the Member owed when they sent it: the amount the confirm sheet starts at (0: no Collection). */
  owedSatang: Satang;
  sentAt: string;
  imageSrc: string;
  /** "reuse not checked": the QR could not be read. */
  isUnchecked: boolean;
  /** The money may have gone to an earlier Money holder. */
  holderChanged: boolean;
  /** Confirming needs the "I found it in my bank app" tick: holderChanged, or no Collection. */
  needsBankCheck: boolean;
  /** Sent to an earlier Money holder: it can only be rejected. */
  isForEarlierHolder: boolean;
  /** The sender is no longer a Member of the Trip (SUC-56 M3): confirm refuses, so it can only be rejected. */
  isFromRemovedMember: boolean;
  /** The Settlement has started (SUC-56 M4): confirm refuses for every Slip, so it can only be rejected. */
  settlingBlocked: boolean;
};

/** S14: the waiting Slips, oldest first. Only for the current Money holder of an open Trip (null otherwise). */
export async function listSlipsToReviewFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ slips: SlipToReview[]; isHolderChanging: boolean; holderName: string } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const [trip, me, wallet] = await Promise.all([getTripRecord(db, tripId), actorMemberRow(ctx, tripId), getWalletRow(db, tripId)]);
  if (!trip || !acceptsChanges(trip) || !me || !wallet || wallet.moneyHolderMemberId !== me.$id) return null;
  // SUC-65: the Trip's Slips and payments as the Trip home already reads them, then only the waiting ones.
  const [tripSlips, members, collections, tripPayments, accepting] = await Promise.all([
    listTripSlipRows(db, tripId),
    listMemberRows(db, tripId),
    listCollectionRows(db, tripId),
    listPaymentRowsOfTrip(db, tripId, undefined, { withVoided: true }),
    acceptsSlips(db, tripId),
  ]);
  const slips = tripSlips.filter((s) => s.status === "waiting");
  const payments = tripPayments.filter((p) => p.status === "waiting");
  const nameOf = new Map(members.map((m) => [m.$id, m.name]));
  const collectionOf = new Map(collections.map((c) => [c.$id, c]));
  const owedOf = new Map(payments.map((p) => [p.$id, p.amountSatang]));
  return {
    isHolderChanging: Boolean(wallet.pendingHolderMemberId),
    holderName: me.name,
    slips: slips
      .toSorted((a, b) => (a.sentAt ?? "").localeCompare(b.sentAt ?? ""))
      .flatMap((s) => {
        const collection = s.collectionId ? collectionOf.get(s.collectionId) : null;
        if (collection === undefined) return [];
        return [
          {
            slipId: s.$id,
            memberName: nameOf.get(s.memberId) ?? "",
            collection: collection && { id: collection.$id, number: collection.number, name: collection.name },
            owedSatang: owedOf.get(s.paymentId ?? "") ?? 0,
            sentAt: s.sentAt!,
            imageSrc: slipImageSrc(tripId, s.$id),
            isUnchecked: s.qrStatus === "unreadable",
            holderChanged: s.holderChanged,
            needsBankCheck: needsBankCheck(s),
            isForEarlierHolder: s.holderMemberId !== wallet.moneyHolderMemberId,
            isFromRemovedMember: !nameOf.has(s.memberId),
            settlingBlocked: !accepting,
          },
        ];
      }),
  };
}

/** What a Money holder just decided, for the S14 toast. A rejection names the Member only. */
export type SlipDecision =
  | {
      status: "confirmed";
      memberName: string;
      amountSatang: Satang;
      /** False: sent with no Collection, so the whole amount went to the Member's Balance. */
      hasCollection: boolean;
      /** Still owed in that Collection (0 when paid, or with no Collection). */
      leftSatang: Satang;
      /** Paid over what that Collection asked; it counts toward the Member's Balance. */
      extraSatang: Satang;
    }
  | { status: "rejected"; memberName: string };

/**
 * The toast after S14 confirm (`?confirmed=<slipId>`) or reject (`?rejected=<slipId>`): read back from
 * the records, never from the query. Only for the current Money holder of an open Trip, and only a
 * Slip of this Trip they decided themselves (null otherwise).
 */
export async function getSlipDecisionFor(ctx: Ctx, tripId: string, slipId: string): Promise<SlipDecision | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(slipId).success) return null;
  const { db } = ctx;
  const [trip, me, wallet, slip] = await Promise.all([
    getTripRecord(db, tripId),
    actorMemberRow(ctx, tripId),
    getWalletRow(db, tripId),
    getSlipRow(db, slipId),
  ]);
  if (!trip || !acceptsChanges(trip) || !me || !wallet || wallet.moneyHolderMemberId !== me.$id) return null;
  if (!slip || slip.tripId !== tripId || slip.decidedByMemberId !== me.$id) return null;
  const memberName = (await listMemberRows(db, tripId)).find((m) => m.$id === slip.memberId)?.name ?? "";
  if (slip.status === "rejected") return { status: "rejected", memberName };
  if (slip.status !== "confirmed") return null;
  const [payment, collection] = await Promise.all([
    getPaymentRow(db, slip.paymentId),
    slip.collectionId ? getCollectionFor(ctx, tripId, slip.collectionId) : null,
  ]);
  if (!payment || payment.status !== "confirmed") return null;
  const standing = collection?.members.find((m) => m.memberId === slip.memberId);
  return {
    status: "confirmed",
    memberName,
    amountSatang: payment.amountSatang,
    hasCollection: Boolean(slip.collectionId),
    leftSatang: standing?.remainingSatang ?? 0,
    extraSatang: standing ? Math.max(0, standing.paidSatang - standing.owedSatang) : 0,
  };
}
