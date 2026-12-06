import "server-only";
import { Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { isCountedPayment, isVoidedPayment } from "@/domain/payments";
import { inDigestWindow } from "@/domain/pool-digest";
import { poolWalletFigures } from "@/domain/pool-wallet";
import { isPoolExpenseComplete } from "@/domain/receipts";
import { collectionName } from "@/domain/collection-name";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday, tripPhaseInfo, type TripPhaseInfo } from "@/domain/trip-phase";
import { getStrings } from "@/strings";
import { stripJoiners } from "@/strings/keep-together";
import { getRawRequestStrings } from "@/strings/use-strings";
import { listRepaymentRows, repaidSatangOf, type RepaymentRow } from "./advance-repayments";
import { changeViaHost, type ChangeAction as StoredAction } from "./change-history";
import { keptName, shownName } from "./member-name";
import { poolOwedOf } from "./advances";
import { actorMemberRow, isLeftMember, listCollectionRows, listMemberRows, poolWalletRoles } from "./collections";
import type { MutationContext } from "./mutation";
import {
  everyoneOf,
  expenseAt,
  inTripOrder,
  isAdvanceRow,
  isChargedToAll,
  listAllExpenseRows,
  listAllShareRowsOfTrip,
  listCategories,
  listExpenseRows,
  listShareRowsOfTrip,
  type ExpenseRow,
  type ShareRow,
} from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { getTripRecord, rowId } from "./trips";

/**
 * The Pool log (SUC-14 S12) and the Change history, for the Trip's Members only (null otherwise).
 * Stage 1's Pool log is the Trip's confirmed payments (payments.ts); a Trip is small (about 20
 * Members), so both reads load the Trip's rows and filter, search and page in memory. Members and
 * Collections are named as they are now. The shapes match the screens' props
 * (app/(app)/trips/[tripId]/pool-log/_components/types.ts); hrefs are the page's job.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

export type PaymentRow = Models.Row & {
  tripId: string;
  collectionId: string;
  memberId: string;
  amountSatang: number;
  status: "waiting" | "confirmed";
  via: "manual" | "slip";
  method: "transfer" | "cash" | null;
  recordedByMemberId: string | null;
  confirmedAt: string | null;
  /** The Bangkok day the money arrived, YYYY-MM-DD. */
  receivedDate?: string;
  /** via slip: the Slip behind it. */
  slipId?: string | null;
  /** SUC-56 M5: set once the Money holder voided it. It then counts nowhere. */
  voidedAt?: string | null;
};
type ChangeRow = Models.Row & {
  tripId: string;
  memberId: string;
  /** Missing on rows written before the column existed. */
  memberName?: string | null;
  action: StoredAction;
  targetId: string;
  fields: string | null;
  reason: string | null;
  /** SUC-29: "claude" on a row made through Claude before SUC-90; null or missing otherwise. */
  via?: string | null;
  /** SUC-90: the host of the AI app the change was made through; null or missing for the app or the bot. */
  viaHost?: string | null;
};

/** Enough for any Trip in v1. */
const ROW_LIMIT = 5000;
/** Entries shown when the page asks for no `limit`. */
const DEFAULT_LIMIT = 30;

// ---------------------------------------------------------------- shapes

/** `isLeft` (SUC-26): set only on a Left member, whose payments stay in the Pool log. */
export type PoolLogMemberRef = { memberId: string; displayName: string; isViewer: boolean; isLeft?: boolean };
export type PoolLogCollectionRef = { collectionId: string; collectionNumber: number; name: string };

export type PoolLogCategoryRef = { categoryId: string; name: string };

/** A Pool expense paid from the Pool wallet (SUC-20). Money out. */
export type PoolExpenseEntry = {
  kind: "poolExpense";
  entryId: string;
  /** When it was recorded, if that was on its spentOn day; else noon of that day (Bangkok). */
  at: string;
  satang: Satang;
  expenseId: string;
  title: string;
  category: PoolLogCategoryRef;
  shareCount: number;
  /** Advances are SUC-22. */
  isAdvance: false;
  isEdited: boolean;
  /** SUC-21: neither a Receipt nor a waiver. Still counted in every total for now. */
  isIncomplete: boolean;
};

/**
 * SUC-22: the Money holder paying an approved Advance back before the Settlement. Money out. (The
 * Advance itself is not in the Pool log: a Member's own money paid it, not the Pool wallet.)
 */
export type AdvanceRepaymentEntry = {
  kind: "advanceRepayment";
  entryId: string;
  /** When it was recorded, if that was on its paidOn day; else noon of that day (Bangkok). */
  at: string;
  satang: Satang;
  /** The Advance it pays back. */
  expenseId: string;
  /** The Advance's title now. */
  title: string;
  /** Who was paid back. */
  member: PoolLogMemberRef;
  /** The Money holder who recorded it. */
  recordedByName: string;
  /** Repayments can't be edited. */
  isEdited: false;
};

/**
 * SUC-84: the Money holder taking money back from the Pool wallet for their own-money costs (ADR 0009
 * section 4). Money out. One entry per take-back, however many costs it covers: its rows of
 * `advance_repayments` share a `takeBackId`, which is the entry's ID.
 */
export type PoolTakeBackEntry = {
  kind: "takeBack";
  /** The take-back's ID (also its Change history row's). */
  entryId: string;
  /** When it was recorded, if that was on its paidOn day; else noon of that day (Bangkok). */
  at: string;
  /** What it took in all, the sum of its rows. */
  satang: Satang;
  /** The Money holder who took it back. */
  member: PoolLogMemberRef;
  /** A take-back can't be edited. */
  isEdited: false;
};

/**
 * SUC-84: an own-money cost, a cost the Money holder paid with their own money. Not money in and not
 * money out of the Pool wallet, so it adds to no total; every Member sees it (ADR 0009 section 2).
 */
export type OwnMoneyCostEntry = {
  kind: "ownMoneyCost";
  entryId: string;
  /** When it was recorded, if that was on its spentOn day; else noon of that day (Bangkok). */
  at: string;
  satang: Satang;
  expenseId: string;
  title: string;
  category: PoolLogCategoryRef;
  shareCount: number;
  /** Who paid: the Money holder when it was recorded. */
  payer: PoolLogMemberRef;
  /** No Receipt photo. An own-money cost has no waiver, so the row says so plainly. */
  hasNoReceipt: boolean;
  isEdited: boolean;
};

