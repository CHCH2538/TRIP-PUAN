import "server-only";
import { Query, type Models } from "node-appwrite";
import type { Satang } from "@/domain/money";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * SUC-22: the Money holder paying an approved Advance back early. Money out of the Pool wallet. Its own
 * module (rows only) so the Pool wallet reads in pool-expenses.ts and pool-log.ts can count it without
 * importing advances.ts, which builds on pool-expenses.ts.
 */

type Db = MutationContext["db"];

export type RepaymentRow = Models.Row & {
  tripId: string;
  /** The Advance it pays back. */
  expenseId: string;
  /** Who was paid back: the Advance's payer. */
  memberId: string;
  amountSatang: number;
  /** The Bangkok day the money went out, YYYY-MM-DD. */
  paidOn: string;
  recordedByMemberId: string;
  /** How the money went out. Missing on rows from before it was stored. */
  method?: "transfer" | "cash" | null;
  note?: string | null;
  /**
   * SUC-84: set on the rows of one take-back (ADR 0009 section 4), all with the same value; each covers one
   * own-money cost. Empty: an ordinary pay-back of another Member's Advance.
   */
  takeBackId?: string | null;
};

/** The rows of take-backs: money the Money holder took out of the Pool wallet for their own-money costs. */
export const takeBackRowsOf = <Row extends Pick<RepaymentRow, "takeBackId">>(rows: readonly Row[]): Row[] => rows.filter((r) => Boolean(r.takeBackId));

/** Enough for any Trip in v1. */
const ROW_LIMIT = 5000;

export async function listRepaymentRows(db: Db, tripId: string): Promise<RepaymentRow[]> {
  const { rows } = await db.listRows<RepaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.advanceRepayments,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/** Everything paid back early: money out of the Pool wallet. */
export const repaidSatangOf = (rows: readonly Pick<RepaymentRow, "amountSatang">[]): Satang => rows.reduce((sum, r) => sum + r.amountSatang, 0);
