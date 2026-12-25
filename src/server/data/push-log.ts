import "server-only";
import { createHash } from "node:crypto";
import { ID, Query, type Models } from "node-appwrite";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * The push log (SUC-16): one row per push message the bot sends, so it can count against LINE's free
 * monthly quota. Bookkeeping for the bot, not a change a person makes, so these are not mutations:
 * only sendPush (src/server/line/push.ts) calls them, and no request reaches them.
 */

type Db = MutationContext["db"];
type PushLogRow = Models.Row & { month: string; recipientCount: number; messageType: StoredPushType; ownAccountKey?: string };

/**
 * SUC-62: "receiving-account", the notices when where Pool money goes changes (group and 1:1).
 * SUC-84: "pool-digest", the daily count of money out of the Pool.
 */
type StoredPushType = "reminder" | "slip-confirmed" | "slip-rejected" | "celebration" | "receiving-account" | "pool-digest";

/**
 * What a push is, for the rules in push.ts. SUC-116 added two that `push_log.messageType` has no value for:
 * the column is only a label (nothing reads it), and a new value would mean a hand-run change of the live
 * database (ADR 0015), so they are logged as the nearest one it has:
 * - "payment-sent", 1:1 to whoever is being paid: logged as "slip-confirmed".
 * - "countdown", the Countdown card on a day with no Pool digest: logged as "pool-digest".
 */
export type PushType = StoredPushType | "payment-sent" | "countdown";
const storedTypeOf = (type: PushType): StoredPushType => (type === "payment-sent" ? "slip-confirmed" : type === "countdown" ? "pool-digest" : type);

/** Recipients pushed to in a month (YYYY-MM), counting every logged push. */
export async function pushRecipientsInMonth(db: Db, month: string): Promise<number> {
  const { rows } = await db.listRows<PushLogRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.pushLog,
    queries: [Query.equal("month", month), Query.select(["recipientCount"]), Query.limit(1000)],
    total: false,
  });
  return rows.reduce((sum, row) => sum + row.recipientCount, 0);
}

/**
 * SUC-95: own-account (Personal account) 1:1 notices only. `<sha256 of the LINE user ID>:<Bangkok day
 * YYYY-MM-DD>`, so one person's notices can be counted for a day (equal on the whole key) and for a month
 * (startsWith `<sha256>:<YYYY-MM>`) without storing who they are. Unset on every other row.
 */
export type OwnAccountKey = string;

/** Own-account notices logged under this key (`equal`: one person, one day) or key prefix (`startsWith`: one person, one month). */
export async function ownAccountNoticesLogged(db: Db, by: "equal" | "startsWith", key: string): Promise<number> {
  const { rows } = await db.listRows<PushLogRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.pushLog,
    queries: [(by === "equal" ? Query.equal("ownAccountKey", key) : Query.startsWith("ownAccountKey", key)), Query.select(["$id"]), Query.limit(100)],
    total: false,
  });
  return rows.length;
}

/**
 * Logs a push before it is sent. Returns the row ID, so a push refused for the quota can be taken back.
 *
 * SUC-116: with `once`, the row ID is made from it, so the same event is logged, and pushed, one time only.
 * Null when it was logged before. The key is hashed: nothing about the payment is stored.
 */
export async function logPush(db: Db, entry: { month: string; recipientCount: number; messageType: PushType; ownAccountKey?: OwnAccountKey }, once?: string): Promise<string | null> {
  const rowId = once === undefined ? ID.unique() : `pay-${createHash("sha256").update(once).digest("hex").slice(0, 28)}`;
  try {
    const row = await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.pushLog, rowId, data: { ...entry, messageType: storedTypeOf(entry.messageType) } });
    return row.$id;
  } catch (error) {
    if (once !== undefined && (error as { code?: number }).code === 409) return null;
    throw error;
  }
}

/** Takes back a logged push that was never sent. */
export async function unlogPush(db: Db, rowId: string): Promise<void> {
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.pushLog, rowId });
}
