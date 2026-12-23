import "server-only";
import { createHash } from "node:crypto";
import { ID, Query } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import { bangkokToday } from "@/domain/trip-phase";
import { getStrings } from "@/strings";
import { advanceApproversOf, seesUnapprovedAdvance, type ApproverRoles } from "./advance-approvers";
import { listRepaymentRows, repaidSatangOf, takeBackRowsOf, type RepaymentRow } from "./advance-repayments";
import { addChange, type FieldChange } from "./change-history";
import { cancelHolderRequestOnLock } from "./holder-request-lock";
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
  listExpenseRows,
  listShareRows,
  mustFitOneTransaction,
  noOneChosen,
  planExpenseUpdate,
  poolSatangOf,
  recordFields,
  shareWrites,
  someoneChosen,
  splitMemberIds,
  stageShares,
  TRANSACTION_MAX_OPERATIONS,
  type ExpenseCategory,
  type ExpenseMember,
  type ExpenseRow,
  type MemberRow,
  type ShareRow,
} from "./pool-expenses";
import { canAttachReceiptFor, receiptViewOf, type ReceiptView } from "./receipts";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsSlips } from "./settlement";
import { acceptsChanges, getTripRecord, hasPool, mustHavePool, rowId } from "./trips";

/**
 * Advances (SUC-22): a Pool expense a Member paid with their own money, which the Pool wallet owes back
 * once approved. Stored as a pool_expenses row with `paidByMemberId` set, split with splitEqually like
 * any Pool expense (pool-expenses.ts), so its shares are pool_expense_shares rows.
 *
 * - Any Member of an open Trip records one; it waits (`pending`) and counts nowhere until approved.
 * - The Money holder approves it, or rejects it with a reason (ADR 0009 section 5). Never the payer:
 *   nobody approves money owed to themselves, so one whose payer holds the money can't be approved
 *   (advance-approvers.ts, the one rule).
 * - Until approved, only the payer edits or deletes it (editing a rejected one sends it back to wait).
 *   Once approved, only the Money holder does, again never the payer.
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
  const [trip, me, wallet] = await Promise.all([getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId), poolWalletRoles(ctx.db, tripId)]);
  if (!trip || !acceptsChanges(trip) || !me) return null;
  const isHolder = me.$id === wallet.holderId;
  return { me, isHolder, isManager: isHolder || me.userId === trip.creatorUserId, roles: { ...wallet, creatorUserId: trip.creatorUserId } };
}

type StandingOn = Standing & {
  advance: AdvanceRow;
  /** The actor approves or rejects this Advance (advanceApproversOf), whatever its status. */
  isApprover: boolean;
};

/** The actor and the Advance, as they are now. Read in `authorize` and again in `run`. */
async function standingOn(ctx: Ctx, tripId: string, expenseId: string): Promise<StandingOn | null> {
  const [standing, advance, members] = await Promise.all([standingIn(ctx, tripId), getAdvanceRow(ctx.db, tripId, expenseId), listMemberRows(ctx.db, tripId)]);
  if (!standing || !advance) return null;
  const isApprover = advanceApproversOf(advance.paidByMemberId, members, standing.roles).memberIds.includes(standing.me.$id);
  return { ...standing, advance, isApprover };
}

const isPayer = (s: StandingOn) => s.advance.paidByMemberId === s.me.$id;

/**
 * Edit or delete: the payer until it is approved; after that the Money holder only, never the payer
 * (PM, Jira SUC-84 12352 point 12). An edit can raise an amount that counts, so it is the approver's right.
 * An own-money cost (ADR 0009 section 3) is changed by its payer alone while the payer holds the money;
 * once someone else does, by the Trip creator or the Money holder, never the payer: "never the payer"
 * wins over "the Trip creator".
 */
