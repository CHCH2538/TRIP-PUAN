import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { bangkokToday, tripPhaseInfo, type TripPhaseInfo } from "@/domain/trip-phase";
import { accountRefOf } from "./account-ref";
import { addChange, stampAccountRef } from "./change-history";
import { AlreadyClaimedError, bindClaim, createClaim, deleteClaimsOn, listPendingClaims } from "./claims";
import { actorMemberRow, isLeftMember, poolWalletRoles } from "./collections";
import { findInviteTripId, inviteToken } from "./invites";
import { isDeletedAccount, shownName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { hasMoneyRecorded as hasPaymentRecorded } from "./payments";
import { planAmountChanges, stagePlanAmounts, writePlanAmountsLater, type PlanAmountChange } from "./monthly-collections";
import { hasAdvancePaid, hasExpenseShare, inTransaction, TRANSACTION_MAX_OPERATIONS } from "./pool-expenses";
import { clearPendingHolderIf, getMoneyHolderMemberId, getPendingHolderMemberId, moneyHolderLock } from "./pool-wallets";
import { DATABASE_ID, TABLES } from "./schema";
import { hasSideExpenseRecord } from "./side-expenses";
import { acceptsChanges, countOpenTrips, creatorOfOpenTrip, getTripRecord, hasPool, isMember, MAX_OPEN_TRIPS, rowId, type TripLook } from "./trips";

/**
 * Members (SUC-9): the Members screen, Name-only Members, joining by the Invite link (with a claim
 * on a Name-only Member, see claims.ts), and removing a Member. LINE user IDs never leave the data
 * layer: views carry flags (isMe, isCreator, isMoneyHolder, isNameOnly) and names instead.
 *
 * SUC-26: a Member with money recorded can't be removed; the Trip creator marks them as a Left member
 * instead (`leftAt`), and can bring them back. Their row, payments and Balance stay.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type MemberRow = Models.Row & { tripId: string; userId: string | null; name: string; leftAt?: string | null };

/** Enough for any Trip in v1; a Trip with more Members than this shows the first ones. */
const MEMBER_LIMIT = 200;

/** A Trip's Member rows, each `name` as shown (a deleted account's reads as the former-member label). */
async function listMemberRows(db: Ctx["db"], tripId: string): Promise<MemberRow[]> {
  const { rows } = await db.listRows<MemberRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.members,
    queries: [Query.equal("tripId", tripId), Query.limit(MEMBER_LIMIT)],
    total: false,
  });
  return rows.map((row) => ({ ...row, name: shownName(row.name) }));
}

