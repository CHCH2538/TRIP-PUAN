import "server-only";
import { Query } from "node-appwrite";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { isOwedInSettlement } from "./account-promptpay";
import { membershipRowsOf } from "./account-rows";
import type { MutationContext } from "./mutation";
import { hasAnyPayment } from "./payments";
import { moneyHolderLock } from "./pool-wallets";
import { listSlipRows } from "./slips";
import { getTripRecord } from "./trips";

/**
 * THE delay rules for a new receiving account (SUC-62, Jira comments 12188 security, 12189 PM, 12191
 * security; ADR 0008 §6). The one place that decides how long a new account waits before payers are
 * sent to it, with one constant per kind of account: TRIP_ACCOUNT_DELAY_MS and PERSONAL_ACCOUNT_DELAY_MS.
 * Every caller asks here: changeReceivingAccount before and after its write, setMyPersonalAccount
 * before its write. Nothing else may decide it.
 *
 * The Trip account:
 *
 * - A first-time set (making the Trip, a new Money holder accepting): no delay.
 * - Replacing an account already set: 12 hours, during which payers keep the old account everywhere.
 * - Except while nothing has been paid yet on the Trip (security accepted PM's point, 12191): no delay,
 *   notice only. "Nothing paid yet" is wider than the Money holder lock (moneyHolderLock): no Slip in
 *   any state (draft, waiting, confirmed or rejected), no payment of any kind (waiting, confirmed, recorded
 *   by hand, voided), no Pool expense and no Advance pay-back.
 */

type Db = MutationContext["db"];

/** How long a replaced Trip account waits. */
export const TRIP_ACCOUNT_DELAY_MS = 12 * 60 * 60 * 1000;

/** How long a replaced Personal account waits (ADR 0008: the owner's number). */
export const PERSONAL_ACCOUNT_DELAY_MS = 60 * 60 * 1000;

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
  return { delayMs: TRIP_ACCOUNT_DELAY_MS };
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

// ---------------------------------------------------------------- the Personal account (ADR 0008 §6)

/**
 * The Personal account's rule:
 * - A first-time set (no row on file): no delay.
 * - A replace while someone owes the person money right now: 1 hour, during which payers keep the old
 *   account everywhere. A replace is any set when a row is on file, a removed one too, and any switch of
 *   Receiving method (the caller says so: setMyPersonalAccount).
 * - A replace while nobody owes them: no delay.
 */
export type PersonalDelayFacts = { replacing: boolean; owedNow: boolean };

export function personalAccountDelayRule(facts: PersonalDelayFacts): { delayMs: number } {
  return { delayMs: facts.replacing && facts.owedNow ? PERSONAL_ACCOUNT_DELAY_MS : 0 };
}

/**
 * True when someone owes this person money right now: in any Trip they are a Member of (a Left member
 * too) that is in its Settling phase, a Settlement transfer is still to be made to them. The same facts
 * as the gate that hands their account to a payer (payeeRowFor), read wider on purpose: an archived
 * Trip counts (it can be brought back), and so do reads that disagree. SUC-85 adds a Side expense bill
 * being paid to them, here.
 */
async function owedNow(db: Db, userId: string, today: string): Promise<boolean> {
  for (const member of await membershipRowsOf(db, userId)) {
    const trip = await getTripRecord(db, member.tripId);
    if (!trip || tripPhaseInfo(trip, today).phase !== "settling") continue;
    if (await isOwedInSettlement(db, member.tripId, member.$id)) return true;
  }
  return false;
}

/** How long a new Receiving method on this person's Personal account waits, read now. */
export async function personalAccountDelay(db: Db, userId: string, { replacing }: { replacing: boolean }, today: string = bangkokToday()): Promise<{ delayMs: number }> {
  // A first-time set needs no reads.
  if (!replacing) return personalAccountDelayRule({ replacing, owedNow: false });
  return personalAccountDelayRule({ replacing, owedNow: await owedNow(db, userId, today) });
}
