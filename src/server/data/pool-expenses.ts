import "server-only";
import { createHash } from "node:crypto";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import {
  CATEGORY_NAME_MAX,
  categoryNameKey,
  DEFAULT_CATEGORY_KEYS,
  FIRST_CATEGORY,
  isDefaultCategoryKey,
  type DefaultCategoryKey,
} from "@/domain/expense-categories";
import type { Satang } from "@/domain/money";
import { isCountedPayment } from "@/domain/payments";
import { poolWalletFigures, topUpPerMember } from "@/domain/pool-wallet";
import { splitEqually } from "@/domain/split";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday } from "@/domain/trip-phase";
import { getStrings, locales } from "@/strings";
import { getRawRequestStrings } from "@/strings/use-strings";
import { listRepaymentRows, repaidSatangOf } from "./advance-repayments";
import { addChange, type FieldChange } from "./change-history";
import { cancelHolderRequestOnLock } from "./holder-request-lock";
import { actorMemberRow, creatorOrMoneyHolderOfOpenTrip, isLeftMember, listMemberRows, poolWalletRoles } from "./collections";
import { bahtAmount, choice, optionalName, requiredText, spentOn } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { canAttachReceiptFor, receiptViewOf, type ReceiptView } from "./receipts";
import { mayEditRecord, originOf, type RecordOrigin } from "./record-origin";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, getTripRecord, hasPool, mustHavePool, rowId } from "./trips";

/**
 * Pool expenses (SUC-20): costs paid from the Pool wallet, each split equally across every Member or a
 * chosen subset. Only the Trip creator or Money holder of an open Trip records, edits or deletes one.
 *
 * The split is computed here, with splitEqually, in join order (Trip order): nothing the browser sends
 * is a share. "Everyone" is snapshotted: the Members at save time are stored as share rows, so a Member
 * who joins later never owes for an earlier expense. Every change goes to the Change history in the
 * same transaction. Shapes match app/(app)/trips/[tripId]/expenses/_components/types.ts.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];
export type MemberRow = Models.Row & {
  tripId: string;
  userId: string | null;
  name: string;
  leftAt?: string | null;
  /** SUC-113: their part of a split budget, or their own private one: read it only through trip-spending.ts and trip-money.ts. */
  budgetSatang?: number | null;
};

export type ExpenseRow = Models.Row & {
  tripId: string;
  title: string;
  amountSatang: number;
  spentOn: string;
  categoryId: string;
  note: string | null;
  recordedByMemberId: string;
  /** SUC-22: set on an Advance (advances.ts), which the Pool wallet reads below skip. */
  paidByMemberId?: string | null;
  /** SUC-84: true on an own-money cost, an Advance the Money holder paid (recordOwnMoneyCost sets it; nothing else does). Empty: not one. */
  ownMoney?: boolean | null;
  // SUC-21 Receipts (receipts.ts). Missing on rows from before the columns existed.
  receiptFileId?: string | null;
  receiptWaivedByMemberId?: string | null;
  receiptWaivedByName?: string | null;
  receiptWaivedAt?: string | null;
} & RecordOrigin;
export type ShareRow = Models.Row & { tripId: string; expenseId: string; memberId: string; amountSatang: number };
type CategoryRow = Models.Row & { tripId: string; name: string; nameKey: string };

/** Enough for any Trip in v1. */
const ROW_LIMIT = 5000;
const CATEGORY_LIMIT = 100;
/** The most Members a Trip lists (the Members screen's cap): no split names more. */
const MEMBER_LIMIT = 200;

// ---------------------------------------------------------------- shapes

export type ExpenseCategory = { categoryId: string; name: string; defaultKey?: DefaultCategoryKey };
export type ExpenseMember = { memberId: string; displayName: string; isViewer?: boolean; isLeft?: boolean };

export type PoolExpenseView = {
  expense: {
    expenseId: string;
    title: string;
    satang: Satang;
    spentOn: string;
    category: ExpenseCategory;
    note?: string;
    recordedBy: ExpenseMember;
    recordedAt: string;
    isEdited: boolean;
    /** Current Members in Trip order, then any Left member in the split. */
    shares: Array<{ member: ExpenseMember; satang: Satang }>;
    /** True only while the stored split is exactly the Members now. */
    chargedToAll: boolean;
  } & ReceiptView;
  /** The viewer is the Trip creator or Money holder and the Trip is not Closed. */
  canManage: boolean;
  /** SUC-21: the viewer recorded it, created the Trip or holds its money, and the Trip is not Closed. */
  canAttachReceipt: boolean;
  /** SUC-21: the viewer is the Trip creator or Money holder, the Trip is not Closed, and it has neither a Receipt nor a waiver. */
  canWaiveReceipt: boolean;
  /** The edit form's props, for whoever can manage. */
  form: (PoolExpenseForm & { initial: PoolExpenseInitial }) | null;
  /** poolExpenseVersionOf, as read here: the page binds it into the edit (SUC-57 L5). */
  version: string;
};