async function getMemberOfTrip(db: Ctx["db"], tripId: string, memberId: string): Promise<MemberRow | null> {
  try {
    const row = await db.getRow<MemberRow>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/** How many Members a Trip has, name-only Members included. */
export async function countMembers(db: Ctx["db"], tripId: string): Promise<number> {
  return (await listMemberRows(db, tripId)).length;
}

/** Kept on an object so tests can stand in for money records. */
export const moneyRecords: {
  /**
   * True when anything is recorded for the Member: a payment, an expense share or an Advance. Such a
   * Member cannot be removed, and a claim on them waits for the Trip creator. Reads payments and Slips that are not rejected (SUC-10, SUC-56 M3),
   * Pool expense shares (SUC-20, Advances' shares included), Advances paid (SUC-22) and Side expenses
   * paid or shared (SUC-23). A repayment goes only to an Advance's payer, so it needs no check of its own.
   */
  hasMoneyRecorded(db: Ctx["db"], tripId: string, memberId: string): Promise<boolean>;
} = {
  hasMoneyRecorded: async (db, tripId, memberId) =>
    (await hasPaymentRecorded(db, tripId, memberId)) ||
    (await hasExpenseShare(db, tripId, memberId)) ||
    (await hasAdvancePaid(db, tripId, memberId)) ||
    (await hasSideExpenseRecord(db, tripId, memberId)),
};

// ---------------------------------------------------------------- reads

/** One Member as the browser sees them. */
export type MemberView = {
  id: string;
  name: string;
  isMe: boolean;
  isCreator: boolean;
  isMoneyHolder: boolean;
  /** The Trip creator asked this Member to become Money holder; they haven't answered yet. */
  isPendingMoneyHolder: boolean;
  /** A Name-only Member: added by name by the Trip creator, nobody has signed in as them yet. */
  isNameOnly: boolean;
  hasMoneyRecorded: boolean;
  /** SUC-26: a Left member. Always set by listMembersFor. */
  isLeft?: boolean;
  /** SUC-54: a Left member whose account was deleted: they can't be brought back. Always set by listMembersFor. */
  isDeletedAccount?: boolean;
};

export type MembersPage = {
  /** The Trip's phase (Closed beats the dates): which tabs the Trip's bar shows. */
  phase: TripPhaseInfo["phase"];
  isViewerCreator: boolean;
  /** Money has moved through the Pool wallet (moneyHolderLock): the Money holder can't change. */
  isMoneyHolderLocked: boolean;
  closed: boolean;
  /** SUC-113: nobody holds money on this Trip, so no Member shows as Money holder. Only there when true. */
  isNoPool?: true;
  members: MemberView[];
  /** Claims on Name-only Members waiting for the Trip creator's OK. Empty for everyone else. */
  pendingClaims: Array<{ id: string; memberId: string; memberName: string; claimantName: string }>;
};

/** S16 Members: everyone in the Trip, for its Members only. Null for anyone else. */
export async function listMembersFor(ctx: Ctx, tripId: string): Promise<MembersPage | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const userId = ctx.actor.userId;
  if (!(await isMember(db, tripId, userId))) return null;
  const [trip, rows, holderId, pendingHolderId, isMoneyHolderLocked, claims] = await Promise.all([
    getTripRecord(db, tripId),
    listMemberRows(db, tripId),
    getMoneyHolderMemberId(db, tripId),
    getPendingHolderMemberId(db, tripId),
    moneyHolderLock.hasMoneyMoved(db, tripId),
    listPendingClaims(db, tripId),
  ]);
  if (!trip) return null;
  const isViewerCreator = trip.creatorUserId === userId;
  const members = await Promise.all(
    rows.map(async (row) => ({
      id: row.$id,
      name: row.name,
      isMe: row.userId === userId,
      isCreator: row.userId !== null && row.userId === trip.creatorUserId,
      isMoneyHolder: hasPool(trip) && row.$id === holderId,
      isPendingMoneyHolder: hasPool(trip) && row.$id === pendingHolderId,
      isNameOnly: row.userId === null,
      hasMoneyRecorded: await moneyRecords.hasMoneyRecorded(db, tripId, row.$id),
      isLeft: isLeftMember(row),
      isDeletedAccount: isDeletedAccount(row),
    })),
  );
  const nameOf = new Map(rows.map((r) => [r.$id, r.name]));
  const pendingClaims = isViewerCreator
    ? claims.map((c) => ({ id: c.id, memberId: c.memberId, memberName: nameOf.get(c.memberId) ?? "", claimantName: c.name }))
    : [];
  return { phase: tripPhaseInfo(trip, bangkokToday()).phase, isViewerCreator, isMoneyHolderLocked, closed: !acceptsChanges(trip), ...(!hasPool(trip) && { isNoPool: true as const }), members, pendingClaims };
}

/** S05 Join: what an Invite link shows the signed-in person. Never the Trip's ID unless they are already in. */
export type JoinPreview =
  | { state: "invalid" }
  | { state: "member"; tripId: string }
  | { state: "closed"; tripName: string }
  | { state: "archived"; tripName: string }
  /** The person claimed a Name-only Member that has money recorded: waiting for the Trip creator. */
  | { state: "claim-pending"; tripName: string; memberName: string }
  | {
      state: "open";
      trip: { name: string; destination: string; startDate: string; endDate: string; look: TripLook };
      /** SUC-113: no money is collected on this Trip. Only there when true. */
      isNoPool?: true;
      inviterName: string | null;
      memberNames: string[];
      /**
       * Name-only Members the person may claim as themselves (nobody else has a claim on them), and
       * whether money is recorded for them (a claim on those waits for the Trip creator). Never how
       * much: the person is not a Member yet, and amounts are for Members (A-32).
       */
      unclaimed: Array<{ id: string; name: string; hasMoneyRecorded: boolean }>;
    };

export async function getJoinPreview(ctx: Ctx, token: string): Promise<JoinPreview> {
  if (!ctx.actor) return { state: "invalid" };
  const userId = ctx.actor.userId;
  const tripId = await findInviteTripId(ctx.db, token);
  const trip = tripId ? await getTripRecord(ctx.db, tripId) : null;
  if (!tripId || !trip) return { state: "invalid" };
  if (await isMember(ctx.db, tripId, userId)) return { state: "member", tripId };
  if (trip.archivedAt) return { state: "archived", tripName: trip.name };
  if (!acceptsChanges(trip)) return { state: "closed", tripName: trip.name };
  const [rows, claims] = await Promise.all([listMemberRows(ctx.db, tripId), listPendingClaims(ctx.db, tripId)]);
  const mine = claims.find((c) => c.userId === userId);
  if (mine) return { state: "claim-pending", tripName: trip.name, memberName: rows.find((r) => r.$id === mine.memberId)?.name ?? "" };
  const claimed = new Set(claims.map((c) => c.memberId));
  const unclaimed = await Promise.all(
    rows
      .filter((r) => r.userId === null && !claimed.has(r.$id))
      .map(async (r) => ({ id: r.$id, name: r.name, hasMoneyRecorded: await moneyRecords.hasMoneyRecorded(ctx.db, tripId, r.$id) })),
  );
  return {
    state: "open",
    trip: { name: trip.name, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate, look: trip.look },
    ...(!hasPool(trip) && { isNoPool: true as const }),
    inviterName: rows.find((r) => r.userId === trip.creatorUserId)?.name ?? null,
    memberNames: rows.map((r) => r.name),
    unclaimed,
  };
}

// ---------------------------------------------------------------- mutations

/**
 * Anyone signed in with an active Invite link joins the Trip at once, no approval. They either
 * become a new Member or claim a Name-only Member (which keeps its records). Joining again is a
 * no-op, so a double tap never makes two Members.
 *
 * A claim creates the claims row first; its unique memberId index means only the first claimant
 * gets the name (the second is told `already_claimed`). Then the Member is bound to the person. A
 * Member with money recorded is not bound yet: the claim waits for the Trip creator (`pending`).
 */
export const joinTrip = defineMutation({
  name: "joinTrip",
  input: z.object({ token: inviteToken, claimMemberId: rowId.optional() }),
  authorize: async (ctx, input) => {
    if (!ctx.actor) return false;
    const userId = ctx.actor.userId;
    const tripId = await findInviteTripId(ctx.db, input.token);
    if (!tripId) return false;
    if (await isMember(ctx.db, tripId, userId)) return true;
    const trip = await getTripRecord(ctx.db, tripId);
    if (!trip || !acceptsChanges(trip)) return false;
    // One way in at a time: not while a claim of theirs waits for the Trip creator.
    if ((await listPendingClaims(ctx.db, tripId)).some((c) => c.userId === userId)) return false;
    if (input.claimMemberId === undefined) return true;
    const target = await getMemberOfTrip(ctx.db, tripId, input.claimMemberId);
    return target !== null && target.userId === null;
  },
  run: async ({ actor, db }, input): Promise<{ tripId: string; pending: boolean }> => {
    const { userId, name } = actor!;
    const tripId = (await findInviteTripId(db, input.token))!;
    if (await isMember(db, tripId, userId)) return { tripId, pending: false };
    // The same cap as creating a Trip (SUC-8): at most MAX_OPEN_TRIPS Trips that are not Closed.
    if ((await countOpenTrips(db, userId)) >= MAX_OPEN_TRIPS) {
      throw new InvalidInputError(joinTrip.name, [{ path: "trip", code: "too_many_trips" }]);
    }

    if (input.claimMemberId !== undefined) {
      const target = await getMemberOfTrip(db, tripId, input.claimMemberId);
      if (!target || target.userId !== null) throw new ForbiddenError(joinTrip.name);
      const pending = await moneyRecords.hasMoneyRecorded(db, tripId, target.$id);
      let claimId: string;
      try {
        claimId = await createClaim(db, { tripId, memberId: target.$id, userId, name: name.slice(0, 80), status: pending ? "pending" : "binding" });
      } catch (error) {
        if (error instanceof AlreadyClaimedError) {
          throw new InvalidInputError(joinTrip.name, [{ path: "claimMemberId", code: "already_claimed" }]);
        }
        throw error;
      }
      if (!pending) await bindClaim(db, { claimId, tripId, memberId: target.$id, userId }, joinTrip.name);
      return { tripId, pending };
    }

    // Change history (SUC-61): member_joined, the joiner as its Member, in the same transaction.
    const memberId = ID.unique();
    const memberName = name.slice(0, 80);
    const joiner = { memberId, memberName };
    // SUC-109: ฿0 on the monthly plan months already due, in the same transaction (ADR 0012).
    const planChanges = await planAmountChanges(db, tripId, memberId, "joined");
    let later: PlanAmountChange[] = [];
    try {
      await inTransaction(db, async (transactionId) => {
        await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId, data: { tripId, userId, name: memberName }, transactionId });
        await addChange(db, { tripId, memberId, memberName, action: "member_joined", targetId: memberId }, transactionId);
        later = await stagePlanAmounts(db, tripId, memberId, joiner, planChanges, transactionId, TRANSACTION_MAX_OPERATIONS - 2);
      });
    } catch (error) {
      // The unique (tripId, userId) index: a second tap got there first, and the person is in.
      if (!isConflict(error)) throw error;
      return { tripId, pending: false };
    }
    // Outside the try (security review L3): a failure here is reported, never taken for a second tap.
    await writePlanAmountsLater(db, tripId, memberId, joiner, later);
    return { tripId, pending: false };
  },
});

