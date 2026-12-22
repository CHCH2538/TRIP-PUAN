import "server-only";
import { collectionTotals, isPayingEarly, type PaymentStatus } from "@/domain/collections";
import type { Satang } from "@/domain/money";
import { poolWalletFigures } from "@/domain/pool-wallet";
import { bangkokDay } from "@/domain/thai-date";
import { spendingTotals, type SpendingTotals } from "@/domain/spending";
import { bangkokToday, tripPhaseInfo, type TripPhaseInfo } from "@/domain/trip-phase";
import type { BalanceFigures } from "@/server/line/cards/money";
import { balancesOf, listBalanceRows } from "./balance";
import { actorMemberRow, isLeftMember, listAmountRowsOfTrip, listCollectionRows, listMemberRows, poolWalletRoles, standingOf } from "./collections";
import type { MutationContext } from "./mutation";
import { moneyHolderLock } from "./pool-wallets";
import { listRepaymentRows, repaidSatangOf } from "./advance-repayments";
import { isAdvanceRow, listAllExpenseRows, listCategories, listShareRowsOfTrip } from "./pool-expenses";
import {
  editedRecordIds,
  listPaymentRowsOfTrip,
  newestFirst,
  refsOf,
  toAdvanceRepaymentEntries,
  toPoolExpenseEntries,
  toPoolLogEntries,
  toTakeBackEntries,
  type PaymentRow,
  type PoolLogEntry,
} from "./pool-log";
import { tripSpendingOf, type TripSpendingView } from "./trip-spending";
import { acceptsChanges, getTripRecord, hasPool, rowId, type TripLook } from "./trips";
import type { MoneyMode } from "@/domain/trip-budget";

/**
 * The Trip home (SUC-15 S06), for the Trip's Members only (null otherwise): the phase, the Pool
 * wallet, every Collection with the viewer's standing and who has paid, and the latest Pool log
 * entries. The shapes match app/(app)/trips/[tripId]/_components/types.ts; hrefs are the page's job.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

/** Rows the home shows from the Pool log. */
const RECENT_POOL_LOG = 3;

export type HomeCollectionView = {
  collectionId: string;
  collectionNumber: number;
  name: string;
  dueDate: string;
  isOverdue: boolean;
  /** As the pay sheet's (SUC-11): another Collection falls due before this one and hasn't passed. */
  isEarly: boolean;
  paidCount: number;
  memberCount: number;
  /** Confirmed money in for this Collection, and the sum of every Member's amount. */
  collectedSatang: Satang;
  totalSatang: Satang;
  /** The amount when every Member who owes owes the same; null when amounts differ (the bot's group rule). */
  sharedAmountSatang: Satang | null;
  /** The latest confirmed payment: who confirmed or recorded it, whose it was, and when. */
  latestConfirmation: { byName: string; memberName: string; at: string } | null;
  viewer: {
    status: PaymentStatus;
    owedSatang: Satang;
    paidSatang: Satang;
    remainingSatang: Satang;
    /** From the latest confirmed payment: its Bangkok day, how, and who confirmed or recorded it. */
    confirmedOn?: string;
    paidVia?: "slip" | "manual";
    confirmedByName?: string;
    /** While waiting: the Bangkok day the Slip was sent. */
    slipSentOn?: string;
    // rejection: the viewer's own only, from myRejectionsFor in slips.ts (the Trip home page adds it).
  };
  /** In Trip order, exempt Members left out. */
  members: Array<{ memberId: string; displayName: string; status: PaymentStatus; isViewer: boolean }>;
};

