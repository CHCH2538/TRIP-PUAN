import "server-only";
import type { PaymentStatus } from "@/domain/collections";
import { collectionName } from "@/domain/collection-name";
import { groupCollectionName } from "@/domain/group-disclosure";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday } from "@/domain/trip-phase";
import { format } from "@/strings";
import type { Actor } from "../data/mutation";
import { countPendingApprovals } from "../data/payments";
import { getPoolLogFor, type PoolLogEntry, type PoolPaymentEntry } from "../data/pool-log";
import { myRejectionsFor } from "../data/slips";
import { getTripHomeFor, type HomeCollectionView, type TripHomeView } from "../data/trip-home";
import type { TripView } from "../data/trips";
import type { BotDeps } from "./webhook";
import type { LineMessage } from "./client";
import {
  balanceReply,
  poolCard,
  statusReply,
  type GroupCollectionCount,
  type PoolCollect,
  type PoolLogRowGroup,
  type StatusCollection,
  type StatusMemberState,
} from "./cards/money";
import { noPoolMessage, tripThemeKey } from "./messages";
import { botStrings } from "./reply-language";

/**
 * The bot's money replies (SUC-18): "status", "balance" and "pool", built from the Trip home's read so
 * the bot and the app agree. Members only: getTripHomeFor is null for anyone else, and so is the reply.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): a group reply carries no Member name and no ฿
 * figure, so no Balance, amount, approvals count or rejected Slip either. The group paths below hand the
 * card builders counts only, and the builders' group inputs have no field for anything else.
 */

export type MoneyCommand = "pool" | "status" | "balance";
export type Audience = "group" | "user";

type Deps = Pick<BotDeps, "db" | "links">;

/** Pool log rows on the card. */
const POOL_LOG_ROWS = 5;

/** The reply to `command` about `tripId` for `actor`, or null when they aren't its Member. */
export async function moneyReply(
  deps: Deps,
  input: { actor: Actor; tripId: string; command: MoneyCommand; audience: Audience },
): Promise<LineMessage | null> {
  const ctx = { actor: input.actor, db: deps.db };
  const today = bangkokToday();
  const home = await getTripHomeFor(ctx, input.tripId, today);
  if (!home) return null;
  // The asker's own rejected Slips, by Collection: 1:1 only. A group sees them as unpaid.
  const rejected = new Set(input.audience === "user" && input.command !== "pool" ? (await myRejectionsFor(ctx, input.tripId)).keys() : []);
  const isRejected = (c: HomeCollectionView) => rejected.has(c.collectionId);
  if (input.command === "balance") return balance(deps, home, input.audience, isRejected);
  // SUC-113: no Collections and no Pool wallet to answer about. Says so, with no figure and no name.
  if (home.noPool) return noPoolMessage({ spending: deps.links.sideExpenses(home.trip.tripId) });
  if (input.command === "status") return status(deps, home, input.audience, today, isRejected);
  if (input.audience === "group") {
    // Every entry: the card counts the Pool expenses and words the latest rows itself.
    const log = await getPoolLogFor(ctx, input.tripId, { limit: Number.MAX_SAFE_INTEGER });
    // An own-money cost never reaches a group: only the daily digest speaks to it, and only of money out.
    return log && groupPool(deps, home, log.entries.filter((e): e is PoolLogEntry => e.kind !== "ownMoneyCost"), today);
  }
  // Money in only, as before Pool expenses: the card's expense rows are SUC-25's.
  const log = await getPoolLogFor(ctx, input.tripId, { dir: "in", limit: POOL_LOG_ROWS });
  if (!log) return null;
  return pool(deps, home, log.entries.filter((e): e is PoolPaymentEntry => e.kind === "collectionPayment" && !e.isVoided), today);
}

/**
 * "unpaid" for unpaid and part-paid: a group never learns who paid part. (The home leaves exempt Members
 * out.) "rejected" only for the asker's own row in 1:1, when their latest Slip for it was rejected.
 */
function stateOf(status: PaymentStatus, isOwnRejection: boolean): StatusMemberState {
  if (status === "paid") return "paid";
  if (status === "waiting") return "waiting";
  return isOwnRejection ? "rejected" : "unpaid";
}

/** A Collection is open while someone who owes on it hasn't paid it in full. */
const isOpen = (c: HomeCollectionView) => c.paidCount < c.memberCount;
const latestCollection = (home: Pick<TripHomeView, "collections">) => home.collections.toSorted((a, b) => b.collectionNumber - a.collectionNumber)[0];
const tripOf = (home: TripHomeView) => ({ name: home.trip.name, themeKey: tripThemeKey(home.trip.look) });

/** SUC-64: a Collection's name on a group card or reply: the default name when only one Member owes it. */
export const groupLabel = (c: HomeCollectionView) =>
  groupCollectionName(c.name, c.memberCount) ?? collectionName(null, c.collectionNumber, botStrings());