/** The Trip creator adds a Name-only Member (a child, or someone who won't sign in). Change history: member_added. */
export const addNameOnlyMember = defineMutation({
  name: "addNameOnlyMember",
  input: z.object({ tripId: rowId, name: z.string().trim().min(1).max(80) }),
  authorize: async (ctx, input) => (await creatorOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input) => {
    const { db } = ctx;
    const me = await actorMemberRow(ctx, input.tripId);
    if (!me) throw new ForbiddenError("addNameOnlyMember");
    const memberId = ID.unique();
    // SUC-109: as for a Member who joins by the Invite link, ฿0 on the plan months already due.
    const planChanges = await planAmountChanges(db, input.tripId, memberId, "joined");
    const byMe = { memberId: me.$id, memberName: me.name };
    let later: PlanAmountChange[] = [];
    await inTransaction(db, async (transactionId) => {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.members,
        rowId: memberId,
        data: { tripId: input.tripId, userId: null, name: input.name },
        transactionId,
      });
      await addChange(db, { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "member_added", targetId: memberId }, transactionId);
      later = await stagePlanAmounts(db, input.tripId, memberId, byMe, planChanges, transactionId, TRANSACTION_MAX_OPERATIONS - 2);
    });
    await writePlanAmountsLater(db, input.tripId, memberId, byMe, later);
  },
});