const mayChange = (s: StandingOn) => {
  const { advance } = s;
  if (advance.advanceStatus !== "approved") return isPayer(s);
  if (!advance.ownMoney) return s.isHolder && !isPayer(s);
  return advance.paidByMemberId === s.roles.holderId ? isPayer(s) : s.isManager && !isPayer(s);
};
/** Approve or reject: a waiting Advance, by its approver (the Money holder, never the payer). */
const mayDecide = (s: StandingOn) => s.advance.advanceStatus === "pending" && s.isApprover;
/**
 * SUC-89: through an AI app, only an Advance that same person added through that same app
 * (record-origin.ts), so an approver never decides one there. In the app: always true. In the
 * `authorize` of edit, delete, approve and reject.
 */
const mayEditHere = (ctx: Ctx, s: StandingOn) => mayEditRecord(ctx, s.advance, s.me.$id);
/**
 * Pay back early: an approved Advance, by the Money holder, never their own (the Settlement settles that
 * one). Never an own-money cost either: its payer takes it back from the Pool, and what is left settles
 * at the end (ADR 0009 section 2).
 */
const mayRepay = (s: StandingOn) => s.advance.advanceStatus === "approved" && !s.advance.ownMoney && s.isHolder && !isPayer(s);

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
/** The same fields, and nothing else: no payer, status or flag can be named (ADR 0009 section 2). */
const ownMoneyInput = z.strictObject({ tripId: rowId, ...expenseFields }).refine(someoneChosen, noOneChosen());
/** advanceVersionOf, as the viewer's screen had it. */
const version = z.string().regex(/^[0-9a-f]{16}$/);
const advanceUpdateInput = z.object({ tripId: rowId, expenseId: rowId, version, ...expenseFields }).refine(someoneChosen, noOneChosen());
const oneAdvance = z.object({ tripId: rowId, expenseId: rowId });
/** An action on an Advance someone is looking at: approve, reject, edit, delete, pay back. */
const seenAdvance = oneAdvance.extend({ version });

/** What one saved Advance or own-money cost starts as, and the Change history row it writes. */
const RECORD_KINDS = {
  advance: { status: { advanceStatus: "pending" }, action: "advance_recorded" },
  // Counts at once: approved from the start, with no decision values, because nobody decided it.
  ownMoney: { status: { advanceStatus: "approved", ownMoney: true }, action: "own_money_cost_added" },
} as const;

/** The payer, named in every own-money cost row, so a screen can say whose cost someone else changed. */
const payerField = (advance: Pick<AdvanceRow, "paidByMemberId">): FieldChange => ({ field: "payer", memberId: advance.paidByMemberId });

/** The Advance, one row per share and the Change history row, in one transaction. `now` is the actor as read just before. */
async function saveAdvance(
  ctx: Ctx,
  mutation: string,
  kind: keyof typeof RECORD_KINDS,
  input: z.output<typeof advanceInput>,
  now: Standing,
): Promise<{ expenseId: string }> {
  const { db } = ctx;
  const members = inTripOrder(await listMemberRows(db, input.tripId));
  await checkCategory(mutation, db, input.tripId, input.categoryId);
  const shares = splitEqually(input.amount, chargedMemberIds(mutation, input, members));
  // The Advance, one row per share, and the Change history row.
  mustFitOneTransaction(mutation, 1 + shares.length + 1);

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
    ...RECORD_KINDS[kind].status,
  };
  // The Receipt is attached afterwards, on the expense, through SUC-21's attachReceipt.
  await inTransaction(db, async (transactionId) => {
    // SUC-89: through an AI app, the row also keeps where it came from (record-origin.ts).
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: expenseId, data: { ...data, ...originOf(ctx, now.me.$id) }, transactionId });
    await stageShares(db, { tripId: input.tripId, expenseId }, shares, [], transactionId);
    const fields = storedFields(recordFields(data, shares.map((s) => s.memberId)), "after");
    await addChange(
      db,
      {
        tripId: input.tripId,
        memberId: now.me.$id,
        memberName: now.me.name,
        action: RECORD_KINDS[kind].action,
        targetId: expenseId,
        fields: kind === "ownMoney" ? [...fields, payerField(data)] : fields,
      },
      transactionId,
    );
  });
  return { expenseId };
}