export type PoolExpenseInitial = {
  title: string;
  satang: Satang;
  spentOn: string;
  categoryId: string;
  note?: string;
  chargedTo: "all" | string[];
};

export type PoolExpenseForm = {
  /** Create: every Member now, in Trip order. Edit: also the Left members in the stored split. */
  members: ExpenseMember[];
  categories: ExpenseCategory[];
  defaultCategoryId: string;
  today: string;
  /** The Pool wallet now; when editing, as if this expense were not recorded. */
  poolSatang: Satang;
  moneyHolderName: string;
  /** The Trip creator and the Money holder may add categories (the form is only theirs). */
  canAddCategory: boolean;
  /**
   * SUC-86 (designer 12322 point 4): the Trip has no Trip account yet and the viewer is its creator, who
   * holds the role meanwhile. The form says the Money holder can't change once money moves.
   */
  askToSetHolder: boolean;
};

// ---------------------------------------------------------------- rows

/**
 * When the money moved, for the Pool log and Balance lists: when it was recorded if that was on its
 * spentOn day (Bangkok), otherwise noon of the spentOn day, so it groups under the right day.
 */
export function expenseAt(row: Pick<ExpenseRow, "$createdAt" | "spentOn">): string {
  return bangkokDay(row.$createdAt) === row.spentOn ? row.$createdAt : new Date(`${row.spentOn}T12:00:00+07:00`).toISOString();
}

/** Members in join order: the order splitEqually gives the leftover satang in. */
export function inTripOrder<T extends Models.Row>(rows: readonly T[]): T[] {
  return rows.toSorted((a, b) => Number(a.$sequence) - Number(b.$sequence) || a.$createdAt.localeCompare(b.$createdAt));
}

/** SUC-22: an Advance, paid with a Member's own money. Never money out of the Pool wallet. */
export const isAdvanceRow = (row: Pick<ExpenseRow, "paidByMemberId">): boolean => Boolean(row.paidByMemberId);

