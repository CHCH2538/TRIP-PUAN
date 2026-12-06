import "server-only";
import type { Models, TablesDB } from "node-appwrite";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * The Settlement row of a Trip, if it started (its ID is the Trip's ID). Its own module so the Balances
 * and the Side payments can ask without importing the Settlement, which imports them.
 */
export type SettlementRow = Models.Row & { tripId: string; startedAt: string; startedByMemberId: string; settledAt: string | null };

export async function getSettlementRow(db: TablesDB, tripId: string): Promise<SettlementRow | null> {
  try {
    return await db.getRow<SettlementRow>({ databaseId: DATABASE_ID, tableId: TABLES.settlements, rowId: tripId });
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}