/**
 * The Trip creator removes a Member who has nothing recorded. Never the Trip creator themself, never
 * the current Money holder. An open Money holder request to them and any claim on them go too.
 * Change history: member_removed, keeping their name, since their row goes.
 */
export const removeMember = defineMutation({
  name: "removeMember",
  input: z.object({ tripId: rowId, memberId: rowId }),
  authorize: async (ctx, input) => (await removableNow(ctx, input.tripId, input.memberId)) !== null,
  run: async (ctx, input) => {
    const { db } = ctx;
    // Read again: a payment or a Slip may have been recorded since `authorize` (SUC-56 M3).
    const [member, me] = await Promise.all([removableNow(ctx, input.tripId, input.memberId), actorMemberRow(ctx, input.tripId)]);
    if (!member || !me) throw new ForbiddenError("removeMember");
    // SUC-54: rows naming someone with an account carry their account reference, so deleting the account
    // later still finds them once this row is gone. Stamped first: a stamp left by a failed remove is harmless.
    const accountRef = member.userId !== null && !isDeletedAccount(member) ? await accountRefOf(member.userId) : null;
    if (accountRef) await stampAccountRef(db, input.tripId, member.$id, accountRef);
    await inTransaction(db, async (transactionId) => {
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: member.$id, transactionId });
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          memberName: me.name,
          action: "member_removed",
          targetId: member.$id,
          fields: [{ field: "memberName", before: member.name }],
          accountRef,
        },
        transactionId,
      );
    });
    await Promise.all([clearPendingHolderIf(db, input.tripId, input.memberId), deleteClaimsOn(db, input.memberId)]);
  },
});

/** The Member the Trip creator of an open Trip may remove right now: nothing recorded, not the creator or Money holder. */
async function removableNow(ctx: Ctx, tripId: string, memberId: string) {
  const trip = await creatorOfOpenTrip(ctx, tripId);
  if (!trip) return null;
  const member = await getMemberOfTrip(ctx.db, tripId, memberId);
  if (!member || member.userId === trip.creatorUserId) return null;
  if ((await getMoneyHolderMemberId(ctx.db, tripId)) === member.$id) return null;
  return (await moneyRecords.hasMoneyRecorded(ctx.db, tripId, member.$id)) ? null : member;
}

