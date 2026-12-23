import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { FIRST_CATEGORY } from "@/domain/expense-categories";
import type { Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import { hiddenKindOn, isHiddenKind, type BillKind, type HiddenKind, type MoneyMode } from "@/domain/trip-budget";
import { bangkokToday } from "@/domain/trip-phase";
import { getStrings } from "@/strings";
import { addChange, type FieldChange } from "./change-history";
import { actorMemberRow, isLeftMember, listMemberRows, writerMemberRow } from "./collections";
import { bahtAmount, choice, optionalName, requiredText, spentOn } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { mayEditRecord, originOf, type RecordOrigin } from "./record-origin";
import { isSideExpenseLocked } from "./side-payment-rows";
import {
  categoryIdField,
  chargedMemberIds,
  checkCategory,
  inTransaction,
  inTripOrder,
  isChargedToAll,
  listCategories,
  memberRef,
  mustFitOneTransaction,
  noOneChosen,
  someoneChosen,
  splitMemberIds,
  type ExpenseCategory,
  type ExpenseMember,
} from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { asSeenBy, isHiddenFrom, type HiddenBill } from "./side-expense-visibility";
import { acceptsChanges, getTripRecord, rowId, type TripRecord } from "./trips";

/**
 * Side expenses (SUC-23): a cost one Member paid for a subset of Members. It never touches the Pool
 * wallet: it is not in the Pool log and never changes the Pool wallet amount, only the Balances of the
 * Members involved. Any Member of an open Trip records one; the Member who records it is the one who
 * paid, and only they edit or delete it until the Trip is Closed. No approval, no Receipt.
 *
 * SUC-113 (ADR 0014): on a no-pool Trip a Side expense can also be a treat (nobody pays it back), or be for
 * its payer alone, then hidden from the others if they choose (side-expense-visibility.ts). Which kind of
 * hiding is the server's to pick, from the Trip's budget at save time.
 *
 * Split like Pool expenses: equally, on the server, in Trip order; "everyone" is snapshotted as share
 * rows. Every change goes to the Change history in the same transaction.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type MemberRow = Models.Row & { tripId: string; userId: string | null; name: string };

// ---------------------------------------------------------------- rows

export type SideExpenseRow = Models.Row & {
  tripId: string;
  /** Required by every write; the column is optional only because it was added after the table. */
  title: string | null;
  amountSatang: number;
  spentOn: string;
  categoryId: string;
  note: string | null;
  /** The Member who recorded it, who is also who paid. */
  paidByMemberId: string;
  /** SUC-113. Absent or null: the others pay their shares back. */
  kind?: BillKind | null;
} & RecordOrigin;
export type SideExpenseShareRow = Models.Row & { tripId: string; sideExpenseId: string; memberId: string; amountSatang: number };

/** Enough for any Trip in v1. */
const ROW_LIMIT = 5000;

