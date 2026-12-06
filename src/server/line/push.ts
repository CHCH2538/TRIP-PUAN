import "server-only";
import type { TablesDB } from "node-appwrite";
import { bangkokToday } from "@/domain/trip-phase";
import { LINE_USER_ID } from "../auth/account";
import { findGroupIdForTrip } from "../data/group-links";
import { countMembers } from "../data/members";
import { logPush, pushRecipientsInMonth, unlogPush, type PushType } from "../data/push-log";
import type { LineClient, LineMessage } from "./client";

/**
 * The only way the bot sends a push message. Everything else is a reply, which is free.
 * Pushes count toward LINE's free plan: 300 a month, and a push to a group counts once per person
 * in it. Decided 4 Dec 2026: only Collection reminders (SUC-37) are pushed. Changed 5 Dec 2026: the
 * celebration cards (SUC-45) are the second kind. SUC-62 (security 12188): the receiving-account notices
 * are the third, to the group and 1:1 to the Money holder and the Trip creator (sendDirectPush).
 */

export const MONTHLY_PUSH_QUOTA = 300;

/**
 * SUC-84 (ADR 0009 section 7, PM Jira 12352 point 18): the Pool digest is refused once the month has
 * used this many, or would pass it, so the last 100 stay for reminders and receiving-account notices.
 * It is the first push type to stop; every other type goes on to MONTHLY_PUSH_QUOTA.
 */
export const POOL_DIGEST_MONTHLY_CAP = 200;
const PUSH_TYPE_CAP: Partial<Record<PushType, number>> = { "pool-digest": POOL_DIGEST_MONTHLY_CAP };

/**
 * Owner decisions: reminders are on (4 Dec 2026), celebrations are on (5 Dec 2026); Slip confirmed (C4)
 * and Slip rejected (C8) are off.
 */
const PUSH_TYPE_ON: Record<PushType, boolean> = {
  reminder: true,
  celebration: true,
  "receiving-account": true,
  "slip-confirmed": false,
  "slip-rejected": false,
  "pool-digest": true,
};

export type PushResult = { sent: true } | { sent: false; reason: "type-off" | "no-group" | "quota" | "failed" };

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
  if (!PUSH_TYPE_ON[input.type]) return { sent: false, reason: "type-off" };
  const { db } = deps;
  const groupId = await findGroupIdForTrip(db, input.tripId);
  if (!groupId) return { sent: false, reason: "no-group" };
  const recipientCount = Math.max(1, await countMembers(db, input.tripId));
  return pushCounted(deps, groupId, recipientCount, input.type, input.messages);
}

/**
 * SUC-62: pushes to one person's 1:1 chat with the bot (`to`: their LINE user ID), counted as one
 * recipient. A person who blocked the bot or never added it makes LINE refuse: "failed", logged without
 * the ID. Never throws for that.
 *
 * SUC-91: `to` must be a LINE user ID. A 1:1 card may carry Member names and ฿ figures, which a group
 * never gets (src/domain/group-disclosure.ts), so a group ID, a room ID or anything else is refused
 * before anything is counted or sent: "failed", logged without the ID.
 */
export async function sendDirectPush(
  deps: { db: TablesDB; line: LineClient },
  input: { to: string; type: PushType; messages: LineMessage[] },
): Promise<PushResult> {
  if (!PUSH_TYPE_ON[input.type]) return { sent: false, reason: "type-off" };
  if (!LINE_USER_ID.test(input.to)) {
    console.warn(`LINE 1:1 push refused: not a LINE user ID (${input.type})`);
    return { sent: false, reason: "failed" };
  }
  return pushCounted(deps, input.to, 1, input.type, input.messages);
}

async function pushCounted(deps: { db: TablesDB; line: LineClient }, to: string, recipientCount: number, type: PushType, messages: LineMessage[]): Promise<PushResult> {
  const { db } = deps;
  const month = bangkokToday().slice(0, 7);
  const logId = await logPush(db, { month, recipientCount, messageType: type });
  if ((await pushRecipientsInMonth(db, month)) > (PUSH_TYPE_CAP[type] ?? MONTHLY_PUSH_QUOTA)) {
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