/** Money moving in or out of the Pool wallet: what the Trip home, the bot and every total read. */
export type PoolLogEntry = PoolPaymentEntry | PoolExpenseEntry | AdvanceRepaymentEntry | PoolTakeBackEntry;

/** A row of the Pool log screen: money in or out, and (SUC-84) an own-money cost, which moves none. */
export type PoolLogRow = PoolLogEntry | OwnMoneyCostEntry;

export type PoolPaymentEntry = {
  kind: "collectionPayment";
  entryId: string;
  /** confirmedAt. */
  at: string;
  satang: Satang;
  member: PoolLogMemberRef;
  collection: PoolLogCollectionRef;
  via: "slip" | "manual";
  method?: "transfer" | "cash";
  /** Slip: the Money holder who confirmed it. Manual: who recorded it. */
  confirmedByName: string;
  isEdited: boolean;
  /** SUC-56 M5: voided by the Money holder. Shown struck through; no total counts it. */
  isVoided: boolean;
  /** Recorded by hand and still counted: the Money holder may void it (canVoidPaymentsFor says when). */
  isVoidable: boolean;
};

/**
 * SUC-84: what the Pool owes one Member for their own-money costs (ADR 0009 sections 2 and 4), for every
 * Member to read. The name is the Member's, never the role's: after the role changes the box keeps the old
 * holder's name, and `isHolder` is false for it.
 */
export type PoolOwed = {
  member: PoolLogMemberRef;
  /** Still owed, above 0: the plain sum of their costs less what was taken back. */
  satang: Satang;
  /** The costs still owed something. */
  costCount: number;
  /** Of those, how many have no Receipt photo. */
  noReceiptCount: number;
  /** The Member is the Money holder now. */
  isHolder: boolean;
};

export type PoolLogQuery = {
  q?: string;
  member?: string;
  collection?: string;
  date?: string;
  /** SUC-84: a digest window, by the Bangkok day it ends: 20:00 the day before to 20:00 on it. */
  window?: string;
  dir?: "in" | "out";
  category?: string;
  limit?: number;
};

export type PoolLogView = {
  /** The Trip's phase (Closed beats the dates): which tabs the Trip's bar shows. */
  phase: TripPhaseInfo["phase"];
  /** The whole Trip, never filtered. */
  totals: { inSatang: Satang; outSatang: Satang; poolSatang: Satang; shortfallSatang: Satang };
  /** SUC-84: what the Pool owes each Member for their own-money costs, never filtered. Empty: nothing owed. */
  owed: PoolOwed[];
  /** This page of matches, newest first. */
  entries: PoolLogRow[];
  /** The query as applied: a Member or Collection that isn't in the Trip is dropped. */
  filters: PoolLogQuery;
  filterOptions: {
    members: PoolLogMemberRef[];
    collections: PoolLogCollectionRef[];
    days: string[];
    /** Directions with at least one entry. */
    directions: Array<"in" | "out">;
    /** Categories with at least one Pool expense, in Trip order. */
    categories: PoolLogCategoryRef[];
  };
  /** Every match, when a search or filter is on. */
  match?: { count: number; inSatang: Satang; outSatang: Satang };
  hasMore: boolean;
};

// ---------------------------------------------------------------- rows

/**
 * Every payment of the Trip, or only the confirmed ones (money in). Never a voided one (SUC-56 M5), so
 * no Balance, total or bot card built from these counts it, unless `withVoided` asks for them: only
 * the Pool log and Change history, which show a voided payment as voided.
 */
