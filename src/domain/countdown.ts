import type { Satang } from "./money";

/**
 * The Countdown card's numbers (SUC-116): how many Members sent a first Slip for a Collection in the last
 * window, and how many are left. Pure: the 20:00 job reads the rows and passes them in.
 *
 * "Sent" is a Member who owes and has ever sent a Slip for the Collection, whatever became of it, or who has
 * paid it in full. So a rejected Slip never moves the number: its sender did send one, and a second Slip from
 * them is nobody new. The group must not be able to tell that a Slip was rejected.
 */

/** Below this many Members who owe, "someone sent a Slip" says who. */
export const COUNTDOWN_MIN_OWING = 3;

export type CountdownMember = { memberId: string; owedSatang: Satang; paidSatang: Satang };
/** One stored Slip of the Collection. A draft (`sentAt` null) was never sent. */
export type CountdownSlip = { memberId: string; status: string; sentAt: string | null };
export type Countdown = {
  /** Members whose first Slip for the Collection was sent in the window. At least 1. */
  newCount: number;
  sentCount: number;
  /** At least 1: with nobody left the group hears nothing until the "everyone has paid" card. */
  leftCount: number;
  /** Members who owe (exempt Members left out). */
  memberCount: number;
};

/** Null when there is no card to send: nobody new, nobody left, or too few Members owe. */
export function countdownOf(input: { members: readonly CountdownMember[]; slips: readonly CountdownSlip[]; window: { start: Date; end: Date } }): Countdown | null {
  const start = input.window.start.getTime();
  const end = input.window.end.getTime();
  const firstSent = new Map<string, number>();
  for (const slip of input.slips) {
    if (slip.status === "draft" || !slip.sentAt) continue;
    const at = Date.parse(slip.sentAt);
    const earlier = firstSent.get(slip.memberId);
    if (earlier === undefined || at < earlier) firstSent.set(slip.memberId, at);
  }
  const owing = input.members.filter((m) => m.owedSatang > 0);
  // A Slip sent after the cut-off is for tomorrow's card, as in the Pool digest.
  const sentBy = (id: string) => (firstSent.get(id) ?? Infinity) < end;
  const sentCount = owing.filter((m) => sentBy(m.memberId) || m.paidSatang >= m.owedSatang).length;
  const newCount = owing.filter((m) => sentBy(m.memberId) && firstSent.get(m.memberId)! >= start).length;
  const leftCount = owing.length - sentCount;
  if (owing.length < COUNTDOWN_MIN_OWING || newCount === 0 || leftCount === 0) return null;
  return { newCount, sentCount, leftCount, memberCount: owing.length };
}
