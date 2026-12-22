import "server-only";
import { actorMemberRow, isLeftMember } from "./collections";
import type { MutationContext } from "./mutation";
import { getPendingHolderMemberId } from "./pool-wallets";
import { acceptsChanges, getTripRecord, hasPool, rowId } from "./trips";

type Ctx = Pick<MutationContext, "actor" | "db">;

/** The numbers on the Trip's tab bar: what waits on the viewer's own answer. Zero is no badge. */
export type TripTabBadges = { members: number; /** SUC-113: the bar has รายจ่าย in place of กองกลาง. */ isNoPool?: true };

const NONE: TripTabBadges = { members: 0 };

/**
 * The สมาชิก badge for the tab bars of กองกลาง and แผน (SUC-104): 1 when the viewer is the Member asked to
 * become Money holder. Zero on a Closed or archived Trip and for a Left member, as nothing waits on them
 * there. The Trip home and S16 count it from reads they make already; ของฉัน's count stays on the Trip home
 * (the approvals queue would put the Pool log over its read budget).
 */
export async function getTripTabBadgesFor(ctx: Ctx, tripId: string): Promise<TripTabBadges> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return NONE;
  const { db } = ctx;
  const [trip, me, pendingHolderId] = await Promise.all([getTripRecord(db, tripId), actorMemberRow(ctx, tripId), getPendingHolderMemberId(db, tripId)]);
  if (!trip || !me) return NONE;
  if (!hasPool(trip)) return { ...NONE, isNoPool: true };
  if (isLeftMember(me) || !acceptsChanges(trip)) return NONE;
  return { members: pendingHolderId === me.$id ? 1 : 0 };
}
