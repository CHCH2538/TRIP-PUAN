import "server-only";
import { randomBytes } from "node:crypto";
import { Query, Users, type Models } from "node-appwrite";
import { z } from "zod";
import { matchesDeletePhrase } from "@/app/(app)/account/_components/delete-phrase";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { createAdminClient } from "../appwrite";
import { requireFreshSignIn } from "../auth/fresh-sign-in";
import { savedAccountRefsOf } from "./account-ref";
import { listEvery, membershipRowsOf, type MembershipRow } from "./account-rows";
import { addChange, forgetAccountRef } from "./change-history";
import { deleteClaimsOn } from "./claims";
import { deleteClaudeGrantsOf } from "./claude-grants";
import { DELETED_ACCOUNT_ID_PREFIX, FORMER_MEMBER } from "./member-name";
import { moneyRecords } from "./members";
import { defineMutation, ForbiddenError, type MutationContext } from "./mutation";
import { inTransaction } from "./pool-expenses";
import { clearPendingHolderIf, getPoolWalletRow, moneyHolderLock, REMOVED_TRIP_ACCOUNT } from "./pool-wallets";
import { DATABASE_ID, TABLES } from "./schema";
import { getTripRecord, type TripRecord } from "./trips";

/**
 * Delete my account (SUC-54, PDPA). Never changes anyone's money: in every Trip the person becomes a
 * Left member (SUC-26) named by the FORMER_MEMBER marker (shown as `account.formerMember`), or is removed where removeMember
 * would allow it (nothing recorded, not the Trip creator or Money holder). Their LINE user ID leaves every
 * row, their name leaves every record that names them, their PromptPay goes, and last their Appwrite
 * account (name, LINE picture, sessions) is deleted. Records the other Members rely on stay.
 *
 * Refused while any Trip that isn't Closed still needs them as Trip creator or Money holder (there is no
 * handover of the Trip creator; only the Trip creator closes a Trip), and without a fresh LINE sign-in.
 *
 * Not one transaction (a person may be in many Trips): each Trip is finished in its own, with the
 * Member row unlinked last, so a delete cut off part way is finished by trying again.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

/** Kept on an object so tests can stand in for each outside step. */
export const accountDeletion: {
  /** Deletes the Appwrite account: its name, LINE picture (prefs) and every session. */
  deleteUser(userId: string): Promise<void>;
} = {
  deleteUser: async (userId) => {
    try {
      await new Users(createAdminClient()).delete({ userId });
    } catch (error) {
      // Gone already: a delete cut off after this step and tried again.
      if ((error as { code?: number }).code !== 404) throw error;
    }
  },
};

// ---------------------------------------------------------------- blockers

export type DeleteBlockerRole = "creator" | "holder" | "both";
/**
 * What the person does first, so there is always a way out: the Trip creator can always delete the Trip
 * (deleteTrip) and closes it only in the Settling phase (closeTrip) and only once it is brought back from
 * the archive; a Money holder asks the Trip creator, who can change the Money holder only before money
 * moved through the Pool wallet (moneyHolderLock) and not while the Trip is archived.
 */
export type DeleteBlockerTodo = "close" | "closeLater" | "unarchive" | "handOver" | "askCreator";
export type DeleteBlockerRecord = { tripId: string; tripName: string; role: DeleteBlockerRole; todo: DeleteBlockerTodo };

async function todoOf(db: Db, trip: TripRecord, creator: boolean): Promise<DeleteBlockerTodo> {
  const archived = trip.archivedAt !== null;
  if (creator) return archived ? "unarchive" : tripPhaseInfo(trip, bangkokToday()).phase === "settling" ? "close" : "closeLater";
  return !archived && !(await moneyHolderLock.hasMoneyMoved(db, trip.id)) ? "handOver" : "askCreator";
}

