import "server-only";
import { randomInt } from "node:crypto";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { listEvery } from "./account-rows";
import { defineMutation, ForbiddenError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, creatorOfOpenTrip, creatorOfTrip, getTripRecord, isMember, rowId, type TripRecord } from "./trips";

/**
 * Group links (SUC-16): the LINE group chat a Trip is linked to. The Trip creator gets a one-time
 * code in the app and types it in the group; the bot links that group to the Trip. One row per Trip,
 * and the unique indexes keep it one group chat per Trip and one Trip per group chat.
 *
 * The code only picks the Trip. What protects the link is the check that the sender is the Trip
 * creator, so a guessed code does nothing. Group IDs are never logged and never reach the browser.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type GroupLinkRow = Models.Row & {
  tripId: string;
  groupId: string | null;
  code: string | null;
  codeExpiresAt: string | null;
};

export const LINK_CODE_MINUTES = 10;
export const linkCode = z.string().regex(/^\d{6}$/);
/** A LINE group ID: "C" and 32 hex characters. */
export const lineGroupId = z.string().regex(/^C[0-9a-f]{32}$/);

const newLinkCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const isConflict = (error: unknown) => (error as { code?: number }).code === 409;
const isLive = (row: GroupLinkRow) =>
  row.code !== null && row.codeExpiresAt !== null && Date.parse(row.codeExpiresAt) > Date.now();

async function findRow(db: Ctx["db"], column: "tripId" | "groupId" | "code", value: string): Promise<GroupLinkRow | null> {
  const { rows } = await db.listRows<GroupLinkRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.groupLinks,
    queries: [Query.equal(column, value), Query.limit(1)],
    total: false,
  });
  const row = rows[0];
  return row && row[column] === value ? row : null;
}

/**
 * The Trip, when the actor is its Trip creator and may let go of its group chat: an open Trip, or a
 * Closed one (SUC-28). The group link is not a money record, and a Closed Trip can't be reopened, so
 * without this its group could never link to the next Trip. Archived or being deleted: null.
 */
async function creatorWhoMayUnlink(ctx: Ctx, tripId: string): Promise<TripRecord | null> {
  const trip = await creatorOfTrip(ctx, tripId);
  return trip && trip.archivedAt === null ? trip : null;
}

// ---------------------------------------------------------------- reads

/**
 * The app's "ผูกกลุ่ม LINE" panel. Null unless the actor is the Trip creator of an open or Closed
 * Trip. A Closed Trip (`closed`) only shows its link and lets it go: no code.
 */
export type GroupLinkView = { isLinked: boolean; code: { code: string; expiresAt: string } | null; closed: boolean };

export async function getGroupLinkFor(ctx: Ctx, tripId: string): Promise<GroupLinkView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const trip = await creatorWhoMayUnlink(ctx, tripId);
  if (!trip) return null;
  const closed = trip.closedAt !== null;
  const row = await findRow(ctx.db, "tripId", tripId);
  if (!row) return { isLinked: false, code: null, closed };
  return {
    isLinked: row.groupId !== null,
    code: !closed && isLive(row) ? { code: row.code!, expiresAt: new Date(row.codeExpiresAt!).toISOString() } : null,
    closed,
  };
}

/** The open Trip a live (unused, unexpired) code points to, and when the code expires. */
export async function findTripByLinkCode(db: Ctx["db"], code: string): Promise<{ trip: TripRecord; expiresAt: Date } | null> {
  if (!linkCode.safeParse(code).success) return null;
  const row = await findRow(db, "code", code);
  if (!row || !isLive(row)) return null;
  const trip = await getTripRecord(db, row.tripId);
  return trip && acceptsChanges(trip) ? { trip, expiresAt: new Date(row.codeExpiresAt!) } : null;
}

/** The Trip a LINE group chat is linked to, or null. */
export async function findLinkedTrip(db: Ctx["db"], groupId: string): Promise<TripRecord | null> {
  if (!lineGroupId.safeParse(groupId).success) return null;
  const row = await findRow(db, "groupId", groupId);
  return row ? getTripRecord(db, row.tripId) : null;
}

/**
 * The name of the Trip a group is linked to, for someone told the group is taken: only a Member of that
 * Trip learns it (SUC-57 L4). Anyone else, and a Trip gone or being deleted, gets null: the reply names none.
 */
export async function takenTripNameFor(db: Ctx["db"], userId: string, trip: TripRecord | null): Promise<string | null> {
  return trip && (await isMember(db, trip.id, userId)) ? trip.name : null;
}

/** The IDs of every Trip that has a LINE group linked, for the daily Pool digest (SUC-84). Never the group IDs. */
export async function listLinkedTripIds(db: Ctx["db"]): Promise<string[]> {
  return (await listEvery<GroupLinkRow>(db, TABLES.groupLinks, [Query.isNotNull("groupId")])).map((row) => row.tripId);
}