/**
 * S11 "I paid with my own money": any Member of an open Trip records an Advance they paid. It waits for
 * approval. Not the Money holder: nobody approves their own, so theirs is an own-money cost
 * (recordOwnMoneyCost), and this refuses with `paidBy` / `money_holder` for the screen to say so.
 */
export const recordAdvance = defineMutation({
  name: "recordAdvance",
  input: advanceInput,
  authorize: async (ctx, input) => (await standingIn(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ expenseId: string }> => {
    const now = await standingIn(ctx, input.tripId);
    if (!now) throw new ForbiddenError(recordAdvance.name);
    await mustHavePool(recordAdvance.name, ctx.db, input.tripId);
    if (now.isHolder) throw invalid(recordAdvance.name, "paidBy", "money_holder");
    return saveAdvance(ctx, recordAdvance.name, "advance", input, now);
  },
});

/**
 * The Money holder records a cost they paid with their own money (ADR 0009 sections 1 and 2). It is an
 * approved Advance with `ownMoney` set, so it counts at once with nobody to approve it, and every Member
 * sees it. Only this mutation sets the flag. The input names no payer, status or flag (an input that does
 * is refused): the payer is the signed-in Member. A Trip creator who holds the money for now (no Trip
 * account yet) is the Money holder here. The Receipt is optional and attached afterwards. Comes under the
 * write limit runAction puts on every Server Action write, per person.
 */
export const recordOwnMoneyCost = defineMutation({
  name: "recordOwnMoneyCost",
  input: ownMoneyInput,
  authorize: async (ctx, input) => (await standingIn(ctx, input.tripId))?.isHolder === true,
  run: async (ctx, input): Promise<{ expenseId: string }> => {
    // Read again, just before writing: the role may have moved since authorize.
    const now = await standingIn(ctx, input.tripId);
    if (!now?.isHolder) throw new ForbiddenError(recordOwnMoneyCost.name);
    await mustHavePool(recordOwnMoneyCost.name, ctx.db, input.tripId);
    return saveAdvance(ctx, recordOwnMoneyCost.name, "ownMoney", input, now);
  },
});

/**
 * Edit an Advance: the payer while it waits or after it was rejected (a rejected one goes back to wait);
 * once approved, the Money holder. Never below what was already paid back.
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
    const own = Boolean(advance.ownMoney);
    mustFitOneTransaction(updateAdvance.name, 1 + shareWrites(shares, stored) + 1);

    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: input.expenseId, data: { ...after, ...status }, transactionId });
      await stageShares(db, { tripId: input.tripId, expenseId: input.expenseId }, shares, stored, transactionId);
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          memberName: me.name,
          action: own ? "own_money_cost_edited" : "advance_updated",
          targetId: input.expenseId,
          fields: own ? [...changed, payerField(advance)] : changed,
        },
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
    const own = Boolean(advance.ownMoney);
    const fields = [
      ...storedFields(recordFields(advance, splitMemberIds(stored, inTripOrder(memberRows))), "before"),
      { field: "advanceStatus", before: advance.advanceStatus },
      ...(own ? [payerField(advance)] : []),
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
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: own ? "own_money_cost_deleted" : "advance_deleted", targetId: input.expenseId, fields },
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
 * S14: the Money holder approves a waiting Advance (not their own). From now on it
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

/** S14: the Money holder rejects a waiting Advance (not their own), with a reason of 1 to 200 characters. */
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
 * Who approves an Advance, as the screens say it (advanceApproversOf, ADR 0009 section 5):
 * - `holder`: the Money holder, by name;
 * - `creatorForNow`: the same person on a Trip with no Trip account yet, where the Trip creator holds
 *   the money for now (ADR 0008 section 5). The screens name them as that, never as the chosen Money holder;
 * - `payerHoldsMoney`: the payer is the Money holder, so nobody can approve it;
 * - `nobody`: the Trip has no Money holder who can act. Never so on an open Trip: the role is never empty.
 */
export type ApproversView = { kind: "holder" | "creatorForNow"; name: string } | { kind: "payerHoldsMoney" } | { kind: "nobody" };

export function approversViewOf(payerId: string, members: readonly MemberRow[], roles: ApproverRoles): ApproversView {
  const { memberIds, payerHoldsMoney, creatorForNow } = advanceApproversOf(payerId, members, roles);
  if (payerHoldsMoney) return { kind: "payerHoldsMoney" };
  const approver = members.find((m) => m.$id === memberIds[0]);
  if (!approver) return { kind: "nobody" };
  return { kind: creatorForNow ? "creatorForNow" : "holder", name: approver.name };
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
  /** SUC-84: the viewer is the current Money holder, so this sheet records an own-money cost, not an Advance. */
  isHolder: boolean;
};

/** S11 "I paid with my own money": the form's props, for any Member of an open Trip (null otherwise). */
export async function getNewAdvanceFor(ctx: Ctx, tripId: string): Promise<NewAdvanceForm | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const [now, trip] = await Promise.all([standingIn(ctx, tripId), getTripRecord(ctx.db, tripId)]);
  if (!now || !trip || !hasPool(trip)) return null;
  const [members, categories] = await Promise.all([listMemberRows(ctx.db, tripId), listCategories(ctx.db, tripId)]);
  return {
    members: inTripOrder(members).map((m) => memberRef(m.$id, members, now.me.$id)),
    categories,
    defaultCategoryId: categories[0]!.categoryId,
    today: bangkokToday(),
    approvers: approversViewOf(now.me.$id, members, now.roles),
    isCreatorOrHolder: now.isManager,
    isHolder: now.isHolder,
  };
}

