import type { SlipToReview } from "@/server/data/slip-review";
import type { Strings } from "@/strings";

/** Why the Money holder can only reject a Slip, in the order one Warning wins when several apply. */
export type SlipBlocker = "earlierHolder" | "removedMember" | "settling";

/**
 * Display only (SUC-56): `confirmSlip` stays the one place that refuses. This picks the single Warning
 * the card shows and whether the confirm button is hidden.
 */
export function slipBlocker(slip: Pick<SlipToReview, "isForEarlierHolder" | "isFromRemovedMember" | "settlingBlocked">): SlipBlocker | null {
  if (slip.isForEarlierHolder) return "earlierHolder";
  if (slip.isFromRemovedMember) return "removedMember";
  if (slip.settlingBlocked) return "settling";
  return null;
}

/** The sender's name, never empty: a sender who left the Trip has none. */
export function slipSenderName(slip: Pick<SlipToReview, "memberName" | "isFromRemovedMember">, t: Strings["approvals"]): string {
  return slip.isFromRemovedMember ? t.removedSender : slip.memberName;
}
