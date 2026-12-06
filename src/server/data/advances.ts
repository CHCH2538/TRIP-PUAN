import "server-only";
import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import { bangkokToday } from "@/domain/trip-phase";
import { getStrings } from "@/strings";
import { advanceApproversOf, membersWhenRecorded, type AdvanceApprovers, type ApproverRoles } from "./advance-approvers";
import { listRepaymentRows, repaidSatangOf, type RepaymentRow } from "./advance-repayments";
import { addChange, type FieldChange } from "./change-history";
import { cancelHolderRequestOnLock } from "./holder-request-lock";
import { listClaimedAt } from "./claims";
import { actorMemberRow, isLeftMember, listMemberRows, poolWalletRoles, writerMemberRow } from "./collections";
import { bahtAmount, choice, requiredText, spentOn } from "./fields";
import { shownName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { mayEditRecord, originOf } from "./record-origin";
import {
  chargedMemberIds,
  checkCategory,
  expenseFields,
  inTransaction,
  inTripOrder,
  isAdvanceRow,
  isChargedToAll,
  listAllExpenseRows,
  listAllShareRowsOfTrip,
  listCategories,
  listShareRows,
  mustFitOneTransaction,
  noOneChosen,
  planExpenseUpdate,
  recordFields,
  shareWrites,
  someoneChosen,
  splitMemberIds,
  stageShares,
  type ExpenseCategory,
  type ExpenseMember,
  type ExpenseRow,
  type MemberRow,
  type ShareRow,
} from "./pool-expenses";
import { canAttachReceiptFor, receiptViewOf, type ReceiptView } from "./receipts";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * Advances (SUC-22): a Pool expense a Member paid with their own money, which the Pool wallet owes back
 * once approved. Stored as a pool_expenses row with `paidByMemberId` set, split with splitEqually like
 * any Pool expense (pool-expenses.ts), so its shares are pool_expense_shares rows.
 *
 * - Any Member of an open Trip records one; it waits (`pending`) and counts nowhere until approved.
 * - The Trip creator or Money holder approves it, or rejects it with a reason. Never the payer:
 *   nobody approves money owed to themselves. When the payer is both, any other Member does
 *   (advance-approvers.ts, the one rule). Only a Member who had joined when it was recorded (SUC-60).
 * - Until approved, only the payer edits or deletes it (editing a rejected one sends it back to wait).
 *   Once approved, only the Trip creator or Money holder does, again never the payer.
 * - An approved Advance is not money out of the Pool wallet (the Member's own money paid). It is cleared
 *   at the Settlement, or earlier by the Money holder: that repayment IS money out (advance-repayments.ts).
 *
 * Every mutation reads who the actor is again inside `run`, just before writing, and writes the change
 * and its Change history row in one transaction. Balances read Advances through listApprovedAdvanceRecords
 * (balance.ts, SUC-24).
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

export type AdvanceStatus = "pending" | "approved" | "rejected";

export type AdvanceRow = ExpenseRow & {
  paidByMemberId: string;
  advanceStatus: AdvanceStatus;
  decidedByMemberId?: string | null;
  decidedByName?: string | null;
  decidedAt?: string | null;
  rejectReason?: string | null;
  // SUC-21's Receipt columns (receiptFileId, receiptWaivedAt) come with ExpenseRow.
};

/** PM decision (SUC-22): an Advance is approved, and so ever counts, only with a Receipt or a waiver. */
export const hasReceiptOrWaiver = (row: Pick<AdvanceRow, "receiptFileId" | "receiptWaivedAt">): boolean =>
  Boolean(row.receiptFileId) || Boolean(row.receiptWaivedAt);

const asAdvance = (row: ExpenseRow): AdvanceRow | null => (isAdvanceRow(row) ? (row as AdvanceRow) : null);

/** An Advance of this Trip, or null (also a Pool expense, or one of another Trip). */
async function getAdvanceRow(db: Db, tripId: string, expenseId: string): Promise<AdvanceRow | null> {
  try {
    const row = await db.getRow<ExpenseRow>({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId });
    return row.tripId === tripId ? asAdvance(row) : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

async function repaymentsOf(db: Db, tripId: string, expenseId: string): Promise<RepaymentRow[]> {
  return (await listRepaymentRows(db, tripId)).filter((r) => r.expenseId === expenseId);
}

// ---------------------------------------------------------------- who may do what

type Standing = {
  me: MemberRow;
  /** The Trip creator or the Money holder. */
  isManager: boolean;
  isHolder: boolean;
  roles: ApproverRoles;
};

/**
 * The actor in a Trip they belong to, haven't left (SUC-26), and that takes changes (not Closed, not
 * archived), or null. Read in `authorize` and again in `run`.
 */
async function standingIn(ctx: Ctx, tripId: string): Promise<Standing | null> {
  if (!ctx.actor) return null;
  const [trip, me, { holderId }] = await Promise.all([getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId), poolWalletRoles(ctx.db, tripId)]);
  if (!trip || !acceptsChanges(trip) || !me) return null;
  const isHolder = me.$id === holderId;
  return { me, isHolder, isManager: isHolder || me.userId === trip.creatorUserId, roles: { creatorUserId: trip.creatorUserId, holderId } };
}

/** Who decides this Advance: advanceApproversOf, among the Members who had joined when it was recorded (SUC-60). */
const approversOfAdvance = (advance: AdvanceRow, members: readonly MemberRow[], claimedAt: ReadonlyMap<string, string>, roles: ApproverRoles): AdvanceApprovers =>
  advanceApproversOf(advance.paidByMemberId, membersWhenRecorded(advance.$createdAt, members, claimedAt), roles);

type StandingOn = Standing & {
  advance: AdvanceRow;
  /** The actor approves or rejects this Advance (advanceApproversOf), whatever its status. */
  isApprover: boolean;
};

/** The actor and the Advance, as they are now. Read in `authorize` and again in `run`. */
async function standingOn(ctx: Ctx, tripId: string, expenseId: string): Promise<StandingOn | null> {
  const [standing, advance, members, claimedAt] = await Promise.all([
    standingIn(ctx, tripId),
    getAdvanceRow(ctx.db, tripId, expenseId),
    listMemberRows(ctx.db, tripId),
    listClaimedAt(ctx.db, tripId),
  ]);
  if (!standing || !advance) return null;
  const isApprover = approversOfAdvance(advance, members, claimedAt, standing.roles).memberIds.includes(standing.me.$id);
  return { ...standing, advance, isApprover };
}

const isPayer = (s: StandingOn) => s.advance.paidByMemberId === s.me.$id;

/** Edit or delete: the payer until it is approved; after that the Trip creator or Money holder, not the payer. */
const mayChange = (s: StandingOn) => (s.advance.advanceStatus === "approved" ? s.isManager && !isPayer(s) : isPayer(s));
/** Approve or reject: a waiting Advance, by one of its approvers (never the payer). */
const mayDecide = (s: StandingOn) => s.advance.advanceStatus === "pending" && s.isApprover;
/**
 * SUC-89: through an AI app, only an Advance that same person added through that same app
 * (record-origin.ts), so an approver never decides one there. In the app: always true. In the
 * `authorize` of edit, delete, approve and reject.
 */
const mayEditHere = (ctx: Ctx, s: StandingOn) => mayEditRecord(ctx, s.advance, s.me.$id);
/** Pay back early: an approved Advance, by the Money holder, never their own (the Settlement settles that one). */
const mayRepay = (s: StandingOn) => s.advance.advanceStatus === "approved" && s.isHolder && !isPayer(s);

/**
 * What a viewer saw of an Advance: its fields, split, status, Receipt and what was paid back. The page
 * binds it into approve, reject, edit, delete and pay back; `run` refuses (`version` / `changed`) when the
 * Advance moved on since, so nobody approves or changes an amount they never saw.
 */
export function advanceVersionOf(
  advance: AdvanceRow,
  shares: readonly Pick<ShareRow, "memberId" | "amountSatang">[],
  repayments: readonly Pick<RepaymentRow, "amountSatang">[],
): string {
  const parts = [
    advance.title,
    advance.amountSatang,
    advance.spentOn,
    advance.categoryId,
    advance.note ?? "",
    advance.advanceStatus,
    advance.receiptFileId ?? "",
    advance.receiptWaivedAt ?? "",
    shares.map((s) => `${s.memberId}:${s.amountSatang}`).toSorted(),
    repayments.length,
    repaidSatangOf(repayments),
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

function mustBeAsSeen(mutation: string, seen: string, now: string): void {
  if (seen !== now) throw new InvalidInputError(mutation, [{ path: "version", code: "changed" }]);
}

const invalid = (mutation: string, path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);
const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/** A transaction whose fixed Change history row ID was taken a moment ago: someone else got there first. */
async function onceOnly(mutation: string, write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (isConflict(error)) throw new ForbiddenError(mutation);
    throw error;
  }
}

/** The stored fields as the Change history records them, with nothing empty. */
const storedFields = (fields: ReturnType<typeof recordFields>, side: "before" | "after"): FieldChange[] =>
  fields.filter(([, value]) => value !== null).map(([field, value]) => ({ field, [side]: value as FieldChange["after"] }));

// ---------------------------------------------------------------- mutations

const advanceInput = z.object({ tripId: rowId, ...expenseFields }).refine(someoneChosen, noOneChosen());
/** advanceVersionOf, as the viewer's screen had it. */
const version = z.string().regex(/^[0-9a-f]{16}$/);
const advanceUpdateInput = z.object({ tripId: rowId, expenseId: rowId, version, ...expenseFields }).refine(someoneChosen, noOneChosen());
const oneAdvance = z.object({ tripId: rowId, expenseId: rowId });
/** An action on an Advance someone is looking at: approve, reject, edit, delete, pay back. */
const seenAdvance = oneAdvance.extend({ version });

/** S11 "I paid with my own money": any Member of an open Trip records an Advance they paid. It waits for approval. */
export const recordAdvance = defineMutation({
  name: "recordAdvance",
  input: advanceInput,
  authorize: async (ctx, input) => (await standingIn(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ expenseId: string }> => {
    const { db } = ctx;
    const now = await standingIn(ctx, input.tripId);
    if (!now) throw new ForbiddenError(recordAdvance.name);
    const members = inTripOrder(await listMemberRows(db, input.tripId));
    await checkCategory(recordAdvance.name, db, input.tripId, input.categoryId);
    const shares = splitEqually(input.amount, chargedMemberIds(recordAdvance.name, input, members));
    // The Advance, one row per share, and the Change history row.
    mustFitOneTransaction(recordAdvance.name, 1 + shares.length + 1);

    const expenseId = ID.unique();
    const data = {
      tripId: input.tripId,
      title: input.title,
      amountSatang: input.amount,
      spentOn: input.spentOn,
      categoryId: input.categoryId,
      note: input.note,
      recordedByMemberId: now.me.$id,
      paidByMemberId: now.me.$id,
      advanceStatus: "pending",
    };
    // The Receipt is attached afterwards, on the expense, through SUC-21's attachReceipt.
    await inTransaction(db, async (transactionId) => {
      // SUC-89: through an AI app, the row also keeps where it came from (record-origin.ts).
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId, data: { ...data, ...originOf(ctx, now.me.$id) }, transactionId });
      await stageShares(db, { tripId: input.tripId, expenseId }, shares, [], transactionId);
      const fields = storedFields(recordFields(data, shares.map((s) => s.memberId)), "after");
      await addChange(
        db,
        { tripId: input.tripId, memberId: now.me.$id, memberName: now.me.name, action: "advance_recorded", targetId: expenseId, fields },
        transactionId,
      );
    });
    return { expenseId };
  },
});

/**
 * Edit an Advance: the payer while it waits or after it was rejected (a rejected one goes back to wait);
 * once approved, the Trip creator or Money holder. Never below what was already paid back.
 */
export const updateAdvance = defineMutation({
  name: "updateAdvance",
  input: advanceUpdateInput,
  authorize: async (ctx, input) => {
    const s = await standingOn(ctx, input.tripId, input.expenseId);
    return s !== null && mayChange(s) && mayEditHere(ctx, s);
  },
  run: async (ctx, input): Promise<{ resubmitted: boolean }> => {
    const { db } = ctx;
    const now = await standingOn(ctx, input.tripId, input.expenseId);
    if (!now || !mayChange(now)) throw new ForbiddenError(updateAdvance.name);
    const { advance, me } = now;
    const [memberRows, stored, repayments] = await Promise.all([
      listMemberRows(db, input.tripId),
      listShareRows(db, input.expenseId),
      repaymentsOf(db, input.tripId, input.expenseId),
    ]);
    mustBeAsSeen(updateAdvance.name, input.version, advanceVersionOf(advance, stored, repayments));
    await checkCategory(updateAdvance.name, db, input.tripId, input.categoryId);
    if (input.amount < repaidSatangOf(repayments)) throw invalid(updateAdvance.name, "amount", "below_repaid");
    const { after, shares, fields } = planExpenseUpdate(updateAdvance.name, input, advance, stored, inTripOrder(memberRows));
    if (fields.length === 0) return { resubmitted: false };
    const resubmit = advance.advanceStatus === "rejected";
    const status = resubmit ? { advanceStatus: "pending", decidedByMemberId: null, decidedByName: null, decidedAt: null, rejectReason: null } : {};
    const changed: FieldChange[] = resubmit ? [...fields, { field: "advanceStatus", before: "rejected", after: "pending" }] : fields;
    mustFitOneTransaction(updateAdvance.name, 1 + shareWrites(shares, stored) + 1);

    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: input.expenseId, data: { ...after, ...status }, transactionId });
      await stageShares(db, { tripId: input.tripId, expenseId: input.expenseId }, shares, stored, transactionId);
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "advance_updated", targetId: input.expenseId, fields: changed },
        transactionId,
      );
    });
    return { resubmitted: resubmit };
  },
});