export type TripHomeView = {
  trip: {
    tripId: string;
    name: string;
    destination: string;
    startDate: string;
    endDate: string;
    look: TripLook;
    memberCount: number;
    /** SUC-46: read-only for everyone until the Trip creator brings it back. */
    archived: boolean;
  };
  phaseInfo: TripPhaseInfo;
  viewer: {
    memberId: string;
    displayName: string;
    isCreator: boolean;
    isMoneyHolder: boolean;
    canCreateCollection: boolean;
    /** SUC-26: the viewer is a Left member. The Trip is view-only for them. Always set by getTripHomeFor. */
    isLeft?: boolean;
  };
  moneyHolderName: string;
  /**
   * SUC-86: set while the Trip has no Trip account yet and still takes changes. The Trip creator holds
   * the Money holder role meanwhile (`moneyHolderName` is theirs); no Collection can start and nobody
   * can pay. `askedName`: a Member asked to be Money holder who has not answered. `locked`: a Pool expense is
   * recorded, so the Money holder (the Trip creator) can no longer change. Null once a Trip
   * account is set. Names only: nothing of an account is ever in this view (an AI app's tool returns it).
   */
  noTripAccount: { creatorName: string; askedName: string | null; locked: boolean } | null;
  /**
   * A new Money holder is asked and has not answered (the wallet's pending holder, read here already): the
   * Collection pay screen shows no QR meanwhile, so the pay box leaves the Collection out and says so.
   */
  holderChanging: boolean;
  pool: { walletSatang: Satang; collectedSatang: Satang; targetSatang: Satang; spentSatang: Satang; shortfallSatang: Satang };
  /** By due date, then number. */
  collections: HomeCollectionView[];
  /** The viewer's own Balance (SUC-24), for the home's "ยอดของฉัน" row. */
  myBalance: { satang: Satang; hasShares: boolean };
  /** The same Balance as the bot's 1:1 card figures; null until the Trip has a Pool expense, approved Advance or Side expense. */
  balance: BalanceFigures | null;
  /** The latest Pool log entries, newest first. */
  recentPoolLog: PoolLogEntry[];
  /** SUC-25: Pool expenses by category and by Trip day; adds up to `pool.spentSatang`. */
  spending: SpendingTotals;
  /**
   * SUC-113: only there on a no-pool Trip, whose Pool wallet figures and Money holder mean nothing. The
   * budget in it can be the viewer's private one: an AI app's tool leaves that out.
   */
  noPool?: { moneyMode: MoneyMode } & TripSpendingView;
};

const latestBy = (rows: readonly PaymentRow[], when: (p: PaymentRow) => string) =>
  rows.reduce<PaymentRow | undefined>((last, p) => (!last || when(p) >= when(last) ? p : last), undefined);