/** Every pool_expenses row of the Trip, Advances included (advances.ts reads them). */
export async function listAllExpenseRows(db: Db, tripId: string): Promise<ExpenseRow[]> {
  const { rows } = await db.listRows<ExpenseRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolExpenses,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/**
 * The Trip's Pool expenses paid from the Pool wallet. SUC-22: Advances are left out whatever their
 * status: a waiting or rejected one counts nowhere, and an approved one is not money out of the Pool
 * wallet (advances.ts gives SUC-24 what it adds to Balances).
 */
export async function listExpenseRows(db: Db, tripId: string): Promise<ExpenseRow[]> {
  return (await listAllExpenseRows(db, tripId)).filter((row) => !isAdvanceRow(row));
}

/** Every share of every pool_expenses row of the Trip, Advances' included, in one read. */
export async function listAllShareRowsOfTrip(db: Db, tripId: string): Promise<ShareRow[]> {
  const { rows } = await db.listRows<ShareRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolExpenseShares,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/** Every share of every Pool expense of the Trip. SUC-22: not the shares of Advances, like listExpenseRows. */
export async function listShareRowsOfTrip(db: Db, tripId: string): Promise<ShareRow[]> {
  const [rows, expenses] = await Promise.all([listAllShareRowsOfTrip(db, tripId), listAllExpenseRows(db, tripId)]);
  const advanceIds = new Set(expenses.filter(isAdvanceRow).map((e) => e.$id));
  return rows.filter((s) => !advanceIds.has(s.expenseId));
}

export async function listShareRows(db: Db, expenseId: string): Promise<ShareRow[]> {
  const { rows } = await db.listRows<ShareRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolExpenseShares,
    queries: [Query.equal("expenseId", expenseId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/** True when the Member has a share of any Pool expense or Advance (SUC-22): they then have money recorded. */
export async function hasExpenseShare(db: Db, tripId: string, memberId: string): Promise<boolean> {
  const { rows } = await db.listRows<ShareRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolExpenseShares,
    queries: [Query.equal("tripId", tripId), Query.equal("memberId", memberId), Query.select(["$id"]), Query.limit(1)],
    total: false,
  });
  return rows.length > 0;
}

/** SUC-22: true when the Member paid any Advance (any status): they then have money recorded. */
export async function hasAdvancePaid(db: Db, tripId: string, memberId: string): Promise<boolean> {
  const { rows } = await db.listRows<ExpenseRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolExpenses,
    queries: [Query.equal("tripId", tripId), Query.equal("paidByMemberId", memberId), Query.select(["$id"]), Query.limit(1)],
    total: false,
  });
  return rows.length > 0;
}

/** A Pool expense of this Trip, or null (also for one of another Trip, and for an Advance: SUC-22). */
async function getExpenseRow(db: Db, tripId: string, expenseId: string): Promise<ExpenseRow | null> {
  try {
    const row = await db.getRow<ExpenseRow>({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId });
    return row.tripId === tripId && !isAdvanceRow(row) ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

async function listCategoryRows(db: Db, tripId: string): Promise<CategoryRow[]> {
  const { rows } = await db.listRows<CategoryRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.expenseCategories,
    queries: [Query.equal("tripId", tripId), Query.limit(CATEGORY_LIMIT)],
    total: false,
  });
  return inTripOrder(rows);
}

/** Trip order: the six defaults (named in the reader's language, SUC-30), then the ones the Trip creator added. */
export async function listCategories(db: Db, tripId: string): Promise<ExpenseCategory[]> {
  const names = getRawRequestStrings().expenses.categories;
  const added = await listCategoryRows(db, tripId);
  return [
    ...DEFAULT_CATEGORY_KEYS.map((key) => ({ categoryId: key, name: names[key], defaultKey: key })),
    ...added.map((row) => ({ categoryId: row.$id, name: row.name })),
  ];
}

/** A confirmed payment's row, to sum: a voided one (SUC-56 M5) counts nowhere. */
type CountedRow = Models.Row & { amountSatang: number; status: "confirmed"; voidedAt?: string | null };

/** Confirmed money in; Pool expenses and (SUC-22) Advance repayments out, as the Pool log totals them. */
export async function poolSatangOf(db: Db, tripId: string, expenses: readonly ExpenseRow[]): Promise<Satang> {
  const [{ rows: payments }, repayments] = await Promise.all([
    db.listRows<CountedRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.payments,
      queries: [Query.equal("tripId", tripId), Query.equal("status", "confirmed"), Query.limit(ROW_LIMIT)],
      total: false,
    }),
    listRepaymentRows(db, tripId),
  ]);
  const inSatang = payments.filter(isCountedPayment).reduce((sum, p) => sum + p.amountSatang, 0);
  const outSatang = expenses.reduce((sum, e) => sum + e.amountSatang, 0) + repaidSatangOf(repayments);
  return poolWalletFigures({ inSatang, outSatang }).walletSatang;
}

/** True when the expense has an edit in the Change history. */
async function isEditedExpense(db: Db, tripId: string, expenseId: string): Promise<boolean> {
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [
      Query.equal("tripId", tripId),
      Query.equal("targetId", expenseId),
      Query.equal("action", "pool_expense_updated"),
      Query.select(["$id"]),
      Query.limit(1),
    ],
    total: false,
  });
  return rows.length > 0;
}

/** The stored split as memberIds: current Members in Trip order first, then anyone who has Left. */
export function splitMemberIds(shares: readonly Pick<ShareRow, "memberId">[], members: readonly Pick<MemberRow, "$id">[]): string[] {
  const inSplit = new Set(shares.map((s) => s.memberId));
  const current = members.map((m) => m.$id).filter((id) => inSplit.has(id));
  const left = shares.map((s) => s.memberId).filter((id) => !members.some((m) => m.$id === id));
  return [...current, ...left];
}

/** The Members "everyone" means (SUC-26): every Member now who hasn't left, in the order given. */
export const everyoneOf = <T extends { leftAt?: string | null }>(members: readonly T[]): T[] => members.filter((m) => !isLeftMember(m));

/** True while the stored split is exactly "everyone": the Trip's Members now who haven't left. */
export function isChargedToAll(
  shares: readonly Pick<ShareRow, "memberId">[],
  members: readonly (Pick<MemberRow, "$id"> & { leftAt?: string | null })[],
): boolean {
  const everyone = everyoneOf(members);
  return shares.length === everyone.length && everyone.every((m) => shares.some((s) => s.memberId === m.$id));
}

// ---------------------------------------------------------------- reads

/** A Member as the expense screens name them: a Left member (still a row, or removed) is flagged `isLeft`. */
export function memberRef(memberId: string, members: readonly MemberRow[], viewerId: string): ExpenseMember {
  const row = members.find((m) => m.$id === memberId);
  if (!row) return { memberId, displayName: getStrings().account.formerMember, isLeft: true };
  return { memberId, displayName: row.name, ...(memberId === viewerId && { isViewer: true }), ...(isLeftMember(row) && { isLeft: true }) };
}

