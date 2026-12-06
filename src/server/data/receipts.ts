import "server-only";
import { ID, type Models } from "node-appwrite";
import { z } from "zod";
import { isPoolExpenseComplete } from "@/domain/receipts";
import { cleanSlipImage } from "../slip-image";
import { addChange } from "./change-history";
import { seesUnapprovedAdvance } from "./advance-approvers";
import { actorMemberRow, creatorOrMoneyHolderOfOpenTrip, poolWalletRoles, writerMemberRow } from "./collections";
import { keptName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import type { ReceiptImages } from "./receipt-images";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * Receipts (SUC-21): a seller's proof of a purchase, attached to a Pool expense as a photo. The Member
 * who recorded the expense, the Trip creator or the Money holder attaches one while the Trip is open;
 * attaching again replaces it. The Trip creator or Money holder may instead waive it, their own
 * expenses included. Every Member of the Trip sees the Receipt and the waiver. A Pool expense with
 * neither is incomplete (domain/receipts.ts).
 *
 * The photo is cleaned exactly like a Slip image (type from its bytes, re-encoded as a JPEG with no
 * metadata, at most 2000 px) and stored in the private `receipts` bucket. Never log the photo or who sent it.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

/** The columns of a pool_expenses row this file reads. The receipt ones are missing on rows from before SUC-21. */
type ReceiptRow = Models.Row & {
  tripId: string;
  recordedByMemberId: string;
  receiptFileId?: string | null;
  receiptWaivedByMemberId?: string | null;
  receiptWaivedByName?: string | null;
  receiptWaivedAt?: string | null;
  /** SUC-22: set on an Advance; its payer and status. */
  paidByMemberId?: string | null;
  advanceStatus?: "pending" | "approved" | "rejected" | null;
  /** SUC-84: an own-money cost (an Advance the Money holder paid), saved approved. */
  ownMoney?: boolean | null;
};

/**
 * An approved Advance's Receipt is what it was approved on: nobody replaces or waives it after (SUC-22).
 * Nor does an Advance's payer waive their own Receipt: approval needs a Receipt or someone else's waiver.
 * An own-money cost is the exception for attaching: nobody approved its Receipt, so one is attached after
 * it counts (ADR 0009 section 2), by whoever may change the cost, and only while it has none. Nobody waives it.
 */
const isLockedAdvance = (row: ReceiptRow) => row.advanceStatus === "approved" && !row.ownMoney;

export const receiptImageSrc = (tripId: string, expenseId: string) =>
  `/api/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}/receipt`;

const invalid = (mutation: string, code: string) => new InvalidInputError(mutation, [{ path: "receipt", code }]);

/** A Pool expense of this Trip, or null (also for one of another Trip). */
async function getReceiptRow(db: Db, tripId: string, expenseId: string): Promise<ReceiptRow | null> {
  try {
    const row = await db.getRow<ReceiptRow>({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/**
 * The actor's Member row and the expense, when the actor may attach its Receipt: the Trip is open and
 * they recorded the expense, created the Trip or hold its money. Null otherwise.
 */
async function attacherOf(ctx: Ctx, tripId: string, expenseId: string) {
  if (!ctx.actor) return null;
  const [trip, me, { holderId }, row] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    // A Left member is read-only (SUC-26), even on an expense they recorded.
    writerMemberRow(ctx, tripId),
    poolWalletRoles(ctx.db, tripId),
    getReceiptRow(ctx.db, tripId, expenseId),
  ]);
  if (!trip || !acceptsChanges(trip) || !me || !row || isLockedAdvance(row)) return null;
  const isCreator = me.userId === trip.creatorUserId;
  // An own-money cost follows its edit rule (ADR 0009 section 3): the payer alone while they hold the money,
  // otherwise the Trip creator or the Money holder, never the payer. And a Receipt it already has is not
  // replaced (security #292): the old photo would be deleted with no record of it. A wrong photo means
  // deleting the cost and recording it again.
  if (row.ownMoney) {
    const payerHolds = row.paidByMemberId === holderId;
    const mayChange = payerHolds ? me.$id === row.paidByMemberId : (isCreator || me.$id === holderId) && me.$id !== row.paidByMemberId;
    return mayChange && !row.receiptFileId ? { me, row } : null;
  }
  const may = row.recordedByMemberId === me.$id || isCreator || me.$id === holderId;
  return may ? { me, row } : null;
}

async function inTransaction(db: Db, write: (transactionId: string) => Promise<void>): Promise<void> {
  const { $id: transactionId } = await db.createTransaction();
  try {
    await write(transactionId);
    await db.updateTransaction({ transactionId, commit: true });
  } catch (error) {
    await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
    throw error;
  }
}

const target = z.object({ tripId: rowId, expenseId: rowId });

/**
 * Attach (or replace) a Pool expense's Receipt. `image`: the file as received. Refusals: ForbiddenError,
 * or InvalidInputError `receipt` with not_image or too_big.
 */
export function attachReceipt(deps: { images: ReceiptImages }) {
  return defineMutation({
    name: "attachReceipt",
    input: target.extend({ image: z.instanceof(Uint8Array) }),
    authorize: async (ctx, input) => (await attacherOf(ctx, input.tripId, input.expenseId)) !== null,
    run: async (ctx, input) => {
      const cleaned = await cleanSlipImage(input.image);
      if (!cleaned.ok) throw invalid("attachReceipt", cleaned.code);
      // Re-read just before writing: the Trip may have closed or a role changed while the photo was cleaned.
      const now = await attacherOf(ctx, input.tripId, input.expenseId);
      if (!now) throw new ForbiddenError("attachReceipt");
      const { me } = now;
      const replaced = now.row.receiptFileId ?? null;

      const fileId = ID.unique();
      await deps.images.put(fileId, cleaned.jpeg);
      try {
        await inTransaction(ctx.db, async (transactionId) => {
          await ctx.db.updateRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.poolExpenses,
            rowId: input.expenseId,
            data: { receiptFileId: fileId },
            transactionId,
          });
          await addChange(
            ctx.db,
            { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "receipt_attached", targetId: input.expenseId },
            transactionId,
          );
        });
      } catch (error) {
        await deps.images.remove(fileId).catch(() => undefined);
        throw error;
      }
      // The replaced photo goes only once the new one is saved. Failing here leaves a file nothing points to.
      if (replaced) await deps.images.remove(replaced).catch(() => undefined);
    },
  });
}

/**
 * The Trip creator or Money holder of an open Trip waives a Pool expense's Receipt, their own expenses
 * included. Their name is kept on the expense. Refused with `receipt: attached` once it has a Receipt;
 * waiving one already waived changes nothing (the first waiver stands).
 */
export const waiveReceipt = defineMutation({
  name: "waiveReceipt",
  input: target,
  authorize: async (ctx, input) =>
    (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null && (await getReceiptRow(ctx.db, input.tripId, input.expenseId)) !== null,
  run: async (ctx, input) => {
    const [me, managerId, row] = await Promise.all([
      actorMemberRow(ctx, input.tripId),
      creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId),
      getReceiptRow(ctx.db, input.tripId, input.expenseId),
    ]);
    // An approved Advance, own-money cost or not, is never waived: its Receipt, or the lack of one, stands.
    if (!me || managerId === null || !row || row.advanceStatus === "approved" || row.paidByMemberId === me.$id) throw new ForbiddenError("waiveReceipt");
    if (row.receiptFileId) throw invalid("waiveReceipt", "attached");
    if (row.receiptWaivedAt) return;
    await inTransaction(ctx.db, async (transactionId) => {
      await ctx.db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolExpenses,
        rowId: input.expenseId,
        data: { receiptWaivedByMemberId: me.$id, receiptWaivedByName: me.name.slice(0, 80), receiptWaivedAt: new Date().toISOString() },
        transactionId,
      });
      await addChange(
        ctx.db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "receipt_waived", targetId: input.expenseId },
        transactionId,
      );
    });
  },
});

