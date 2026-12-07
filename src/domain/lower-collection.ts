import type { Satang } from "./money";

/** One Member's row as S08 holds it: what they owe now and what they have paid so far. */
export type LowerMember = { owedSatang: Satang; paidSatang: Satang };

export type LowerAllSummary = {
  oldTotalSatang: Satang;
  newTotalSatang: Satang;
  /** Members who have paid more than they will owe. */
  extraCount: number;
  /** What each of them paid over, when it is the same for all of them; null when it differs. */
  extraSatang: Satang | null;
  /** Members already at or below the new amount (own amounts, ฿0 included): they do not change. */
  keptCount: number;
};

/**
 * SUC-106 (ADR 0011): what lowering a Collection for everyone to `newSatang` does, from the rows on the
 * screen. Every Member owing more than `newSatang` comes down to it; the rest stay. Counts and satang only.
 * It answers the screen faster; the server lowers the real amounts and decides.
 */
export function lowerAllSummary(members: readonly LowerMember[], newSatang: Satang): LowerAllSummary {
  let oldTotalSatang = 0;
  let newTotalSatang = 0;
  let keptCount = 0;
  const extras: Satang[] = [];
  for (const { owedSatang, paidSatang } of members) {
    const owedNow = Math.min(owedSatang, newSatang);
    oldTotalSatang += owedSatang;
    newTotalSatang += owedNow;
    if (owedSatang <= newSatang) keptCount += 1;
    if (paidSatang > owedNow) extras.push(paidSatang - owedNow);
  }
  const extraSatang = extras.length > 0 && extras.every((extra) => extra === extras[0]) ? extras[0]! : null;
  return { oldTotalSatang, newTotalSatang, extraCount: extras.length, extraSatang, keptCount };
}

/** One Member lowered to `newSatang`: what they paid above it, or null when they paid no more than it. */
export function lowerOneExtra(paidSatang: Satang, newSatang: Satang): Satang | null {
  return paidSatang > newSatang ? paidSatang - newSatang : null;
}
