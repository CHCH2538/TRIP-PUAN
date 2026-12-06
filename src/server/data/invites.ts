import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { addChange } from "./change-history";
import { actorMemberRow } from "./collections";
import { inviteToken, newInviteToken } from "./invite-token";
import { defineMutation, ForbiddenError, type MutationContext } from "./mutation";
import { inTransaction } from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { creatorOfOpenTrip, rowId } from "./trips";

/**
 * The invite link (SUC-9): one per Trip. Its token is a bearer secret: anyone holding it can join
 * the Trip, so it is random (192 bits), only the Trip creator sees it, and it is never logged.
 * Turning the link off empties the token; making a new link replaces it. Either way the old link
 * stops working at once.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type InviteRow = Models.Row & { tripId: string; token: string | null };

export { inviteToken };

async function getInviteRow(db: Ctx["db"], tripId: string): Promise<InviteRow | null> {
  const { rows } = await db.listRows<InviteRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.invites,
    queries: [Query.equal("tripId", tripId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

/** The Trip an active invite token opens, or null for an unknown, turned-off or malformed token. */
export async function findInviteTripId(db: Ctx["db"], token: string): Promise<string | null> {
  if (!inviteToken.safeParse(token).success) return null;
  const { rows } = await db.listRows<InviteRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.invites,
    queries: [Query.equal("token", token), Query.limit(1)],
    total: false,
  });
  const row = rows[0];
  return row && row.token === token ? row.tripId : null;
}

/** S04: the link's state. `none` before the first link is made. Null unless the actor is the Trip creator. */
export type InviteView = { state: "none" } | { state: "off" } | { state: "on"; token: string };

export async function getInviteFor(ctx: Ctx, tripId: string): Promise<InviteView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  if (!(await creatorOfOpenTrip(ctx, tripId))) return null;
  const row = await getInviteRow(ctx.db, tripId);
  if (!row) return { state: "none" };
  return row.token ? { state: "on", token: row.token } : { state: "off" };
}

const tripInput = z.object({ tripId: rowId });

/**
 * The Change history row of a link made or turned off: who did it, never the token. In the same
 * transaction as the invites write, so neither stands without the other.
 */
async function writeWithChange(
  ctx: Ctx,
  tripId: string,
  action: "invite_link_created" | "invite_link_turned_off",
  write: (transactionId: string) => Promise<void>,
): Promise<void> {
  const me = await actorMemberRow(ctx, tripId);
  if (!me) throw new ForbiddenError(action === "invite_link_created" ? "createInviteLink" : "turnOffInviteLink");
  await inTransaction(ctx.db, async (transactionId) => {
    await write(transactionId);
    await addChange(ctx.db, { tripId, memberId: me.$id, memberName: me.name, action, targetId: tripId }, transactionId);
  });
}

/** Makes a new link for the Trip; any old one stops working. Trip creator only, never on a Closed Trip. */
export const createInviteLink = defineMutation({
  name: "createInviteLink",
  input: tripInput,
  authorize: async (ctx, input) => (await creatorOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId }) => {
    const { db } = ctx;
    const data = { tripId, token: newInviteToken() };
    const replace = (rowId: string) => async (transactionId: string) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.invites, rowId, data, transactionId });
    };
    const row = await getInviteRow(db, tripId);
    if (row) {
      await writeWithChange(ctx, tripId, "invite_link_created", replace(row.$id));
      return;
    }
    try {
      await writeWithChange(ctx, tripId, "invite_link_created", async (transactionId) => {
        await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.invites, rowId: ID.unique(), data, transactionId });
      });
    } catch (error) {
      // Someone made the row at the same moment (unique tripId): replace its token instead.
      if ((error as { code?: number }).code !== 409) throw error;
      const raced = await getInviteRow(db, tripId);
      if (!raced) throw error;
      await writeWithChange(ctx, tripId, "invite_link_created", replace(raced.$id));
    }
  },
});

/** Turns the link off: whoever opens it sees "invite invalid". Members already in stay. A link already off is left as it is. */
export const turnOffInviteLink = defineMutation({
  name: "turnOffInviteLink",
  input: tripInput,
  authorize: async (ctx, input) => (await creatorOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, { tripId }) => {
    const { db } = ctx;
    const row = await getInviteRow(db, tripId);
    if (!row?.token) return;
    await writeWithChange(ctx, tripId, "invite_link_turned_off", async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.invites, rowId: row.$id, data: { token: null }, transactionId });
    });
  },
});