export async function listPaymentRowsOfTrip(
  db: Db,
  tripId: string,
  only?: "confirmed",
  { withVoided = false }: { withVoided?: boolean } = {},
): Promise<PaymentRow[]> {
  const { rows } = await db.listRows<PaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.payments,
    queries: [Query.equal("tripId", tripId), ...(only ? [Query.equal("status", only)] : []), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return withVoided ? rows : rows.filter((p) => !isVoidedPayment(p));
}

/**
 * The Trip's change history rows, newest first. Without `accountRef` (SUC-54): it only lets deleting an
 * account find its rows, and never reaches a page, Claude or an export.
 */
async function listChangeRows(db: Db, tripId: string): Promise<ChangeRow[]> {
  const { rows } = await db.listRows<ChangeRow & { accountRef?: string | null }>({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [Query.equal("tripId", tripId), Query.orderDesc("$createdAt"), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows
    .map((stored) => {
      const row = { ...stored };
      delete row.accountRef;
      return row as ChangeRow;
    })
    .toSorted((a, b) => b.$createdAt.localeCompare(a.$createdAt) || Number(b.$sequence) - Number(a.$sequence));
}

/** The records with an edit in the change history (Stage 2 adds payment edits; none in Stage 1). */
export async function editedRecordIds(db: Db, tripId: string): Promise<ReadonlySet<string>> {
  const rows = await listChangeRows(db, tripId);
  return new Set(rows.filter((r) => r.action.endsWith("_updated") || r.action === "own_money_cost_edited").map((r) => r.targetId));
}

/** "เก็บเงินรอบที่ 1" / "Collection 1", in the reader's language, unless the Collection has its own name (SUC-30). */
export function collectionRef(row: { $id: string; number: number; name: string | null }): PoolLogCollectionRef {
  return {
    collectionId: row.$id,
    collectionNumber: row.number,
    name: collectionName(row.name, row.number, getRawRequestStrings()),
  };
}

export type Refs = { members: Map<string, PoolLogMemberRef>; collections: Map<string, PoolLogCollectionRef> };

/** Members and Collections by ID, keeping the order they come in. */
export function refsOf(
  members: ReadonlyArray<{ $id: string; name: string; leftAt?: string | null }>,
  collections: ReadonlyArray<{ $id: string; number: number; name: string | null }>,
  viewerMemberId: string,
): Refs {
  return {
    members: new Map(
      members.map((m) => [m.$id, { memberId: m.$id, displayName: m.name, isViewer: m.$id === viewerMemberId, ...(isLeftMember(m) && { isLeft: true }) }]),
    ),
    collections: new Map(collections.map((c) => [c.$id, collectionRef(c)])),
  };
}

/** Every Member and Collection of the Trip, in Trip order and Collection order. */
async function loadRefs(db: Db, tripId: string, viewerMemberId: string): Promise<Refs> {
  const [members, collections] = await Promise.all([listMemberRows(db, tripId), listCollectionRows(db, tripId)]);
  return refsOf(members, collections, viewerMemberId);
}

/** Confirmed payments as Pool log entries, newest first. */
export function toPoolLogEntries(payments: readonly PaymentRow[], refs: Refs, edited: ReadonlySet<string>): PoolPaymentEntry[] {
  return payments
    .filter((p) => p.status === "confirmed")
    .flatMap((p): PoolPaymentEntry[] => {
      const member = refs.members.get(p.memberId);
      const collection = refs.collections.get(p.collectionId);
      // A paid Member can't be removed and a paid Collection can't be deleted, so both are always there.
      if (!member || !collection) return [];
      return [
        {
          kind: "collectionPayment",
          entryId: p.$id,
          at: p.confirmedAt ?? p.$createdAt,
          satang: p.amountSatang,
          member,
          collection,
          via: p.via,
          ...(p.via === "manual" && p.method ? { method: p.method } : {}),
          confirmedByName: (p.recordedByMemberId && refs.members.get(p.recordedByMemberId)?.displayName) || "",
          isEdited: edited.has(p.$id),
          isVoided: isVoidedPayment(p),
          isVoidable: p.via === "manual" && isCountedPayment(p),
        },
      ];
    })
    .sort(newestFirst);
}

/** Pool expenses as Pool log entries (money out), newest first. */
export function toPoolExpenseEntries(
  expenses: readonly ExpenseRow[],
  shares: readonly ShareRow[],
  categories: readonly PoolLogCategoryRef[],
  edited: ReadonlySet<string>,
): PoolExpenseEntry[] {
  return expenses
    .map(
      (e): PoolExpenseEntry => ({
        kind: "poolExpense",
        entryId: e.$id,
        at: expenseAt(e),
        satang: e.amountSatang,
        expenseId: e.$id,
        title: e.title,
        category: categories.find((c) => c.categoryId === e.categoryId) ?? { categoryId: e.categoryId, name: getRawRequestStrings().expenses.categories.other },
        shareCount: shares.filter((s) => s.expenseId === e.$id).length,
        isAdvance: false,
        isEdited: edited.has(e.$id),
        isIncomplete: !isPoolExpenseComplete(e),
      }),
    )
    .sort(newestFirst);
}

/** SUC-84: the own-money costs as Pool log rows, newest first. They add to no total. */
export function toOwnMoneyCostEntries(
  costs: readonly ExpenseRow[],
  shares: readonly ShareRow[],
  categories: readonly PoolLogCategoryRef[],
  refs: Refs,
  edited: ReadonlySet<string>,
): OwnMoneyCostEntry[] {
  const { formerMember } = getStrings().account;
  return costs
    .map(
      (e): OwnMoneyCostEntry => ({
        kind: "ownMoneyCost",
        entryId: e.$id,
        at: expenseAt(e),
        satang: e.amountSatang,
        expenseId: e.$id,
        title: e.title,
        category: categories.find((c) => c.categoryId === e.categoryId) ?? { categoryId: e.categoryId, name: getRawRequestStrings().expenses.categories.other },
        shareCount: shares.filter((s) => s.expenseId === e.$id).length,
        payer: refs.members.get(e.paidByMemberId ?? "") ?? { memberId: e.paidByMemberId ?? "", displayName: formerMember, isViewer: false },
        hasNoReceipt: !e.receiptFileId,
        isEdited: edited.has(e.$id),
      }),
    )
    .sort(newestFirst);
}

/** SUC-22: early Advance repayments as Pool log entries (money out), newest first. */
export function toAdvanceRepaymentEntries(
  repayments: readonly RepaymentRow[],
  advances: readonly Pick<ExpenseRow, "$id" | "title">[],
  refs: Refs,
): AdvanceRepaymentEntry[] {
  const { formerMember } = getStrings().account;
  return repayments
    .filter((r) => !r.takeBackId)
    .map(
      (r): AdvanceRepaymentEntry => ({
        kind: "advanceRepayment",
        entryId: r.$id,
        at: expenseAt({ $createdAt: r.$createdAt, spentOn: r.paidOn }),
        satang: r.amountSatang,
        expenseId: r.expenseId,
        // A repaid Advance can't be deleted, so its title is always there.
        title: advances.find((a) => a.$id === r.expenseId)?.title ?? "",
        member: refs.members.get(r.memberId) ?? { memberId: r.memberId, displayName: formerMember, isViewer: false },
        recordedByName: refs.members.get(r.recordedByMemberId)?.displayName ?? formerMember,
        isEdited: false,
      }),
    )
    .sort(newestFirst);
}

/**
 * SUC-84: take-backs as Pool log entries (money out), newest first: one per `takeBackId`, whatever its
 * costs are now (a cost deleted since still leaves its row, and the entry shows what was taken).
 */
export function toTakeBackEntries(repayments: readonly RepaymentRow[], refs: Refs): PoolTakeBackEntry[] {
  const { formerMember } = getStrings().account;
  const byTakeBack = new Map<string, RepaymentRow[]>();
  for (const r of repayments) if (r.takeBackId) byTakeBack.set(r.takeBackId, [...(byTakeBack.get(r.takeBackId) ?? []), r]);
  return [...byTakeBack]
    .map(([takeBackId, rows]): PoolTakeBackEntry => {
      const first = rows.toSorted((a, b) => a.$createdAt.localeCompare(b.$createdAt) || a.$id.localeCompare(b.$id))[0]!;
      return {
        kind: "takeBack",
        entryId: takeBackId,
        at: expenseAt({ $createdAt: first.$createdAt, spentOn: first.paidOn }),
        satang: repaidSatangOf(rows),
        member: refs.members.get(first.memberId) ?? { memberId: first.memberId, displayName: formerMember, isViewer: false },
        isEdited: false,
      };
    })
    .sort(newestFirst);
}

/** Newest first; the same moment falls back to the ID, so the order never changes between reads. */
export const newestFirst = (a: { at: string; entryId: string }, b: { at: string; entryId: string }) =>
  b.at.localeCompare(a.at) || b.entryId.localeCompare(a.entryId);

/** A voided payment (SUC-56 M5) stays in the list but adds to no total. */
const sum = (entries: readonly PoolLogRow[]) => entries.reduce((total, e) => total + (e.kind === "collectionPayment" && e.isVoided ? 0 : e.satang), 0);
/** An own-money cost is neither: it moves no money in the Pool wallet (SUC-84). */
const direction = (entry: PoolLogRow): "in" | "out" | null => (entry.kind === "ownMoneyCost" ? null : entry.kind === "collectionPayment" ? "in" : "out");
const folded = (text: string) => text.normalize("NFC").toLowerCase();

// ---------------------------------------------------------------- reads

/**
 * S12: the Trip's Pool log. Totals cover the whole Trip. A search matches the paying Member's name or
 * the Collection's name (its default name too), or a Pool expense's title or category, case-insensitively;
 * notes are not searched. The Member filter keeps their payments and the Pool expenses they share in.
 */
export async function getPoolLogFor(ctx: Ctx, tripId: string, query: PoolLogQuery = {}): Promise<PoolLogView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [trip, refs, payments, edited, allExpenses, shares, allShares, categories, repayments, { holderId }] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    loadRefs(ctx.db, tripId, me.$id),
    listPaymentRowsOfTrip(ctx.db, tripId, "confirmed", { withVoided: true }),
    editedRecordIds(ctx.db, tripId),
    listAllExpenseRows(ctx.db, tripId),
    listShareRowsOfTrip(ctx.db, tripId),
    listAllShareRowsOfTrip(ctx.db, tripId),
    listCategories(ctx.db, tripId),
    listRepaymentRows(ctx.db, tripId),
    poolWalletRoles(ctx.db, tripId),
  ]);
  if (!trip) return null;
  // SUC-22: Advances are not money out; only their early repayments are.
  const expenses = allExpenses.filter((e) => !isAdvanceRow(e));
  const categoryRefs = categories.map(({ categoryId, name }) => ({ categoryId, name }));
  const ownCosts = allExpenses.filter((e) => e.ownMoney);
  const all: PoolLogRow[] = [
    ...toPoolLogEntries(payments, refs, edited),
    ...toPoolExpenseEntries(expenses, shares, categoryRefs, edited),
    ...toAdvanceRepaymentEntries(repayments, allExpenses, refs),
    ...toTakeBackEntries(repayments, refs),
    ...toOwnMoneyCostEntries(ownCosts, allShares, categoryRefs, refs, edited),
  ].sort(newestFirst);

  const filters: PoolLogQuery = { ...query };
  if (filters.member && !refs.members.has(filters.member)) delete filters.member;
  if (filters.collection && !refs.collections.has(filters.collection)) delete filters.collection;
  if (filters.category && !categoryRefs.some((c) => c.categoryId === filters.category)) delete filters.category;
  // SUC-99: a term copied from a screen carries U+2060; the stored text has none.
  const q = filters.q ? folded(stripJoiners(filters.q)) : "";
  const sharesIn = (expenseId: string, memberId: string) => allShares.some((s) => s.expenseId === expenseId && s.memberId === memberId);
  const matches = all.filter((e) => {
    if (filters.dir && direction(e) !== filters.dir) return false;
    if (filters.date && bangkokDay(e.at) !== filters.date) return false;
    if (filters.window && !inDigestWindow(e.at, filters.window)) return false;
    if (e.kind === "collectionPayment") {
      return (
        !filters.category &&
        (!filters.member || e.member.memberId === filters.member) &&
        (!filters.collection || e.collection.collectionId === filters.collection) &&
        (!q || folded(e.member.displayName).includes(q) || folded(e.collection.name).includes(q))
      );
    }
    if (e.kind === "takeBack") {
      // Not spending, so no category; the Member filter keeps the holder who took it.
      return (
        !filters.category &&
        !filters.collection &&
        (!filters.member || e.member.memberId === filters.member) &&
        (!q || folded(e.member.displayName).includes(q))
      );
    }
    if (e.kind === "advanceRepayment") {
      // Not spending, so no category; the Member filter keeps the Member paid back.
      return (
        !filters.category &&
        !filters.collection &&
        (!filters.member || e.member.memberId === filters.member) &&
        (!q || folded(e.member.displayName).includes(q) || folded(e.title).includes(q))
      );
    }
    if (e.kind === "ownMoneyCost") {
      // The Member filter keeps the payer and every Member who shares it.
      return (
        !filters.collection &&
        (!filters.category || e.category.categoryId === filters.category) &&
        (!filters.member || e.payer.memberId === filters.member || sharesIn(e.expenseId, filters.member)) &&
        (!q || folded(e.title).includes(q) || folded(e.category.name).includes(q) || folded(e.payer.displayName).includes(q))
      );
    }
    return (
      !filters.collection &&
      (!filters.category || e.category.categoryId === filters.category) &&
      (!filters.member || sharesIn(e.expenseId, filters.member)) &&
      (!q || folded(e.title).includes(q) || folded(e.category.name).includes(q))
    );
  });
  const isFiltered = Boolean(q || filters.member || filters.collection || filters.date || filters.window || filters.dir || filters.category);
  const limit = filters.limit ?? DEFAULT_LIMIT;

  const inSatang = payments.filter(isCountedPayment).reduce((total, p) => total + p.amountSatang, 0);
  const outSatang = expenses.reduce((total, e) => total + e.amountSatang, 0) + repaidSatangOf(repayments);
  const { walletSatang, shortfallSatang } = poolWalletFigures({ inSatang, outSatang });
  const inOf = (entries: readonly PoolLogRow[]) => sum(entries.filter((e) => direction(e) === "in"));
  const outOf = (entries: readonly PoolLogRow[]) => sum(entries.filter((e) => direction(e) === "out"));
  const used = new Set(expenses.map((e) => e.categoryId));
  return {
    phase: tripPhaseInfo(trip, bangkokToday()).phase,
    totals: { inSatang, outSatang, poolSatang: walletSatang, shortfallSatang },
    owed: poolOwedOf(allExpenses, repayments).map((o) => ({
      member: refs.members.get(o.memberId) ?? { memberId: o.memberId, displayName: getStrings().account.formerMember, isViewer: false },
      satang: o.satang,
      costCount: o.costCount,
      noReceiptCount: o.noReceiptCount,
      isHolder: o.memberId === holderId,
    })),
    entries: matches.slice(0, limit),
    filters,
    filterOptions: {
      members: [...refs.members.values()],
      collections: [...refs.collections.values()].reverse(),
      days: [...new Set(all.map((e) => bangkokDay(e.at)))],
      directions: (["in", "out"] as const).filter((dir) => all.some((e) => direction(e) === dir)),
      categories: categoryRefs.filter((c) => used.has(c.categoryId)),
    },
    ...(isFiltered && { match: { count: matches.length, inSatang: inOf(matches), outSatang: outOf(matches) } }),
    hasMore: matches.length > limit,
  };
}

// ---------------------------------------------------------------- change history

export type ChangeSubject =
  | { kind: "collectionPayment"; recordId: string; member: PoolLogMemberRef; collection: PoolLogCollectionRef; via: "slip" | "manual" }
  | { kind: "collection"; recordId: string; collection: PoolLogCollectionRef }
  /** By its title now; a deleted one by its title when deleted. */
  | { kind: "poolExpense"; recordId: string; title: string }
  /** SUC-61: a Member added or removed; a removed one by the name the remove row kept. */
  | { kind: "member"; recordId: string; member: PoolLogMemberRef }
  /** SUC-61: someone joined by the Invite link (create); they are also the row's actor. */
  | { kind: "memberJoined"; recordId: string; member: PoolLogMemberRef }
  /** SUC-86: a Money holder request cancelled by the lock (create). No actor: the app did it. */
  | { kind: "holderRequest"; recordId: string; member: PoolLogMemberRef }
  /** SUC-61: the Invite link made (create) or turned off (edit). recordId: the Trip. */
  | { kind: "inviteLink"; recordId: string }
  /** SUC-61: a Slip rejected (edit), by its sender. recordId: the sender; no Slip ID, no reason. */
  | { kind: "slip"; recordId: string; member: PoolLogMemberRef }
  /** SUC-61: a Settlement transfer the payer marked sent (create), by its receiver. */
  | { kind: "settlementTransfer"; recordId: string; member: PoolLogMemberRef }
  /**
   * SUC-82: a Settlement transfer to a Name-only Member (`member`), marked received on their behalf by the
   * row's actor (create). `sole`: its payer closed it, as nobody else could confirm. The title names the
   * payer and the amount, so the row has no fields.
   */
  | { kind: "settlementReceivedOnBehalf"; recordId: string; member: PoolLogMemberRef; payer: PoolLogMemberRef; satang: Satang; sole: boolean }
  /**
   * SUC-85: one move of a Side payment, by its sender and receiver, the amount and the number of bills (never a
   * Side expense title or an account). `onBehalf`: a confirm for a Name-only receiver; `sole`: by the sender, as
   * nobody else could. The title says it all, so the row has no fields. recordId: the Side payment.
   */
  | {
      kind: "sidePayment";
      recordId: string;
      event: "created" | "sent" | "sentUndone" | "notReceived" | "confirmed" | "cancelled";
      sender: PoolLogMemberRef;
      receiver: PoolLogMemberRef;
      satang: Satang;
      count: number;
      onBehalf: boolean;
      sole: boolean;
    }
  /** SUC-85: the Settlement started and `count` unconfirmed Side payments were cancelled. recordId: the Trip. */
  | { kind: "sidePaymentsCancelled"; recordId: string; count: number }
  /** SUC-79: the Trip's name, destination or dates changed (edit). recordId: the Trip. The title says it all. */
  | { kind: "tripDetails"; recordId: string; change: TripDetailsChange }
  /**
   * SUC-89: an Itinerary item deleted (delete) or edited (edit) through an AI app, by the title it had
   * before. A delete's fields keep the rest; an edit's keep each field it replaced, before and after.
   */
  | { kind: "itineraryItem"; recordId: string; title: string }
  /**
   * SUC-84: an own-money cost added, edited or deleted, by its title and amount at that row. `was`: the
   * amount before, only on an edit that changed it. `payer`: set only when someone other than the payer
   * acted (after the role changed), so the line reads as the payer's cost and not the actor's.
   */
  | { kind: "ownMoneyCost"; recordId: string; title: string; satang: Satang; was?: Satang; payer?: PoolLogMemberRef }
  /** SUC-84: money taken back from the Pool wallet (create), by the amount at that row. recordId: the take-back's ID. */
  | { kind: "takeBack"; recordId: string; satang: Satang };

type TripDates = { startDate: string; endDate: string };

/** One changed detail of the Trip, from what to what. */
export type TripDetailsChange =
  | { detail: "name" | "destination"; before: string; after: string }
  | { detail: "dates"; before: TripDates; after: TripDates };

export type ChangeField =
  | { field: "amount"; before?: Satang; after?: Satang }
  | { field: "memberAmount"; member: PoolLogMemberRef; before?: Satang; after?: Satang }
  | { field: "receivedDate" | "dueDate" | "spentOn" | "itemDate"; before?: string; after?: string }
  | { field: "method"; before?: "transfer" | "cash"; after?: "transfer" | "cash" }
  /** itemTime ("HH:MM") and mapUrl: an Itinerary item's, deleted or edited through an AI app (SUC-89). The link is shown as text. */
  | { field: "name" | "note" | "title" | "itemTime" | "mapUrl"; before?: string; after?: string }
  /** A Pool expense's category, by name now. */
  | { field: "category"; before?: string; after?: string }
  /** Display names in Trip order, or "all" while the list is exactly the Members now. */
  | { field: "chargedTo"; before?: string[] | "all"; after?: string[] | "all" };

export type ChangeEntry = {
  changeId: string;
  at: string;
  actor: PoolLogMemberRef;
  /** void (SUC-56 M5): a payment the Money holder voided; its row stays, struck through. */
  action: "create" | "edit" | "delete" | "void";
  subject: ChangeSubject;
  fields: ChangeField[];
  reason?: string;
  /** SUC-90: the host of the AI app the change was made through ("ผ่าน claude.ai"). Absent: the app or the bot. */
  via?: string;
};

export type ChangeHistoryView = {
  /** Newest first. */
  changes: ChangeEntry[];
  /** The one record asked for with `record`, when it has changes in this Trip. */
  record?: ChangeSubject;
  hasMore: boolean;
};

/** The actions the Pool log shows; others (Trip archive, SUC-46; the receiving account, SUC-48) are not Pool records. */
const ACTIONS: Partial<Record<StoredAction, ChangeEntry["action"]>> = {
  collection_created: "create",
  collection_updated: "edit",
  collection_deleted: "delete",
  payment_recorded: "create",
  payment_confirmed: "create",
  pool_expense_created: "create",
  pool_expense_updated: "edit",
  pool_expense_deleted: "delete",
  payment_voided: "void",
  // SUC-61: not money records, but shown so nothing about the Trip's people, link or Slips goes untraced.
  member_added: "create",
  member_removed: "delete",
  invite_link_created: "create",
  invite_link_turned_off: "edit",
  slip_rejected: "edit",
  settlement_transfer_sent: "create",
  // SUC-82: "sent" taken back reads as its own line (edit, no fields); a confirm on behalf as a create.
  settlement_transfer_sent_undone: "edit",
  settlement_transfer_received_on_behalf: "create",
  member_joined: "create",
  holder_request_cancelled: "create",
  // SUC-85: a Side payment's moves read as their own lines; none is a delete (no strike-through, no pill).
  side_payment_created: "create",
  side_payment_sent: "create",
  side_payment_sent_undone: "edit",
  side_payment_not_received: "edit",
  side_payment_confirmed: "create",
  side_payment_confirmed_on_behalf: "create",
  side_payment_cancelled: "edit",
  side_payments_cancelled: "edit",
  // SUC-79: the Trip's own details, so every Member sees who changed them.
  trip_renamed: "edit",
  trip_destination_changed: "edit",
  trip_dates_changed: "edit",
  // SUC-89: an Itinerary item deleted through an AI app, with what it held, so a person can add it back;
  // and one edited through an AI app, with each field the edit replaced.
  itinerary_item_deleted: "delete",
  itinerary_item_edited: "edit",
  // SUC-84: the Money holder's own-money costs, for every Member to read (ADR 0009 section 3).
  own_money_cost_added: "create",
  own_money_cost_edited: "edit",
  own_money_cost_deleted: "delete",
  // SUC-84: the Money holder took money back from the Pool wallet (create). The title says it all.
  pool_take_back: "create",
};

/** SUC-85: which move of a Side payment each stored action is. */
const SIDE_PAYMENT_EVENTS: Partial<Record<StoredAction, Extract<ChangeSubject, { kind: "sidePayment" }>["event"]>> = {
  side_payment_created: "created",
  side_payment_sent: "sent",
  side_payment_sent_undone: "sentUndone",
  side_payment_not_received: "notReceived",
  side_payment_confirmed: "confirmed",
  side_payment_confirmed_on_behalf: "confirmed",
  side_payment_cancelled: "cancelled",
};

const value = z.union([z.string(), z.number(), z.array(z.string()), z.null()]).optional();
const storedFields = z.array(z.object({ field: z.string(), before: value, after: value, memberId: z.string().optional() }));
type StoredField = z.output<typeof storedFields>[number];

/** The `fields` column (change-history.ts writes it). Anything unreadable shows no fields. */
function parseFields(json: string | null): StoredField[] {
  if (!json) return [];
  try {
    const parsed = storedFields.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** One side of a stored field, with null (an empty value) left out like an absent one. */
function sides<T>(f: StoredField, keep: (v: unknown) => v is T): { before?: T; after?: T } {
  return { ...(keep(f.before) && { before: f.before }), ...(keep(f.after) && { after: f.after }) };
}
const isNumber = (v: unknown): v is number => typeof v === "number";
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isMethod = (v: unknown): v is "transfer" | "cash" => v === "transfer" || v === "cash";

const isIdList = (v: unknown): v is string[] => Array.isArray(v);

/** What a Pool expense's fields need: the Members now (Trip order) and category names. */
type ExpenseNames = { memberIds: readonly string[]; categoryName: ReadonlyMap<string, string> };

/** The stored per-field JSON as the screen shows it. A Collection's `number` is named by the subject. */
function toChangeFields(json: string | null, subject: ChangeSubject, refs: Refs, names: ExpenseNames): ChangeField[] {
  // The subject carries the before and after: the title reads them out, so no field lines.
  if (subject.kind === "tripDetails" || subject.kind === "takeBack") return [];
  const formerMember = getStrings().account.formerMember;
  // "all" while the stored list is exactly the Members now (the S13 rule); otherwise names.
  const charged = (ids: string[]): string[] | "all" =>
    isChargedToAll(ids.map((memberId) => ({ memberId })), names.memberIds.map(($id) => ({ $id })))
      ? "all"
      : ids.map((id) => refs.members.get(id)?.displayName ?? formerMember);
  const category = (id: unknown): string | undefined => (typeof id === "string" ? names.categoryName.get(id) : undefined);
  return parseFields(json).flatMap((f): ChangeField[] => {
    switch (f.field) {
      case "title":
      case "spentOn":
        return [{ field: f.field, ...sides(f, isText) }];
      case "categoryId": {
        const [before, after] = [category(f.before), category(f.after)];
        return [{ field: "category", ...(before && { before }), ...(after && { after }) }];
      }
      case "chargedTo":
        return [
          {
            field: "chargedTo",
            ...(isIdList(f.before) && { before: charged(f.before) }),
            ...(isIdList(f.after) && { after: charged(f.after) }),
          },
        ];
      case "amountSatang": {
        if (subject.kind === "collection" && f.memberId) {
          const member = refs.members.get(f.memberId);
          return member ? [{ field: "memberAmount", member, ...sides(f, isNumber) }] : [];
        }
        return [{ field: "amount", ...sides(f, isNumber) }];
      }
      case "dueDate":
      case "receivedDate":
      case "name":
      case "note":
        return [{ field: f.field, ...sides(f, isText) }];
      case "method":
        return [{ field: "method", ...sides(f, isMethod) }];
      // SUC-89: an Itinerary item's day, time and map link (its title and note are read above; `itemTitle`
      // names an edit row and is no line of its own).
      case "date":
        return [{ field: "itemDate", ...sides(f, isText) }];
      case "time":
        return [{ field: "itemTime", ...sides(f, isText) }];
      case "mapUrl":
        return [{ field: "mapUrl", ...sides(f, isText) }];
      default:
        // "number" (the subject names it) and "truncated" (too many own amounts to store).
        return [];
    }
  });
}

/** What a SUC-79 row changed, from its stored fields. Null when they can't be read: the row is left out. */
function tripDetailsChangeOf(action: StoredAction, json: string | null): TripDetailsChange | null {
  const fields = parseFields(json);
  const sidesOf = (field: string) => {
    const { before, after } = fields.find((f) => f.field === field) ?? {};
    return isText(before) && isText(after) ? { before, after } : null;
  };
  if (action === "trip_dates_changed") {
    const [start, end] = [sidesOf("startDate"), sidesOf("endDate")];
    if (!start || !end) return null;
    return { detail: "dates", before: { startDate: start.before, endDate: end.before }, after: { startDate: start.after, endDate: end.after } };
  }
  const detail = action === "trip_renamed" ? "name" : "destination";
  const changed = sidesOf(detail);
  return changed && { detail, ...changed };
}

/**
 * PM (SUC-61, option b): a rejected Slip is shown only to its sender (targetId), whoever rejected it
 * (memberId) and the Money holder now. Everyone else's history leaves it out, with no gap.
 */
function isShownTo(row: ChangeRow, viewerId: string, holderId: string | null): boolean {
  return row.action !== "slip_rejected" || viewerId === row.targetId || viewerId === row.memberId || viewerId === holderId;
}

/** SUC-84: a row about an own-money cost. */
const isOwnMoneyChange = (row: ChangeRow) => row.action.startsWith("own_money_cost_");

/**
 * What each own-money cost row says the cost was, from the rows alone: the cost may be gone (a delete)
 * or edited again since. Oldest row first, a running title and amount: an add sets both, an edit sets
 * what it changed, a delete keeps what it removed. `was` is the amount before an edit that changed it.
 */
function ownMoneyStates(rows: readonly ChangeRow[]): Map<string, { title: string; satang: Satang; was?: Satang }> {
  const running = new Map<string, { title?: string; satang?: number }>();
  const states = new Map<string, { title: string; satang: Satang; was?: Satang }>();
  for (const row of rows.filter(isOwnMoneyChange).toReversed()) {
    const fields = parseFields(row.fields);
    const of = (name: string) => fields.find((f) => f.field === name);
    const now = running.get(row.targetId) ?? {};
    const [title, amount] = [of("title"), of("amountSatang")];
    const deleted = row.action === "own_money_cost_deleted";
    const [titleSeen, amountSeen] = [(deleted ? title?.before : title?.after) ?? title?.before, (deleted ? amount?.before : amount?.after) ?? amount?.before];
    const next = {
      title: isText(titleSeen) ? titleSeen : now.title,
      satang: isNumber(amountSeen) ? amountSeen : now.satang,
    };
    running.set(row.targetId, next);
    if (next.title !== undefined && next.satang !== undefined) {
      const was = row.action === "own_money_cost_edited" && isNumber(amount?.before) ? amount.before : undefined;
      states.set(row.$id, { title: next.title, satang: next.satang, ...(was !== undefined && { was }) });
    }
  }
  return states;
}

/** SUC-89: a row about an Itinerary item, which holds what the item held. */
const isItineraryChange = (row: ChangeRow) => row.action.startsWith("itinerary_item_");

/**
 * The Trip's Change history: every create, edit and delete of a Collection, payment or Pool expense,
 * newest first, with who did it and each field before and after. `record` narrows it to one record.
 *
 * `withoutItinerary` (SUC-89) leaves every Itinerary row out, with no gap. The AI connection's
 * get_change_history asks for it: that tool is under read access, and an AI app reads the Itinerary
 * only under the Itinerary box (get_itinerary). The app's own screen never sets it.
 */
export async function getChangeHistoryFor(
  ctx: Ctx,
  tripId: string,
  query: { record?: string; limit?: number; withoutItinerary?: boolean } = {},
): Promise<ChangeHistoryView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [refs, payments, everyRow, memberRows, expenses, categories, { holderId }] = await Promise.all([
    loadRefs(ctx.db, tripId, me.$id),
    listPaymentRowsOfTrip(ctx.db, tripId, undefined, { withVoided: true }),
    listChangeRows(ctx.db, tripId),
    listMemberRows(ctx.db, tripId),
    listExpenseRows(ctx.db, tripId),
    listCategories(ctx.db, tripId),
    poolWalletRoles(ctx.db, tripId),
  ]);
  // Before anything is named, counted or paged: a row the viewer may not see leaves no trace.
  const rows = everyRow.filter((row) => isShownTo(row, me.$id, holderId) && !(query.withoutItinerary && isItineraryChange(row)));
  const paymentById = new Map(payments.map((p) => [p.$id, p]));
  const names: ExpenseNames = {
    // "everyone" is the Members who haven't left (SUC-26).
    memberIds: everyoneOf(inTripOrder(memberRows)).map((m) => m.$id),
    categoryName: new Map(categories.map((c) => [c.categoryId, c.name])),
  };

  // A Pool expense by its title now; a deleted one by the title its delete record keeps.
  const expenseTitles = new Map(expenses.map((e) => [e.$id, e.title]));
  for (const row of rows.filter((r) => r.action === "pool_expense_deleted" && !expenseTitles.has(r.targetId))) {
    const title = parseFields(row.fields).find((f) => f.field === "title")?.before;
    if (isText(title)) expenseTitles.set(row.targetId, title);
  }

  // A deleted Collection is named from its delete record, which keeps its number and name.
  const collections = new Map(refs.collections);
  for (const row of rows.filter((r) => r.action === "collection_deleted" && !collections.has(r.targetId))) {
    const fields = parseFields(row.fields);
    const before = (field: string) => fields.find((f) => f.field === field)?.before;
    const number = before("number");
    const name = before("name");
    if (typeof number === "number") collections.set(row.targetId, collectionRef({ $id: row.targetId, number, name: isText(name) ? name : null }));
  }
  const { formerMember } = getStrings().account;

  // A removed Member is named from their remove record (SUC-61), which keeps their name.
  const removedNames = new Map<string, string>();
  for (const row of rows.filter((r) => r.action === "member_removed")) {
    const name = parseFields(row.fields).find((f) => f.field === "memberName")?.before;
    if (isText(name) && !removedNames.has(row.targetId)) removedNames.set(row.targetId, name);
  }
  const memberRef = (memberId: string): PoolLogMemberRef => {
    const removed = removedNames.get(memberId);
    return refs.members.get(memberId) ?? { memberId, displayName: removed ? shownName(removed) : formerMember, isViewer: false };
  };
  const counterpartOf = (row: ChangeRow) => parseFields(row.fields).find((f) => f.memberId)?.memberId;
  const ownMoney = ownMoneyStates(rows);

  const changes = rows.flatMap((row): ChangeEntry[] => {
    const action = ACTIONS[row.action];
    if (!action) return [];
    let subject: ChangeSubject;
    if (row.action === "member_added" || row.action === "member_removed") {
      subject = { kind: "member", recordId: row.targetId, member: memberRef(row.targetId) };
    } else if (row.action === "member_joined") {
      subject = { kind: "memberJoined", recordId: row.targetId, member: memberRef(row.targetId) };
    } else if (row.action === "holder_request_cancelled") {
      subject = { kind: "holderRequest", recordId: row.targetId, member: memberRef(row.targetId) };
    } else if (row.action === "invite_link_created" || row.action === "invite_link_turned_off") {
      subject = { kind: "inviteLink", recordId: row.targetId };
    } else if (row.action === "slip_rejected") {
      subject = { kind: "slip", recordId: row.targetId, member: memberRef(row.targetId) };
    } else if (row.action === "trip_renamed" || row.action === "trip_destination_changed" || row.action === "trip_dates_changed") {
      const change = tripDetailsChangeOf(row.action, row.fields);
      if (!change) return [];
      subject = { kind: "tripDetails", recordId: row.targetId, change };
    } else if (row.action === "settlement_transfer_sent" || row.action === "settlement_transfer_sent_undone") {
      const to = counterpartOf(row);
      if (!to) return [];
      subject = { kind: "settlementTransfer", recordId: row.targetId, member: memberRef(to) };
    } else if (row.action === "settlement_transfer_received_on_behalf") {
      const fields = parseFields(row.fields);
      const amount = fields.find((f) => f.field === "amountSatang");
      const payer = fields.find((f) => f.field === "payer")?.memberId;
      if (!amount?.memberId || !isNumber(amount.after) || !payer) return [];
      subject = {
        kind: "settlementReceivedOnBehalf",
        recordId: row.targetId,
        member: memberRef(amount.memberId),
        payer: memberRef(payer),
        satang: amount.after,
        sole: fields.some((f) => f.field === "soleConfirmer"),
      };
    } else if (row.action === "side_payments_cancelled") {
      const count = parseFields(row.fields).find((f) => f.field === "count")?.after;
      if (!isNumber(count)) return [];
      subject = { kind: "sidePaymentsCancelled", recordId: row.targetId, count };
    } else if (row.action in SIDE_PAYMENT_EVENTS) {
      const fields = parseFields(row.fields);
      const amount = fields.find((f) => f.field === "amountSatang")?.after;
      const count = fields.find((f) => f.field === "itemCount")?.after;
      const sender = fields.find((f) => f.field === "sender")?.memberId;
      const receiver = fields.find((f) => f.field === "receiver")?.memberId;
      if (!isNumber(amount) || !isNumber(count) || !sender || !receiver) return [];
      subject = {
        kind: "sidePayment",
        recordId: row.targetId,
        event: SIDE_PAYMENT_EVENTS[row.action]!,
        sender: memberRef(sender),
        receiver: memberRef(receiver),
        satang: amount,
        count,
        onBehalf: row.action === "side_payment_confirmed_on_behalf",
        sole: fields.some((f) => f.field === "soleConfirmer"),
      };
    } else if (row.action === "pool_take_back") {
      const amount = parseFields(row.fields).find((f) => f.field === "amountSatang")?.after;
      if (!isNumber(amount)) return [];
      subject = { kind: "takeBack", recordId: row.targetId, satang: amount };
    } else if (isOwnMoneyChange(row)) {
      const state = ownMoney.get(row.$id);
      if (!state) return [];
      const payerId = parseFields(row.fields).find((f) => f.field === "payer")?.memberId;
      subject = {
        kind: "ownMoneyCost",
        recordId: row.targetId,
        ...state,
        ...(payerId && payerId !== row.memberId && { payer: memberRef(payerId) }),
      };
    } else if (isItineraryChange(row)) {
      // Named by the title the item had, which the row itself keeps: the item may be gone or renamed since.
      const title = parseFields(row.fields).find((f) => f.field === (row.action === "itinerary_item_edited" ? "itemTitle" : "title"))?.before;
      if (typeof title !== "string") return [];
      subject = { kind: "itineraryItem", recordId: row.targetId, title };
    } else if (row.action.startsWith("collection_")) {
      const collection = collections.get(row.targetId);
      if (!collection) return [];
      subject = { kind: "collection", recordId: row.targetId, collection };
    } else if (row.action.startsWith("pool_expense_")) {
      const title = expenseTitles.get(row.targetId);
      if (title === undefined) return [];
      subject = { kind: "poolExpense", recordId: row.targetId, title };
    } else {
      // Payments are never deleted in Stage 1, so the payment, its Member and Collection are there.
      const payment = paymentById.get(row.targetId);
      const member = payment && refs.members.get(payment.memberId);
      const collection = payment && collections.get(payment.collectionId);
      if (!member || !collection) return [];
      subject = { kind: "collectionPayment", recordId: row.targetId, member, collection, via: payment.via };
    }
    // The actor was the Trip creator or Money holder; a former Money holder may have been removed since.
    const actor = refs.members.get(row.memberId) ?? {
      memberId: row.memberId,
      displayName: row.memberName ? keptName(row.memberName) : formerMember,
      isViewer: false,
    };
    return [
      {
        changeId: row.$id,
        at: row.$createdAt,
        actor,
        action,
        subject,
        // SUC-82: these two say everything in their title.
        fields: subject.kind === "sidePayment" || subject.kind === "sidePaymentsCancelled" || row.action === "settlement_transfer_sent_undone" || row.action === "settlement_transfer_received_on_behalf" ? [] : toChangeFields(row.fields, subject, refs, names),
        ...(row.reason ? { reason: row.reason } : {}),
        ...(changeViaHost(row) && { via: changeViaHost(row)! }),
      },
    ];
  });

  const record = query.record ? changes.find((c) => c.subject.recordId === query.record)?.subject : undefined;
  const shown = record ? changes.filter((c) => c.subject.recordId === record.recordId) : changes;
  const limit = query.limit ?? DEFAULT_LIMIT;
  return { changes: shown.slice(0, limit), ...(record && { record }), hasMore: shown.length > limit };
}