/** True when the actor may record an Advance: any Member of an open Trip (the Pool log shows the way in). */
export async function canRecordAdvanceFor(ctx: Ctx, tripId: string): Promise<boolean> {
  if (!rowId.safeParse(tripId).success) return false;
  const [now, trip] = await Promise.all([standingIn(ctx, tripId), getTripRecord(ctx.db, tripId)]);
  return now !== null && trip !== null && hasPool(trip);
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
  /** The viewer is its approver, the Money holder: never on their own Advance, which nobody can approve. */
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
 * S14 "Advances to approve": the waiting Advances, oldest first, in an open Trip, for the Money holder,
 * who decides them (`canDecide`; never their own), and the Trip creator, who only reads them (PM, Jira
 * SUC-84 12352 point 13). An empty list once none wait. Null for everyone else.
 */
export async function listPendingAdvancesFor(ctx: Ctx, tripId: string): Promise<PendingAdvance[] | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const now = await standingIn(ctx, tripId);
  if (!now?.isManager) return null;
  const { db } = ctx;
  const [rows, memberRows, categories] = await Promise.all([listAllExpenseRows(db, tripId), listMemberRows(db, tripId), listCategories(db, tripId)]);
  const decides = (a: AdvanceRow) => advanceApproversOf(a.paidByMemberId, memberRows, now.roles).memberIds.includes(now.me.$id);
  const pending = rows
    .map(asAdvance)
    .filter((a): a is AdvanceRow => a?.advanceStatus === "pending")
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
  /** SUC-84: an own-money cost. */
  ownMoney?: boolean;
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
    ownMoney: Boolean(a.ownMoney),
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
    /** SUC-84: the Money holder's own-money cost: counts at once, nobody approved it. */
    ownMoney?: boolean;
    /**
     * An own-money cost only: who may edit or delete it now. `payer` while its payer still holds the
     * money; `managers` (the Trip creator and the Money holder, never the payer) once they don't.
     */
    ownMoneyChange?: "payer" | "managers";
    /** An own-money cost only: its payer is the Trip creator, so only the Money holder can change it now. */
    payerIsCreator?: boolean;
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
      /** SUC-84: money the Money holder took back from the Pool wallet for this own-money cost (one row of a take-back). */
      takeBack?: true;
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
 * One Advance. Its payer, the Money holder and the Trip creator always see it (seesUnapprovedAdvance);
 * other Members only once it is approved (until then it counts for nobody). Null for anyone else, or a
 * Pool expense's ID.
 */
export async function getAdvanceFor(ctx: Ctx, tripId: string, expenseId: string): Promise<AdvanceView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(expenseId).success) return null;
  const { db } = ctx;
  const [me, advance] = await Promise.all([actorMemberRow(ctx, tripId), getAdvanceRow(db, tripId, expenseId)]);
  if (!me || !advance) return null;
  // Closed Trip: read-only, so `standing` (open Trips only) is null and nothing can be done.
  const [standing, trip, wallet, memberRows, stored, repayments, categories, isEdited, canAttachReceipt] = await Promise.all([
    standingOn(ctx, tripId, expenseId),
    getTripRecord(db, tripId),
    poolWalletRoles(db, tripId),
    listMemberRows(db, tripId),
    listShareRows(db, expenseId),
    repaymentsOf(db, tripId, expenseId),
    listCategories(db, tripId),
    isEditedAdvance(db, tripId, expenseId),
    canAttachReceiptFor(ctx, tripId, expenseId),
  ]);
  const roles: ApproverRoles = { ...wallet, creatorUserId: trip?.creatorUserId };
  if (advance.advanceStatus !== "approved" && !seesUnapprovedAdvance(me, advance.paidByMemberId, roles)) return null;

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
      ownMoney: Boolean(advance.ownMoney),
      ...(advance.ownMoney
        ? {
            ownMoneyChange: advance.paidByMemberId === roles.holderId ? ("payer" as const) : ("managers" as const),
            payerIsCreator: memberRows.find((m) => m.$id === advance.paidByMemberId)?.userId === trip?.creatorUserId,
          }
        : {}),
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
          ...(r.takeBackId ? { takeBack: true as const } : {}),
        })),
      owedSatang,
      isEdited,
      ...receipt,
    },
    viewer: memberRef(me.$id, members, me.$id),
    approvers: approversViewOf(advance.paidByMemberId, memberRows, roles),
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

