import "server-only";
import type { TablesDB } from "node-appwrite";
import { createHash } from "node:crypto";
import { bangkokToday } from "@/domain/trip-phase";
import { LINE_USER_ID } from "../auth/account";
import { findGroupIdForTrip } from "../data/group-links";
import { countMembers } from "../data/members";
import { logPush, ownAccountNoticesLogged, pushRecipientsInMonth, unlogPush, type PushType } from "../data/push-log";
import type { LineClient, LineMessage } from "./client";

/**
 * The only way the bot sends a push message. Everything else is a reply, which is free.
 * Pushes count toward LINE's free plan: 300 a month, and a push to a group counts once per person
 * in it. Decided 4 Dec 2026: only Collection reminders (SUC-37) are pushed. Changed 5 Dec 2026: the
 * celebration cards (SUC-45) are the second kind. SUC-62 (security 12188): the receiving-account notices
 * are the third, to the group and 1:1 to the Money holder and the Trip creator (sendDirectPush).
 * SUC-116 (owner, 25 Dec 2026): 1:1 to whoever is being paid and to whoever paid (payment-notices.ts), and
 * the Countdown card to the group (countdown.ts).
 */

export const MONTHLY_PUSH_QUOTA = 300;

/**
 * SUC-95 (owner, 6 Dec 2026; ADR 0008): a reserve of 50 of the 300. Pushes 251 to 300 are for
 * receiving-account notices only (the 1:1 Personal account notices and the Trip account notices).
 * Every other push type (reminders, celebrations, the Pool digest, anything added later) stops at
 * MONTHLY_PUSH_CAP or before (PUSH_CAPS): a new push type doesn't compile until it has a cap there.
 * A group push that would pass the cap is refused whole, never sent to part of the group.
 */
export const PUSH_RESERVE = 50;

/**
 * SUC-95 (security's MEDIUM on PR #297, and its residual LOW): one person can't spend the month's pushes by
 * changing their own Personal account again and again. Past this many own-account notices to one person in
 * a Bangkok day, or in a Bangkok month, the notice is skipped (the change itself is never touched). Trip
 * account notices are not under either.
 */
export const OWN_ACCOUNT_NOTICES_PER_DAY = 5;
export const OWN_ACCOUNT_NOTICES_PER_MONTH = 20;
export const MONTHLY_PUSH_CAP = MONTHLY_PUSH_QUOTA - PUSH_RESERVE;

/**
 * SUC-116: what stops first as the month fills up. Each number is the most the month's total may reach with
 * this push in it. The Countdown card is for fun, so it stops first, and what people can also see in the app
 * stops before what they can't. Due-date reminders are the last of the capped ones to stop: the payment
 * messages must never use up the pushes those need. The reserve above MONTHLY_PUSH_CAP is unchanged.
 */
export const PUSH_CAPS: Record<PushType, number> = {
  countdown: 150,
  "slip-confirmed": 180,
  "payment-sent": 220,
  "slip-rejected": 220,
  celebration: 240,
  "pool-digest": 240,
  reminder: MONTHLY_PUSH_CAP,
  "receiving-account": MONTHLY_PUSH_QUOTA,
};

/**
 * Where each type may go. SUC-116: the messages about one person's payment carry a name and an amount, so
 * they are 1:1 only and a group push of one is refused (SUC-77); the Countdown card is the group's alone.
 * Owner decisions: reminders are on (4 Dec 2026), celebrations are on (5 Dec 2026); telling the payer their
 * payment was confirmed (C4) or refused (C8) was off and is on, 1:1 only, since 25 Dec 2026.
 */
const DIRECT_ONLY: ReadonlySet<PushType> = new Set<PushType>(["payment-sent", "slip-confirmed", "slip-rejected"]);
const GROUP_ONLY: ReadonlySet<PushType> = new Set<PushType>(["countdown"]);

export type PushResult = { sent: true } | { sent: false; reason: "type-off" | "no-group" | "quota" | "failed" };
/** SUC-116: `duplicate`: a push with this `once` key was sent before. */
export type DirectPushResult = PushResult | { sent: false; reason: "duplicate" };

