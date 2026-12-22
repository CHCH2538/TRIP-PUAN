import "server-only";
import { createHash } from "node:crypto";
import { Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { listBalancesFor } from "./balance";
import { addChange } from "./change-history";
import { actorMemberRow } from "./collections";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { listExpenseRows } from "./pool-expenses";
import { listPaymentRowsOfTrip } from "./pool-log";
import { getEffectiveReceivingAccount, getPoolWalletRow, NO_WAITING_ACCOUNT } from "./pool-wallets";
import type { ReceiptImages } from "./receipt-images";
import type { SlipImages } from "./slip-images";
import { listSideExpenseRows } from "./side-expenses";
import { creatorOfTrip, getTripRecord, hasPool, rowId } from "./trips";

/**
 * SUC-46: the Trip creator archives, brings back or deletes their Trip, in any phase, with or without
 * money recorded. Nobody else can: every action checks the creator on the server.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = MutationContext["db"];

const tripIdInput = z.object({ tripId: rowId });

/**
 * Writes the archive mark and its Change history entry in one transaction. Checks the Trip creator and
 * the archive state again just before the write, not only in authorize.
 */
async function setArchived(ctx: Ctx, tripId: string, archived: boolean): Promise<void> {
  const [trip, me] = await Promise.all([creatorOfTrip(ctx, tripId), actorMemberRow(ctx, tripId)]);
  if (!trip || !me || (trip.archivedAt !== null) === archived) throw new ForbiddenError("setArchived");
  const { db } = ctx;
  // One whose time has come already took effect, read or not: put it in place before archiving.
  if (archived) await getEffectiveReceivingAccount(db, tripId);
  const wallet = await getPoolWalletRow(db, tripId);
  const { $id: transactionId } = await db.createTransaction();
  try {
    await db.updateRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.trips,
      rowId: tripId,
      data: { archivedAt: archived ? new Date().toISOString() : null },
      transactionId,
    });
    // SUC-72: nobody can cancel a waiting receiving account on an archived Trip, so archiving drops it.
    // Bringing a Trip back drops one too: only a Trip archived before this fix can still hold one.
    // By its time, not its PromptPay column: a waiting bank account (SUC-86) has none.
    if (wallet?.pendingPromptPayEffectiveAt) {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: NO_WAITING_ACCOUNT, transactionId });
    }
    await addChange(
      db,
      { tripId, memberId: me.$id, memberName: me.name, action: archived ? "trip_archived" : "trip_unarchived", targetId: tripId },
      transactionId,
    );
    await db.updateTransaction({ transactionId, commit: true });
  } catch (error) {
    await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
    throw error;
  }
}

/** Archive: read-only for every Member and the bot stays silent, until the Trip creator brings it back. */
export const archiveTrip = defineMutation({
  name: "archiveTrip",
  input: tripIdInput,
  authorize: async (ctx, input) => {
    const trip = await creatorOfTrip(ctx, input.tripId);
    return trip !== null && trip.archivedAt === null && (await actorMemberRow(ctx, input.tripId)) !== null;
  },
  run: (ctx, input) => setArchived(ctx, input.tripId, true),
});

/** Bring it back: exactly as it was, in the phase its dates and records give it. */
export const unarchiveTrip = defineMutation({
  name: "unarchiveTrip",
  input: tripIdInput,
  authorize: async (ctx, input) => {
    const trip = await creatorOfTrip(ctx, input.tripId);
    return trip !== null && trip.archivedAt !== null && (await actorMemberRow(ctx, input.tripId)) !== null;
  },
  run: (ctx, input) => setArchived(ctx, input.tripId, false),
});

/** How the typed name is compared with the Trip's: trimmed and NFC, as the confirm sheet does. */
const comparable = (name: string) => name.normalize("NFC").trim();

/**
 * Delete: permanent. The typed name must match the Trip's. It writes the tombstone, then marks the Trip
 * as deleting (gone for everyone from that write on), then removes everything in batches. The daily cron
 * (finishPendingTripDeletions) sweeps again and removes the Trip row, and finishes a delete cut off
 * part-way.
 */
/** The creator in the delete log: 16 hex characters of the SHA-256 of their LINE user ID (SUC-50). */
export const creatorLogId = (lineUserId: string) => createHash("sha256").update(lineUserId).digest("hex").slice(0, 16);

/** Where a Trip's image files live: Slip images and Receipt photos (SUC-21). */
export type TripFiles = { slips: SlipImages; receipts: ReceiptImages };

