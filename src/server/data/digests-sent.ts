import "server-only";
import { ID } from "node-appwrite";
import type { OutflowCounts } from "@/domain/pool-digest";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * Markers for the daily Pool digest (SUC-84, ADR 0009 section 7): one row per Trip and Bangkok day,
 * written before the push, as reminders-sent.ts does for reminders. Counts only. Bot bookkeeping, not a
 * change a person makes, so not a mutation: only the digest job (src/server/line/pool-digest.ts) calls
 * these, and no request reaches them.
 */

type Db = MutationContext["db"];

export type DigestResult = "sent" | "quota" | "no-group" | "failed" | "type-off";

/** Writes the day's marker. Its row ID, or null when this Trip's digest was already handled (the unique index). */
export async function claimDigest(db: Db, marker: { tripId: string; date: string } & OutflowCounts): Promise<string | null> {
  try {
    const row = await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.digestsSent, rowId: ID.unique(), data: marker });
    return row.$id;
  } catch (error) {
    if ((error as { code?: number }).code === 409) return null;
    throw error;
  }
}

/** Records how the push went. */
export async function markDigest(db: Db, rowId: string, result: DigestResult): Promise<void> {
  await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.digestsSent, rowId, data: { result } });
}