/** A Side expense of this Trip, or null (also for one of another Trip). */
export async function getSideExpenseRow(db: Ctx["db"], tripId: string, sideExpenseId: string): Promise<SideExpenseRow | null> {
  try {
    const row = await db.getRow<SideExpenseRow>({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: sideExpenseId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export async function listShareRows(db: Ctx["db"], sideExpenseId: string): Promise<SideExpenseShareRow[]> {
  const { rows } = await db.listRows<SideExpenseShareRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpenseShares,
    queries: [Query.equal("sideExpenseId", sideExpenseId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/** True when the Member paid a Side expense or has a share of one: they then have money recorded. */
export async function hasSideExpenseRecord(db: Ctx["db"], tripId: string, memberId: string): Promise<boolean> {
  const exists = async (tableId: string, column: string) =>
    (
      await db.listRows({
        databaseId: DATABASE_ID,
        tableId,
        queries: [Query.equal("tripId", tripId), Query.equal(column, memberId), Query.select(["$id"]), Query.limit(1)],
        total: false,
      })
    ).rows.length > 0;
  return (await exists(TABLES.sideExpenseShares, "memberId")) || (await exists(TABLES.sideExpenses, "paidByMemberId"));
}

export async function listSideExpenseRows(db: Ctx["db"], tripId: string): Promise<SideExpenseRow[]> {
  const { rows } = await db.listRows<SideExpenseRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpenses,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/** Every share of every Side expense of the Trip. */
export async function listSideExpenseShareRowsOfTrip(db: Ctx["db"], tripId: string): Promise<SideExpenseShareRow[]> {
  const { rows } = await db.listRows<SideExpenseShareRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.sideExpenseShares,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

// ---------------------------------------------------------------- reads

/** What one Side expense means for the viewer: what the others owe them back, their own share, or neither. */
export type SideExpenseForViewer = { role: "paid"; owedBackSatang: Satang } | { role: "share"; satang: Satang } | { role: "none" };

export type SideExpenseView = {
  sideExpenseId: string;
  title: string;
  satang: Satang;
  spentOn: string;
  category: ExpenseCategory;
  note?: string;
  /** The Member who recorded it and paid. */
  paidBy: ExpenseMember;
  recordedAt: string;
  isEdited: boolean;
  /** Current Members in Trip order, then any Left member in the split. */
  shares: Array<{ member: ExpenseMember; satang: Satang }>;
  /** How many Members share it, the payer included when in the split. */
  shareCount: number;
  forViewer: SideExpenseForViewer;
  /** True only while the stored split is exactly the Members now. */
  chargedToAll: boolean;
  /** The viewer recorded it and the Trip is not Closed: they may edit or delete it. */
  canManage: boolean;
  /** SUC-113: the payer treated the others: nobody pays it back. Only there when true. */
  isTreat?: true;
  /** SUC-113: for the payer alone. Only there when true. */
  isForPayerOnly?: true;
  /** SUC-113: hidden from the others, and what they see of it. Only the payer ever gets a view with this. */
  hidden?: HiddenPromise;
};

/** SUC-113: what the others see of a hidden bill: its amount, or its amount and whose it is. */
export type HiddenPromise = "amount" | "owner";
const PROMISE_OF: Record<HiddenKind, HiddenPromise> = { hidden_amount: "amount", hidden_item: "owner" };

/** SUC-113: another Member's hidden bill, as the viewer may see it (side-expense-visibility.ts). No ID: there is nothing to open. */
export type HiddenBillView = { satang: Satang; owner: ExpenseMember | null };

/** SUC-113: what the form offers beyond a plain Side expense. Null on a pool Trip. */
export type SideExpenseNoPoolForm = {
  /** How the pay-back switch starts on a new bill. */
  payBack: boolean;
  /** What hiding a bill saved now would show the others. The form sends it back: refused when it has changed. */
  hidePromise: HiddenPromise;
  /** Only one other person could have paid it, so they can guess whose a hidden bill is. */
  isGuessable: boolean;
};

export type SideExpenseForm = {
  /** Create: every Member now, in Trip order. Edit: also the Left members in the stored split. */
  members: ExpenseMember[];
  categories: ExpenseCategory[];
  defaultCategoryId: string;
  today: string;
  noPool: SideExpenseNoPoolForm | null;
};

export type SideExpenseInitial = {
  title: string;
  satang: Satang;
  spentOn: string;
  categoryId: string;
  note?: string;
  /** The stored split. The form sends one `member` per chosen person, never "all". */
  memberIds: string[];
  /** SUC-113: only on a no-pool Trip's form. */
  payBack?: boolean;
  hidden?: boolean;
};

/** Everything one Trip's Side expense views are built from, read once. */
async function loadTrip(ctx: Ctx, tripId: string) {
  const { db } = ctx;
  const [memberRows, categories, edits, me, trip] = await Promise.all([
    listMemberRows(db, tripId),
    listCategories(db, tripId),
    db.listRows<Models.Row & { targetId: string }>({
      databaseId: DATABASE_ID,
      tableId: TABLES.changeHistory,
      queries: [Query.equal("tripId", tripId), Query.equal("action", "side_expense_updated"), Query.select(["targetId"]), Query.limit(ROW_LIMIT)],
      total: false,
    }),
    actorMemberRow(ctx, tripId),
    getTripRecord(db, tripId),
  ]);
  return {
    members: inTripOrder(memberRows),
    categories,
    edited: new Set(edits.rows.map((r) => r.targetId)),
    me,
    trip,
    // The viewer may write: the Trip takes changes and they aren't a Left member (read-only, SUC-26).
    isOpen: trip !== null && acceptsChanges(trip) && me !== null && !isLeftMember(me),
  };
}

type Loaded = Awaited<ReturnType<typeof loadTrip>> & { me: MemberRow };

const kindOf = (row: Pick<SideExpenseRow, "kind">): BillKind | null => row.kind ?? null;

/**
 * SUC-113: whether a bill may be a treat, for the payer alone or hidden: on a no-pool Trip, and on one
 * whose pool was turned on since for a bill that already is (so an edit never quietly changes what others
 * see or owe).
 */
function takesNoPoolKinds(trip: Pick<TripRecord, "moneyMode">, bill?: { kind: BillKind | null; isForPayerOnly: boolean }): boolean {
  return trip.moneyMode !== null || (bill !== undefined && (bill.kind !== null || bill.isForPayerOnly));
}

const isOnlyPayer = (memberIds: readonly string[], payerId: string) => memberIds.length === 1 && memberIds[0] === payerId;

/** The payer is owed the total less their own share (if any); anyone else in the split owes their share. Nobody owes on a treat. */
function forViewer(row: SideExpenseRow, shares: readonly SideExpenseShareRow[], viewerId: string): SideExpenseForViewer {
  if (kindOf(row) !== null) return row.paidByMemberId === viewerId ? { role: "paid", owedBackSatang: 0 } : { role: "none" };
  const own = shares.find((s) => s.memberId === viewerId)?.amountSatang;
  if (row.paidByMemberId === viewerId) return { role: "paid", owedBackSatang: row.amountSatang - (own ?? 0) };
  return own === undefined ? { role: "none" } : { role: "share", satang: own };
}

function toView(row: SideExpenseRow, shares: readonly SideExpenseShareRow[], t: Loaded): SideExpenseView {
  const order = splitMemberIds(shares, t.members);
  const satangOf = new Map(shares.map((s) => [s.memberId, s.amountSatang]));
  const category = t.categories.find((c) => c.categoryId === row.categoryId) ?? {
    categoryId: row.categoryId,
    name: getStrings().expenses.categories.other,
  };
  return {
    sideExpenseId: row.$id,
    title: row.title ?? "",
    satang: row.amountSatang,
    spentOn: row.spentOn,
    category,
    ...(row.note ? { note: row.note } : {}),
    paidBy: memberRef(row.paidByMemberId, t.members, t.me.$id),
    recordedAt: row.$createdAt,
    isEdited: t.edited.has(row.$id),
    shares: order.map((memberId) => ({ member: memberRef(memberId, t.members, t.me.$id), satang: satangOf.get(memberId)! })),
    shareCount: shares.length,
    forViewer: forViewer(row, shares, t.me.$id),
    chargedToAll: isChargedToAll(shares, t.members),
    canManage: t.isOpen && row.paidByMemberId === t.me.$id,
    ...(row.kind === "treat" && { isTreat: true as const }),
    ...(isOnlyPayer(order, row.paidByMemberId) && { isForPayerOnly: true as const }),
    ...(isHiddenKind(row.kind) && { hidden: PROMISE_OF[row.kind] }),
  };
}

const toHiddenView = (bill: HiddenBill, t: Loaded): HiddenBillView => ({
  satang: bill.satang,
  owner: bill.ownerMemberId ? memberRef(bill.ownerMemberId, t.members, t.me.$id) : null,
});

/** SUC-113: the switches of the form, as the Trip is now. `mode`: how the Trip's new bills start. */
function noPoolForm(t: Loaded, mode: MoneyMode | null): SideExpenseNoPoolForm {
  // The others who could have paid: anyone still in the Trip but the viewer, a Name-only Member can't record one.
  const others = t.members.filter((m) => m.$id !== t.me.$id && m.userId !== null && !isLeftMember(m));
  return { payBack: mode !== "treat", hidePromise: PROMISE_OF[hiddenKindOn(t.trip?.budget?.type ?? null)], isGuessable: others.length <= 1 };
}

function formBase(t: Loaded, categoryId: string): SideExpenseForm {
  return {
    members: t.members.map((m) => memberRef(m.$id, t.members, t.me.$id)),
    categories: t.categories,
    defaultCategoryId: categoryId,
    today: bangkokToday(),
    noPool: t.trip && takesNoPoolKinds(t.trip) ? noPoolForm(t, t.trip.moneyMode) : null,
  };
}

/**
 * A Trip's Side expenses, newest day first, for its Members only (null for anyone else). `hiddenBills`
 * (SUC-113): the other Members' hidden ones, only what the viewer may see of each; left out when there are none.
 */
export async function listSideExpensesFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ sideExpenses: SideExpenseView[]; hiddenBills?: HiddenBillView[]; canRecord: boolean } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [t, rows, shares] = await Promise.all([loadTrip(ctx, tripId), listSideExpenseRows(ctx.db, tripId), listSideExpenseShareRowsOfTrip(ctx.db, tripId)]);
  const { me } = t;
  if (!me) return null;
  const { visible, hidden } = asSeenBy(rows, me.$id);
  const sideExpenses = visible
    .toSorted((a, b) => b.spentOn.localeCompare(a.spentOn) || b.$createdAt.localeCompare(a.$createdAt))
    .map((row) => toView(row, shares.filter((s) => s.sideExpenseId === row.$id), { ...t, me }));
  return { sideExpenses, ...(hidden.length > 0 && { hiddenBills: hidden.map((bill) => toHiddenView(bill, { ...t, me })) }), canRecord: t.isOpen };
}

/**
 * One Side expense, for the Trip's Members only, with the edit form for whoever may manage it. Null
 * otherwise, and for another Member's hidden one (SUC-113): the same answer as one that isn't there. `canRecord`: the Trip still accepts changes (not Closed or archived).
 */
export async function getSideExpenseFor(
  ctx: Ctx,
  tripId: string,
  sideExpenseId: string,
): Promise<{ sideExpense: SideExpenseView; canRecord: boolean; isNoPool?: true; form: (SideExpenseForm & { initial: SideExpenseInitial }) | null } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(sideExpenseId).success) return null;
  const [t, row, shares] = await Promise.all([loadTrip(ctx, tripId), getSideExpenseRow(ctx.db, tripId, sideExpenseId), listShareRows(ctx.db, sideExpenseId)]);
  const { me } = t;
  if (!me || !row || isHiddenFrom(row, me.$id)) return null;
  const loaded = { ...t, me };
  const sideExpense = toView(row, shares, loaded);
  const trip = { canRecord: t.isOpen, ...(t.trip?.moneyMode && { isNoPool: true as const }) };
  if (!sideExpense.canManage) return { sideExpense, ...trip, form: null };
  const base = formBase(loaded, row.categoryId);
  const bill = { kind: kindOf(row), isForPayerOnly: sideExpense.isForPayerOnly === true };
  const noPool = t.trip && takesNoPoolKinds(t.trip, bill) ? noPoolForm(loaded, t.trip.moneyMode) : null;
  const leftInSplit = sideExpense.shares.map((s) => s.member).filter((m) => m.isLeft);
  return {
    sideExpense,
    ...trip,
    form: {
      ...base,
      noPool,
      members: [...base.members, ...leftInSplit],
      initial: {
        title: sideExpense.title,
        satang: row.amountSatang,
        spentOn: row.spentOn,
        categoryId: row.categoryId,
        ...(row.note ? { note: row.note } : {}),
        memberIds: sideExpense.shares.map((s) => s.member.memberId),
        // For the payer alone there is nothing to pay back: the switch starts as the Trip's new bills do, should someone be added.
        ...(noPool && { payBack: bill.isForPayerOnly ? noPool.payBack : bill.kind !== "treat", hidden: isHiddenKind(bill.kind) }),
      },
    },
  };
}

/** The new Side expense form, for any Member of an open Trip (null otherwise). */
export async function getNewSideExpenseFor(ctx: Ctx, tripId: string): Promise<SideExpenseForm | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const t = await loadTrip(ctx, tripId);
  const { me } = t;
  if (!me || !t.isOpen) return null;
  return formBase({ ...t, me }, FIRST_CATEGORY);
}

// ---------------------------------------------------------------- mutations

const sideExpenseFields = {
  title: requiredText(80),
  amount: bahtAmount,
  spentOn,
  categoryId: categoryIdField,
  note: optionalName(200),
  chargedTo: choice(["all", "some"]),
  /** chargedTo "some": the chosen memberIds. Order doesn't matter; the split uses Trip order. */
  member: z.array(z.string().max(64)).max(200).default([]),
  /**
   * SUC-113, a no-pool Trip only. `payBack`: the others pay their shares back ("0": a treat); left out, as
   * the Trip's new bills start (or, on an edit, as the bill is). `hide`: what the person was told the others
   * will see of a bill hidden from them, or "none" for a bill everyone sees. Left out, a new bill is not
   * hidden and an edited one stays as it is: a hidden bill is only ever shown when that was asked for. Never
   * the stored kind: the server picks that from the Trip's budget, and refuses (`hide` / `changed`) when it
   * is not what the person was told.
   */
  payBack: z.enum(["1", "0"]).optional(),
  hide: z.enum(["amount", "owner", "none"]).optional(),
};

const recordInput = z.object({ tripId: rowId, ...sideExpenseFields }).refine(someoneChosen, noOneChosen());
const updateInput = z.object({ tripId: rowId, sideExpenseId: rowId, ...sideExpenseFields }).refine(someoneChosen, noOneChosen());

/** The actor's Member row while the Trip is open (any Member who hasn't left may record). Null otherwise. */
async function memberOfOpenTrip(ctx: Ctx, tripId: string): Promise<MemberRow | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId)]);
  return trip && acceptsChanges(trip) ? me : null;
}