/** Every Trip that isn't Closed (archived ones included) where the person is Trip creator or Money holder. */
async function blockersOf(db: Db, userId: string): Promise<DeleteBlockerRecord[]> {
  const memberships = await membershipRowsOf(db, userId);
  const created = await listEvery<Models.Row>(db, TABLES.trips, [Query.equal("creatorUserId", userId), Query.select(["$id"])]);
  const memberIdIn = new Map(memberships.map((m) => [m.tripId, m.$id]));
  const tripIds = [...new Set([...memberIdIn.keys(), ...created.map((t) => t.$id)])];
  const blockers: DeleteBlockerRecord[] = [];
  for (const tripId of tripIds) {
    const trip = await getTripRecord(db, tripId);
    if (!trip || trip.closedAt !== null) continue;
    const creator = trip.creatorUserId === userId;
    const holderId = (await getPoolWalletRow(db, tripId))?.moneyHolderMemberId;
    const holder = holderId !== undefined && holderId === memberIdIn.get(tripId);
    if (!creator && !holder) continue;
    const role = creator && holder ? "both" : creator ? "creator" : "holder";
    blockers.push({ tripId, tripName: trip.name, role, todo: await todoOf(db, trip, creator) });
  }
  return blockers;
}

/** For the account page: what the signed-in person must hand over first. Null when signed out. */
export async function getDeleteBlockersFor(ctx: Ctx): Promise<DeleteBlockerRecord[] | null> {
  return ctx.actor ? blockersOf(ctx.db, ctx.actor.userId) : null;
}

// ---------------------------------------------------------------- the delete

/** Change history rows about a receiving account carry its masked number: dropped with the name. */
const PROMPTPAY_ACTIONS = new Set(["promptpay_set", "promptpay_changed", "promptpay_change_requested", "promptpay_change_cancelled"]);

/** Puts the FORMER_MEMBER marker in `nameColumn` of every row of the Trip where `byColumn` is the Member. */
async function rename(db: Db, tableId: string, tripId: string, memberId: string, byColumn: string, nameColumn: string): Promise<void> {
  const rows = await listEvery<Models.Row & Record<string, unknown>>(db, tableId, [Query.equal("tripId", tripId), Query.equal(byColumn, memberId)]);
  for (const row of rows) {
    const data: Record<string, unknown> = { [nameColumn]: FORMER_MEMBER };
    if (tableId === TABLES.changeHistory && PROMPTPAY_ACTIONS.has(String(row.action))) data.fields = null;
    if (Object.entries(data).every(([key, value]) => row[key] === value)) continue;
    await db.updateRow({ databaseId: DATABASE_ID, tableId, rowId: row.$id, data });
  }
}

/**
 * Takes the person out of one Trip without touching its money. `ghostId` is this Trip's own stand-in for
 * their user ID, so rows of different Trips can't be linked to one person.
 */
async function leaveTrip(db: Db, userId: string, member: MembershipRow, ghostId: string): Promise<void> {
  const { tripId, $id: memberId } = member;
  const [trip, wallet] = await Promise.all([getTripRecord(db, tripId), getPoolWalletRow(db, tripId)]);
  const isCreator = trip?.creatorUserId === userId;
  const isHolder = wallet?.moneyHolderMemberId === memberId;
  // Checked again for this Trip just before its writes: one that isn't Closed still needs them (blockers).
  if (trip && trip.closedAt === null && (isCreator || isHolder)) throw new ForbiddenError(deleteAccount.name);

  await rename(db, TABLES.changeHistory, tripId, memberId, "memberId", "memberName");
  await rename(db, TABLES.slips, tripId, memberId, "decidedByMemberId", "decidedByName");
  await rename(db, TABLES.poolExpenses, tripId, memberId, "decidedByMemberId", "decidedByName");
  await rename(db, TABLES.poolExpenses, tripId, memberId, "receiptWaivedByMemberId", "receiptWaivedByName");

  // SUC-113: their own budget goes too (named only when there is one, so before the column exists nothing is).
  const unlinked = { userId: ghostId, name: FORMER_MEMBER, ...(typeof member.budgetSatang === "number" && { budgetSatang: null }) };
  if (!trip) {
    // Being deleted (SUC-46): its delete job removes the row; until then it carries no LINE user ID.
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId, data: unlinked }).catch((error: unknown) => {
      if ((error as { code?: number }).code !== 404) throw error;
    });
    return;
  }

  await clearPendingHolderIf(db, tripId, memberId);

  // removeMember's rule: nothing recorded, not the Trip creator or Money holder. Nothing relies on the row.
  if (!isCreator && !isHolder && !(await moneyRecords.hasMoneyRecorded(db, tripId, memberId))) {
    await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    await deleteClaimsOn(db, memberId);
    return;
  }

  await inTransaction(db, async (transactionId) => {
    const leftAt = member.leftAt ?? new Date().toISOString();
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId, data: { ...unlinked, leftAt }, transactionId });
    // The same stand-in ID, so the Trip still shows who created it, as a former member.
    if (isCreator) await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId, data: { creatorUserId: ghostId }, transactionId });
    // Only in a Closed Trip (blockers): nobody pays into it any more. Every reader takes it as no account.
    // A waiting account (SUC-62) is theirs too, and so are a bank account's fields (ADR 0008 section 9): all go.
    if (isHolder) {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: REMOVED_TRIP_ACCOUNT, transactionId });
    }
    await addChange(db, { tripId, memberId, memberName: FORMER_MEMBER, action: "account_deleted", targetId: memberId }, transactionId);
  });
}

