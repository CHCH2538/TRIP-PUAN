import "server-only";
import { listPendingAdvancesFor } from "./advances";
import { listPendingClaims } from "./claims";
import { actorMemberRow, isLeftMember } from "./collections";
import type { MutationContext } from "./mutation";
import { getPendingHolderMemberId } from "./pool-wallets";
import { listSlipsToReviewFor } from "./slip-review";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

type Ctx = Pick<MutationContext, "actor" | "db">;

/** The numbers on the Trip's tab bar: what waits on the viewer's own answer. Zero is no badge. */
export type TripTabBadges = { mine: number; members: number };

const NONE: TripTabBadges = { mine: 0, members: 0 };

/**
 * The Trip tab bar's badges for the signed-in viewer (SUC-104). All zero on a Closed or archived Trip and
 * for a Left member, as nothing waits on them there.
 *
 * - `members`: the Money holder request waiting for the viewer's answer (1), plus, when asked for with
 *   `claims`, the claims waiting for the Trip creator's OK (the Trip creator's only). It costs a read, so
 *   a screen that has the claims already (S16) counts them itself.
 * - `mine`: the Slips and Advances the viewer can decide. Only read when asked for with `mine`.
 */
export async function getTripTabBadgesFor(
  ctx: Ctx,
  tripId: string,
  { mine = false, claims = false }: { mine?: boolean; claims?: boolean } = {},
): Promise<TripTabBadges> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return NONE;
  const { db } = ctx;
  const [trip, me] = await Promise.all([getTripRecord(db, tripId), actorMemberRow(ctx, tripId)]);
  if (!trip || !me || isLeftMember(me) || !acceptsChanges(trip)) return NONE;
  const [pendingHolderId, pendingClaims, queue, advances] = await Promise.all([
    getPendingHolderMemberId(db, tripId),
    claims && trip.creatorUserId === ctx.actor.userId ? listPendingClaims(db, tripId) : [],
    mine ? listSlipsToReviewFor(ctx, tripId) : null,
    mine ? listPendingAdvancesFor(ctx, tripId) : null,
  ]);
  return {
    mine: (queue?.slips.length ?? 0) + (advances ?? []).filter((a) => a.canDecide).length,
    members: pendingClaims.length + (pendingHolderId === me.$id ? 1 : 0),
  };
}