/**
 * Pushes `messages` to the Trip's linked group chat. The recipient count is the Trip's Member count
 * (name-only Members included), which can be off if the group has people who aren't Members.
 *
 * The push is logged before it is sent, then the month is summed: if that passes the quota, the
 * entry is taken back and nothing is sent. Two pushes at once can then both be refused, never both
 * sent past the quota. A push LINE refuses stays logged, so the count errs high, never low.
 */
export async function sendPush(
  deps: { db: TablesDB; line: LineClient },
  input: { tripId: string; type: PushType; messages: LineMessage[] },
): Promise<PushResult> {
  if (DIRECT_ONLY.has(input.type)) return { sent: false, reason: "type-off" };
  const { db } = deps;
  const groupId = await findGroupIdForTrip(db, input.tripId);
  if (!groupId) return { sent: false, reason: "no-group" };
  const recipientCount = Math.max(1, await countMembers(db, input.tripId));
  const result = await pushCounted(deps, groupId, { recipientCount, type: input.type, messages: input.messages });
  // Only a push with a `once` key can be a duplicate, and a group push has none.
  if (!result.sent && result.reason === "duplicate") return { sent: false, reason: "failed" };
  return result;
}

/**
 * SUC-62: pushes to one person's 1:1 chat with the bot (`to`: their LINE user ID), counted as one
 * recipient. LINE answers 200 for a person who blocked the bot or never added it and delivers nothing, so
 * `sent: true` means LINE took it, not that anyone saw it (SUC-116). A push LINE does refuse is "failed",
 * logged without the ID. Never throws for that.
 *
 * SUC-116: `once` names the event the message is about ("slip|<id>"). The same key is pushed one time only.
 *
 * SUC-91: `to` must be a LINE user ID. A 1:1 card may carry Member names and ฿ figures, which a group
 * never gets (src/domain/group-disclosure.ts), so a group ID, a room ID or anything else is refused
 * before anything is counted or sent: "failed", logged without the ID.
 */
export async function sendDirectPush(
  deps: { db: TablesDB; line: LineClient },
  input: { to: string; type: PushType; messages: LineMessage[]; ownAccount?: boolean; once?: string },
): Promise<DirectPushResult> {
  if (GROUP_ONLY.has(input.type)) return { sent: false, reason: "type-off" };
  if (!LINE_USER_ID.test(input.to)) {
    console.warn(`LINE 1:1 push refused: not a LINE user ID (${input.type})`);
    return { sent: false, reason: "failed" };
  }
  return pushCounted(deps, input.to, { recipientCount: 1, type: input.type, messages: input.messages, ownAccount: input.ownAccount, once: input.once });
}

async function pushCounted(
  deps: { db: TablesDB; line: LineClient },
  to: string,
  { recipientCount, type, messages, ownAccount = false, once }: { recipientCount: number; type: PushType; messages: LineMessage[]; ownAccount?: boolean; once?: string },
): Promise<DirectPushResult> {
  const { db } = deps;
  const today = bangkokToday();
  const month = today.slice(0, 7);
  // SUC-95: an own-account notice is also counted per person: `<sha256 of the LINE user ID>:<Bangkok day>`.
  const person = ownAccount ? createHash("sha256").update(to).digest("hex") : null;
  const ownAccountKey = person ? `${person}:${today}` : undefined;
  const logId = await logPush(db, { month, recipientCount, messageType: type, ...(ownAccountKey ? { ownAccountKey } : {}) }, once);
  if (logId === null) return { sent: false, reason: "duplicate" };
  if (
    person &&
    ((await ownAccountNoticesLogged(db, "equal", ownAccountKey!)) > OWN_ACCOUNT_NOTICES_PER_DAY ||
      (await ownAccountNoticesLogged(db, "startsWith", `${person}:${month}`)) > OWN_ACCOUNT_NOTICES_PER_MONTH)
  ) {
    await unlogPush(db, logId);
    console.warn("LINE push skipped: own-account notice cap reached for the day or month");
    return { sent: false, reason: "quota" };
  }
  if ((await pushRecipientsInMonth(db, month)) > PUSH_CAPS[type]) {
    await unlogPush(db, logId);
    console.warn(`LINE push refused: monthly quota reached (${type})`);
    return { sent: false, reason: "quota" };
  }
  try {
    await deps.line.push(to, messages);
    return { sent: true };
  } catch (error) {
    console.error(`LINE push failed (${type}):`, error instanceof Error ? error.message : "unknown error");
    return { sent: false, reason: "failed" };
  }
}
