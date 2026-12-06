/**
 * The daily Pool digest's counting and window (SUC-84, ADR 0009 section 7). Pure: the job reads the rows.
 *
 * An outflow is money that left the Pool wallet: a Pool expense paid from the Pool, a pay-back of
 * another Member's Advance, a take-back. An own-money cost, an Advance, a Side expense, a Payment in
 * and an edit are not. The day is by when the record was made (`$createdAt`), never the "date spent" a
 * person typed, so a back-dated record is still announced.
 */

const HOUR_MS = 3_600_000;
/** 20:00 Bangkok (UTC+7) is 13:00 UTC. */
const CUT_OFF_UTC_HOUR = 13;

export type OutflowCounts = { expenseCount: number; payBackCount: number; takeBackCount: number };

/** The 24 hours the digest of Bangkok day `day` (YYYY-MM-DD) covers: [start, end), 20:00 to 20:00. */
export function digestWindow(day: string): { start: Date; end: Date } {
  const end = new Date(Date.parse(`${day}T00:00:00Z`) + CUT_OFF_UTC_HOUR * HOUR_MS);
  return { start: new Date(end.getTime() - 24 * HOUR_MS), end };
}

/** True when the instant `iso` falls in Bangkok day `day`'s window: from its start, up to but not including its end. */
export function inDigestWindow(iso: string, day: string): boolean {
  const { start, end } = digestWindow(day);
  const at = Date.parse(iso);
  return at >= start.getTime() && at < end.getTime();
}

/**
 * The Bangkok day whose 20:00 cut-off came last at `now`. The job starts at 20:00 or up to an hour late,
 * and still gets the same day, so the count does not depend on when it happened to run.
 */
export function digestDayOf(now: Date): string {
  return new Date(now.getTime() - CUT_OFF_UTC_HOUR * HOUR_MS).toISOString().slice(0, 10);
}

/** How many take-backs these repayment rows hold: one per `takeBackId`, however many rows it wrote. */
export function takeBackCount(rows: ReadonlyArray<{ takeBackId?: string | null }>): number {
  return new Set(rows.flatMap((row) => (row.takeBackId ? [row.takeBackId] : []))).size;
}

type Made = { $createdAt: string };

/**
 * The outflows made in Bangkok day `day`'s window. `expenses` are the Trip's Pool expenses paid from the
 * Pool (no Advance, no own-money cost); `repayments` are its advance_repayments rows: a row with a
 * `takeBackId` is a take-back, one without is a pay-back.
 */
export function countOutflows(
  rows: { expenses: readonly Made[]; repayments: ReadonlyArray<Made & { takeBackId?: string | null }> },
  day: string,
): OutflowCounts {
  const inWindow = <T extends Made>(list: readonly T[]) => list.filter((row) => inDigestWindow(row.$createdAt, day));
  const repayments = inWindow(rows.repayments);
  return {
    expenseCount: inWindow(rows.expenses).length,
    payBackCount: repayments.filter((row) => !row.takeBackId).length,
    takeBackCount: takeBackCount(repayments),
  };
}

export const outflowTotal = (counts: OutflowCounts): number => counts.expenseCount + counts.payBackCount + counts.takeBackCount;