/**
 * Delete an Advance: the same people as editing it. Not once any of it was paid back. Returns its
 * Receipt photo's file ID, for the caller to remove once the delete is saved (as deletePoolExpense).
 */
export const deleteAdvance = defineMutation({
  name: "deleteAdvance",
  input: seenAdvance,
  authorize: async (ctx, input) => {
    const s = await standingOn(ctx, input.tripId, input.expenseId);
    return s !== null && mayChange(s) && mayEditHere(ctx, s);
  },
  run: async (ctx, input): Promise<{ receiptFileId: string | null }> => {
    const { db } = ctx;
    const now = await standingOn(ctx, input.tripId, input.expenseId);
    if (!now || !mayChange(now)) throw new ForbiddenError(deleteAdvance.name);
    const { advance, me } = now;
    const [memberRows, stored, repayments] = await Promise.all([
      listMemberRows(db, input.tripId),
      listShareRows(db, input.expenseId),
      repaymentsOf(db, input.tripId, input.expenseId),
    ]);
    mustBeAsSeen(deleteAdvance.name, input.version, advanceVersionOf(advance, stored, repayments));
    if (repayments.length > 0) throw invalid(deleteAdvance.name, "expenseId", "repaid");
    const fields = [
      ...storedFields(recordFields(advance, splitMemberIds(stored, inTripOrder(memberRows))), "before"),
      { field: "advanceStatus", before: advance.advanceStatus },
    ];
    // Fits whenever saving it did: its shares, the Advance and the Change history row.
    mustFitOneTransaction(deleteAdvance.name, stored.length + 2);

    await inTransaction(db, async (transactionId) => {
      for (const share of stored) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenseShares, rowId: share.$id, transactionId });
      }
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: input.expenseId, transactionId });
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "advance_deleted", targetId: input.expenseId, fields },
        transactionId,
      );
    });
    return { receiptFileId: advance.receiptFileId ?? null };
  },
});

