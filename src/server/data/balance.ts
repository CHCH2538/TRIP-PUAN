import "server-only";
import { getStrings } from "@/strings";
import { memberBalances, type MemberBalance } from "@/domain/balance";
import type { Satang } from "@/domain/money";
import { isOwedBack } from "@/domain/no-pool";
import { poolWalletFigures } from "@/domain/pool-wallet";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday, tripPhaseInfo, type TripPhaseInfo } from "@/domain/trip-phase";
import { repaidSatangOf } from "./advance-repayments";
import { listApprovedAdvanceRecords, type ApprovedAdvanceRecords } from "./advances";
import { actorMemberRow, isLeftMember, listCollectionRows, listMemberRows, poolWalletRoles } from "./collections";
import type { MutationContext } from "./mutation";
import { expenseAt, listCategories, listExpenseRows, listShareRowsOfTrip, type ShareRow } from "./pool-expenses";
import { collectionRef, listPaymentRowsOfTrip, type PaymentRow, type PoolLogCollectionRef } from "./pool-log";
import { countedSidePayments, listSidePaymentRows, type SidePaymentRow } from "./side-payment-rows";
import { listSideExpenseRows, listSideExpenseShareRowsOfTrip, type SideExpenseRow, type SideExpenseShareRow } from "./side-expenses";
import { getSettlementRow } from "./settlement-row";
import { getTripRecord, rowId } from "./trips";

/**
 * Balances (SUC-24): what each Member paid in and paid on others' behalf, minus their shares of costs,
 * calculated on the server from the records every time, in satang (domain/balance.ts adds them up).
 * Every Member of a Trip may see every Member's Balance; nobody else sees any. The LINE group never
 * shows one (the bot's group reply has no amount). Only approved Advances count, and only they are
 * read: a waiting or rejected Advance never reaches a Balance or its items.
 * Shapes match app/(app)/trips/[tripId]/balance/[memberId]/_components/types.ts and BalanceSummary.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

/** Every record a Trip's Balances are made of. The Balance screens, the Trip home and the bot all read this. */
export type BalanceRows = {
  /** Every payment, waiting ones included; only confirmed ones count. */
  payments: PaymentRow[];
  /** Shares of Pool expenses paid from the Pool wallet (not of Advances). */
  shares: ShareRow[];
  /** Approved Advances, their shares and their early pay-backs only. */
  approved: ApprovedAdvanceRecords;
  sideExpenses: SideExpenseRow[];
  sideShares: SideExpenseShareRow[];
  /** SUC-85: the Side payments that count, confirmed by effectiveStatusOf (an unconfirmed one counts nowhere). */
  sidePayments: SidePaymentRow[];
};

export async function listBalanceRows(db: Ctx["db"], tripId: string): Promise<BalanceRows> {
  const [payments, shares, approved, sideExpenses, sideShares, allSidePayments] = await Promise.all([
    listPaymentRowsOfTrip(db, tripId),
    listShareRowsOfTrip(db, tripId),
    listApprovedAdvanceRecords(db, tripId),
    listSideExpenseRows(db, tripId),
    listSideExpenseShareRowsOfTrip(db, tripId),
    listSidePaymentRows(db, tripId),
  ]);
  // The Settlement row only decides what an unconfirmed Side payment counts as, so with none, skip the read (Trip home's read budget).
  const started = allSidePayments.length > 0 && (await getSettlementRow(db, tripId)) !== null;
  return { payments, shares, approved, sideExpenses, sideShares, sidePayments: countedSidePayments(allSidePayments, started) };
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}

const share = (row: { memberId: string; amountSatang: number }) => ({ memberId: row.memberId, satang: row.amountSatang });

/**
 * The Side expenses that move a Balance (SUC-113, ADR 0014): a treat, or a bill only for its payer, owes
 * nobody anything, so it is in no Balance, no breakdown and no Settlement. That also keeps a hidden bill's
 * title, and that its payer has one at all, out of every figure other Members see.
 */
const owedBack = (rows: Pick<BalanceRows, "sideExpenses" | "sideShares">): SideExpenseRow[] => {
  const shares = groupBy(rows.sideShares, (s) => s.sideExpenseId);
  return rows.sideExpenses.filter((e) => isOwedBack({ paidByMemberId: e.paidByMemberId, kind: e.kind ?? null, shares: shares.get(e.$id) ?? [] }));
};

