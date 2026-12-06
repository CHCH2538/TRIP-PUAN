import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * The push log (SUC-16): one row per push message the bot sends, so it can count against LINE's free
 * monthly quota. Bookkeeping for the bot, not a change a person makes, so these are not mutations:
 * only sendPush (src/server/line/push.ts) calls them, and no request reaches them.
 */

type Db = MutationContext["db"];
type PushLogRow = Models.Row & { month: string; recipientCount: number; messageType: PushType; ownAccountKey?: string };

/**
 * SUC-62: "receiving-account", the notices when where Pool money goes changes (group and 1:1).
 * SUC-84: "pool-digest", the daily count of money out of the Pool.
 */
export type PushType = "reminder" | "slip-confirmed" | "slip-rejected" | "celebration" | "receiving-account" | "pool-digest";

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

/** Logs a push before it is sent. Returns the row ID, so a push refused for the quota can be taken back. */
export async function logPush(db: Db, entry: { month: string; recipientCount: number; messageType: PushType; ownAccountKey?: OwnAccountKey }): Promise<string> {
  const row = await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.pushLog, rowId: ID.unique(), data: entry });
  return row.$id;
}

/** Takes back a logged push that was never sent. */
export async function unlogPush(db: Db, rowId: string): Promise<void> {
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.pushLog, rowId });
}