/** A Collection as a group card shows it (SUC-77): its label, due date and paid count. No name, no amount. */
const groupCount = (c: HomeCollectionView): GroupCollectionCount => ({
  label: groupLabel(c),
  dueDate: c.dueDate,
  paidCount: c.paidCount,
  memberCount: c.memberCount,
});

async function status(
  deps: Deps,
  home: TripHomeView,
  audience: Audience,
  today: string,
  isRejected: (c: HomeCollectionView) => boolean,
): Promise<LineMessage> {
  const tripId = home.trip.tripId;
  const last = latestCollection(home);
  if (audience === "group") {
    // SUC-77: each open Collection by its paid count and how many Slips wait. Never who, never how much.
    return statusReply({
      audience: "group",
      trip: tripOf(home),
      collections: home.collections.filter(isOpen).map((c) => ({
        ...groupCount(c),
        waitingCount: c.members.filter((m) => m.status === "waiting").length,
        url: deps.links.collection(tripId, c.collectionId),
      })),
      lastCollection: last ? { label: groupLabel(last), paidCount: last.paidCount, memberCount: last.memberCount } : null,
      today,
      links: { trip: deps.links.trip(tripId) },
    });
  }
  const collections = home.collections.filter(isOpen).map(
    (c): StatusCollection => ({
      label: c.name,
      perPersonSatang: c.sharedAmountSatang,
      collectedSatang: c.collectedSatang,
      dueDate: c.dueDate,
      members: c.members.map((m) => ({
        name: m.displayName,
        state: stateOf(m.status, m.isViewer && isRejected(c)),
        // The asker's own row, so they alone see their own rejected Slip.
        ...(m.isViewer ? { isViewer: true } : {}),
      })),
      latestConfirmation: c.latestConfirmation && {
        by: c.latestConfirmation.byName,
        name: c.latestConfirmation.memberName,
        at: c.latestConfirmation.at,
      },
      url: deps.links.collection(tripId, c.collectionId),
    }),
  );
  const base = {
    trip: tripOf(home),
    moneyHolderName: home.moneyHolderName,
    collections,
    lastCollection: last ? { label: last.name, paidCount: last.paidCount, memberCount: last.memberCount } : null,
    today,
    links: { trip: deps.links.trip(tripId) },
  };
  if (!home.viewer.isMoneyHolder) return statusReply({ ...base, audience: "user" });

  const pending = await countPendingApprovals(deps.db, tripId);
  const names = new Map(home.collections.flatMap((c) => c.members.map((m) => [m.memberId, m.displayName] as const)));
  return statusReply({
    ...base,
    audience: "user",
    pendingApprovals: {
      count: pending.count,
      slipsFrom: pending.memberIds.flatMap((id) => names.get(id) ?? []),
      url: deps.links.approvals(tripId),
    },
  });
}

function balance(deps: Deps, home: TripHomeView, audience: Audience, isRejected: (c: HomeCollectionView) => boolean): LineMessage {
  const tripId = home.trip.tripId;
  // "me": the Trip home shows the Member's own standing until S16 (their Balance) exists.
  if (audience === "group") return balanceReply({ audience: "group", links: { me: deps.links.trip(tripId) } });

  const mine = home.collections.filter((c) => c.viewer.status !== "exempt");
  const owes = (c: HomeCollectionView) => c.viewer.status === "unpaid" || c.viewer.status === "partial";
  // Earliest due first (the home's order): the next one to pay. A Slip waiting doesn't need paying again.
  const next = mine.find(owes);
  // Their own latest Slip was rejected: the card's button goes to it (S10, where the reason is).
  const firstRejected = mine.find((c) => owes(c) && isRejected(c));
  return balanceReply({
    audience: "user",
    trip: tripOf(home),
    memberName: home.viewer.displayName,
    balance: home.balance,
    paidInSatang: mine.reduce((sum, c) => sum + c.viewer.paidSatang, 0),
    collections: mine.map((c) =>
      c.viewer.status === "paid"
        ? { label: c.name, dueDate: c.dueDate, state: "paid", satang: c.viewer.owedSatang }
        : {
            label: c.name,
            dueDate: c.dueDate,
            // A Slip sent and not yet confirmed: not asked to pay again.
            state: c.viewer.status === "waiting" ? "waiting" : isRejected(c) ? "rejected" : "unpaid",
            satang: c.viewer.remainingSatang,
          },
    ),
    links: {
      member: deps.links.trip(tripId),
      ...(next && { pay: deps.links.pay(tripId, next.collectionId) }),
      ...(firstRejected && { slip: deps.links.slip(tripId, firstRejected.collectionId) }),
    },
  });
}

