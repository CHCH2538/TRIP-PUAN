import "server-only";
import { Query, type Models } from "node-appwrite";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

// SUC-54: finding every row of one person, for downloading their data and deleting their account.

type Db = MutationContext["db"];

/** A page of 100: Appwrite's most values in one equal query, so a page of IDs fits the next read. */
const PAGE = 100;

/** Every row the queries match, read a page at a time. */
export async function listEvery<T extends Models.Row>(db: Db, tableId: string, queries: string[]): Promise<T[]> {
  const all: T[] = [];
  for (let cursor: string | undefined; ; ) {
    const { rows } = await db.listRows<T>({
      databaseId: DATABASE_ID,
      tableId,
      queries: [...queries, Query.limit(PAGE), ...(cursor ? [Query.cursorAfter(cursor)] : [])],
      total: false,
    });
    all.push(...rows);
    if (rows.length < PAGE) return all;
    cursor = rows.at(-1)!.$id;
  }
}

export type MembershipRow = Models.Row & { tripId: string; userId: string | null; name: string; leftAt?: string | null; /** SUC-113: with a private budget, theirs alone. */ budgetSatang?: number | null };

/** The person's Member rows: one per Trip they are in, Left or not. */
export function membershipRowsOf(db: Db, userId: string): Promise<MembershipRow[]> {
  return listEvery<MembershipRow>(db, TABLES.members, [Query.equal("userId", userId)]);
}
