import "server-only";
import { Query } from "node-appwrite";
import type { MutationContext } from "./mutation";
import { hasAnyPayment } from "./payments";
import { moneyHolderLock } from "./pool-wallets";
import { listSlipRows } from "./slips";

/**
 * THE delay rule for a new receiving account (SUC-62, Jira comments 12188 security, 12189 PM, 12191
 * security). The one place that decides how long a new account waits before payers are sent to it.
 * Every caller asks here: changeReceivingAccount before and after its write. Nothing else may decide it.
 *
 * - A first-time set (making the Trip, a new Money holder accepting): no delay.
 * - Replacing an account already set: 12 hours, during which payers keep the old account everywhere.
 * - Except while nothing has been paid yet on the Trip (security accepted PM's point, 12191): no delay,
 *   notice only. "Nothing paid yet" is wider than the Money holder lock (moneyHolderLock): no Slip in
 *   any state (draft, waiting, confirmed or rejected), no payment of any kind (waiting, confirmed, recorded
 *   by hand, voided), no Pool expense and no Advance pay-back.
 */

type Db = MutationContext["db"];

export const RECEIVING_ACCOUNT_DELAY_MS = 12 * 60 * 60 * 1000;

/**
 * Security 12191: while nothing has been paid yet, a replaced account takes effect at once (with the
 * notice). `false` is the conservative answer: 12 hours for every replacement. Flipping it is this line.
 */
export const NO_DELAY_WHILE_NOTHING_PAID = true;

export type DelayFacts = { replacing: boolean; nothingPaidYet: boolean };

/** The rule on known facts. `noDelayWhileNothingPaid` is only ever passed by its test. */
export function receivingAccountDelayRule(facts: DelayFacts, noDelayWhileNothingPaid = NO_DELAY_WHILE_NOTHING_PAID): { delayMs: number } {
  if (!facts.replacing) return { delayMs: 0 };
  if (noDelayWhileNothingPaid && facts.nothingPaidYet) return { delayMs: 0 };
  return { delayMs: RECEIVING_ACCOUNT_DELAY_MS };
}

/** True once anything at all was paid, sent or spent on the Trip (see above). Reads existing readers only. */
async function anythingPaid(db: Db, tripId: string): Promise<boolean> {
  const [moved, paid, slips] = await Promise.all([
    moneyHolderLock.hasMoneyMoved(db, tripId),
    hasAnyPayment(db, tripId),
    listSlipRows(db, [Query.equal("tripId", tripId), Query.select(["$id"])]),
  ]);
  return moved || paid || slips.length > 0;
}

/** How long a new receiving account for this Trip waits, read now. */
export async function receivingAccountDelay(db: Db, tripId: string, { replacing }: { replacing: boolean }): Promise<{ delayMs: number }> {
  // A first-time set needs no reads.
  if (!replacing) return receivingAccountDelayRule({ replacing, nothingPaidYet: true });
  return receivingAccountDelayRule({ replacing, nothingPaidYet: !(await anythingPaid(db, tripId)) });
}