// ---------------------------------------------------------------- what the Pool owes (SUC-84)

/** What the Pool owes one Member for their own-money costs (ADR 0009 sections 2 and 4). */
export type OwedToMember = { memberId: string; satang: Satang; costCount: number; noReceiptCount: number };

type TakenRow = Pick<RepaymentRow, "expenseId" | "memberId" | "amountSatang" | "takeBackId">;

/** Oldest first: the time it was recorded, then its ID, so the order never changes between reads. */
const oldestFirst = (a: Pick<ExpenseRow, "$createdAt" | "$id">, b: Pick<ExpenseRow, "$createdAt" | "$id">) => a.$createdAt.localeCompare(b.$createdAt) || a.$id.localeCompare(b.$id);

/**
 * What the Pool owes each Member for the own-money costs they paid, oldest cost first. The debt belongs
 * to the Member who paid (`paidByMemberId`), never to the role. It is the plain sum: every cost's amount
 * less every take-back row of that Member, whether or not its cost still exists. A cost with more taken
 * back than its amount counts as a minus, and only the total is floored at 0, so an excess comes off what
 * is owed (ADR 0009 section 4). Members owed nothing are left out. `costCount` and `noReceiptCount`
 * count the costs still owed something.
 */
export function poolOwedOf(expenses: readonly ExpenseRow[], repayments: readonly TakenRow[]): OwedToMember[] {
  const costs = expenses.filter((e) => e.ownMoney && e.paidByMemberId).toSorted(oldestFirst);
  const taken = takeBackRowsOf(repayments);
  const byMember = new Map<string, { satang: number; costCount: number; noReceiptCount: number }>();
  for (const cost of costs) {
    const owed = cost.amountSatang - repaidSatangOf(taken.filter((r) => r.expenseId === cost.$id));
    const sum = byMember.get(cost.paidByMemberId!) ?? { satang: 0, costCount: 0, noReceiptCount: 0 };
    sum.satang += cost.amountSatang;
    if (owed > 0) {
      sum.costCount += 1;
      if (!cost.receiptFileId) sum.noReceiptCount += 1;
    }
    byMember.set(cost.paidByMemberId!, sum);
  }
  return [...byMember].flatMap(([memberId, sum]) => {
    const satang = sum.satang - repaidSatangOf(taken.filter((r) => r.memberId === memberId));
    return satang > 0 ? [{ memberId, ...sum, satang }] : [];
  });
}