/** The form's props that don't depend on one expense. */
async function formBase(ctx: Ctx, tripId: string, me: MemberRow, members: MemberRow[], expenses: ExpenseRow[], editing?: ExpenseRow) {
  const { db } = ctx;
  const [categories, { holderId, hasTripAccount }, poolSatang, trip] = await Promise.all([
    listCategories(db, tripId),
    poolWalletRoles(db, tripId),
    poolSatangOf(db, tripId, expenses.filter((e) => e.$id !== editing?.$id)),
    getTripRecord(db, tripId),
  ]);
  // The viewer's last-used category in this Trip, else food.
  const mine = expenses.filter((e) => e.recordedByMemberId === me.$id).toSorted((a, b) => b.$createdAt.localeCompare(a.$createdAt));
  const last = mine.find((e) => categories.some((c) => c.categoryId === e.categoryId));
  return {
    members: members.map((m) => memberRef(m.$id, members, me.$id)),
    categories,
    defaultCategoryId: editing?.categoryId ?? last?.categoryId ?? FIRST_CATEGORY,
    today: bangkokToday(),
    poolSatang,
    moneyHolderName: members.find((m) => m.$id === holderId)?.name ?? "",
    // Only the Trip creator or Money holder of an open Trip gets this form; both may add categories.
    canAddCategory: true,
    askToSetHolder: !hasTripAccount && trip !== null && me.userId === trip.creatorUserId,
  };
}

/** S11 create: the form's props, for the Trip creator or Money holder of an open Trip only (null otherwise). */
export async function getNewPoolExpenseFor(ctx: Ctx, tripId: string): Promise<PoolExpenseForm | null> {
  if (!(await canRecordPoolExpenseFor(ctx, tripId))) return null;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [members, expenses] = await Promise.all([listMemberRows(ctx.db, tripId), listExpenseRows(ctx.db, tripId)]);
  return formBase(ctx, tripId, me, inTripOrder(members), expenses);
}

/** S13 (and S11 edit): one Pool expense, for the Trip's Members only. Null for anyone else or another Trip's expense. */
export async function getPoolExpenseFor(ctx: Ctx, tripId: string, expenseId: string): Promise<PoolExpenseView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(expenseId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const row = await getExpenseRow(db, tripId, expenseId);
  if (!row) return null;
  const [memberRows, shares, categories, isEdited, managerId, canAttachReceipt] = await Promise.all([
    listMemberRows(db, tripId),
    listShareRows(db, expenseId),
    listCategories(db, tripId),
    isEditedExpense(db, tripId, expenseId),
    creatorOrMoneyHolderOfOpenTrip(ctx, tripId),
    canAttachReceiptFor(ctx, tripId, expenseId),
  ]);
  const members = inTripOrder(memberRows);
  const order = splitMemberIds(shares, members);
  const satangOf = new Map(shares.map((s) => [s.memberId, s.amountSatang]));
  const chargedToAll = isChargedToAll(shares, members);
  const category = categories.find((c) => c.categoryId === row.categoryId) ?? { categoryId: row.categoryId, name: getRawRequestStrings().expenses.categories.other };

  const expense: PoolExpenseView["expense"] = {
    expenseId: row.$id,
    title: row.title,
    satang: row.amountSatang,
    spentOn: row.spentOn,
    category,
    ...(row.note ? { note: row.note } : {}),
    recordedBy: memberRef(row.recordedByMemberId, members, me.$id),
    recordedAt: row.$createdAt,
    isEdited,
    shares: order.map((memberId) => ({ member: memberRef(memberId, members, me.$id), satang: satangOf.get(memberId)! })),
    chargedToAll,
    ...receiptViewOf(row, members),
  };
  const canWaiveReceipt = managerId !== null && expense.receipt === null && expense.receiptWaiver === null;

  let form: PoolExpenseView["form"] = null;
  if (managerId !== null) {
    const base = await formBase(ctx, tripId, me, members, await listExpenseRows(db, tripId), row);
    const leftInSplit = order.filter((id) => !members.some((m) => m.$id === id)).map((id) => memberRef(id, members, me.$id));
    form = {
      ...base,
      members: [...base.members, ...leftInSplit],
      initial: {
        title: row.title,
        satang: row.amountSatang,
        spentOn: row.spentOn,
        categoryId: row.categoryId,
        ...(row.note ? { note: row.note } : {}),
        chargedTo: chargedToAll ? "all" : order,
      },
    };
  }
  return { expense, canManage: managerId !== null, canAttachReceipt, canWaiveReceipt, form, version: poolExpenseVersionOf(row, shares) };
}