/**
 * The Change history row ID of the next decision on an Advance: the Advance plus how many decisions it
 * already has. Two decisions at once read the same count, so the second write is a 409 and rolls back.
 */
async function nextDecisionId(db: Db, tripId: string, expenseId: string): Promise<string> {
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [
      Query.equal("tripId", tripId),
      Query.equal("targetId", expenseId),
      Query.equal("action", ["advance_approved", "advance_rejected"]),
      Query.select(["$id"]),
      Query.limit(1000),
    ],
    total: false,
  });
  return `${expenseId}-d${rows.length}`;
}

async function decide(ctx: Ctx, mutation: string, input: { tripId: string; expenseId: string; version: string; reason?: string }): Promise<void> {
  const { db } = ctx;
  const now = await standingOn(ctx, input.tripId, input.expenseId);
  if (!now || !mayDecide(now)) throw new ForbiddenError(mutation);
  const { me } = now;
  const approved = input.reason === undefined;
  const status: AdvanceStatus = approved ? "approved" : "rejected";
  const changeId = await nextDecisionId(db, input.tripId, input.expenseId);
  await onceOnly(mutation, () =>
    inTransaction(db, async (transactionId) => {
      // First the one-time Change history row: a second decision at the same moment fails here.
      await addChange(
        db,
        {
          rowId: changeId,
          tripId: input.tripId,
          memberId: me.$id,
          memberName: me.name,
          action: approved ? "advance_approved" : "advance_rejected",
          targetId: input.expenseId,
          fields: [{ field: "advanceStatus", before: "pending", after: status }],
          ...(input.reason !== undefined && { reason: input.reason }),
        },
        transactionId,
      );
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolExpenses,
        rowId: input.expenseId,
        data: {
          advanceStatus: status,
          decidedByMemberId: me.$id,
          decidedByName: me.name.slice(0, 80),
          decidedAt: new Date().toISOString(),
          rejectReason: input.reason ?? null,
        },
        transactionId,
      });
      // Audit L6: what the approver saw is checked here, after the decision is staged. An edit saved
      // before this read shows here; one saved after it changes the staged row, so Appwrite refuses the
      // commit. Either way nobody approves an amount, split or Receipt they never saw.
      const [advance, shares, repayments] = await Promise.all([
        getAdvanceRow(db, input.tripId, input.expenseId),
        listShareRows(db, input.expenseId),
        repaymentsOf(db, input.tripId, input.expenseId),
      ]);
      if (!advance) throw new ForbiddenError(mutation);
      mustBeAsSeen(mutation, input.version, advanceVersionOf(advance, shares, repayments));
      // Checked on the Advance as it is now: no Receipt and no waiver, no approval. Rejecting is fine.
      if (approved && !hasReceiptOrWaiver(advance)) throw invalid(mutation, "receipt", "receipt-required");
    }),
  );
}

