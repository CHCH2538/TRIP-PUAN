import { assertSatang, type Satang } from "./money";

/**
 * The Settlement (GLOSSARY; SUC-27): the one set of transfers that brings every Member's Balance to
 * zero. Pure; the data layer reads the Balances and the Pool wallet the way SUC-24 does and passes them in.
 *
 * The Pool wallet is money in the Money holder's own bank account. SUC-24 proved that every Balance
 * (Left members and anyone else the records name included) adds up to the Pool wallet's position:
 *
 *   Σ Balances = wallet − Shortfall          (in − out, as the Pool log counts it)
 *
 * So each Member's settlement position is their Balance, except the Money holder's, which also carries
 * the money they hold for everyone:
 *
 *   Money holder: Balance − (wallet − Shortfall)        everyone else: Balance
 *
 * and the positions add up to exactly zero. A Pool wallet with money left means the Money holder pays
 * it out; a Shortfall means they are paid back what they covered from their own money. Their own
 * Balance counts as anyone else's, on top.
 *
 * Positive means the Member is still owed money, negative means they still owe.
 */

export type SettlementTransfer = { fromMemberId: string; toMemberId: string; satang: Satang };

export type SettlementInput = {
  /** Every Member's Balance, keyed by memberId: memberBalances (SUC-24), Left members included. */
  balances: ReadonlyMap<string, { balanceSatang: Satang }>;
  /** The Pool wallet as poolWalletFigures gives it. */
  pool: { walletSatang: Satang; shortfallSatang: Satang };
  moneyHolderMemberId: string;
  /** Transfers the receiver already marked received. They stand; only the rest is worked out again. */
  completed: readonly SettlementTransfer[];
};

/**
 * The transfers still to make, fewest by a simple greedy: the Member who owes the most pays the Member
 * owed the most, as much as one of them needs, until nobody owes. Ties go to the smaller memberId, so
 * the same records always give the same transfers. At most one fewer transfer than Members with
 * something to settle.
 *
 * Throws if the Balances do not add up to the Pool wallet: the records were read inconsistently.
 */
export function settlementTransfers({ balances, pool, moneyHolderMemberId, completed }: SettlementInput): SettlementTransfer[] {
  assertSatang(pool.walletSatang);
  assertSatang(pool.shortfallSatang);
  const positions = new Map<string, Satang>();
  const move = (memberId: string, satang: Satang) => positions.set(memberId, (positions.get(memberId) ?? 0) + satang);

  for (const [memberId, { balanceSatang }] of balances) {
    assertSatang(balanceSatang);
    move(memberId, balanceSatang);
  }
  move(moneyHolderMemberId, -(pool.walletSatang - pool.shortfallSatang));
  let total = 0;
  for (const satang of positions.values()) total += satang;
  if (total !== 0) throw new RangeError(`Balances do not add up to the Pool wallet; off by ${total} satang`);

  // What was paid stands, even if it is now more than needed: the payer is owed it back by the greedy.
  for (const { fromMemberId, toMemberId, satang } of completed) {
    assertSatang(satang);
    if (satang <= 0 || fromMemberId === toMemberId) throw new RangeError("A completed transfer is a positive amount between two Members");
    move(fromMemberId, satang);
    move(toMemberId, -satang);
  }

  const transfers: SettlementTransfer[] = [];
  for (;;) {
    let creditor: [string, Satang] | null = null;
    let debtor: [string, Satang] | null = null;
    for (const entry of positions) {
      const [memberId, satang] = entry;
      if (satang > 0 && (!creditor || satang > creditor[1] || (satang === creditor[1] && memberId < creditor[0]))) creditor = entry;
      if (satang < 0 && (!debtor || satang < debtor[1] || (satang === debtor[1] && memberId < debtor[0]))) debtor = entry;
    }
    // The positions add up to zero, so nobody is owed exactly when nobody owes.
    if (!creditor || !debtor) break;
    const satang = Math.min(creditor[1], -debtor[1]);
    transfers.push({ fromMemberId: debtor[0], toMemberId: creditor[0], satang });
    move(debtor[0], satang);
    move(creditor[0], -satang);
  }
  return transfers;
}

/** A Member as the on-behalf rule needs them (SUC-82). */
export type OnBehalfMember = { memberId: string; hasAccount: boolean; left: boolean };

/**
 * Who confirms a transfer whose receiver is a Name-only Member (SUC-82): they have no account, so they
 * can never confirm it themselves. The payer never confirms their own transfer while anyone else can.
 *   - `creator`: the Trip creator, when they are an active Member (not a Left member) and not the payer;
 *   - `member`: otherwise any active Member with an account who is not the payer;
 *   - `payer`: otherwise the payer themselves, when active with an account (a Trip with nobody else).
 * `memberIds` is empty when nobody can. The one rule: the server's permission check and what the
 * screens show both come from it.
 */
export function onBehalfConfirmers(input: {
  members: readonly OnBehalfMember[];
  creatorMemberId: string | null;
  payerMemberId: string;
}): { by: "creator" | "member" | "payer"; memberIds: string[] } {
  const active = input.members.filter((m) => m.hasAccount && !m.left).map((m) => m.memberId);
  const others = active.filter((id) => id !== input.payerMemberId);
  if (input.creatorMemberId !== null && others.includes(input.creatorMemberId)) return { by: "creator", memberIds: [input.creatorMemberId] };
  if (others.length > 0) return { by: "member", memberIds: others };
  return { by: "payer", memberIds: active.filter((id) => id === input.payerMemberId) };
}