/** True when the actor may record Pool expenses: the Trip creator or Money holder of an open Trip that has a pool (SUC-113). */
export async function canRecordPoolExpenseFor(ctx: Ctx, tripId: string): Promise<boolean> {
  const [managerId, trip] = await Promise.all([creatorOrMoneyHolderOfOpenTrip(ctx, tripId), getTripRecord(ctx.db, tripId)]);
  return managerId !== null && trip !== null && hasPool(trip);
}

/**
 * The Shortfall prompt (S07 `?topUp=1`): the Shortfall and what each Member would pay to cover it.
 * For the Trip creator or Money holder of an open Trip, and only while there is a Shortfall (else null).
 */
export async function getTopUpFor(ctx: Ctx, tripId: string): Promise<{ shortfallSatang: Satang; suggestedPerMemberSatang: Satang } | null> {
  if (!(await creatorOrMoneyHolderOfOpenTrip(ctx, tripId))) return null;
  const { db } = ctx;
  const [members, expenses, payments, repayments] = await Promise.all([
    listMemberRows(db, tripId),
    listExpenseRows(db, tripId),
    db.listRows<CountedRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.payments,
      queries: [Query.equal("tripId", tripId), Query.equal("status", "confirmed"), Query.limit(ROW_LIMIT)],
      total: false,
    }),
    listRepaymentRows(db, tripId),
  ]);
  const { shortfallSatang } = poolWalletFigures({
    inSatang: payments.rows.filter(isCountedPayment).reduce((sum, p) => sum + p.amountSatang, 0),
    outSatang: expenses.reduce((sum, e) => sum + e.amountSatang, 0) + repaidSatangOf(repayments),
  });
  if (shortfallSatang === 0) return null;
  // Divided among the Members a new Collection asks: Left members aren't asked (SUC-26).
  return { shortfallSatang, suggestedPerMemberSatang: topUpPerMember(shortfallSatang, everyoneOf(members).length) };
}

/** True when the actor is a Member of the Trip and it is Closed: the forms say so instead of the generic line. */
export async function isClosedTripFor(ctx: Ctx, tripId: string): Promise<boolean> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return false;
  const [me, trip] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(ctx.db, tripId)]);
  return me !== null && trip !== null && !acceptsChanges(trip);
}

// ---------------------------------------------------------------- mutations

/** A category: one of the six default keys or a row ID (checked against the Trip in `run`). */
export const categoryIdField = z.string().transform((text, ctx) => {
  if (!rowId.safeParse(text).success) {
    ctx.addIssue({ code: "custom", message: "invalid", params: { code: "invalid" } });
    return z.NEVER;
  }
  return text;
});

// SUC-22: the fields, the split and the writes below are shared with advances.ts (same form, same split).
export const expenseFields = {
  title: requiredText(80),
  amount: bahtAmount,
  spentOn,
  categoryId: categoryIdField,
  note: optionalName(200),
  chargedTo: choice(["all", "some"]),
  /** chargedTo "some": the chosen memberIds. Order doesn't matter; the split uses Trip order. */
  member: z.array(z.string().max(64)).max(MEMBER_LIMIT).default([]),
};

/** "เลือกคน" with nobody chosen. Checked even when other fields failed, so the form shows every problem at once. */
export const someoneChosen = (input: { chargedTo?: unknown; member?: readonly unknown[] }) =>
  !(input.chargedTo === "some" && (input.member?.length ?? 0) === 0);
export const noOneChosen = () => ({ path: ["member"], message: "too_small", params: { code: "too_small" }, when: () => true });

const recordInput = z.object({ tripId: rowId, ...expenseFields }).refine(someoneChosen, noOneChosen());
/** poolExpenseVersionOf, as the editor's screen had it. */
const version = z.string().regex(/^[0-9a-f]{16}$/);
const updateInput = z.object({ tripId: rowId, expenseId: rowId, version, ...expenseFields }).refine(someoneChosen, noOneChosen());

export type ExpenseInput = Omit<z.output<typeof recordInput>, "tripId">;

const invalid = (mutation: string, path: string) => new InvalidInputError(mutation, [{ path, code: "invalid" }]);

/**
 * Appwrite's cap on operations in one transaction (Free plan 100, Pro 1,000; we assume Free). A split is
 * never cut across transactions: a half-saved split breaks Balances. So a write that wouldn't fit is
 * refused before anything is staged.
 */