/** Not a LINE user ID nor any account's ID: nobody can sign in as it, and it is never empty (claimable). */
const newGhostId = () => `${DELETED_ACCOUNT_ID_PREFIX}${randomBytes(14).toString("hex")}`;

/**
 * Signed in, through LINE in the last 10 minutes (SUC-59; refused with `reauth` otherwise), and no Trip
 * that isn't Closed still needs them.
 */
async function allowedNow(ctx: Ctx): Promise<boolean> {
  if (!ctx.actor) return false;
  requireFreshSignIn(ctx.actor, "deleteAccount");
  return (await blockersOf(ctx.db, ctx.actor.userId)).length === 0;
}

/**
 * The signed-in person deletes their own account. `confirm` is the typed phrase (matchesDeletePhrase,
 * either language). Whose account it is comes from the session only.
 */
export const deleteAccount = defineMutation({
  name: "deleteAccount",
  input: z.object({
    confirm: z
      .string()
      .max(100)
      .refine(matchesDeletePhrase, { params: { code: "mismatch" } }),
  }),
  authorize: allowedNow,
  run: async (ctx) => {
    // Read again: a Trip may have been made, or the sign-in gone stale, since `authorize`.
    if (!(await allowedNow(ctx))) throw new ForbiddenError(deleteAccount.name);
    const { db } = ctx;
    const userId = ctx.actor!.userId;
    for (const member of await membershipRowsOf(db, userId)) await leaveTrip(db, userId, member, newGhostId());
    // Trips they were removed from: no Member row is left, so their rows are found by their account
    // reference (removeMember stamped it). Before the account and its labels go, so a retry finds it again.
    for (const accountRef of await savedAccountRefsOf(userId)) {
      await forgetAccountRef(db, accountRef, (row) => (PROMPTPAY_ACTIONS.has(row.action) ? { fields: null } : {}));
    }
    // A Trip they created without a Member row of their own (none are made that way, but never keep the ID).
    for (const trip of await listEvery<Models.Row>(db, TABLES.trips, [Query.equal("creatorUserId", userId), Query.select(["$id"])])) {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: trip.$id, data: { creatorUserId: newGhostId() } });
    }
    await db.deleteRows({ databaseId: DATABASE_ID, tableId: TABLES.accountPromptPay, queries: [Query.equal("userId", userId)] });
    await db.deleteRows({ databaseId: DATABASE_ID, tableId: TABLES.claims, queries: [Query.equal("userId", userId)] });
    // A sign-in waiting for "continue as <name>" (5 minutes) holds their LINE profile.
    await db.deleteRows({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, queries: [Query.equal("lineUserId", userId)] });
    // The fresh sign-in this delete needed (SUC-59) holds their LINE user ID until the daily cleanup.
    await db.deleteRows({ databaseId: DATABASE_ID, tableId: TABLES.freshSessions, queries: [Query.equal("userId", userId)] });
    await deleteClaudeGrantsOf(db, userId);
    await accountDeletion.deleteUser(userId);
  },
});