/**
 * S14: the Trip creator or Money holder approves a waiting Advance (not their own). From now on it
 * counts. Refused (`receipt` / `receipt-required`) while it has neither a Receipt nor a waiver.
 */
export const approveAdvance = defineMutation({
  name: "approveAdvance",
  input: seenAdvance,
  authorize: async (ctx, input) => {
    const s = await standingOn(ctx, input.tripId, input.expenseId);
    return s !== null && mayDecide(s) && mayEditHere(ctx, s);
  },
  run: (ctx, input): Promise<void> => decide(ctx, "approveAdvance", input),
});

/** S14: the Trip creator or Money holder rejects a waiting Advance (not their own), with a reason of 1–200 characters. */
export const rejectAdvance = defineMutation({
  name: "rejectAdvance",
  input: seenAdvance.extend({ reason: requiredText(200) }),
  authorize: async (ctx, input) => {
    const s = await standingOn(ctx, input.tripId, input.expenseId);
    return s !== null && mayDecide(s) && mayEditHere(ctx, s);
  },
  run: (ctx, input): Promise<void> => decide(ctx, "rejectAdvance", input),
});

/**
 * The Money holder pays an approved Advance back before the Settlement, and records the transfer: money
 * out of the Pool wallet, in the Pool log. Never more than is still owed on it. Two repayments at once
 * read the same count of earlier ones and share a Change history row ID: the second rolls back.
 */