export const TRANSACTION_MAX_OPERATIONS = 100;
/** The most Members one Pool expense can be split with: the expense row and its Change history row take two. */
export const MAX_SPLIT_MEMBERS = TRANSACTION_MAX_OPERATIONS - 2;

export function mustFitOneTransaction(mutation: string, operations: number): void {
  if (operations > TRANSACTION_MAX_OPERATIONS) throw new InvalidInputError(mutation, [{ path: "member", code: "too_big" }]);
}

/**
 * Who the expense is split with, in Trip order. "all": every Member now who hasn't left (SUC-26).
 * "some": the chosen ones, each a Member of this Trip (a Left member too, chosen by hand), or (when
 * editing) already in the stored split after they were removed. Never twice.
 */
export function chargedMemberIds(mutation: string, input: Pick<ExpenseInput, "chargedTo" | "member">, members: readonly MemberRow[], storedSplit: readonly string[] = []): string[] {
  if (input.chargedTo === "all") return everyoneOf(members).map((m) => m.$id);
  const chosen = new Set(input.member);
  if (chosen.size !== input.member.length) throw invalid(mutation, "member");
  const current = members.map((m) => m.$id);
  const leftInSplit = storedSplit.filter((id) => !current.includes(id));
  if (input.member.some((id) => !current.includes(id) && !leftInSplit.includes(id))) throw invalid(mutation, "member");
  return [...current, ...leftInSplit].filter((id) => chosen.has(id));
}

export async function checkCategory(mutation: string, db: Db, tripId: string, categoryId: string): Promise<void> {
  if (isDefaultCategoryKey(categoryId)) return;
  const rows = await listCategoryRows(db, tripId);
  if (!rows.some((r) => r.$id === categoryId)) throw invalid(mutation, "categoryId");
}

/** The stored record's fields, in the order the Change history shows them. */
export function recordFields(e: { title: string; amountSatang: number; spentOn: string; categoryId: string; note: string | null }, chargedTo: string[]) {
  return [
    ["title", e.title],
    ["amountSatang", e.amountSatang],
    ["spentOn", e.spentOn],
    ["categoryId", e.categoryId],
    ["note", e.note],
    // Last: if the record is ever too long to store, this is what gets cut.
    ["chargedTo", chargedTo],
  ] as const;
}

/** Re-read just before writing: the actor may have stopped being Trip creator or Money holder, or the Trip closed. */
async function managerNow(ctx: Ctx, tripId: string, mutation: string): Promise<MemberRow> {
  const [me, managerId] = await Promise.all([actorMemberRow(ctx, tripId), creatorOrMoneyHolderOfOpenTrip(ctx, tripId)]);
  if (!me || managerId === null) throw new ForbiddenError(mutation);
  return me;
}

export async function inTransaction(db: Db, write: (transactionId: string) => Promise<void>): Promise<void> {
  const { $id: transactionId } = await db.createTransaction();
  try {
    await write(transactionId);
    await db.updateTransaction({ transactionId, commit: true });
  } catch (error) {
    await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
    throw error;
  }
}

/** S11: the Trip creator or Money holder records a Pool expense. Spending past the Pool wallet is allowed (a Shortfall). */
export const recordPoolExpense = defineMutation({
  name: "recordPoolExpense",
  input: recordInput,
  authorize: async (ctx, input) => (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ expenseId: string }> => {
    const { db } = ctx;
    const me = await managerNow(ctx, input.tripId, recordPoolExpense.name);
    await mustHavePool(recordPoolExpense.name, db, input.tripId);
    const members = inTripOrder(await listMemberRows(db, input.tripId));
    await checkCategory(recordPoolExpense.name, db, input.tripId, input.categoryId);
    const shares = splitEqually(input.amount, chargedMemberIds(recordPoolExpense.name, input, members));
    // The expense, one row per share, and the Change history row.
    mustFitOneTransaction(recordPoolExpense.name, 1 + shares.length + 1);

    const expenseId = ID.unique();
    const data = {
      tripId: input.tripId,
      title: input.title,
      amountSatang: input.amount,
      spentOn: input.spentOn,
      categoryId: input.categoryId,
      note: input.note,
      recordedByMemberId: me.$id,
    };
    await inTransaction(db, async (transactionId) => {
      // SUC-89: through an AI app, the row also keeps where it came from (record-origin.ts).
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId, data: { ...data, ...originOf(ctx, me.$id) }, transactionId });
      for (const share of shares) {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.poolExpenseShares,
          rowId: ID.unique(),
          data: { tripId: input.tripId, expenseId, memberId: share.memberId, amountSatang: share.satang },
          transactionId,
        });
      }
      const fields = recordFields(data, shares.map((s) => s.memberId))
        .filter(([, after]) => after !== null)
        .map(([field, after]): FieldChange => ({ field, after: after as FieldChange["after"] }));
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "pool_expense_created", targetId: expenseId, fields },
        transactionId,
      );
      await cancelHolderRequestOnLock(db, input.tripId, transactionId);
    });
    return { expenseId };
  },
});