// ---------------------------------------------------------------- SUC-26: Left members

/**
 * The Trip creator of an open Trip and the Member they would mark as Left, as things are now: a Member
 * of this Trip with money recorded, not Left already, and never the Trip creator, the Money holder or a
 * pending Money holder (the request is cancelled first). Read in `authorize` and again in `run`.
 */
async function leavingNow(ctx: Ctx, tripId: string, memberId: string) {
  const trip = await creatorOfOpenTrip(ctx, tripId);
  if (!trip) return null;
  const [me, member, { holderId, pendingHolderId }] = await Promise.all([
    actorMemberRow(ctx, tripId),
    getMemberOfTrip(ctx.db, tripId, memberId),
    poolWalletRoles(ctx.db, tripId),
  ]);
  if (!me || !member || isLeftMember(member) || member.userId === trip.creatorUserId) return null;
  if (member.$id === holderId || member.$id === pendingHolderId) return null;
  return (await moneyRecords.hasMoneyRecorded(ctx.db, tripId, member.$id)) ? { me, member } : null;
}

/** The Trip creator of an open Trip and a Left member of it they would bring back. */
async function returningNow(ctx: Ctx, tripId: string, memberId: string) {
  if (!(await creatorOfOpenTrip(ctx, tripId))) return null;
  const [me, member] = await Promise.all([actorMemberRow(ctx, tripId), getMemberOfTrip(ctx.db, tripId, memberId)]);
  if (!me || !member || !isLeftMember(member)) return null;
  // SUC-54: nobody can sign in as a deleted account, so it would only be charged in "everyone" again.
  if (isDeletedAccount(member)) throw new InvalidInputError(bringBackMember.name, [{ path: "memberId", code: "account_deleted" }]);
  return { me, member };
}

/**
 * Sets or clears `leftAt`, with its Change history row in the same transaction. SUC-109 (ADR 0012): leaving
 * also sets ฿0 on the monthly plan months not yet due; coming back puts back what they owed before.
 */
async function setLeft(db: Ctx["db"], tripId: string, me: MemberRow, member: MemberRow, leftAt: string | null): Promise<void> {
  const planChanges = await planAmountChanges(db, tripId, member.$id, leftAt ? "left" : "back");
  const byMe = { memberId: me.$id, memberName: me.name };
  let later: PlanAmountChange[] = [];
  await inTransaction(db, async (transactionId) => {
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: member.$id, data: { leftAt }, transactionId });
    await addChange(
      db,
      { tripId, memberId: me.$id, memberName: me.name, action: leftAt ? "member_left" : "member_brought_back", targetId: member.$id },
      transactionId,
    );
    later = await stagePlanAmounts(db, tripId, member.$id, byMe, planChanges, transactionId, TRANSACTION_MAX_OPERATIONS - 2);
  });
  await writePlanAmountsLater(db, tripId, member.$id, byMe, later);
}

const leftMemberInput = z.object({ tripId: rowId, memberId: rowId });

/**
 * The Trip creator records that a Member with money recorded left the Trip. Their payments stay in the
 * Pool log and their Balance in the Settlement; from now on they are read-only, out of "everyone" in a
 * new expense and not asked to pay in a new Collection.
 */
export const markMemberLeft = defineMutation({
  name: "markMemberLeft",
  input: leftMemberInput,
  authorize: async (ctx, input) => (await leavingNow(ctx, input.tripId, input.memberId)) !== null,
  run: async (ctx, input) => {
    const now = await leavingNow(ctx, input.tripId, input.memberId);
    if (!now) throw new ForbiddenError(markMemberLeft.name);
    await setLeft(ctx.db, input.tripId, now.me, now.member, new Date().toISOString());
  },
});

/** The Trip creator brings a Left member back: in "everyone" and new Collections again, and able to write. */
export const bringBackMember = defineMutation({
  name: "bringBackMember",
  input: leftMemberInput,
  authorize: async (ctx, input) => (await returningNow(ctx, input.tripId, input.memberId)) !== null,
  run: async (ctx, input) => {
    const now = await returningNow(ctx, input.tripId, input.memberId);
    if (!now) throw new ForbiddenError(bringBackMember.name);
    await setLeft(ctx.db, input.tripId, now.me, now.member, null);
  },
});