export const recordAdvanceRepayment = defineMutation({
  name: "recordAdvanceRepayment",
  input: seenAdvance.extend({
    amount: bahtAmount,
    paidOn: spentOn,
    method: choice(["transfer", "cash"]),
    note: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((note) => note || null),
  }),
  authorize: async (ctx, input) => {
    const s = await standingOn(ctx, input.tripId, input.expenseId);
    return s !== null && mayRepay(s);
  },
  run: async (ctx, input): Promise<{ repaymentId: string; owedSatang: Satang }> => {
    const { db } = ctx;
    const now = await standingOn(ctx, input.tripId, input.expenseId);
    if (!now || !mayRepay(now)) throw new ForbiddenError(recordAdvanceRepayment.name);
    const { advance, me } = now;
    const [earlier, shares] = await Promise.all([repaymentsOf(db, input.tripId, input.expenseId), listShareRows(db, input.expenseId)]);
    mustBeAsSeen(recordAdvanceRepayment.name, input.version, advanceVersionOf(advance, shares, earlier));
    const owed = advance.amountSatang - repaidSatangOf(earlier);
    if (input.amount > owed) throw invalid(recordAdvanceRepayment.name, "amount", "more_than_owed");

    const repaymentId = ID.unique();
    await onceOnly(recordAdvanceRepayment.name, () =>
      inTransaction(db, async (transactionId) => {
        await addChange(
          db,
          {
            rowId: `${input.expenseId}-r${earlier.length}`,
            tripId: input.tripId,
            memberId: me.$id,
            memberName: me.name,
            action: "advance_repaid",
            targetId: input.expenseId,
            fields: [
              { field: "amountSatang", after: input.amount, memberId: advance.paidByMemberId },
              { field: "paidOn", after: input.paidOn },
              { field: "method", after: input.method },
              ...(input.note ? [{ field: "note", after: input.note }] : []),
            ],
          },
          transactionId,
        );
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.advanceRepayments,
          rowId: repaymentId,
          data: {
            tripId: input.tripId,
            expenseId: input.expenseId,
            memberId: advance.paidByMemberId,
            amountSatang: input.amount,
            paidOn: input.paidOn,
            recordedByMemberId: me.$id,
            method: input.method,
            note: input.note,
          },
          transactionId,
        });
        await cancelHolderRequestOnLock(db, input.tripId, transactionId);
      }),
    );
    return { repaymentId, owedSatang: owed - input.amount };
  },
});

// ---------------------------------------------------------------- reads

function memberRef(memberId: string, members: readonly MemberRow[], viewerId: string): ExpenseMember {
  const row = members.find((m) => m.$id === memberId);
  if (!row) return { memberId, displayName: getStrings().account.formerMember, isLeft: true };
  return { memberId, displayName: row.name, ...(memberId === viewerId && { isViewer: true }), ...(isLeftMember(row) && { isLeft: true }) };
}

const categoryOf = (categories: readonly ExpenseCategory[], categoryId: string): ExpenseCategory =>
  categories.find((c) => c.categoryId === categoryId) ?? { categoryId, name: getStrings().expenses.categories.other };

/**
 * Who approves an Advance, as the screens say it (advanceApproversOf):
 * - `named`: the Trip creator, then the Money holder, by name (never the payer);
 * - `anyOtherMember`: the payer is both, so any other Member;
 * - `nobody`: the payer is both and nobody else can (a Trip of one Member): it can't be approved yet.
 */
export type ApproversView = { kind: "named"; names: string[] } | { kind: "anyOtherMember" } | { kind: "nobody" };

function approversViewOf(payerId: string, members: readonly MemberRow[], roles: ApproverRoles): ApproversView {
  const { memberIds, anyOtherMember } = advanceApproversOf(payerId, members, roles);
  if (memberIds.length === 0) return { kind: "nobody" };
  if (anyOtherMember) return { kind: "anyOtherMember" };
  return { kind: "named", names: memberIds.flatMap((id) => members.find((m) => m.$id === id)?.name ?? []) };
}

export type NewAdvanceForm = {
  members: ExpenseMember[];
  categories: ExpenseCategory[];
  defaultCategoryId: string;
  today: string;
  /** Who will approve it: the viewer is the payer. */
  approvers: ApproversView;
  /** The Trip creator or the Money holder: the "who paid" switch to S11, and "เพิ่มหมวด". */
  isCreatorOrHolder: boolean;
};

/** S11 "I paid with my own money": the form's props, for any Member of an open Trip (null otherwise). */
export async function getNewAdvanceFor(ctx: Ctx, tripId: string): Promise<NewAdvanceForm | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const now = await standingIn(ctx, tripId);
  if (!now) return null;
  const [members, categories] = await Promise.all([listMemberRows(ctx.db, tripId), listCategories(ctx.db, tripId)]);
  return {
    members: inTripOrder(members).map((m) => memberRef(m.$id, members, now.me.$id)),
    categories,
    defaultCategoryId: categories[0]!.categoryId,
    today: bangkokToday(),
    approvers: approversViewOf(now.me.$id, inTripOrder(members), now.roles),
    isCreatorOrHolder: now.isManager,
  };
}

/** True when the actor may record an Advance: any Member of an open Trip (the Pool log shows the way in). */
export async function canRecordAdvanceFor(ctx: Ctx, tripId: string): Promise<boolean> {
  return rowId.safeParse(tripId).success && (await standingIn(ctx, tripId)) !== null;
}