type Share = ReturnType<typeof splitEqually>[number];

/**
 * An edit's new values, its split (computed again, in Trip order) and only the fields that changed, in
 * the Change history's order. No fields: nothing to save. Shared with advances.ts (SUC-22).
 */
export function planExpenseUpdate(mutation: string, input: ExpenseInput, before: ExpenseRow, stored: readonly ShareRow[], members: readonly MemberRow[]) {
  const storedSplit = splitMemberIds(stored, members);
  const shares = splitEqually(input.amount, chargedMemberIds(mutation, input, members, storedSplit));
  const after = { title: input.title, amountSatang: input.amount, spentOn: input.spentOn, categoryId: input.categoryId, note: input.note };
  const beforeFields = recordFields(before, storedSplit);
  const fields = recordFields(after, shares.map((s) => s.memberId)).flatMap(([field, value], i): FieldChange[] => {
    const old = beforeFields[i]![1];
    const same = Array.isArray(value) ? JSON.stringify(value) === JSON.stringify(old) : value === old;
    return same ? [] : [{ field, before: old as FieldChange["before"], after: value as FieldChange["after"] }];
  });
  return { after, shares, fields };
}

/** How many share rows stageShares writes: each one created or changed, each one dropped. */
export function shareWrites(shares: readonly Share[], stored: readonly ShareRow[]): number {
  const changed = shares.filter((share) => stored.find((s) => s.memberId === share.memberId)?.amountSatang !== share.satang).length;
  const dropped = stored.filter((s) => !shares.some((share) => share.memberId === s.memberId)).length;
  return changed + dropped;
}

/** Stages the share rows that turn `stored` into `shares`: creates, changes and deletes, nothing else. */
export async function stageShares(
  db: Db,
  expense: { tripId: string; expenseId: string },
  shares: readonly Share[],
  stored: readonly ShareRow[],
  transactionId: string,
): Promise<void> {
  for (const share of shares) {
    const existing = stored.find((s) => s.memberId === share.memberId);
    if (existing && existing.amountSatang === share.satang) continue;
    if (existing) {
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolExpenseShares,
        rowId: existing.$id,
        data: { amountSatang: share.satang },
        transactionId,
      });
    } else {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolExpenseShares,
        rowId: ID.unique(),
        data: { ...expense, memberId: share.memberId, amountSatang: share.satang },
        transactionId,
      });
    }
  }
  for (const old of stored.filter((s) => !shares.some((share) => share.memberId === s.memberId))) {
    await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenseShares, rowId: old.$id, transactionId });
  }
}

/**
 * What an editor saw of a Pool expense: every field an edit writes, and its split (SUC-57 L5). The page
 * binds it into the edit; `run` refuses (`version` / `changed`) when the expense moved on since, so two
 * editors at once never mix their splits into shares that don't add up.
 */
export function poolExpenseVersionOf(expense: ExpenseRow, shares: readonly Pick<ShareRow, "memberId" | "amountSatang">[]): string {
  const parts = [
    expense.title,
    expense.amountSatang,
    expense.spentOn,
    expense.categoryId,
    expense.note ?? "",
    shares.map((s) => `${s.memberId}:${s.amountSatang}`).toSorted(),
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

/**
 * S11 edit: the Trip creator or Money holder changes a Pool expense. The split is computed again; only changed fields are recorded.
 * Through an AI app (SUC-89): only a Pool expense that same person added through that same app (mayEditRecord).
 */
export const updatePoolExpense = defineMutation({
  name: "updatePoolExpense",
  input: updateInput,
  authorize: async (ctx, input) => {
    const memberId = await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId);
    const expense = memberId === null ? null : await getExpenseRow(ctx.db, input.tripId, input.expenseId);
    return memberId !== null && expense !== null && mayEditRecord(ctx, expense, memberId);
  },
  run: async (ctx, input) => {
    const { db } = ctx;
    const me = await managerNow(ctx, input.tripId, updatePoolExpense.name);
    const [before, memberRows, stored] = await Promise.all([
      getExpenseRow(db, input.tripId, input.expenseId),
      listMemberRows(db, input.tripId),
      listShareRows(db, input.expenseId),
    ]);
    if (!before) throw new ForbiddenError(updatePoolExpense.name);
    if (input.version !== poolExpenseVersionOf(before, stored)) throw new InvalidInputError(updatePoolExpense.name, [{ path: "version", code: "changed" }]);
    await checkCategory(updatePoolExpense.name, db, input.tripId, input.categoryId);
    const { after, shares, fields } = planExpenseUpdate(updatePoolExpense.name, input, before, stored, inTripOrder(memberRows));
    if (fields.length === 0) return;
    // The expense, each share created or changed, each share dropped, and the Change history row.
    mustFitOneTransaction(updatePoolExpense.name, 1 + shareWrites(shares, stored) + 1);

    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: input.expenseId, data: after, transactionId });
      await stageShares(db, { tripId: input.tripId, expenseId: input.expenseId }, shares, stored, transactionId);
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "pool_expense_updated", targetId: input.expenseId, fields },
        transactionId,
      );
    });
  },
});