/**
 * The actor and the Side expense when the actor is the Member who recorded it and the Trip is open.
 * Null otherwise: nobody else edits or deletes it, the Trip creator and Money holder included.
 */
async function recorderOfOpenTrip(ctx: Ctx, tripId: string, sideExpenseId: string): Promise<{ me: MemberRow; row: SideExpenseRow } | null> {
  const [me, row] = await Promise.all([memberOfOpenTrip(ctx, tripId), getSideExpenseRow(ctx.db, tripId, sideExpenseId)]);
  return me && row && row.paidByMemberId === me.$id ? { me, row } : null;
}

/** The split, refused on a pool Trip when the payer is the only one in it: nobody would owe anything. */
function sideSplit(mutation: string, chargedIds: string[], payerId: string, mayBeAlone: boolean): string[] {
  if (!mayBeAlone && isOnlyPayer(chargedIds, payerId)) throw new InvalidInputError(mutation, [{ path: "member", code: "only_payer" }]);
  return chargedIds;
}

/**
 * SUC-113: the kind to store. Null on a pool Trip, whatever was sent is refused rather than dropped, so
 * nobody believes a bill is hidden or a treat when it is not.
 */
function billKind(
  mutation: string,
  input: { payBack?: "1" | "0"; hide?: HiddenPromise | "none" },
  bill: { memberIds: readonly string[]; payerId: string; trip: TripRecord; takesKinds: boolean; before: BillKind | null },
): BillKind | null {
  const refuse = (path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);
  const hide = input.hide === "none" ? undefined : input.hide;
  if (!bill.takesKinds) {
    if (hide) throw refuse("hide", "pool_trip");
    if (input.payBack === "0") throw refuse("payBack", "pool_trip");
    return null;
  }
  // Nothing said about hiding: a hidden bill keeps the promise it was saved with, whatever the budget is now.
  // One that would now be for others too can't, so it is refused rather than quietly shown to everyone.
  if (input.hide === undefined && isHiddenKind(bill.before)) {
    if (!isOnlyPayer(bill.memberIds, bill.payerId)) throw refuse("hide", "not_alone");
    return bill.before;
  }
  if (hide) {
    if (!isOnlyPayer(bill.memberIds, bill.payerId)) throw refuse("hide", "not_alone");
    const kind = hiddenKindOn(bill.trip.budget?.type ?? null);
    if (PROMISE_OF[kind] !== hide) throw refuse("hide", "changed");
    return kind;
  }
  if (isOnlyPayer(bill.memberIds, bill.payerId)) return null;
  const payBack = input.payBack ?? (bill.before === "treat" || (bill.before === null && bill.trip.moneyMode === "treat") ? "0" : "1");
  return payBack === "0" ? "treat" : null;
}