/** True once an edit of this Advance is in the Change history: "แก้ไขแล้ว". */
async function isEditedAdvance(db: Db, tripId: string, expenseId: string): Promise<boolean> {
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [
      Query.equal("tripId", tripId),
      Query.equal("targetId", expenseId),
      Query.equal("action", "advance_updated"),
      Query.select(["$id"]),
      Query.limit(1),
    ],
    total: false,
  });
  return rows.length > 0;
}

export type PendingAdvance = {
  expenseId: string;
  title: string;
  satang: Satang;
  spentOn: string;
  category: ExpenseCategory;
  note?: string;
  paidBy: ExpenseMember;
  recordedAt: string;
  shareCount: number;
  chargedToAll: boolean;
  /** The viewer is one of its approvers: never on their own Advance, which someone else decides. */
  canDecide: boolean;
  /** Approving needs a Receipt or a waiver; without either it can only be rejected. */
  hasReceiptOrWaiver: boolean;
  /** Each share in Trip order, for "หาร 2 คน · คนละ ฿250". */
  shares: Array<{ memberId: string; satang: Satang }>;
  /** The Receipt photo (the Members-only image route), or null. */
  receipt: ReceiptView["receipt"];
  /** No photo needed: the Trip creator or Money holder waived it. */
  receiptWaived: boolean;
  /** Bind into approve and reject: refused if the Advance changed since this was read. */
  version: string;
};

/**
 * S14 "Advances to approve": the waiting Advances, oldest first, in an open Trip. The Trip creator and
 * the Money holder get every one (their own too, never to decide). Any other Member who approves
 * someone's Advances here (every other Member, when one person is both) gets those they decide, and an
 * empty list once none wait. Null for everyone else.
 */
export async function listPendingAdvancesFor(ctx: Ctx, tripId: string): Promise<PendingAdvance[] | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const now = await standingIn(ctx, tripId);
  if (!now) return null;
  const { db } = ctx;
  const [rows, memberRows, categories, claimedAt] = await Promise.all([
    listAllExpenseRows(db, tripId),
    listMemberRows(db, tripId),
    listCategories(db, tripId),
    listClaimedAt(db, tripId),
  ]);
  // S14 opens for whoever decides someone's Advances; each Advance then counts only who had joined when it was recorded.
  const decidesFor = (payerId: string) => advanceApproversOf(payerId, memberRows, now.roles).memberIds.includes(now.me.$id);
  if (!now.isManager && !memberRows.some((m) => decidesFor(m.$id))) return null;
  const decides = (a: AdvanceRow) => approversOfAdvance(a, memberRows, claimedAt, now.roles).memberIds.includes(now.me.$id);
  const pending = rows
    .map(asAdvance)
    .filter((a): a is AdvanceRow => a?.advanceStatus === "pending" && (now.isManager || decides(a)))
    .toSorted((a, b) => a.$createdAt.localeCompare(b.$createdAt));
  const members = inTripOrder(memberRows);
  // One read of the Trip's shares, not one per Advance (SUC-65).
  const [tripShares, repayments] = await Promise.all([listAllShareRowsOfTrip(db, tripId), listRepaymentRows(db, tripId)]);
  const shares = pending.map((a) => tripShares.filter((s) => s.expenseId === a.$id));
  return pending.map((a, i) => ({
    expenseId: a.$id,
    title: a.title,
    satang: a.amountSatang,
    spentOn: a.spentOn,
    category: categoryOf(categories, a.categoryId),
    ...(a.note ? { note: a.note } : {}),
    paidBy: memberRef(a.paidByMemberId, members, now.me.$id),
    recordedAt: a.$createdAt,
    shareCount: shares[i]!.length,
    chargedToAll: isChargedToAll(shares[i]!, members),
    canDecide: decides(a),
    hasReceiptOrWaiver: hasReceiptOrWaiver(a),
    shares: splitMemberIds(shares[i]!, members).map((memberId) => ({ memberId, satang: shares[i]!.find((s) => s.memberId === memberId)!.amountSatang })),
    receipt: receiptViewOf(a, members).receipt,
    receiptWaived: Boolean(a.receiptWaivedAt),
    version: advanceVersionOf(a, shares[i]!, repayments.filter((r) => r.expenseId === a.$id)),
  }));
}

export type MyAdvance = {
  expenseId: string;
  title: string;
  satang: Satang;
  category: ExpenseCategory;
  /** Always the viewer. */
  paidBy: ExpenseMember;
  recordedAt: string;
  shareCount: number;
  status: AdvanceStatus;
  /** Paid back early by the Money holder so far: 0 unless approved. */
  repaidSatang: Satang;
};

/**
 * "สำรองจ่ายของฉัน": the Advances the viewer paid, any status, newest first. Only their own, whoever
 * they are: another Member's waiting or rejected Advance never leaves the server through here. Read-only,
 * so it still lists them on a Closed or archived Trip. Null for anyone who isn't a Member.
 */
