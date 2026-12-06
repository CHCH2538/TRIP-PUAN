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
 */

export const MONTHLY_PUSH_QUOTA = 300;

/**
 * SUC-95 (owner, 6 Dec 2026; ADR 0008): a reserve of 50 of the 300. Pushes 251 to 300 are for
 * receiving-account notices only (the 1:1 Personal account notices and the Trip account notices).
 * Every other push type (reminders, celebrations, the Pool digest, anything added later) stops at
 * MONTHLY_PUSH_CAP. It is an allow-list: a new push type is capped until it is named here.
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
const RESERVE_PUSH_TYPES: ReadonlySet<PushType> = new Set<PushType>(["receiving-account"]);
const capFor = (type: PushType) => (RESERVE_PUSH_TYPES.has(type) ? MONTHLY_PUSH_QUOTA : MONTHLY_PUSH_CAP);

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
  input: { to: string; type: PushType; messages: LineMessage[]; ownAccount?: boolean },
): Promise<PushResult> {
  if (!PUSH_TYPE_ON[input.type]) return { sent: false, reason: "type-off" };
  if (!LINE_USER_ID.test(input.to)) {
    console.warn(`LINE 1:1 push refused: not a LINE user ID (${input.type})`);
    return { sent: false, reason: "failed" };
  }
  return pushCounted(deps, input.to, 1, input.type, input.messages, input.ownAccount);
}

async function pushCounted(deps: { db: TablesDB; line: LineClient }, to: string, recipientCount: number, type: PushType, messages: LineMessage[], ownAccount = false): Promise<PushResult> {
  const { db } = deps;
  const today = bangkokToday();
  const month = today.slice(0, 7);
  // SUC-95: an own-account notice is also counted per person: `<sha256 of the LINE user ID>:<Bangkok day>`.
  const person = ownAccount ? createHash("sha256").update(to).digest("hex") : null;
  const ownAccountKey = person ? `${person}:${today}` : undefined;
  const logId = await logPush(db, { month, recipientCount, messageType: type, ...(ownAccountKey ? { ownAccountKey } : {}) });
  if (
    person &&
    ((await ownAccountNoticesLogged(db, "equal", ownAccountKey!)) > OWN_ACCOUNT_NOTICES_PER_DAY ||
      (await ownAccountNoticesLogged(db, "startsWith", `${person}:${month}`)) > OWN_ACCOUNT_NOTICES_PER_MONTH)
  ) {
    await unlogPush(db, logId);
    console.warn("LINE push skipped: own-account notice cap reached for the day or month");
    return { sent: false, reason: "quota" };
  }
  if ((await pushRecipientsInMonth(db, month)) > capFor(type)) {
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
