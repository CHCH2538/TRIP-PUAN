import "server-only";
import type { PaymentStatus } from "@/domain/collections";
import { collectionName } from "@/domain/collection-name";
import { groupCollectionName, groupMayShowPerPersonAmount, groupPayerName } from "@/domain/group-disclosure";
import type { Satang } from "@/domain/money";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday } from "@/domain/trip-phase";
import { format } from "@/strings";
import type { Actor } from "../data/mutation";
import { countPendingApprovals } from "../data/payments";
import { getPoolLogFor, listPaymentRowsOfTrip, type PoolPaymentEntry } from "../data/pool-log";
import { myRejectionsFor } from "../data/slips";
import { getTripHomeFor, type HomeCollectionView, type TripHomeView } from "../data/trip-home";
import type { TripView } from "../data/trips";
import type { BotDeps } from "./webhook";
import type { LineMessage } from "./client";
import {
  balanceReply,
  poolCard,
  statusReply,
  type PoolCollect,
  type StatusCollection,
  type StatusMemberState,
} from "./cards/money";
import { tripThemeKey } from "./messages";
import { botStrings } from "./reply-language";

/**
 * The bot's money replies (SUC-18): "status", "balance" and "pool", built from the Trip home's read so
 * the bot and the app agree. Members only: getTripHomeFor is null for anyone else, and so is the reply.
 *
 * Group rule (SUC-16 security review): a group reply never shows a Balance or one Member's amount,
 * never the Money holder's approvals count, and never a rejected Slip. The group inputs of the card
 * builders have no fields for those, so a group reply can't carry them.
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
  if (input.command === "status") return status(deps, home, input.audience, today, isRejected);
  // Money in only, as before Pool expenses: the card's expense rows are SUC-25's.
  const log = await getPoolLogFor(ctx, input.tripId, { dir: "in", limit: POOL_LOG_ROWS });
  if (!log) return null;
  // Group rule (poolCard): the Pool amount shows only once 2 or more Members have a confirmed Payment.
  const payerCount = input.audience === "group" ? await countPayers(deps.db, input.tripId) : 0;
  return pool(deps, home, log.entries.filter((e): e is PoolPaymentEntry => e.kind === "collectionPayment" && !e.isVoided), input.audience, today, payerCount);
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

/**
 * What a group may see as collected for one Collection: only what the paid count and the shared
 * amount already tell everyone. With different amounts, a part payment or an overpayment, the real
 * sum could reveal one Member's own payment (security, #59).
 */
/** Different Members with a confirmed Payment in the Trip. */
async function countPayers(db: Deps["db"], tripId: string): Promise<number> {
  return new Set((await listPaymentRowsOfTrip(db, tripId, "confirmed")).map((p) => p.memberId)).size;
}

function groupCollected(c: { sharedAmountSatang: Satang | null; paidCount: number; memberCount: number }): Satang | null {
  // SUC-55 (H1): with one Member owing, the shared amount is that Member's own.
  return c.sharedAmountSatang === null || !groupMayShowPerPersonAmount(c.memberCount) ? null : c.paidCount * c.sharedAmountSatang;
}

/**
 * SUC-55 (H1): a group's status never lists who owes a Collection only one Member owes. Its amount would
 * be theirs, and so would their name as unpaid. SUC-63: it still shows as open, by its paid count only,
 * as the group Pool card shows it; leaving it out made the reply say no Collection was open.
 */
const groupMayList = (c: HomeCollectionView) => groupMayShowPerPersonAmount(c.memberCount);

/** SUC-64 (H1): a Collection's name on a group card or reply: the default name when only one Member owes it. */
export const groupLabel = (c: HomeCollectionView) =>
  groupCollectionName(c.name, c.memberCount) ?? collectionName(null, c.collectionNumber, botStrings());