function collectBlock(home: TripHomeView): PoolCollect {
  // The open Collection due first; once every one is paid, all of them added up.
  const open = home.collections.find(isOpen);
  if (open) {
    return {
      kind: "open",
      label: open.name,
      dueDate: open.dueDate,
      collectedSatang: open.collectedSatang,
      targetSatang: open.totalSatang,
      paidCount: open.paidCount,
      memberCount: open.memberCount,
    };
  }
  const last = latestCollection(home);
  if (!last) return { kind: "none" };
  return {
    kind: "all",
    collectedSatang: home.pool.collectedSatang,
    targetSatang: home.pool.targetSatang,
    paidCount: last.paidCount,
    memberCount: last.memberCount,
  };
}

/** The Pool card in a 1:1 chat: every figure, as the app shows them. */
function pool(deps: Deps, home: TripHomeView, entries: readonly PoolPaymentEntry[], today: string): LineMessage {
  const row = botStrings().poolLog.row;
  return poolCard({
    audience: "user",
    trip: tripOf(home),
    // Below zero is a Shortfall: walletSatang alone is floored at 0, so the card could never show one.
    poolSatang: home.pool.walletSatang - home.pool.shortfallSatang,
    collect: collectBlock(home),
    // SUC-25: top categories by amount; the card folds the rest.
    spending: home.spending.categories.map((c) => ({ label: c.name, satang: c.satang })),
    log: entries.map((e) => ({
      direction: "in" as const,
      title: format(row.payment, { name: e.member.displayName, number: e.collection.collectionNumber }),
      date: bangkokDay(e.at),
      satang: e.satang,
    })),
    today,
    links: { log: deps.links.poolLog(home.trip.tripId) },
  });
}

/**
 * The latest Pool log rows as a group reads them (SUC-77), newest first: Payments of one Collection on
 * one day fold into one row with how many Members paid; a Pool expense is the word alone; an Advance paid
 * back names nobody. No row carries a name, a typed title, a category or an amount.
 */
function groupLogRows(entries: readonly PoolLogEntry[]): PoolLogRowGroup[] {
  const rows: PoolLogRowGroup[] = [];
  const payers = new Map<string, Set<string>>();
  for (const e of entries) {
    const date = bangkokDay(e.at);
    if (e.kind === "poolExpense") rows.push({ kind: "expense", date });
    else if (e.kind === "advanceRepayment") rows.push({ kind: "payBack", date });
    // A take-back is the Money holder's own money coming back: not on the group's card (SUC-84).
    else if (e.kind === "takeBack") continue;
    else if (!e.isVoided) {
      const key = `${e.collection.collectionNumber} ${date}`;
      const seen = payers.get(key);
      if (seen) seen.add(e.member.memberId);
      else {
        payers.set(key, new Set([e.member.memberId]));
        rows.push({ kind: "payment", collectionNumber: e.collection.collectionNumber, payerCount: 1, date });
      }
    }
  }
  return rows
    .map((row) => (row.kind === "payment" ? { ...row, payerCount: payers.get(`${row.collectionNumber} ${row.date}`)!.size } : row))
    .slice(0, POOL_LOG_ROWS);
}

/** The Pool card in a group (SUC-77): counts and words only. */
function groupPool(deps: Deps, home: TripHomeView, entries: readonly PoolLogEntry[], today: string): LineMessage {
  const open = home.collections.filter(isOpen);
  const last = latestCollection(home);
  return poolCard({
    audience: "group",
    trip: tripOf(home),
    collect: open.length
      ? { kind: "open", collections: open.map(groupCount) }
      : last
        ? { kind: "all", paidCount: last.paidCount, memberCount: last.memberCount }
        : { kind: "none" },
    expenseCount: entries.filter((e) => e.kind === "poolExpense").length,
    isShort: home.pool.shortfallSatang > 0,
    log: groupLogRows(entries),
    today,
    links: { log: deps.links.poolLog(home.trip.tripId) },
  });
}

/**
 * In 1:1, the Trip a money keyword is about: among the person's open Trips, the one whose dates are
 * nearest today (a Trip under way is nearest). Null when they have no open Trip.
 */
export function nearestOpenTrip(trips: readonly TripView[], today: string = bangkokToday()): TripView | null {
  const days = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
  const distance = (t: TripView) =>
    today < t.startDate ? days(t.startDate) - days(today) : today > t.endDate ? days(today) - days(t.endDate) : 0;
  const open = trips.filter((t) => !t.closed && !t.archived);
  return open.reduce<TripView | null>((best, t) => (!best || distance(t) < distance(best) ? t : best), null);
}

/** The line before a 1:1 money reply when the person is in several open Trips: which Trip this is. */
export function forTripMessage(tripName: string, openTrips: number): LineMessage {
  return { type: "text", text: format(botStrings().bot.forTrip, { name: tripName, count: openTrips }) };
}