/**
 * S13 delete: the Trip creator or Money holder deletes a Pool expense. Its money goes back to the Pool wallet.
 * Returns its Receipt's file (SUC-21), for the caller to remove from the bucket once the delete is saved.
 */
export const deletePoolExpense = defineMutation({
  name: "deletePoolExpense",
  input: z.object({ tripId: rowId, expenseId: rowId }),
  authorize: async (ctx, input) =>
    (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null && (await getExpenseRow(ctx.db, input.tripId, input.expenseId)) !== null,
  run: async (ctx, input): Promise<{ receiptFileId: string | null }> => {
    const { db } = ctx;
    const me = await managerNow(ctx, input.tripId, deletePoolExpense.name);
    const [before, memberRows, stored] = await Promise.all([
      getExpenseRow(db, input.tripId, input.expenseId),
      listMemberRows(db, input.tripId),
      listShareRows(db, input.expenseId),
    ]);
    if (!before) throw new ForbiddenError(deletePoolExpense.name);
    const fields = recordFields(before, splitMemberIds(stored, inTripOrder(memberRows)))
      .filter(([, value]) => value !== null)
      .map(([field, value]): FieldChange => ({ field, before: value as FieldChange["before"] }));

    // Fits whenever saving it did: its shares, the expense and the Change history row.
    mustFitOneTransaction(deletePoolExpense.name, stored.length + 2);

    await inTransaction(db, async (transactionId) => {
      for (const share of stored) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenseShares, rowId: share.$id, transactionId });
      }
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: input.expenseId, transactionId });
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "pool_expense_deleted", targetId: input.expenseId, fields },
        transactionId,
      );
    });
    return { receiptFileId: before.receiptFileId ?? null };
  },
});

/**
 * S11: the Trip creator or the Money holder adds a category for the whole Trip. A name the Trip already has (a default or
 * an added one, after NFC and trimming, ignoring case) is not added again: its ID comes back instead. A default
 * matches its name in any language (SUC-30): "Food" and "อาหาร" are both food, whatever the adder reads.
 */
export const addExpenseCategory = defineMutation({
  name: "addExpenseCategory",
  input: z.object({ tripId: rowId, name: requiredText(CATEGORY_NAME_MAX) }),
  authorize: async (ctx, input) => (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ category: ExpenseCategory } | { duplicateOf: string }> => {
    const { db } = ctx;
    const nameKey = categoryNameKey(input.name);
    const isNamed = (key: DefaultCategoryKey) => Object.values(locales).some((s) => categoryNameKey(s.expenses.categories[key]) === nameKey);
    const asDefault = DEFAULT_CATEGORY_KEYS.find(isNamed);
    if (asDefault) return { duplicateOf: asDefault };
    const existing = async () => (await listCategories(db, input.tripId)).find((c) => categoryNameKey(c.name) === nameKey);
    const found = await existing();
    if (found) return { duplicateOf: found.categoryId };
    // Re-check just before writing: the Trip may have closed since authorize.
    if ((await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) === null) throw new ForbiddenError(addExpenseCategory.name);
    const categoryId = ID.unique();
    try {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.expenseCategories,
        rowId: categoryId,
        data: { tripId: input.tripId, name: input.name, nameKey },
      });
    } catch (error) {
      // The unique (tripId, nameKey) index: someone added the same name a moment ago.
      if ((error as { code?: number }).code !== 409) throw error;
      const raced = await existing();
      if (raced) return { duplicateOf: raced.categoryId };
      throw error;
    }
    return { category: { categoryId, name: input.name } };
  },
});