async function status(
  deps: Deps,
  home: TripHomeView,
  audience: Audience,
  today: string,
  isRejected: (c: HomeCollectionView) => boolean,
): Promise<LineMessage> {
  const tripId = home.trip.tripId;
  const listed = audience === "group" ? home.collections.filter(groupMayList) : home.collections;
  const collections = listed.filter(isOpen).map(
    (c): StatusCollection => ({
      label: c.name,
      perPersonSatang: c.sharedAmountSatang,
      collectedSatang: audience === "group" ? groupCollected(c) : c.collectedSatang,
      dueDate: c.dueDate,
      members: c.members.map((m) => ({
        name: m.displayName,
        state: stateOf(m.status, audience === "user" && m.isViewer && isRejected(c)),
        // Only in 1:1: the asker's own row, so they alone see their own rejected Slip.
        ...(audience === "user" && m.isViewer ? { isViewer: true } : {}),
      })),
      latestConfirmation: c.latestConfirmation && {
        by: c.latestConfirmation.byName,
        name: c.latestConfirmation.memberName,
        at: c.latestConfirmation.at,
      },
      url: deps.links.collection(tripId, c.collectionId),
    }),
  );
  const last = latestCollection({ collections: listed });
  const base = {
    trip: tripOf(home),
    moneyHolderName: home.moneyHolderName,
    collections,
    lastCollection: last ? { label: last.name, paidCount: last.paidCount, memberCount: last.memberCount } : null,
    today,
    links: { trip: deps.links.trip(tripId) },
  };
  if (audience === "group") {
    const countOnly = home.collections
      .filter((c) => isOpen(c) && !groupMayList(c))
      .map((c) => ({
        label: groupLabel(c),
        dueDate: c.dueDate,
        paidCount: c.paidCount,
        memberCount: c.memberCount,
        url: deps.links.collection(tripId, c.collectionId),
      }));
    return statusReply({ ...base, audience: "group", countOnly });
  }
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

/**
 * What the Collections asked for, as a group may see it (SUC-55 H1): a Collection only one Member owes
 * is left out, since its total is that Member's own amount.
 */
const groupTargetOf = (home: TripHomeView): Satang =>
  home.collections.filter((c) => groupMayShowPerPersonAmount(c.memberCount)).reduce((sum, c) => sum + c.totalSatang, 0);

function collectBlock(home: TripHomeView, audience: Audience): PoolCollect {
  // The open Collection due first; once every one is paid, all of them added up.
  const open = home.collections.find(isOpen);
  if (open) {
    return {
      kind: "open",
      label: audience === "group" ? groupLabel(open) : open.name,
      dueDate: open.dueDate,
      collectedSatang: audience === "group" ? groupCollected(open) : open.collectedSatang,
      targetSatang: open.totalSatang,
      paidCount: open.paidCount,
      memberCount: open.memberCount,
    };
  }
  const last = latestCollection(home);
  if (!last) return { kind: "none" };
  // Everyone has paid, so the target is collected; a group isn't told about any overpayment on top.
  const target = audience === "group" ? groupTargetOf(home) : home.pool.targetSatang;
  return {
    kind: "all",
    collectedSatang: audience === "group" ? target : home.pool.collectedSatang,
    targetSatang: target,
    paidCount: last.paidCount,
    memberCount: last.memberCount,
  };
}

function pool(
  deps: Deps,
  home: TripHomeView,
  entries: readonly PoolPaymentEntry[],
  audience: Audience,
  today: string,
  payerCount: number,
): LineMessage {
  const row = botStrings().poolLog.row;
  // Below zero is a Shortfall: walletSatang alone is floored at 0, so the card could never show one.
  const inPool = home.pool.walletSatang - home.pool.shortfallSatang;
  const base = {
    trip: tripOf(home),
    // A group counts in only what the Collections it may see asked for (M6, SUC-55): an overpayment, a
    // payment with no Collection or a Collection only one Member owes would move the figure, and the
    // group could pin that amount on its payer.
    poolSatang: audience === "group" ? inPool - Math.max(0, home.pool.collectedSatang - groupTargetOf(home)) : inPool,
    collect: collectBlock(home, audience),
    // SUC-25: top categories by amount; the card folds the rest.
    spending: home.spending.categories.map((c) => ({ label: c.name, satang: c.satang })),
    today,
    links: { log: deps.links.poolLog(home.trip.tripId) },
  };
  if (audience === "user") {
    const log = entries.map((e) => ({
      direction: "in" as const,
      title: format(row.payment, { name: e.member.displayName, number: e.collection.collectionNumber }),
      date: bangkokDay(e.at),
      satang: e.satang,
    }));
    return poolCard({ ...base, audience: "user", log });
  }
  // SUC-55/SUC-67 (H1): a group row names the payer only when the rule passes it; a Payment on a
  // Collection one Member owes reads "สมาชิก 1 คนจ่าย เก็บเงินรอบที่ N". No row carries an amount.
  const owing = new Map(home.collections.map((c) => [c.collectionId, c.memberCount]));
  const log = entries.map((e) => ({
    kind: "payment" as const,
    payer: groupPayerName(e.member.displayName, owing.get(e.collection.collectionId) ?? 0),
    collectionNumber: e.collection.collectionNumber,
    date: bangkokDay(e.at),
  }));
  return poolCard({ ...base, audience: "group", payerCount, log });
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