// ---------------------------------------------------------------- the take-back (SUC-84, ADR 0009 section 4)

/**
 * The most own-money costs one take-back covers. One transaction holds TRANSACTION_MAX_OPERATIONS
 * operations: the Change history row, then for each cost one take-back row and one staged update of the
 * cost, so 49 costs use 99.
 */
export const TAKE_BACK_MAX_COSTS = Math.floor((TRANSACTION_MAX_OPERATIONS - 1) / 2);

export type TakeBackFigures = {
  /** The plain sum over the Member's own-money costs, floored at 0 for the total only. */
  owedSatang: Satang;
  /** The Pool wallet now: 0 while there is a Shortfall. */
  walletSatang: Satang;
  /** The oldest costs (at most TAKE_BACK_MAX_COSTS) that are still owed something, with what each is owed. */
  covered: Array<{ expenseId: string; owedSatang: Satang }>;
  /** The smallest of `owedSatang`, `walletSatang` and what the covered costs are owed. */
  mostSatang: Satang;
  /** Which of the three it is: the covered costs only when they are what holds it back. */
  limit: "owed" | "wallet" | "covered";
};

/**
 * What one Member may take back now, from the rows (ADR 0009 section 4). The server works it out; the
 * amount a client sends is only a request. Every take-back row of the Member counts, whether or not its
 * cost still exists, and no single cost is floored at 0. Integer satang.
 */
export function takeBackFiguresOf(expenses: readonly ExpenseRow[], repayments: readonly TakenRow[], memberId: string, walletSatang: Satang): TakeBackFigures {
  const costs = expenses.filter((e) => e.ownMoney && e.paidByMemberId === memberId).toSorted(oldestFirst);
  const taken = takeBackRowsOf(repayments).filter((r) => r.memberId === memberId);
  const owedSatang = Math.max(0, costs.reduce((sum, c) => sum + c.amountSatang, 0) - repaidSatangOf(taken));
  const covered = costs
    .map((c) => ({ expenseId: c.$id, owedSatang: c.amountSatang - repaidSatangOf(taken.filter((r) => r.expenseId === c.$id)) }))
    .filter((c) => c.owedSatang > 0)
    .slice(0, TAKE_BACK_MAX_COSTS);
  const coveredSatang = covered.reduce((sum, c) => sum + c.owedSatang, 0);
  const mostSatang = Math.min(owedSatang, walletSatang, coveredSatang);
  const limit = walletSatang < Math.min(owedSatang, coveredSatang) ? "wallet" : coveredSatang < Math.min(owedSatang, walletSatang) ? "covered" : "owed";
  return { owedSatang, walletSatang, covered, mostSatang, limit };
}

/** The costs an amount covers, oldest first: each takes as much as it is still owed, until the amount is used up. */
export function allocateTakeBack(covered: TakeBackFigures["covered"], amountSatang: Satang): Array<{ expenseId: string; satang: Satang }> {
  let left = amountSatang;
  return covered.flatMap((cost) => {
    const satang = Math.min(cost.owedSatang, left);
    left -= satang;
    return satang > 0 ? [{ expenseId: cost.expenseId, satang }] : [];
  });
}

