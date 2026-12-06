import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { FIRST_CATEGORY } from "@/domain/expense-categories";
import type { Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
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
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * Side expenses (SUC-23): a cost one Member paid for a subset of Members. It never touches the Pool
 * wallet: it is not in the Pool log and never changes the Pool wallet amount, only the Balances of the
 * Members involved. Any Member of an open Trip records one; the Member who records it is the one who
 * paid, and only they edit or delete it until the Trip is Closed. No approval, no Receipt.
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
};

export type SideExpenseForm = {
  /** Create: every Member now, in Trip order. Edit: also the Left members in the stored split. */
  members: ExpenseMember[];
  categories: ExpenseCategory[];
  defaultCategoryId: string;
  today: string;
};

export type SideExpenseInitial = {
  title: string;
  satang: Satang;
  spentOn: string;
  categoryId: string;
  note?: string;
  /** The stored split. The form sends one `member` per chosen person, never "all". */
  memberIds: string[];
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
    // The viewer may write: the Trip takes changes and they aren't a Left member (read-only, SUC-26).
    isOpen: trip !== null && acceptsChanges(trip) && me !== null && !isLeftMember(me),
  };
}

type Loaded = Awaited<ReturnType<typeof loadTrip>> & { me: MemberRow };

/** The payer is owed the total less their own share (if any); anyone else in the split owes their share. */
function forViewer(row: SideExpenseRow, shares: readonly SideExpenseShareRow[], viewerId: string): SideExpenseForViewer {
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
  };
}

function formBase(t: Loaded, categoryId: string): SideExpenseForm {
  return {
    members: t.members.map((m) => memberRef(m.$id, t.members, t.me.$id)),
    categories: t.categories,
    defaultCategoryId: categoryId,
    today: bangkokToday(),
  };
}

/** A Trip's Side expenses, newest day first, for its Members only (null for anyone else). */
export async function listSideExpensesFor(ctx: Ctx, tripId: string): Promise<{ sideExpenses: SideExpenseView[]; canRecord: boolean } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [t, rows, shares] = await Promise.all([loadTrip(ctx, tripId), listSideExpenseRows(ctx.db, tripId), listSideExpenseShareRowsOfTrip(ctx.db, tripId)]);
  const { me } = t;
  if (!me) return null;
  const sideExpenses = rows
    .toSorted((a, b) => b.spentOn.localeCompare(a.spentOn) || b.$createdAt.localeCompare(a.$createdAt))
    .map((row) => toView(row, shares.filter((s) => s.sideExpenseId === row.$id), { ...t, me }));
  return { sideExpenses, canRecord: t.isOpen };
}

/**
 * One Side expense, for the Trip's Members only, with the edit form for whoever may manage it. Null
 * otherwise. `canRecord`: the Trip still accepts changes (not Closed or archived).
 */
export async function getSideExpenseFor(
  ctx: Ctx,
  tripId: string,
  sideExpenseId: string,
): Promise<{ sideExpense: SideExpenseView; canRecord: boolean; form: (SideExpenseForm & { initial: SideExpenseInitial }) | null } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(sideExpenseId).success) return null;
  const [t, row, shares] = await Promise.all([loadTrip(ctx, tripId), getSideExpenseRow(ctx.db, tripId, sideExpenseId), listShareRows(ctx.db, sideExpenseId)]);
  const { me } = t;
  if (!me || !row) return null;
  const loaded = { ...t, me };
  const sideExpense = toView(row, shares, loaded);
  if (!sideExpense.canManage) return { sideExpense, canRecord: t.isOpen, form: null };
  const base = formBase(loaded, row.categoryId);
  const leftInSplit = sideExpense.shares.map((s) => s.member).filter((m) => m.isLeft);
  return {
    sideExpense,
    canRecord: t.isOpen,
    form: {
      ...base,
      members: [...base.members, ...leftInSplit],
      initial: {
        title: sideExpense.title,
        satang: row.amountSatang,
        spentOn: row.spentOn,
        categoryId: row.categoryId,
        ...(row.note ? { note: row.note } : {}),
        memberIds: sideExpense.shares.map((s) => s.member.memberId),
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

/** The split, refused when the payer is the only one in it: nobody would owe anything. */
function sideSplit(mutation: string, chargedIds: string[], payerId: string): string[] {
  if (chargedIds.length === 1 && chargedIds[0] === payerId) throw new InvalidInputError(mutation, [{ path: "member", code: "only_payer" }]);
  return chargedIds;
}

/** The stored record's fields, in the order the Change history shows them. */
function recordFields(e: { title: string | null; amountSatang: number; spentOn: string; categoryId: string; note: string | null }, chargedTo: string[]) {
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

/** Any Member of an open Trip records a Side expense they paid. */
export const recordSideExpense = defineMutation({
  name: "recordSideExpense",
  input: recordInput,
  authorize: async (ctx, input) => (await memberOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ sideExpenseId: string }> => {
    const { db } = ctx;
    // Re-read just before writing: the actor may have been removed, or the Trip closed.
    const me = await memberOfOpenTrip(ctx, input.tripId);
    if (!me) throw new ForbiddenError(recordSideExpense.name);
    const members = inTripOrder(await listMemberRows(db, input.tripId));
    await checkCategory(recordSideExpense.name, db, input.tripId, input.categoryId);
    const shares = splitEqually(input.amount, sideSplit(recordSideExpense.name, chargedMemberIds(recordSideExpense.name, input, members), me.$id));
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
    const [recorder, memberRows, stored] = await Promise.all([
      recorderOfOpenTrip(ctx, input.tripId, input.sideExpenseId),
      listMemberRows(db, input.tripId),
      listShareRows(db, input.sideExpenseId),
    ]);
    if (!recorder) throw new ForbiddenError(updateSideExpense.name);
    const { me, row: before } = recorder;
    const members = inTripOrder(memberRows);
    await checkCategory(updateSideExpense.name, db, input.tripId, input.categoryId);
    const storedSplit = splitMemberIds(stored, members);
    const shares = splitEqually(
      input.amount,
      sideSplit(updateSideExpense.name, chargedMemberIds(updateSideExpense.name, input, members, storedSplit), me.$id),
    );

    const after = { title: input.title, amountSatang: input.amount, spentOn: input.spentOn, categoryId: input.categoryId, note: input.note };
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
    if ((changedShares > 0 || droppedShares > 0 || input.amount !== before.amountSatang) && (await isSideExpenseLocked(db, input.tripId, input.sideExpenseId))) {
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