/** Every Member's Balance from the rows: memberIds first, then anyone else the records name. */
export function balancesOf(memberIds: readonly string[], rows: BalanceRows): Map<string, MemberBalance> {
  const advanceShares = groupBy(rows.approved.shares, (s) => s.expenseId);
  const sideShares = groupBy(rows.sideShares, (s) => s.sideExpenseId);
  return memberBalances(memberIds, {
    payments: rows.payments.filter((p) => p.status === "confirmed").map(share),
    shares: rows.shares.map(share),
    advances: rows.approved.advances.map((a) => ({
      paidByMemberId: a.paidByMemberId,
      satang: a.amountSatang,
      status: a.advanceStatus,
      shares: (advanceShares.get(a.$id) ?? []).map(share),
    })),
    repayments: rows.approved.repayments.map(share),
    sideExpenses: owedBack(rows).map((e) => ({ paidByMemberId: e.paidByMemberId, satang: e.amountSatang, shares: (sideShares.get(e.$id) ?? []).map(share) })),
    sidePayments: rows.sidePayments.map((p) => ({ fromMemberId: p.fromMemberId, toMemberId: p.toMemberId, satang: p.amountSatang })),
  });
}

export type BalanceItemView =
  | {
      kind: "collectionPayment";
      itemId: string;
      at: string;
      satang: Satang;
      collection: PoolLogCollectionRef;
    }
  | {
      /** A confirmed payment with no Collection: a Slip sent in chat while none was open. */
      kind: "poolPayment";
      itemId: string;
      at: string;
      satang: Satang;
      /** YYYY-MM-DD, the Bangkok day the money arrived. */
      receivedDate: string;
      via: "slip" | "manual";
      /** Set only when the viewer may open the Slip's image: its sender, the Money holder or the Trip creator. */
      slipId: string | null;
    }
  | {
      kind: "poolExpenseShare";
      itemId: string;
      at: string;
      satang: Satang;
      expense: { expenseId: string; title: string; satang: Satang; shareCount: number; categoryName: string };
    }
  | {
      /** An approved Advance this Member paid: the whole amount, which the Pool wallet owes them. */
      kind: "advance";
      itemId: string;
      at: string;
      satang: Satang;
      /** `ownMoney` (SUC-84): the Money holder's own-money cost, which counted at once. */
      advance: { expenseId: string; title: string; shareCount: number; categoryName: string; ownMoney?: true };
    }
  | {
      /** Their share of an approved Advance (theirs or another Member's). */
      kind: "advanceShare";
      itemId: string;
      at: string;
      satang: Satang;
      advance: { expenseId: string; title: string; satang: Satang; shareCount: number; paidByName: string; ownMoney?: true };
    }
  | {
      /** The Money holder paid them back early on their Advance: Pool money they have back. */
      kind: "payback";
      itemId: string;
      at: string;
      satang: Satang;
      advance: { expenseId: string; title: string };
    }
  | {
      /**
       * SUC-84: the Money holder took money back from the Pool wallet for their own-money costs. One item per
       * take-back, however many costs it covers: Pool money they have back, a minus on their Balance.
       */
      kind: "takeBack";
      itemId: string;
      at: string;
      satang: Satang;
      /** SUC-97: a cost this take-back covered was deleted. */
      costGone?: true;
    }
  | {
      /** A Side expense they paid: what the others owe them, their own share left out. */
      kind: "sideExpensePaid";
      itemId: string;
      at: string;
      satang: Satang;
      sideExpense: { sideExpenseId: string; title: string; satang: Satang; shareCount: number };
    }
  | {
      /** Their share of a Side expense another Member paid. */
      kind: "sideExpenseShare";
      itemId: string;
      at: string;
      satang: Satang;
      sideExpense: { sideExpenseId: string; title: string; satang: Satang; shareCount: number; paidByName: string };
    }
  | {
      /**
       * SUC-85: a confirmed Side payment, one line: `sent` they paid it (+), `received` they were paid it (−).
       * No Side expense is read for it: the money moved. `otherName`: the other Member.
       */
      kind: "sidePayment";
      itemId: string;
      at: string;
      satang: Satang;
      sidePayment: { direction: "sent" | "received"; otherName: string; itemCount: number };
    };