// ---------------------------------------------------------------- reads

export type ReceiptView = {
  receipt: { imageSrc: string } | null;
  /** Who waived it (their name now, or "name (left)" once they are gone) and when. */
  receiptWaiver: { byName: string; at: string } | null;
  /** Neither a Receipt nor a waiver. */
  isIncomplete: boolean;
};

/** A Pool expense's Receipt facts as S13 shows them. */
export function receiptViewOf(row: ReceiptRow, members: ReadonlyArray<{ $id: string; name: string }>): ReceiptView {
  let receiptWaiver: ReceiptView["receiptWaiver"] = null;
  if (row.receiptWaivedAt) {
    const now = members.find((m) => m.$id === row.receiptWaivedByMemberId)?.name;
    const kept = row.receiptWaivedByName;
    const byName = now ?? (kept ? keptName(kept) : "");
    receiptWaiver = { byName, at: row.receiptWaivedAt };
  }
  return {
    receipt: row.receiptFileId ? { imageSrc: receiptImageSrc(row.tripId, row.$id) } : null,
    receiptWaiver,
    isIncomplete: !isPoolExpenseComplete(row),
  };
}

/** True when the actor may attach this expense's Receipt now (S13 shows the button). */
export async function canAttachReceiptFor(ctx: Ctx, tripId: string, expenseId: string): Promise<boolean> {
  return (await attacherOf(ctx, tripId, expenseId)) !== null;
}

/**
 * A Receipt photo for the image route: every Member of the expense's Trip, Closed or not. An Advance
 * not yet approved follows getAdvanceFor: only its payer, the Money holder and the Trip creator
 * (seesUnapprovedAdvance in advance-approvers.ts, ADR 0009 section 5).
 * Null for anyone else, another Trip's expense, and an expense with no Receipt (all the same 404).
 */
export async function getReceiptImageFor(ctx: Ctx, images: ReceiptImages, tripId: string, expenseId: string): Promise<Uint8Array | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(expenseId).success) return null;
  const [me, row] = await Promise.all([actorMemberRow(ctx, tripId), getReceiptRow(ctx.db, tripId, expenseId)]);
  if (!me || !row?.receiptFileId) return null;
  if (row.advanceStatus && row.advanceStatus !== "approved") {
    const [trip, { holderId }] = await Promise.all([getTripRecord(ctx.db, tripId), poolWalletRoles(ctx.db, tripId)]);
    if (!seesUnapprovedAdvance(me, row.paidByMemberId ?? "", { creatorUserId: trip?.creatorUserId, holderId })) return null;
  }
  return images.get(row.receiptFileId);
}
