import { assertSatang, type Satang } from "./money";

/**
 * A Member's Balance (GLOSSARY; SUC-24): what they paid in and paid on others' behalf, minus their share
 * of costs. Positive means they are owed money, negative means they owe. Always calculated from the
 * records, never stored:
 *
 *   paid into the Pool wallet + approved Advances they paid + Side expenses they paid for others
 *   − their shares of Pool expenses and approved Advances − their shares of others' Side expenses
 *   − what the Money holder paid them back early
 *   + what they paid a Member in confirmed Side payments − what a Member paid them in confirmed ones (SUC-85).
 *
 * Every Balance plus the Pool wallet's position (in − out, where out is Pool expenses and early
 * pay-backs, never an approved Advance itself) adds up to zero.
 */

type Share = { memberId: string; satang: Satang };

export type BalanceRecords = {
  /** Confirmed payments into the Pool wallet. */
  payments: ReadonlyArray<Share>;
  /** Each Member's share of each Pool expense paid from the Pool wallet, as stored when it was saved. */
  shares: ReadonlyArray<Share>;
  /** Advances with their shares. Only approved ones count: a waiting or rejected one counts nowhere. */
  advances: ReadonlyArray<{ paidByMemberId: string; satang: Satang; status: "pending" | "approved" | "rejected"; shares: ReadonlyArray<Share> }>;
  /** Early pay-backs of approved Advances: Pool money their payer (memberId) has back. */
  repayments: ReadonlyArray<Share>;
  /** Side expenses with their shares. Never in the Pool wallet. */
  sideExpenses: ReadonlyArray<{ paidByMemberId: string; satang: Satang; shares: ReadonlyArray<Share> }>;
  /**
   * SUC-85: Side payments the receiver confirmed, each a fact about money that moved: the sender's Balance
   * goes up by the amount, the receiver's goes down by it. Needs no Side expense to be read. Absent: none.
   */
  sidePayments?: ReadonlyArray<{ fromMemberId: string; toMemberId: string; satang: Satang }>;
};

export type MemberBalance = {
  /** Confirmed payments into the Pool wallet. */
  paidInSatang: Satang;
  /** Approved Advances they paid with their own money. */
  advancesSatang: Satang;
  /** Side expenses they paid, less their own share of each: what the others owe them. */
  sideExpensesPaidSatang: Satang;
  /** What the Money holder paid them back early on their Advances. */
  repaidSatang: Satang;
  /** SUC-85, signed: plus for what they paid in confirmed Side payments, minus for what they were paid. */
  sidePaymentsSatang: Satang;
  /** Their shares of Pool expenses, of approved Advances, and of Side expenses someone else paid. */
  sharesSatang: Satang;
  balanceSatang: Satang;
  /**
   * Anything besides payments into the Pool wallet is recorded for them: a share of any cost (a
   * 0-satang share counts), or an Advance or Side expense they paid. Until then a positive Balance is
   * only what they paid in.
   */
  hasShares: boolean;
  /** Anything at all is recorded for them. */
  hasRecords: boolean;
};

/**
 * Every Member's Balance, keyed by memberId: the listed Members first, in the order given, then anyone
 * else the records name (a Member no longer listed keeps their records, so the Balances still add up).
 */
export function memberBalances(memberIds: readonly string[], records: BalanceRecords): Map<string, MemberBalance> {
  const balances = new Map<string, MemberBalance>();
  const of = (memberId: string) => {
    let balance = balances.get(memberId);
    if (!balance) {
      balance = {
        paidInSatang: 0,
        advancesSatang: 0,
        sideExpensesPaidSatang: 0,
        repaidSatang: 0,
        sidePaymentsSatang: 0,
        sharesSatang: 0,
        balanceSatang: 0,
        hasShares: false,
        hasRecords: false,
      };
      balances.set(memberId, balance);
    }
    return balance;
  };
  /** One amount for one Member: + adds to their Balance, − takes from it. */
  const add = (memberId: string, satang: Satang, field: "paidInSatang" | "advancesSatang" | "sideExpensesPaidSatang" | "repaidSatang" | "sharesSatang") => {
    assertSatang(satang);
    const balance = of(memberId);
    balance[field] += satang;
    balance.balanceSatang += field === "sharesSatang" || field === "repaidSatang" ? -satang : satang;
    balance.hasRecords = true;
    if (field !== "paidInSatang") balance.hasShares = true;
  };

  for (const memberId of memberIds) of(memberId);
  for (const { memberId, satang } of records.payments) add(memberId, satang, "paidInSatang");
  for (const { memberId, satang } of records.shares) add(memberId, satang, "sharesSatang");
  for (const advance of records.advances) {
    if (advance.status !== "approved") continue;
    add(advance.paidByMemberId, advance.satang, "advancesSatang");
    for (const { memberId, satang } of advance.shares) add(memberId, satang, "sharesSatang");
  }
  for (const { memberId, satang } of records.repayments) add(memberId, satang, "repaidSatang");
  for (const side of records.sideExpenses) {
    assertSatang(side.satang);
    // The payer's own share is neither owed to them nor by them: it nets out of what they paid.
    let forOthers = side.satang;
    for (const { memberId, satang } of side.shares) {
      assertSatang(satang);
      if (memberId === side.paidByMemberId) forOthers -= satang;
      else add(memberId, satang, "sharesSatang");
    }
    add(side.paidByMemberId, forOthers, "sideExpensesPaidSatang");
  }
  for (const { fromMemberId, toMemberId, satang } of records.sidePayments ?? []) {
    assertSatang(satang);
    for (const [memberId, signed] of [[fromMemberId, satang], [toMemberId, -satang]] as const) {
      const balance = of(memberId);
      balance.sidePaymentsSatang += signed;
      balance.balanceSatang += signed;
      balance.hasRecords = true;
      balance.hasShares = true;
    }
  }
  return balances;
}
