import "server-only";
import { Query, type TablesDB } from "node-appwrite";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * Storage for the limiter (SUC-52, SUC-60): one `rate_limits` row per window, its ID chosen by
 * src/server/limits (checkLimit), which owns every rule. This file only counts and sweeps.
 */

const code = (error: unknown) => (error as { code?: number }).code;

async function increment(db: TablesDB, rowId: string): Promise<number> {
  const row = await db.incrementRowColumn({ databaseId: DATABASE_ID, tableId: TABLES.rateLimits, rowId, column: "count", value: 1 });
  return (row as unknown as { count: number }).count;
}

/**
 * Counts one hit on the window row `rowId` and returns the count after it (1 for the first). The count
 * only goes up by Appwrite's atomic increment; the first hit creates the row, and a hit that loses the
 * race to create it is counted on the row the other one made.
 */
export async function countRateLimitHit(db: TablesDB, scope: string, rowId: string): Promise<number> {
  try {
    return await increment(db, rowId);
  } catch (error) {
    if (code(error) !== 404) throw error;
  }
  try {
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.rateLimits, rowId, data: { scope, count: 1 } });
    return 1;
  } catch (error) {
    if (code(error) !== 409) throw error;
    return increment(db, rowId);
  }
}

/** The count on the window row `rowId` without counting a hit: 0 when nothing was counted on it yet. */
export async function readRateLimitCount(db: TablesDB, rowId: string): Promise<number> {
  try {
    const row = await db.getRow({ databaseId: DATABASE_ID, tableId: TABLES.rateLimits, rowId });
    return (row as unknown as { count: number }).count;
  } catch (error) {
    if (code(error) !== 404) throw error;
    return 0;
  }
}

/** For the daily cron: deletes window rows created before `cutoff` (an ISO time). Returns how many went. */
export async function deleteRateLimitRowsBefore(db: TablesDB, cutoff: string): Promise<number> {
  const { total } = await db.deleteRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.rateLimits,
    queries: [Query.lessThan("$createdAt", cutoff)],
  });
  return total;
}