/** What a take-back sheet showed: the Member's own-money costs and every take-back row of theirs. */
function takeBackVersionOf(expenses: readonly ExpenseRow[], repayments: readonly TakenRow[], memberId: string): string {
  const costs = expenses.filter((e) => e.ownMoney && e.paidByMemberId === memberId).map((c) => `${c.$id}:${c.amountSatang}`);
  const taken = takeBackRowsOf(repayments)
    .filter((r) => r.memberId === memberId)
    .map((r) => `${r.takeBackId}:${r.expenseId}:${r.amountSatang}`);
  return createHash("sha256").update(JSON.stringify([costs.toSorted(), taken.toSorted()])).digest("hex").slice(0, 16);
}

/** The Member's take-back figures, the version of what they stand on, and how many take-backs they already have. */
async function readTakeBack(db: Db, tripId: string, memberId: string) {
  const [expenses, repayments, walletSatang] = await Promise.all([
    listAllExpenseRows(db, tripId),
    listRepaymentRows(db, tripId),
    listExpenseRows(db, tripId).then((poolExpenses) => poolSatangOf(db, tripId, poolExpenses)),
  ]);
  const mine = takeBackRowsOf(repayments).filter((r) => r.memberId === memberId);
  return {
    figures: takeBackFiguresOf(expenses, repayments, memberId, walletSatang),
    version: takeBackVersionOf(expenses, repayments, memberId),
    count: new Set(mine.map((r) => r.takeBackId)).size,
  };
}

/** The Settlement has started: no take-back (ADR 0009 section 4). Its own code, for the sheet to say so. */
const settlementStarted = (mutation: string) => invalid(mutation, "settlement", "started");

/**
 * The Money holder takes money back from the Pool wallet for their own-money costs (ADR 0009 section 4).
 * The input is the amount and the version of what the sheet showed, nothing else: no Member, cost or
 * date. The server works out the most allowed (`takeBackFiguresOf`), covers the oldest costs first, and
 * writes the Change history row, one row of `advance_repayments` per cost covered and a staged update of
 * each cost in ONE transaction. `run` works it all out again inside the transaction.
 *
 * - Double tap: the Change history row's ID is fixed by how many take-backs the Member already has, so a
 *   second write of it is a 409 and rolls back; a later tap carries the old version.
 * - An edit or delete of a covered cost at the same moment: each cost is staged in the transaction, and
 *   Appwrite refuses a commit when an affected row changed outside it. The costs are also read again here.
 * - Not once the Settlement has started: its transfers carry what is left.
 * - Not an AI tool: it is not in src/server/mcp/tools.ts. Comes under the write limit runAction puts on
 *   every Server Action write, per person (WRITES_PER_MINUTE, src/server/limits/index.ts).
 * - It does not call cancelHolderRequestOnLock: a take-back needs money in the Pool wallet, and the first
 *   money through it has already cancelled any request and locked the role.
 */
