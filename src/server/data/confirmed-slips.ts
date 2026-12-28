import "server-only";
import { mayOpenSlip } from "@/domain/slips";
import { actorMemberRow, poolWalletRoles } from "./collections";
import type { MutationContext } from "./mutation";
import { listPaymentRowsOfTrip } from "./pool-log";
import { slipImageSrc } from "./slips";
import { rowId } from "./trips";

/** A confirmed payment's Slip that this viewer may open. */
export type ConfirmedSlip = { paymentId: string; memberId: string; collectionId: string | null; imageSrc: string };

/**
 * SUC-117: the Slips behind a Trip's confirmed payments, newest first, for the eye on a paid row: only those the
 * viewer may open (mayOpenSlip: their own, or all of them for the Money holder). Empty for everyone else, so a page
 * never holds the address of a Slip its reader can't open. Payments recorded by hand have none.
 *
 * Its own read, and not a field of getCollectionFor or getPoolLogFor: the AI tools return those as they are, and
 * nothing about a Slip's image may leave through them (ADR 0007). mcp/imports.test.ts keeps this one out too.
 */
export async function listConfirmedSlipsFor(ctx: Pick<MutationContext, "actor" | "db">, tripId: string): Promise<ConfirmedSlip[]> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return [];
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return [];
  const [{ holderId }, payments] = await Promise.all([poolWalletRoles(ctx.db, tripId), listPaymentRowsOfTrip(ctx.db, tripId, "confirmed")]);
  return payments
    .filter((p) => p.via === "slip" && p.slipId && mayOpenSlip({ viewerMemberId: me.$id, senderMemberId: p.memberId, holderMemberId: holderId }))
    .toSorted((a, b) => (b.confirmedAt ?? b.$createdAt).localeCompare(a.confirmedAt ?? a.$createdAt) || b.$id.localeCompare(a.$id))
    .map((p) => ({ paymentId: p.$id, memberId: p.memberId, collectionId: p.collectionId || null, imageSrc: slipImageSrc(tripId, p.slipId!) }));
}