/** The stored record's fields, in the order the Change history shows them. */
function recordFields(e: { title: string | null; amountSatang: number; spentOn: string; categoryId: string; note: string | null; kind?: BillKind | null }, chargedTo: string[]) {
  return [
    ["title", e.title],
    ["amountSatang", e.amountSatang],
    ["spentOn", e.spentOn],
    ["categoryId", e.categoryId],
    ["note", e.note],
    ["kind", e.kind ?? null],
    // Last: if the record is ever too long to store, this is what gets cut.
    ["chargedTo", chargedTo],
  ] as const;
}

/** Any Member of an open Trip records a Side expense they paid. For themselves alone on a no-pool Trip only (SUC-113). */
export const recordSideExpense = defineMutation({
  name: "recordSideExpense",
  input: recordInput,
  authorize: async (ctx, input) => (await memberOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ sideExpenseId: string }> => {
    const { db } = ctx;
    // Re-read just before writing: the actor may have been removed, or the Trip closed.
    const [me, trip] = await Promise.all([memberOfOpenTrip(ctx, input.tripId), getTripRecord(db, input.tripId)]);
    if (!me || !trip) throw new ForbiddenError(recordSideExpense.name);
    const members = inTripOrder(await listMemberRows(db, input.tripId));
    await checkCategory(recordSideExpense.name, db, input.tripId, input.categoryId);
    const takesKinds = takesNoPoolKinds(trip);
    const memberIds = sideSplit(recordSideExpense.name, chargedMemberIds(recordSideExpense.name, input, members), me.$id, takesKinds);
    const kind = billKind(recordSideExpense.name, input, { memberIds, payerId: me.$id, trip, takesKinds, before: null });
    const shares = splitEqually(input.amount, memberIds);
    // The Side expense, one row per share, and the Change history row.
    mustFitOneTransaction(recordSideExpense.name, 1 + shares.length + 1);

    const sideExpenseId = ID.unique();
    const data = {
      tripId: input.tripId,
      title: input.title,
      amountSatang: input.amount,
      spentOn: input.spentOn,
      categoryId: input.categoryId,
      note: input.note,
      paidByMemberId: me.$id,
      // Named only when set: a pool Trip's rows never name a column that may not be there yet.
      ...(kind && { kind }),
    };
    await inTransaction(db, async (transactionId) => {
      // SUC-89: through an AI app, the row also keeps where it came from (record-origin.ts).
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: sideExpenseId, data: { ...data, ...originOf(ctx, me.$id) }, transactionId });
      for (const share of shares) {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.sideExpenseShares,
          rowId: ID.unique(),
          data: { tripId: input.tripId, sideExpenseId, memberId: share.memberId, amountSatang: share.satang },
          transactionId,
        });
      }
      const fields = recordFields(data, shares.map((s) => s.memberId))
        .filter(([, after]) => after !== null)
        .map(([field, after]): FieldChange => ({ field, after: after as FieldChange["after"] }));
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "side_expense_created", targetId: sideExpenseId, fields },
        transactionId,
      );
    });
    return { sideExpenseId };
  },
});