export const takeBackFromPool = defineMutation({
  name: "takeBackFromPool",
  input: z.strictObject({ tripId: rowId, amount: bahtAmount, version }),
  authorize: async (ctx, input) => {
    if ((await standingIn(ctx, input.tripId))?.isHolder !== true) return false;
    // Only someone who may take back learns why not.
    if (!(await acceptsSlips(ctx.db, input.tripId))) throw settlementStarted("takeBackFromPool");
    return true;
  },
  run: async (ctx, input): Promise<{ takeBackId: string; takenSatang: Satang }> => {
    const { db } = ctx;
    const mutation = takeBackFromPool.name;
    // Read again, just before writing: the role may have moved, or the Settlement started, since authorize.
    const now = await standingIn(ctx, input.tripId);
    if (!now?.isHolder) throw new ForbiddenError(mutation);
    if (!(await acceptsSlips(db, input.tripId))) throw settlementStarted(mutation);
    const { me } = now;
    const state = await readTakeBack(db, input.tripId, me.$id);
    mustBeAsSeen(mutation, input.version, state.version);
    if (input.amount > state.figures.mostSatang) throw invalid(mutation, "amount", "more_than_most");
    const parts = allocateTakeBack(state.figures.covered, input.amount);
    mustFitOneTransaction(mutation, 1 + 2 * parts.length);

    // The ID of the Change history row and of the rows' `takeBackId`: two takes at once read the same count.
    const takeBackId = `${me.$id}-t${state.count}`;
    const paidOn = bangkokToday();
    await onceOnly(mutation, () =>
      inTransaction(db, async (transactionId) => {
        // First the one-time Change history row: a second take-back at the same moment fails here.
        await addChange(
          db,
          {
            rowId: takeBackId,
            tripId: input.tripId,
            memberId: me.$id,
            memberName: me.name,
            action: "pool_take_back",
            targetId: takeBackId,
            fields: [
              { field: "amountSatang", after: input.amount, memberId: me.$id },
              { field: "covered", after: parts.map((p) => p.expenseId) },
            ],
          },
          transactionId,
        );
        for (const part of parts) {
          await db.createRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.advanceRepayments,
            rowId: ID.unique(),
            data: { tripId: input.tripId, expenseId: part.expenseId, memberId: me.$id, amountSatang: part.satang, paidOn, recordedByMemberId: me.$id, takeBackId },
            transactionId,
          });
        }
        // Each covered cost is staged (audit L6, as `decide`): an edit or delete of it saved after this
        // changes a staged row, so Appwrite refuses the commit.
        for (const part of parts) {
          try {
            await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolExpenses, rowId: part.expenseId, data: { ownMoney: true }, transactionId });
          } catch (error) {
            // The cost was deleted after it was read: what the sheet showed is out of date.
            if ((error as { code?: number }).code === 404) throw invalid(mutation, "version", "changed");
            throw error;
          }
        }
        // The costs and take-backs are read again, here: an edit or delete saved before this read shows now.
        const again = await readTakeBack(db, input.tripId, me.$id);
        mustBeAsSeen(mutation, input.version, again.version);
        if (input.amount > again.figures.mostSatang) throw invalid(mutation, "amount", "more_than_most");
      }),
    );
    return { takeBackId, takenSatang: input.amount };
  },
});

export type TakeBackView = Pick<TakeBackFigures, "owedSatang" | "walletSatang" | "mostSatang" | "limit"> & {
  /** Bind into takeBackFromPool: refused as `changed` if the costs or take-backs moved since this was read. */
  version: string;
};

/**
 * The take-back sheet's figures, for the current Money holder of an open Trip while the Pool owes them
 * something (null for anyone else, and at 0). `mostSatang` can be 0 with a Shortfall or an empty wallet:
 * the button then shows disabled. Whether the Settlement has started is the page's to ask (`acceptsSlips`).
 */
export async function getTakeBackFor(ctx: Ctx, tripId: string): Promise<TakeBackView | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const now = await standingIn(ctx, tripId);
  if (!now?.isHolder) return null;
  const { figures, version: bound } = await readTakeBack(ctx.db, tripId, now.me.$id);
  if (figures.owedSatang === 0) return null;
  return { owedSatang: figures.owedSatang, walletSatang: figures.walletSatang, mostSatang: figures.mostSatang, limit: figures.limit, version: bound };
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

/**
 * The Trip's approved Advances, their shares and their repayments. Waiting and rejected ones are left
 * out. Every repayment row is kept whether or not its Advance still exists (ADR 0009 section 4, SUC-97): a
 * pay-back or take-back is money out of the Pool wallet and a minus on its payer's Balance, so an Advance
 * deleted at the same moment as a repayment on it must not drop the repayment from the Balances.
 */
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
  return { advances, shares: allShares.rows.filter((s) => ids.has(s.expenseId)), repayments };
}