/** The LINE group ID a Trip is linked to, for the bot's pushes only. Never send it to the browser. */
export async function findGroupIdForTrip(db: Ctx["db"], tripId: string): Promise<string | null> {
  return (await findRow(db, "tripId", tripId))?.groupId ?? null;
}

// ---------------------------------------------------------------- mutations

const tripInput = z.object({ tripId: rowId });

/** A new one-time code for the Trip; any older code stops working. Trip creator only, open Trips only. */
export const createGroupLinkCode = defineMutation({
  name: "createGroupLinkCode",
  input: tripInput,
  authorize: async (ctx, input) => (await creatorOfOpenTrip(ctx, input.tripId)) !== null,
  run: async ({ db }, { tripId }): Promise<{ code: string; expiresAt: string }> => {
    const expiresAt = new Date(Date.now() + LINK_CODE_MINUTES * 60_000).toISOString();
    // A 409 is a code another Trip holds right now, or a row made at the same moment: try again.
    for (let attempt = 0; attempt < 5; attempt++) {
      const data = { code: newLinkCode(), codeExpiresAt: expiresAt };
      const row = await findRow(db, "tripId", tripId);
      try {
        if (row) await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.groupLinks, rowId: row.$id, data });
        else {
          await db.createRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.groupLinks,
            rowId: ID.unique(),
            data: { tripId, groupId: null, ...data },
          });
        }
        return { code: data.code, expiresAt };
      } catch (error) {
        if (!isConflict(error)) throw error;
      }
    }
    throw new Error("createGroupLinkCode: no free code");
  },
});

/**
 * The Trip creator unlinks the Trip's group chat. Their next code can link it to any group. Also on a
 * Closed Trip (SUC-28): the one change a Closed Trip still takes, so its group is free for the next Trip.
 */
export const unlinkGroup = defineMutation({
  name: "unlinkGroup",
  input: tripInput,
  authorize: async (ctx, input) => (await creatorWhoMayUnlink(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId }) => {
    const { db } = ctx;
    // Again just before writing: the Trip may have been archived or marked for deletion since authorize.
    if (!(await creatorWhoMayUnlink(ctx, tripId))) throw new ForbiddenError(unlinkGroup.name);
    const row = await findRow(db, "tripId", tripId);
    if (row?.groupId) await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.groupLinks, rowId: row.$id, data: { groupId: null } });
  },
});

/** `tripName`: the Trip holding the group, named only to one of its Members (takenTripNameFor). */
export type LinkGroupResult = { status: "linked"; trip: TripRecord } | { status: "taken"; tripName: string | null };

/**
 * The bot saw a code in a group chat. Only the Trip creator of the open Trip the live code points to
 * may link. The code is used up on success, so a replayed event is refused and changes nothing. A
 * group already linked to another Trip is refused as "taken", and the code stays usable elsewhere.
 * Linking the Trip again from another group moves the link there. A group on a Closed Trip moves too
 * when the sender may unlink that Trip (SUC-28): its Trip creator, in one step instead of two.
 */
export const linkGroup = defineMutation({
  name: "linkGroup",
  input: z.object({ code: linkCode, groupId: lineGroupId }),
  authorize: async (ctx, input) => {
    if (!ctx.actor) return false;
    const found = await findTripByLinkCode(ctx.db, input.code);
    return found !== null && found.trip.creatorUserId === ctx.actor.userId;
  },
  run: async (ctx, { code, groupId }): Promise<LinkGroupResult> => {
    const { db } = ctx;
    const row = (await findRow(db, "code", code))!;
    const taken = async (): Promise<LinkGroupResult | null> => {
      const linked = await findRow(db, "groupId", groupId);
      if (!linked || linked.tripId === row.tripId) return null;
      return { status: "taken", tripName: await takenTripNameFor(db, ctx.actor!.userId, await getTripRecord(db, linked.tripId)) };
    };
    const linked = await findRow(db, "groupId", groupId);
    if (linked && linked.tripId !== row.tripId) {
      const holder = await creatorWhoMayUnlink(ctx, linked.tripId);
      if (holder && holder.closedAt !== null) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.groupLinks, rowId: linked.$id, data: { groupId: null } });
      }
    }
    const refused = await taken();
    if (refused) return refused;
    try {
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.groupLinks,
        rowId: row.$id,
        data: { groupId, code: null, codeExpiresAt: null },
      });
    } catch (error) {
      // Another Trip linked this group at the same moment (unique groupId).
      if (isConflict(error)) return (await taken()) ?? { status: "taken", tripName: null };
      throw error;
    }
    return { status: "linked", trip: (await getTripRecord(db, row.tripId))! };
  },
});