/**
 * The Member who recorded a Side expense changes it. The split is computed again; only changed fields are recorded.
 * Through an AI app (SUC-89): only a Side expense they added through that same app (mayEditRecord).
 */
export const updateSideExpense = defineMutation({
  name: "updateSideExpense",
  input: updateInput,
  authorize: async (ctx, input) => {
    const recorder = await recorderOfOpenTrip(ctx, input.tripId, input.sideExpenseId);
    return recorder !== null && mayEditRecord(ctx, recorder.row, recorder.me.$id);
  },
  run: async (ctx, input) => {
    const { db } = ctx;
    // Re-read just before writing: the Trip may have closed since authorize.
    const [recorder, memberRows, stored, trip] = await Promise.all([
      recorderOfOpenTrip(ctx, input.tripId, input.sideExpenseId),
      listMemberRows(db, input.tripId),
      listShareRows(db, input.sideExpenseId),
      getTripRecord(db, input.tripId),
    ]);
    if (!recorder || !trip) throw new ForbiddenError(updateSideExpense.name);
    const { me, row: before } = recorder;
    const members = inTripOrder(memberRows);
    await checkCategory(updateSideExpense.name, db, input.tripId, input.categoryId);
    const storedSplit = splitMemberIds(stored, members);
    const kindBefore = kindOf(before);
    const wasForPayerOnly = isOnlyPayer(storedSplit, me.$id);
    const takesKinds = takesNoPoolKinds(trip, { kind: kindBefore, isForPayerOnly: wasForPayerOnly });
    const memberIds = sideSplit(updateSideExpense.name, chargedMemberIds(updateSideExpense.name, input, members, storedSplit), me.$id, takesKinds);
    // A bill that was not for the payer alone and was paid back stays so unless told otherwise, whatever the Trip's new bills do.
    const payBack = input.payBack ?? (kindBefore === null && !wasForPayerOnly ? "1" : undefined);
    const kind = billKind(updateSideExpense.name, { payBack, hide: input.hide }, { memberIds, payerId: me.$id, trip, takesKinds, before: kindBefore });
    const shares = splitEqually(input.amount, memberIds);

    const after = {
      title: input.title,
      amountSatang: input.amount,
      spentOn: input.spentOn,
      categoryId: input.categoryId,
      note: input.note,
      ...((kind !== null || kindBefore !== null) && { kind }),
    };
    const beforeFields = recordFields(before, storedSplit);
    const fields = recordFields(after, shares.map((s) => s.memberId)).flatMap(([field, value], i): FieldChange[] => {
      const old = beforeFields[i]![1];
      const same = Array.isArray(value) ? JSON.stringify(value) === JSON.stringify(old) : value === old;
      return same ? [] : [{ field, before: old as FieldChange["before"], after: value as FieldChange["after"] }];
    });
    if (fields.length === 0) return;
    // The Side expense, each share created or changed, each share dropped, and the Change history row.
    const changedShares = shares.filter((share) => stored.find((s) => s.memberId === share.memberId)?.amountSatang !== share.satang).length;
    const droppedShares = stored.filter((s) => !shares.some((share) => share.memberId === s.memberId)).length;
    // SUC-85 (ADR 0010 section 2): in a live Side payment, the amount and who shares it are locked for
    // everyone. Title, date, category and note move no money, so they stay editable.
    // Nor can it become a treat (SUC-113): the others may have paid their share already.
    if ((changedShares > 0 || droppedShares > 0 || input.amount !== before.amountSatang || kind !== kindBefore) && (await isSideExpenseLocked(db, input.tripId, input.sideExpenseId))) {
      throw new InvalidInputError(updateSideExpense.name, [{ path: "sideExpense", code: "in_payment" }]);
    }
    mustFitOneTransaction(updateSideExpense.name, 1 + changedShares + droppedShares + 1);

    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: input.sideExpenseId, data: after, transactionId });
      for (const share of shares) {
        const existing = stored.find((s) => s.memberId === share.memberId);
        if (existing && existing.amountSatang === share.satang) continue;
        if (existing) {
          await db.updateRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.sideExpenseShares,
            rowId: existing.$id,
            data: { amountSatang: share.satang },
            transactionId,
          });
        } else {
          await db.createRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.sideExpenseShares,
            rowId: ID.unique(),
            data: { tripId: input.tripId, sideExpenseId: input.sideExpenseId, memberId: share.memberId, amountSatang: share.satang },
            transactionId,
          });
        }
      }
      for (const old of stored.filter((s) => !shares.some((share) => share.memberId === s.memberId))) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenseShares, rowId: old.$id, transactionId });
      }
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "side_expense_updated", targetId: input.sideExpenseId, fields },
        transactionId,
      );
    });
  },
});