export async function listMyAdvancesFor(ctx: Ctx, tripId: string): Promise<MyAdvance[] | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const { db } = ctx;
  const [{ rows }, categories, repayments, tripShares] = await Promise.all([
    db.listRows<ExpenseRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.poolExpenses,
      queries: [Query.equal("tripId", tripId), Query.equal("paidByMemberId", me.$id), Query.limit(5000)],
      total: false,
    }),
    listCategories(db, tripId),
    listRepaymentRows(db, tripId),
    // One read of the Trip's shares, not one per Advance (SUC-65).
    listAllShareRowsOfTrip(db, tripId),
  ]);
  // Checked again here, so nothing but the viewer's own Advances can reach the page.
  const mine = rows
    .map(asAdvance)
    .filter((a): a is AdvanceRow => a?.paidByMemberId === me.$id)
    .toSorted((a, b) => b.$createdAt.localeCompare(a.$createdAt));
  const shares = mine.map((a) => tripShares.filter((s) => s.expenseId === a.$id));
  return mine.map((a, i) => ({
    expenseId: a.$id,
    title: a.title,
    satang: a.amountSatang,
    category: categoryOf(categories, a.categoryId),
    paidBy: memberRef(me.$id, [me], me.$id),
    recordedAt: a.$createdAt,
    shareCount: shares[i]!.length,
    status: a.advanceStatus,
    repaidSatang: repaidSatangOf(repayments.filter((r) => r.expenseId === a.$id)),
  }));
}

export type AdvanceView = {
  advance: {
    expenseId: string;
    title: string;
    satang: Satang;
    spentOn: string;
    category: ExpenseCategory;
    note?: string;
    paidBy: ExpenseMember;
    recordedAt: string;
    status: AdvanceStatus;
    /** Current Members in Trip order, then any Left member in the split. */
    shares: Array<{ member: ExpenseMember; satang: Satang }>;
    chargedToAll: boolean;
    /** Who approved or rejected it, when, and (rejected) why. */
    decision?: { byName: string; at: string; reason?: string };
    /** Paid back early by the Money holder, oldest first. */
    repayments: Array<{
      repaymentId: string;
      satang: Satang;
      paidOn: string;
      recordedBy: ExpenseMember;
      /** Missing on a repayment recorded before it was stored. */
      method?: "transfer" | "cash";
      note?: string;
    }>;
    /** What the Pool wallet still owes on it: the amount less every repayment. */
    owedSatang: Satang;
    /** An edit of it is in the Change history. */
    isEdited: boolean;
  } & ReceiptView;
  /** The signed-in Member. */
  viewer: ExpenseMember;
  /** Who approves it. */
  approvers: ApproversView;
  /** The edit form's props, for whoever may edit it now (`canEdit`); null otherwise. */
  form: {
    /** Members in Trip order, then any Left member in the stored split. */
    members: ExpenseMember[];
    categories: ExpenseCategory[];
    defaultCategoryId: string;
    today: string;
    initial: { title: string; satang: Satang; spentOn: string; categoryId: string; note?: string; chargedTo: "all" | string[] };
    /** The Trip creator or the Money holder: "เพิ่มหมวด". */
    canAddCategory: boolean;
  } | null;
  /** Attach or replace the Receipt (SUC-21): its recorder, the Trip creator or Money holder, until approved. */
  canAttachReceipt: boolean;
  /** Waive it: the Trip creator or Money holder, not the payer, until approved, while it has neither photo nor waiver. */
  canWaiveReceipt: boolean;
  canEdit: boolean;
  /** Not once any of it was paid back. */
  canDelete: boolean;
  /** Approve or reject. Approving also needs `hasReceiptOrWaiver`; rejecting doesn't. */
  canDecide: boolean;
  hasReceiptOrWaiver: boolean;
  /** The Money holder, while something is still owed. */
  canRepay: boolean;
  /** Bind into approve, reject, edit, delete and pay back: refused if the Advance changed since this was read. */
  version: string;
};

/**
 * One Advance. Its payer and its approvers always see it (the Trip creator and the Money holder, or
 * every other Member when the payer is both); other Members only once it is approved (until then it
 * counts for nobody). Null for anyone else, or a Pool expense's ID.
 */
