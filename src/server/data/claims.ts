import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { addChange } from "./change-history";
import { defineMutation, ForbiddenError, type MutationContext } from "./mutation";
import { inTransaction } from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { creatorOfOpenTrip, rowId } from "./trips";

/**
 * Claims (SUC-9): a person taking a Name-only Member as themselves. The claims row comes first and
 * its unique memberId index decides who gets the name, so two people can never bind the same
 * Member. A claim on a Member with money recorded waits (`pending`) for the Trip creator's OK.
 * Otherwise it is `binding` until the Member is bound to the claimant, and only then `done` (SUC-41),
 * so a crash between the two writes leaves a claim that can be picked up again, not a dead name.
 * Claimants' LINE user IDs stay here; views carry names only.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
export type ClaimStatus = "pending" | "binding" | "done";
type ClaimRow = Models.Row & { tripId: string; memberId: string; userId: string; name: string; status: ClaimStatus };
type MemberRow = Models.Row & { tripId: string; userId: string | null; name: string };

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/** Someone else's claims row already holds this Member. */
export class AlreadyClaimedError extends Error {
  constructor() {
    super("Member already claimed");
    this.name = "AlreadyClaimedError";
  }
}

/**
 * A `binding` claim older than this was left by a request that stopped before it bound the Member.
 * Twice Vercel's 300 s function limit, so no request that wrote it can still be running.
 */
export const STALE_BINDING_MS = 10 * 60 * 1000;

/**
 * Creates the claims row. Throws AlreadyClaimedError when another claim holds the Member.
 * A `binding` claim left behind by a stopped request is picked up: at once by the same person,
 * or by anyone once it is older than STALE_BINDING_MS.
 */
export async function createClaim(
  db: Ctx["db"],
  claim: { tripId: string; memberId: string; userId: string; name: string; status: "pending" | "binding" },
  now: () => number = Date.now,
): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const row = await db.createRow<ClaimRow>({ databaseId: DATABASE_ID, tableId: TABLES.claims, rowId: ID.unique(), data: claim });
      return row.$id;
    } catch (error) {
      if (!isConflict(error)) throw error;
    }
    const left = await getClaimOn(db, claim.memberId);
    if (!left || left.status !== "binding" || left.tripId !== claim.tripId) throw new AlreadyClaimedError();
    if (left.userId === claim.userId) {
      // The same person again: carry on with their own claim (money may have been recorded since).
      if (left.status !== claim.status) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.claims, rowId: left.$id, data: { status: claim.status } });
      }
      return left.$id;
    }
    const createdAt = Date.parse(left.$createdAt);
    if (Number.isNaN(createdAt) || now() - createdAt < STALE_BINDING_MS) throw new AlreadyClaimedError();
    await deleteClaim(db, left.$id).catch(() => undefined); // another taker may have dropped it first
  }
  throw new AlreadyClaimedError();
}

async function getClaimOn(db: Ctx["db"], memberId: string): Promise<ClaimRow | null> {
  const { rows } = await db.listRows<ClaimRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.claims,
    queries: [Query.equal("memberId", memberId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

export async function deleteClaim(db: Ctx["db"], claimId: string): Promise<void> {
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.claims, rowId: claimId });
}

/** Drops every claim on a Member (when the Member is removed). */
export async function deleteClaimsOn(db: Ctx["db"], memberId: string): Promise<void> {
  const { rows } = await db.listRows<ClaimRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.claims,
    queries: [Query.equal("memberId", memberId), Query.limit(10)],
    total: false,
  });
  await Promise.all(rows.map((row) => deleteClaim(db, row.$id)));
}

/**
 * Binds the Member to the claimant, marks the claim done and writes member_joined (SUC-61: the joiner
 * is that Member), all in one transaction. If it fails (the claimant is already a Member, by the unique
 * (tripId, userId) index, checked again at the commit) the claim is dropped and the caller refused.
 */
export async function bindClaim(
  db: Ctx["db"],
  claim: { claimId: string; tripId: string; memberId: string; userId: string },
  mutation: string,
): Promise<void> {
  const { claimId, tripId, memberId, userId } = claim;
  try {
    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId, data: { userId }, transactionId });
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.claims, rowId: claimId, data: { status: "done" }, transactionId });
      await addChange(db, { tripId, memberId, action: "member_joined", targetId: memberId }, transactionId);
    });
  } catch (error) {
    await deleteClaim(db, claimId).catch(() => undefined);
    if (isConflict(error)) throw new ForbiddenError(mutation);
    throw error;
  }
}

/** Every claim in a Trip still waiting for the Trip creator. */
export async function listPendingClaims(db: Ctx["db"], tripId: string): Promise<Array<{ id: string; memberId: string; userId: string; name: string }>> {
  const { rows } = await db.listRows<ClaimRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.claims,
    queries: [Query.equal("tripId", tripId), Query.equal("status", "pending"), Query.limit(100)],
    total: false,
  });
  return rows.filter((r) => r.status === "pending").map((r) => ({ id: r.$id, memberId: r.memberId, userId: r.userId, name: r.name }));
}

async function getPendingClaim(db: Ctx["db"], tripId: string, claimId: string): Promise<ClaimRow | null> {
  try {
    const row = await db.getRow<ClaimRow>({ databaseId: DATABASE_ID, tableId: TABLES.claims, rowId: claimId });
    return row.tripId === tripId && row.status === "pending" ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

async function isUnboundMember(db: Ctx["db"], tripId: string, memberId: string): Promise<boolean> {
  try {
    const row = await db.getRow<MemberRow>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.tripId === tripId && row.userId === null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return false;
    throw error;
  }
}

const claimInput = z.object({ tripId: rowId, claimId: rowId });

/** The Trip creator OKs a waiting claim: the claimant becomes that Name-only Member, records and all. */
export const approveClaim = defineMutation({
  name: "approveClaim",
  input: claimInput,
  authorize: async (ctx, input) => {
    if (!(await creatorOfOpenTrip(ctx, input.tripId))) return false;
    const claim = await getPendingClaim(ctx.db, input.tripId, input.claimId);
    return claim !== null && (await isUnboundMember(ctx.db, input.tripId, claim.memberId));
  },
  run: async ({ db }, input) => {
    const claim = await getPendingClaim(db, input.tripId, input.claimId);
    if (!claim) throw new ForbiddenError("approveClaim");
    await bindClaim(db, { claimId: claim.$id, tripId: input.tripId, memberId: claim.memberId, userId: claim.userId }, "approveClaim");
  },
});

/** The Trip creator turns a waiting claim down; the name is free to claim again. */
export const rejectClaim = defineMutation({
  name: "rejectClaim",
  input: claimInput,
  authorize: async (ctx, input) =>
    (await creatorOfOpenTrip(ctx, input.tripId)) !== null && (await getPendingClaim(ctx.db, input.tripId, input.claimId)) !== null,
  run: async ({ db }, input) => {
    await deleteClaim(db, input.claimId);
  },
});