export function deleteTripMutation(images: TripFiles) {
  return defineMutation({
    name: "deleteTrip",
    input: tripIdInput.extend({ name: z.string().max(200) }),
    authorize: async (ctx, input) => (await creatorOfTrip(ctx, input.tripId)) !== null,
    run: async (ctx, input) => {
      // Checked again just before the writes, not only in authorize.
      const trip = await creatorOfTrip(ctx, input.tripId);
      if (!trip) throw new ForbiddenError("deleteTrip");
      if (comparable(input.name) !== comparable(trip.name)) throw new InvalidInputError("deleteTrip", [{ path: "name", code: "mismatch" }]);
      const now = new Date().toISOString();
      await writeTombstone(ctx.db, input.tripId, now);
      await ctx.db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: input.tripId, data: { deletingAt: now } });
      // IDs only: no name, Members or amounts (the history goes with the Trip). Never the LINE user ID:
      // the app has no other ID for a person, so a short hash of it ties deletes by the same creator (SUC-50).
      console.info(`Trip deleted: trip=${input.tripId} creator=${creatorLogId(ctx.actor!.userId)}`);
      try {
        await finishTripDeletion(ctx.db, images, input.tripId);
      } catch (error) {
        // Already gone for everyone; the daily cron finishes the rest. The creator sees it deleted.
        console.error(`Trip delete unfinished, left for the cron: trip=${input.tripId}`, error instanceof Error ? error.name : "unknown error");
      }
    },
  });
}

/**
 * What the delete sheet says will be lost, from the records: for the Trip creator only. Totals and a
 * yes/no only, never one Member's Balance.
 */
export type DeleteTripFacts = { memberCount: number; poolSatang: Satang; hasOpenBalance: boolean; hasMoney: boolean; /** SUC-113: a no-pool Trip's logged spending, hidden bills included. */ noPoolSpentSatang?: Satang };

export async function getDeleteTripFactsFor(ctx: Ctx, tripId: string): Promise<DeleteTripFacts | null> {
  if (!rowId.safeParse(tripId).success || !(await creatorOfTrip(ctx, tripId))) return null;
  const [trip, sideExpenses, balances, payments, expenses] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    listSideExpenseRows(ctx.db, tripId),
    listBalancesFor(ctx, tripId),
    listPaymentRowsOfTrip(ctx.db, tripId),
    listExpenseRows(ctx.db, tripId),
  ]);
  if (!balances || !trip) return null;
  return {
    memberCount: balances.balances.size,
    poolSatang: balances.poolSatang,
    hasOpenBalance: [...balances.balances.values()].some((b) => b.balanceSatang !== null && b.balanceSatang !== 0),
    // A payment (by hand, or a Slip waiting or confirmed) or a Pool expense.
    hasMoney: payments.length > 0 || expenses.length > 0 || (!hasPool(trip) && sideExpenses.length > 0),
    ...(!hasPool(trip) && { noPoolSpentSatang: sideExpenses.reduce((sum, e) => sum + e.amountSatang, 0) }),
  };
}

// ---------------------------------------------------------------- the delete job

async function writeTombstone(db: Db, tripId: string, deletedAt: string): Promise<void> {
  try {
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.deletedTrips, rowId: tripId, data: { deletedAt } });
  } catch (error) {
    // Already written by an earlier try.
    if ((error as { code?: number }).code !== 409) throw error;
  }
}

/**
 * True when this Trip was deleted (its tombstone), so an old link says so instead of "not found". Only
 * to someone signed in (SUC-57 I2): no Membership outlives the delete (SUC-50), so none can be checked.
 */
export async function wasTripDeletedFor(ctx: Ctx, tripId: string): Promise<boolean> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return false;
  try {
    await ctx.db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.deletedTrips, rowId: tripId });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return false;
    throw error;
  }
}

/**
 * Every table holding a Trip's rows, in the order the job empties them. The group link goes first, so
 * the bot treats its group as unlinked at once; the Trip row goes last (finishTripDeletion), so a delete
 * cut off part-way can always be found and finished. `files`: the row's ID is also a Slip image's ID.
 * `receiptFile`: the row's `receiptFileId`, when set, is a Receipt photo's ID (SUC-21).
 */
export const TRIP_TABLES: ReadonlyArray<{ tableId: string; files?: true; receiptFile?: true }> = [
  { tableId: TABLES.groupLinks },
  { tableId: TABLES.invites },
  { tableId: TABLES.claims },
  { tableId: TABLES.slipPicks, files: true },
  { tableId: TABLES.slips, files: true },
  { tableId: TABLES.payments },
  { tableId: TABLES.collectionAmounts },
  { tableId: TABLES.collections },
  { tableId: TABLES.advanceRepayments },
  { tableId: TABLES.poolExpenseShares },
  { tableId: TABLES.poolExpenses, receiptFile: true },
  { tableId: TABLES.sideExpensePaymentItems },
  { tableId: TABLES.sideExpensePayments },
  { tableId: TABLES.sideExpenseShares },
  { tableId: TABLES.sideExpenses },
  { tableId: TABLES.expenseCategories },
  { tableId: TABLES.poolWallets },
  { tableId: TABLES.remindersSent },
  { tableId: TABLES.digestsSent },
  { tableId: TABLES.celebrationsSent },
  { tableId: TABLES.itineraryItems },
  { tableId: TABLES.settlementSent },
  { tableId: TABLES.settlementTransfers },
  { tableId: TABLES.settlements },
  { tableId: TABLES.changeHistory },
  { tableId: TABLES.members },
];