export async function getTripHomeFor(ctx: Ctx, tripId: string, today: string = bangkokToday()): Promise<TripHomeView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [trip, members, collectionRows, amounts, { holderId, pendingHolderId, hasTripAccount }, payments, edited, allExpenses, shares, categories, repayments, balanceRows] = await Promise.all([
    getTripRecord(db, tripId),
    listMemberRows(db, tripId),
    listCollectionRows(db, tripId),
    listAmountRowsOfTrip(db, tripId),
    poolWalletRoles(db, tripId),
    listPaymentRowsOfTrip(db, tripId),
    editedRecordIds(db, tripId),
    listAllExpenseRows(db, tripId),
    listShareRowsOfTrip(db, tripId),
    listCategories(db, tripId),
    listRepaymentRows(db, tripId),
    listBalanceRows(db, tripId),
  ]);
  if (!trip) return null;
  // SUC-22: Advances are not money out of the Pool wallet; their early repayments are.
  const expenses = allExpenses.filter((e) => !isAdvanceRow(e));
  const refs = refsOf(members, collectionRows, me.$id);
  const nameOf = (memberId: string | null) => (memberId ? refs.members.get(memberId)?.displayName : undefined);

  /** The sum of every Collection's total. */
  let targetSatang = 0;
  const collections = collectionRows.map((collection): HomeCollectionView => {
    const own = new Map(amounts.filter((a) => a.collectionId === collection.$id).map((a) => [a.memberId, a.amountSatang]));
    const standings = members.map((member) => {
      const mine = payments.filter((p) => p.collectionId === collection.$id && p.memberId === member.$id);
      const owedSatang = own.get(member.$id) ?? collection.amountSatang;
      return { member, mine, owedSatang, ...standingOf(owedSatang, mine) };
    });
    const { paidCount, memberCount, totalSatang, collectedSatang } = collectionTotals(standings);
    targetSatang += totalSatang;
    const owing = new Set(standings.filter((s) => s.owedSatang > 0).map((s) => s.owedSatang));
    const latest = latestBy(
      payments.filter((p) => p.collectionId === collection.$id && p.status === "confirmed"),
      (p) => p.confirmedAt ?? p.$createdAt,
    );
    const viewer = standings.find((s) => s.member.$id === me.$id)!;
    const confirmed = latestBy(
      viewer.mine.filter((p) => p.status === "confirmed"),
      (p) => p.confirmedAt ?? p.$createdAt,
    );
    const waiting = latestBy(
      viewer.mine.filter((p) => p.status === "waiting"),
      (p) => p.$createdAt,
    );
    return {
      collectionId: collection.$id,
      collectionNumber: collection.number,
      name: refs.collections.get(collection.$id)!.name,
      dueDate: collection.dueDate,
      isOverdue: today > collection.dueDate,
      isEarly: isPayingEarly({
        dueDate: collection.dueDate,
        otherDueDates: collectionRows.filter((c) => c.$id !== collection.$id).map((c) => c.dueDate),
        today,
      }),
      paidCount,
      memberCount,
      collectedSatang,
      totalSatang,
      sharedAmountSatang: owing.size === 1 ? [...owing][0]! : null,
      latestConfirmation: latest
        ? { byName: nameOf(latest.recordedByMemberId) ?? "", memberName: nameOf(latest.memberId) ?? "", at: latest.confirmedAt ?? latest.$createdAt }
        : null,
      viewer: {
        status: viewer.status,
        owedSatang: viewer.owedSatang,
        paidSatang: viewer.paidSatang,
        remainingSatang: viewer.remainingSatang,
        ...(confirmed && {
          confirmedOn: bangkokDay(confirmed.confirmedAt ?? confirmed.$createdAt),
          paidVia: confirmed.via,
          confirmedByName: nameOf(confirmed.recordedByMemberId),
        }),
        ...(viewer.status === "waiting" && waiting && { slipSentOn: bangkokDay(waiting.$createdAt) }),
      },
      members: standings
        .filter((s) => s.status !== "exempt")
        .map((s) => ({ memberId: s.member.$id, displayName: s.member.name, status: s.status, isViewer: s.member.$id === me.$id })),
    };
  });

  const collectedSatang = payments.filter((p) => p.status === "confirmed").reduce((sum, p) => sum + p.amountSatang, 0);
  const spentSatang = expenses.reduce((sum, e) => sum + e.amountSatang, 0);
  const { walletSatang, shortfallSatang } = poolWalletFigures({ inSatang: collectedSatang, outSatang: spentSatang + repaidSatangOf(repayments) });
  // The same calculation as the Balance screens (SUC-24).
  const mine = balancesOf([me.$id], balanceRows).get(me.$id)!;
  const isCreator = trip.creatorUserId === ctx.actor.userId;
  const isMoneyHolder = me.$id === holderId;
  // SUC-86: the same gate as createCollection's (rule 4): with no Trip account, nobody is offered a Collection.
  const noTripAccount =
    !hasTripAccount && acceptsChanges(trip) && hasPool(trip)
      ? {
          creatorName: members.find((m) => m.userId === trip.creatorUserId)?.name ?? "",
          askedName: nameOf(pendingHolderId) ?? null,
          locked: await moneyHolderLock.hasMoneyMoved(db, tripId),
        }
      : null;
  const noPool = trip.moneyMode && { moneyMode: trip.moneyMode, ...(await tripSpendingOf(db, trip, me)) };
  // The same rule as createCollection's authorize: nobody adds a Collection to a Closed Trip.

  return {
    trip: {
      tripId: trip.id,
      name: trip.name,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      look: trip.look,
      memberCount: members.length,
      archived: trip.archivedAt !== null,
    },
    phaseInfo: tripPhaseInfo(trip, today),
    viewer: {
      memberId: me.$id,
      displayName: me.name,
      isCreator,
      isMoneyHolder: hasPool(trip) && isMoneyHolder,
      canCreateCollection: acceptsChanges(trip) && hasPool(trip) && hasTripAccount && (isCreator || isMoneyHolder),
      isLeft: isLeftMember(me),
    },
    moneyHolderName: hasPool(trip) ? (nameOf(holderId) ?? "") : "",
    noTripAccount,
    holderChanging: hasPool(trip) && pendingHolderId !== null,
    pool: {
      walletSatang,
      collectedSatang,
      targetSatang,
      spentSatang,
      shortfallSatang,
    },
    collections: collections.toSorted((a, b) => a.dueDate.localeCompare(b.dueDate) || a.collectionNumber - b.collectionNumber),
    myBalance: { satang: mine.balanceSatang, hasShares: mine.hasShares },
    spending: spendingTotals(expenses, categories, trip, "other"),
    balance:
      expenses.length > 0 || balanceRows.approved.advances.length > 0 || balanceRows.sideExpenses.length > 0
        ? {
            satang: mine.balanceSatang,
            asOf: today,
            paidInSatang: mine.paidInSatang,
            // What the Pool wallet still owes them for their Advances. Settlement comes later.
            advancesSatang: mine.advancesSatang - mine.repaidSatang,
            sideExpensesSatang: mine.sideExpensesPaidSatang,
            shareSatang: mine.sharesSatang,
            settlementSatang: 0,
            settledOn: null,
          }
        : null,
    ...(noPool && { noPool }),
    recentPoolLog: [
      ...toPoolLogEntries(payments, refs, edited),
      ...toPoolExpenseEntries(
        expenses,
        shares,
        categories.map(({ categoryId, name }) => ({ categoryId, name })),
        edited,
      ),
      ...toAdvanceRepaymentEntries(repayments, allExpenses, refs),
      ...toTakeBackEntries(repayments, refs),
    ]
      .sort(newestFirst)
      .slice(0, RECENT_POOL_LOG),
  };
}