/** What a Balance is made of: + paidIn + advances + sideExpensesPaid − repaid − shares ± confirmed Side payments. */
export type BalanceTotals = Pick<MemberBalance, "paidInSatang" | "advancesSatang" | "sideExpensesPaidSatang" | "repaidSatang" | "sharesSatang" | "sidePaymentsSatang">;

/** S16 breakdown. hrefs are the page's job. */
export type BalanceView = {
  /** `isLeft` (SUC-26): a Left member, whose Balance still counts in the Settlement. Always set by getBalanceFor. */
  member: { memberId: string; displayName: string; isLeft?: boolean };
  isViewer: boolean;
  balanceSatang: Satang;
  totals: BalanceTotals;
  /** Newest first. */
  items: BalanceItemView[];
  /** The Member's Slips still waiting; absent when none. */
  pendingSatang?: Satang;
  phase: TripPhaseInfo["phase"];
  /** SUC-46: the Trip is Archived, so its banner is the only one (no Left member banner, SUC-26). */
  archived: boolean;
  moneyHolderName: string;
};

const newestFirst = (a: { at: string; itemId: string }, b: { at: string; itemId: string }) =>
  b.at.localeCompare(a.at) || b.itemId.localeCompare(a.itemId);

/**
 * One Member's Balance and every record behind it, for a Member of the same Trip. Null when the viewer
 * isn't a Member, or memberId isn't a Member of this Trip.
 *
 * A confirmed payment with no Collection (a Slip sent in chat while none was open) is listed as
 * "poolPayment". Its Slip links only for whoever may see the Slip's image (getSlipImageFor's rule).
 */
