import { groupMayAnnounce } from "./group-disclosure";
import type { Satang } from "./money";
import { isCountedPayment } from "./payments";

/**
 * Collection rules (SUC-10): where one Member stands in a Collection, and the Collection's totals.
 * Pure: the data layer passes in what each Member owes and what was confirmed.
 */

/**
 * unpaid: nothing confirmed. partial: some confirmed, less than owed. waiting: a Slip was sent and
 * not confirmed yet (beats partial). paid: confirmed ≥ owed (an overpaid Member stays paid; the excess
 * stays in their Balance and never lowers another Collection). exempt: owes 0 this time.
 */
export type PaymentStatus = "unpaid" | "waiting" | "partial" | "paid" | "exempt";

export type MemberStanding = { status: PaymentStatus; remainingSatang: Satang };

export function memberStanding({
  owedSatang,
  paidSatang,
  isWaiting,
}: {
  owedSatang: Satang;
  /** Confirmed payments for this Collection. */
  paidSatang: Satang;
  /** A Slip for this Collection is waiting for the Money holder. */
  isWaiting: boolean;
}): MemberStanding {
  if (owedSatang === 0) return { status: "exempt", remainingSatang: 0 };
  const remainingSatang = Math.max(0, owedSatang - paidSatang);
  if (remainingSatang === 0) return { status: "paid", remainingSatang };
  if (isWaiting) return { status: "waiting", remainingSatang };
  return { status: paidSatang > 0 ? "partial" : "unpaid", remainingSatang };
}

/** What a Member stands at in a Collection, from their payment rows: only counted ones (confirmed, not voided) are paid. */
export function standingOf(
  owedSatang: Satang,
  payments: ReadonlyArray<{ status: "waiting" | "confirmed"; amountSatang: Satang; voidedAt?: string | null }>,
): MemberStanding & { paidSatang: Satang } {
  const paidSatang = payments.filter(isCountedPayment).reduce((sum, p) => sum + p.amountSatang, 0);
  const isWaiting = payments.some((p) => p.status === "waiting");
  return { paidSatang, ...memberStanding({ owedSatang, paidSatang, isWaiting }) };
}

export type CollectionTotals = {
  /** The sum of every Member's amount. */
  totalSatang: Satang;
  /** Confirmed money in for this Collection, overpayments included. */
  collectedSatang: Satang;
  /** Members who owe more than 0 (exempt Members are left out). */
  memberCount: number;
  /** Of those, the ones whose confirmed payments cover their amount. */
  paidCount: number;
};

export function collectionTotals(members: ReadonlyArray<{ owedSatang: Satang; paidSatang: Satang }>): CollectionTotals {
  let totalSatang = 0;
  let collectedSatang = 0;
  let memberCount = 0;
  let paidCount = 0;
  for (const { owedSatang, paidSatang } of members) {
    totalSatang += owedSatang;
    collectedSatang += paidSatang;
    if (owedSatang === 0) continue;
    memberCount += 1;
    if (paidSatang >= owedSatang) paidCount += 1;
  }
  return { totalSatang, collectedSatang, memberCount, paidCount };
}

/** Fully paid: every Member who owes more than 0 has paid in full. Exempt Members are left out. */
export function isFullyPaid(members: ReadonlyArray<{ owedSatang: Satang; paidSatang: Satang }>): boolean {
  const { memberCount, paidCount } = collectionTotals(members);
  return paidCount === memberCount;
}

type Owing = { memberId: string; owedSatang: Satang; paidSatang: Satang };

/** Which celebration cards a confirmation earns (SUC-45). A card only goes where groupMayAnnounce allows (2 or more Members who owe). */
export type Celebration = {
  /** This Collection's card. */
  collection: { memberCount: number } | null;
  /** The bigger card: every Collection of the Trip is fully paid. Members who owe on any of them. */
  all: { collectionCount: number; memberCount: number } | null;
};

/**
 * SUC-45: what a confirmed payment of `confirmed.satang` by `confirmed.memberId` earns. Null when it
 * did not make its Collection fully paid: still short, or fully paid already before it.
 * `collection` and `others` (the Trip's other Collections) are standings with this payment counted.
 */
export function celebrationFor({
  collection,
  confirmed,
  others,
}: {
  collection: readonly Owing[];
  confirmed: { memberId: string; satang: Satang };
  others: ReadonlyArray<readonly Owing[]>;
}): Celebration | null {
  const before = collection.map((m) => (m.memberId === confirmed.memberId ? { ...m, paidSatang: m.paidSatang - confirmed.satang } : m));
  if (!isFullyPaid(collection) || isFullyPaid(before)) return null;

  const { memberCount } = collectionTotals(collection);
  const owing = new Set([collection, ...others].flatMap((members) => members.filter((m) => m.owedSatang > 0).map((m) => m.memberId)));
  const allPaid = others.every((members) => isFullyPaid(members));
  return {
    collection: groupMayAnnounce(memberCount) ? { memberCount } : null,
    all: allPaid && groupMayAnnounce(owing.size) ? { collectionCount: others.length + 1, memberCount: owing.size } : null,
  };
}

/** A new Collection's number: one past the highest so far, so a deleted one's number is never reused. */
export function nextCollectionNumber(numbers: readonly number[]): number {
  return numbers.reduce((max, n) => Math.max(max, n), 0) + 1;
}

/**
 * S09 early: paying a Collection while another one of the Trip falls due before it and hasn't passed
 * yet (collection 2 paid while collection 1 is still to come). Dates are YYYY-MM-DD; `today` is Bangkok's.
 */
export function isPayingEarly({
  dueDate,
  otherDueDates,
  today,
}: {
  dueDate: string;
  otherDueDates: readonly string[];
  today: string;
}): boolean {
  return otherDueDates.some((other) => other >= today && other < dueDate);
}