/** The Member who recorded a Side expense deletes it. The Change history keeps what it was. */
export const deleteSideExpense = defineMutation({
  name: "deleteSideExpense",
  input: z.object({ tripId: rowId, sideExpenseId: rowId }),
  authorize: async (ctx, input) => (await recorderOfOpenTrip(ctx, input.tripId, input.sideExpenseId)) !== null,
  run: async (ctx, input) => {
    const { db } = ctx;
    const [recorder, memberRows, stored] = await Promise.all([
      recorderOfOpenTrip(ctx, input.tripId, input.sideExpenseId),
      listMemberRows(db, input.tripId),
      listShareRows(db, input.sideExpenseId),
    ]);
    if (!recorder) throw new ForbiddenError(deleteSideExpense.name);
    const { me, row: before } = recorder;
    // SUC-85 (ADR 0010 section 2): a Side expense in a live Side payment is not deleted.
    if (await isSideExpenseLocked(db, input.tripId, input.sideExpenseId)) throw new InvalidInputError(deleteSideExpense.name, [{ path: "sideExpense", code: "in_payment" }]);
    const fields = recordFields(before, splitMemberIds(stored, inTripOrder(memberRows)))
      .filter(([, value]) => value !== null)
      .map(([field, value]): FieldChange => ({ field, before: value as FieldChange["before"] }));

    // Fits whenever saving it did: its shares, the Side expense and the Change history row.
    mustFitOneTransaction(deleteSideExpense.name, stored.length + 2);

    await inTransaction(db, async (transactionId) => {
      for (const share of stored) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenseShares, rowId: share.$id, transactionId });
      }
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: input.sideExpenseId, transactionId });
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "side_expense_deleted", targetId: input.sideExpenseId, fields },
        transactionId,
      );
    });
  },
});