export async function getBalanceFor(ctx: Ctx, tripId: string, memberId: string, today: string = bangkokToday()): Promise<BalanceView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(memberId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [trip, members, collections, { holderId }, rows, expenses, categories] = await Promise.all([
    getTripRecord(db, tripId),
    listMemberRows(db, tripId),
    listCollectionRows(db, tripId),
    poolWalletRoles(db, tripId),
    listBalanceRows(db, tripId),
    listExpenseRows(db, tripId),
    listCategories(db, tripId),
  ]);
  const member = members.find((m) => m.$id === memberId);
  if (!trip || !member) return null;
  const { payments, shares } = rows;

  const figures = balancesOf([member.$id], rows).get(member.$id)!;
  const mine = payments.filter((p) => p.memberId === member.$id);
  const collectionOf = new Map(collections.map((c) => [c.$id, c]));
  const expenseOf = new Map(expenses.map((e) => [e.$id, e]));
  const categoryName = new Map(categories.map((c) => [c.categoryId, c.name]));
  const categoryOf = (categoryId: string) => categoryName.get(categoryId) ?? getStrings().expenses.categories.other;
  const nameOf = (id: string) => members.find((m) => m.$id === id)?.name ?? getStrings().account.formerMember;

  const maySeeSlips = member.$id === me.$id || me.$id === holderId || me.userId === trip.creatorUserId;
  const paid = mine.flatMap((p): BalanceItemView[] => {
    if (p.status !== "confirmed") return [];
    const at = p.confirmedAt ?? p.$createdAt;
    if (!p.collectionId) {
      return [
        {
          kind: "poolPayment",
          itemId: p.$id,
          at,
          satang: p.amountSatang,
          receivedDate: p.receivedDate ?? bangkokDay(at),
          via: p.via,
          slipId: maySeeSlips && p.via === "slip" && p.slipId ? p.slipId : null,
        },
      ];
    }
    const collection = collectionOf.get(p.collectionId);
    // A Collection that is gone still counts in the figures (balancesOf) but has nothing to link to.
    if (!collection) return [];
    return [{ kind: "collectionPayment", itemId: p.$id, at, satang: p.amountSatang, collection: collectionRef(collection) }];
  });
  const owed = shares
    .filter((s) => s.memberId === member.$id)
    .flatMap((s): BalanceItemView[] => {
      const expense = expenseOf.get(s.expenseId);
      if (!expense) return [];
      return [
        {
          kind: "poolExpenseShare",
          itemId: s.$id,
          at: expenseAt(expense),
          satang: s.amountSatang,
          expense: {
            expenseId: expense.$id,
            title: expense.title,
            satang: expense.amountSatang,
            shareCount: shares.filter((x) => x.expenseId === expense.$id).length,
            categoryName: categoryOf(expense.categoryId),
          },
        },
      ];
    });

  // Approved Advances only: listApprovedAdvanceRecords leaves waiting and rejected ones out.
  const { advances, shares: advanceShares, repayments } = rows.approved;
  const shareCountOf = (expenseId: string) => advanceShares.filter((s) => s.expenseId === expenseId).length;
  const advanced = advances
    .filter((a) => a.paidByMemberId === member.$id)
    .map(
      (a): BalanceItemView => ({
        kind: "advance",
        itemId: a.$id,
        at: expenseAt(a),
        satang: a.amountSatang,
        advance: { expenseId: a.$id, title: a.title, shareCount: shareCountOf(a.$id), categoryName: categoryOf(a.categoryId), ...(a.ownMoney && { ownMoney: true as const }) },
      }),
    );
  const advanceOwed = advanceShares
    .filter((s) => s.memberId === member.$id)
    .flatMap((s): BalanceItemView[] => {
      const a = advances.find((x) => x.$id === s.expenseId);
      if (!a) return [];
      return [
        {
          kind: "advanceShare",
          itemId: s.$id,
          at: expenseAt(a),
          satang: s.amountSatang,
          advance: { expenseId: a.$id, title: a.title, satang: a.amountSatang, shareCount: shareCountOf(a.$id), paidByName: nameOf(a.paidByMemberId), ...(a.ownMoney && { ownMoney: true as const }) },
        },
      ];
    });
  const paidBack = repayments
    .filter((r) => r.memberId === member.$id && !r.takeBackId)
    .map(
      (r): BalanceItemView => ({
        kind: "payback",
        itemId: r.$id,
        at: expenseAt({ $createdAt: r.$createdAt, spentOn: r.paidOn }),
        satang: r.amountSatang,
        // Its Advance is gone only when a delete raced the pay-back (SUC-97): the row still counts, without a title.
        advance: { expenseId: r.expenseId, title: advances.find((a) => a.$id === r.expenseId)?.title ?? "" },
      }),
    );

  // One item per take-back: its rows (one per cost covered) add up, whatever their costs are now.
  const takenBack = [...new Set(repayments.filter((r) => r.memberId === member.$id && r.takeBackId).map((r) => r.takeBackId!))].map((takeBackId): BalanceItemView => {
    const rowsOf = repayments.filter((r) => r.takeBackId === takeBackId);
    const first = rowsOf.toSorted((a, b) => a.$createdAt.localeCompare(b.$createdAt) || a.$id.localeCompare(b.$id))[0]!;
    return { kind: "takeBack", itemId: takeBackId, at: expenseAt({ $createdAt: first.$createdAt, spentOn: first.paidOn }), satang: repaidSatangOf(rowsOf), ...(rowsOf.some((r) => !advances.some((a) => a.$id === r.expenseId)) && { costGone: true as const }) };
  });

  const sideSharesOf = (sideExpenseId: string) => rows.sideShares.filter((s) => s.sideExpenseId === sideExpenseId);
  const sideItems = owedBack(rows).flatMap((e): BalanceItemView[] => {
    const split = sideSharesOf(e.$id);
    const ref = { sideExpenseId: e.$id, title: e.title ?? "", satang: e.amountSatang, shareCount: split.length };
    if (e.paidByMemberId === member.$id) {
      // Their own share nets out of what they paid: neither owed to them nor by them.
      const own = split.find((s) => s.memberId === member.$id)?.amountSatang ?? 0;
      return [{ kind: "sideExpensePaid", itemId: e.$id, at: expenseAt(e), satang: e.amountSatang - own, sideExpense: ref }];
    }
    return split
      .filter((s) => s.memberId === member.$id)
      .map((s) => ({
        kind: "sideExpenseShare",
        itemId: s.$id,
        at: expenseAt(e),
        satang: s.amountSatang,
        sideExpense: { ...ref, paidByName: nameOf(e.paidByMemberId) },
      }));
  });
  const sidePaymentItems = rows.sidePayments.flatMap((p): BalanceItemView[] => {
    if (p.fromMemberId !== member.$id && p.toMemberId !== member.$id) return [];
    const sent = p.fromMemberId === member.$id;
    return [
      {
        kind: "sidePayment",
        itemId: p.$id,
        at: p.confirmedAt ?? p.$createdAt,
        satang: p.amountSatang,
        sidePayment: { direction: sent ? "sent" : "received", otherName: nameOf(sent ? p.toMemberId : p.fromMemberId), itemCount: p.itemCount },
      },
    ];
  });
  const pendingSatang = mine.filter((p) => p.status === "waiting").reduce((sum, p) => sum + p.amountSatang, 0);

  return {
    member: { memberId: member.$id, displayName: member.name, isLeft: isLeftMember(member) },
    isViewer: member.$id === me.$id,
    balanceSatang: figures.balanceSatang,
    totals: {
      paidInSatang: figures.paidInSatang,
      advancesSatang: figures.advancesSatang,
      sideExpensesPaidSatang: figures.sideExpensesPaidSatang,
      repaidSatang: figures.repaidSatang,
      sharesSatang: figures.sharesSatang,
      sidePaymentsSatang: figures.sidePaymentsSatang,
    },
    items: [...paid, ...owed, ...advanced, ...advanceOwed, ...paidBack, ...takenBack, ...sideItems, ...sidePaymentItems].sort(newestFirst),
    ...(pendingSatang > 0 && { pendingSatang }),
    phase: tripPhaseInfo(trip, today).phase,
    archived: trip.archivedAt !== null,
    moneyHolderName: members.find((m) => m.$id === holderId)?.name ?? "",
  };
}