export async function getAdvanceFor(ctx: Ctx, tripId: string, expenseId: string): Promise<AdvanceView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(expenseId).success) return null;
  const { db } = ctx;
  const [me, advance] = await Promise.all([actorMemberRow(ctx, tripId), getAdvanceRow(db, tripId, expenseId)]);
  if (!me || !advance) return null;
  // Closed Trip: read-only, so `standing` (open Trips only) is null and nothing can be done.
  const [standing, trip, { holderId }, memberRows, stored, repayments, categories, isEdited, canAttachReceipt, claimedAt] = await Promise.all([
    standingOn(ctx, tripId, expenseId),
    getTripRecord(db, tripId),
    poolWalletRoles(db, tripId),
    listMemberRows(db, tripId),
    listShareRows(db, expenseId),
    repaymentsOf(db, tripId, expenseId),
    listCategories(db, tripId),
    isEditedAdvance(db, tripId, expenseId),
    canAttachReceiptFor(ctx, tripId, expenseId),
    listClaimedAt(db, tripId),
  ]);
  const roles: ApproverRoles = { creatorUserId: trip?.creatorUserId, holderId };
  const isApprover = approversOfAdvance(advance, memberRows, claimedAt, roles).memberIds.includes(me.$id);
  if (advance.advanceStatus !== "approved" && advance.paidByMemberId !== me.$id && !isApprover) return null;

  const members = inTripOrder(memberRows);
  const satangOf = new Map(stored.map((s) => [s.memberId, s.amountSatang]));
  const owedSatang = advance.amountSatang - repaidSatangOf(repayments);
  const decided = advance.decidedAt && advance.decidedByName;
  const order = splitMemberIds(stored, members);
  const chargedToAll = isChargedToAll(stored, members);
  const receipt = receiptViewOf(advance, members);
  const canEdit = standing !== null && mayChange(standing);
  // As waiveReceipt: the Trip creator or Money holder of an open Trip, never the payer, never once approved.
  const canWaiveReceipt =
    standing !== null &&
    standing.isManager &&
    !isPayer(standing) &&
    advance.advanceStatus !== "approved" &&
    receipt.receipt === null &&
    receipt.receiptWaiver === null;
  const form: AdvanceView["form"] = canEdit
    ? {
        members: [...members.map((m) => memberRef(m.$id, members, me.$id)), ...order.filter((id) => !members.some((m) => m.$id === id)).map((id) => memberRef(id, members, me.$id))],
        categories,
        defaultCategoryId: advance.categoryId,
        today: bangkokToday(),
        initial: {
          title: advance.title,
          satang: advance.amountSatang,
          spentOn: advance.spentOn,
          categoryId: advance.categoryId,
          ...(advance.note ? { note: advance.note } : {}),
          chargedTo: chargedToAll ? "all" : order,
        },
        canAddCategory: standing?.isManager ?? false,
      }
    : null;
  return {
    advance: {
      expenseId: advance.$id,
      title: advance.title,
      satang: advance.amountSatang,
      spentOn: advance.spentOn,
      category: categoryOf(categories, advance.categoryId),
      ...(advance.note ? { note: advance.note } : {}),
      paidBy: memberRef(advance.paidByMemberId, members, me.$id),
      recordedAt: advance.$createdAt,
      status: advance.advanceStatus,
      shares: order.map((memberId) => ({ member: memberRef(memberId, members, me.$id), satang: satangOf.get(memberId)! })),
      chargedToAll,
      ...(decided && {
        decision: { byName: shownName(advance.decidedByName!), at: advance.decidedAt!, ...(advance.rejectReason ? { reason: advance.rejectReason } : {}) },
      }),
      repayments: repayments
        .toSorted((a, b) => a.$createdAt.localeCompare(b.$createdAt))
        .map((r) => ({
          repaymentId: r.$id,
          satang: r.amountSatang,
          paidOn: r.paidOn,
          recordedBy: memberRef(r.recordedByMemberId, members, me.$id),
          ...(r.method ? { method: r.method } : {}),
          ...(r.note ? { note: r.note } : {}),
        })),
      owedSatang,
      isEdited,
      ...receipt,
    },
    viewer: memberRef(me.$id, members, me.$id),
    approvers: approversViewOf(advance.paidByMemberId, inTripOrder(membersWhenRecorded(advance.$createdAt, memberRows, claimedAt)), roles),
    form,
    canAttachReceipt,
    canWaiveReceipt,
    canEdit,
    canDelete: canEdit && repayments.length === 0,
    canDecide: standing !== null && mayDecide(standing),
    hasReceiptOrWaiver: hasReceiptOrWaiver(advance),
    canRepay: standing !== null && mayRepay(standing) && owedSatang > 0,
    version: advanceVersionOf(advance, stored, repayments),
  };
}

// ---------------------------------------------------------------- for Balances (SUC-24)

/** An approved Advance's records, as Balances read them (balance.ts, SUC-24). */
export type ApprovedAdvanceRecords = {
  advances: AdvanceRow[];
  /** The approved Advances' shares: charged like any Pool expense's. */
  shares: ShareRow[];
  /** Early repayments: money out of the Pool wallet, and money the payer has back. */
  repayments: RepaymentRow[];
};

/** The Trip's approved Advances, their shares and their repayments. Waiting and rejected ones are left out. */
export async function listApprovedAdvanceRecords(db: Db, tripId: string): Promise<ApprovedAdvanceRecords> {
  const [rows, allShares, repayments] = await Promise.all([
    listAllExpenseRows(db, tripId),
    // Every share, Advances' included: listShareRowsOfTrip leaves those out, so read the table here.
    db.listRows<ShareRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.poolExpenseShares,
      queries: [Query.equal("tripId", tripId), Query.limit(5000)],
      total: false,
    }),
    listRepaymentRows(db, tripId),
  ]);
  const advances = rows.map(asAdvance).filter((a): a is AdvanceRow => a?.advanceStatus === "approved");
  const ids = new Set(advances.map((a) => a.$id));
  return { advances, shares: allShares.rows.filter((s) => ids.has(s.expenseId)), repayments: repayments.filter((r) => ids.has(r.expenseId)) };
}
