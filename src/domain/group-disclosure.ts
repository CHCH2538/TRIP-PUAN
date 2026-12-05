/**
 * What a LINE group may be told about money: the one place for these thresholds (security audit
 * 5 Dec 2026, H1 and M6). The rule: a group chat, non-Members included, never shows what any one
 * Member owes or paid. 1:1 chats and the app screens are not covered here: only Members see those.
 */

/**
 * H1: a Collection's amount per person, or any total of it, shows in a group only when at least this
 * many Members owe on it. With one, the amount is that Member's own (a top-up for one person, everyone
 * else at ฿0). Below it a group card shows no amount and names nobody: a name with "unpaid" would
 * tell that Member's amount too, to anyone who knows the Collection's total.
 */
export const OWING_MEMBERS_MIN_FOR_GROUP_AMOUNT = 2;

/** H1: true when a group may see a per-person amount or a total for a Collection that `owingCount` Members owe on (exempt Members left out). */
export function groupMayShowPerPersonAmount(owingCount: number): boolean {
  return owingCount >= OWING_MEMBERS_MIN_FOR_GROUP_AMOUNT;
}

declare const passedGroupRule: unique symbol;

/**
 * SUC-67 (H1): a Member's name a group may see on a Pool log Payment row. Only `groupPayerName` makes
 * one, so a group card can't be handed a name the rule didn't pass. No other row names a Member in a
 * group: Pool money going to one Member (an Advance paid back) would tell what they got back.
 */
export type GroupPayerName = string & { readonly [passedGroupRule]: true };

/**
 * H1 on a group's Pool log Payment row: the payer's name, or null when the Collection is one fewer than
 * 2 Members owe (`owingCount`, exempt Members left out). That row names nobody: with the Pool total before
 * and after it, it would tell that Member's own top-up.
 */
export function groupPayerName(displayName: string, owingCount: number): GroupPayerName | null {
  return groupMayShowPerPersonAmount(owingCount) ? (displayName as GroupPayerName) : null;
}

/**
 * SUC-64 (H1): the typed name a group card may show for a Collection that `owingCount` Members owe
 * (exempt Members left out), or null, and the card shows the default name ("เก็บเงินรอบที่ N"). With one
 * Member owing, a name like "ค่าห้องเดี่ยวของกาย" next to "0 of 1 paid" would tell the group who owes.
 */
export function groupCollectionName(name: string | null, owingCount: number): string | null {
  return groupMayShowPerPersonAmount(owingCount) ? name : null;
}

/**
 * M6: Pool amounts built from payments (the Pool wallet, collected, a celebration total) show in a
 * group only when at least this many different Members have a confirmed Payment. With 2 payers, each
 * one can take their own payment off the total and learn the other's.
 */
export const PAYERS_MIN_FOR_GROUP_AMOUNT = 3;

/** M6: true when a group may see Pool amounts made of `payerCount` different Members' confirmed Payments. */
export function groupMayShowAmounts(payerCount: number): boolean {
  return payerCount >= PAYERS_MIN_FOR_GROUP_AMOUNT;
}