/** S16 summary: each Member's Balance (null while nothing is recorded for them), and the Pool wallet. */
export type BalancesView = {
  /** Only this Trip's current Members, keyed by memberId. */
  balances: Map<string, { balanceSatang: Satang | null; hasShares: boolean }>;
  poolSatang: Satang;
  shortfallSatang: Satang;
};

/** Every Member's Balance, for the Trip's Members only (null otherwise). */
export async function listBalancesFor(ctx: Ctx, tripId: string): Promise<BalancesView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  if (!(await actorMemberRow(ctx, tripId))) return null;
  const [members, rows, expenses] = await Promise.all([listMemberRows(db, tripId), listBalanceRows(db, tripId), listExpenseRows(db, tripId)]);
  const all = balancesOf(
    members.map((m) => m.$id),
    rows,
  );
  const balances = new Map(
    members.map((m) => {
      const b = all.get(m.$id)!;
      return [m.$id, { balanceSatang: b.hasRecords ? b.balanceSatang : null, hasShares: b.hasShares }];
    }),
  );
  const { walletSatang, shortfallSatang } = poolWalletOf(rows, expenses);
  return { balances, poolSatang: walletSatang, shortfallSatang };
}

/**
 * The Pool wallet the Balances add up to, as the Pool log totals it: confirmed money in; Pool expenses
 * (listExpenseRows: never an Advance) and early Advance pay-backs out.
 */
export function poolWalletOf(rows: BalanceRows, expenses: readonly { amountSatang: Satang }[]) {
  return poolWalletFigures({
    inSatang: rows.payments.filter((p) => p.status === "confirmed").reduce((sum, p) => sum + p.amountSatang, 0),
    outSatang: expenses.reduce((sum, e) => sum + e.amountSatang, 0) + repaidSatangOf(rows.approved.repayments),
  });
}

/**
 * SUC-26: the viewer's own Balance for the Left member banner on every Trip screen, as the Members list
 * shows it (null while nothing is recorded). Null unless the viewer is a Left member of the Trip.
 */
export async function getLeftViewerFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ memberId: string; balanceSatang: Satang | null; hasShares: boolean } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const me = await actorMemberRow(ctx, tripId);
  if (!me || !isLeftMember(me)) return null;
  const mine = balancesOf([me.$id], await listBalanceRows(ctx.db, tripId)).get(me.$id)!;
  return { memberId: me.$id, balanceSatang: mine.hasRecords ? mine.balanceSatang : null, hasShares: mine.hasShares };
}