/** Rows removed at once: one page of the list, deleted in parallel. */
const BATCH = 100;

/**
 * How long the Trip row stays (marked, seen by nobody) after the first sweep. A write authorised just
 * before the mark can still land after that sweep; the cron sweeps again after this, then removes the
 * Trip row, so no such row is left behind.
 */
export const DELETE_SETTLE_MS = 10 * 60_000;

/**
 * Removes every row, Slip image and Receipt photo of a Trip that is being deleted, then the Trip row. Safe to run again
 * at any point: each pass lists what is left. Refuses a Trip that was never marked, so it can never
 * empty a live Trip.
 */
export async function finishTripDeletion(db: Db, images: TripFiles, tripId: string, now = Date.now()): Promise<void> {
  let trip: Models.Row & { deletingAt?: string | null };
  try {
    trip = await db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId });
  } catch (error) {
    // The Trip row goes last: without it, the job already finished.
    if ((error as { code?: number }).code === 404) return;
    throw error;
  }
  if (!trip.deletingAt) throw new Error("finishTripDeletion: the Trip is not being deleted");
  for (const { tableId, files, receiptFile } of TRIP_TABLES) {
    for (;;) {
      const { rows } = await db.listRows<Models.Row & { receiptFileId?: string | null }>({
        databaseId: DATABASE_ID,
        tableId,
        queries: [Query.equal("tripId", tripId), Query.select(receiptFile ? ["$id", "receiptFileId"] : ["$id"]), Query.limit(BATCH)],
        total: false,
      });
      if (rows.length === 0) break;
      await Promise.all(
        rows.map(async (row) => {
          // The file first: a row without its file is found again on a re-run; a file without a row is not.
          if (files) await images.slips.remove(row.$id);
          if (receiptFile && row.receiptFileId) await images.receipts.remove(row.receiptFileId);
          await deleteRowIfThere(db, tableId, row.$id);
        }),
      );
    }
  }
  // The Trip row goes last, once no write that started before the mark can still be on its way.
  if (now - Date.parse(trip.deletingAt) >= DELETE_SETTLE_MS) await deleteRowIfThere(db, TABLES.trips, tripId);
}

async function deleteRowIfThere(db: Db, tableId: string, rowId: string): Promise<void> {
  try {
    await db.deleteRow({ databaseId: DATABASE_ID, tableId, rowId });
  } catch (error) {
    if ((error as { code?: number }).code !== 404) throw error;
  }
}

/** How long one cron run keeps starting Trip deletes: well inside the cron route's maxDuration (60 s). */
export const TRIP_DELETE_BUDGET_MS = 40_000;
/**
 * Marked Trips listed at once. A Trip still settling, or one that failed, stays listed for the rest of
 * the run; past this many of those at the head of the list, the ones after wait for the next run.
 */
const PENDING_PAGE = 100;

/**
 * Daily cron: finishes every delete that was cut off (a timeout, a failed call), until its time budget
 * is spent (SUC-57). A Trip it can't finish is logged by its ID and the error's name only (SUC-50: never
 * the error itself, which could echo a row) and left for the next run; the others still go. Each Trip is
 * tried once per run. Returns how many were tried.
 */
export async function finishPendingTripDeletions(db: Db, images: TripFiles, budgetMs = TRIP_DELETE_BUDGET_MS): Promise<number> {
  const until = Date.now() + budgetMs;
  const tried = new Set<string>();
  for (;;) {
    // Finished Trips drop out of this list; those left in it were tried already and are skipped.
    const { rows } = await db.listRows<Models.Row & { deletingAt?: string | null }>({
      databaseId: DATABASE_ID,
      tableId: TABLES.trips,
      queries: [Query.isNotNull("deletingAt"), Query.select(["$id", "deletingAt"]), Query.limit(PENDING_PAGE)],
      total: false,
    });
    const fresh = rows.filter((row) => row.deletingAt && !tried.has(row.$id));
    if (fresh.length === 0) return tried.size;
    for (const row of fresh) {
      if (Date.now() >= until) return tried.size;
      tried.add(row.$id);
      try {
        await finishTripDeletion(db, images, row.$id);
      } catch (error) {
        console.error(`Trip delete unfinished, left for the next run: trip=${row.$id}`, error instanceof Error ? error.name : "unknown error");
      }
    }
  }
}
