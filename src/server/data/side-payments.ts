import "server-only";
import { ID } from "node-appwrite";
import { z } from "zod";
import { assertSatang, type Satang } from "@/domain/money";
import { MAX_SIDE_PAYMENT_ITEMS, type SidePaymentStatus } from "@/domain/side-payments";
import { addChange, type ChangeAction, type FieldChange } from "./change-history";
import { actorMemberRow, isLeftMember, listMemberRows, writerMemberRow } from "./collections";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { onBehalfOf } from "./on-behalf";
import { inTransaction, mustFitOneTransaction } from "./pool-expenses";
import { DATABASE_ID, MAX_SATANG, TABLES } from "./schema";
import { getSettlementRow } from "./settlement-row";
import { getSideExpenseRow, listShareRows } from "./side-expenses";
import {
  getSidePaymentRow,
  itemRowIdOf,
  listItemRowsOf,
  moveHistoryRowIdOf,
  type SidePaymentItemRow,
  type SidePaymentRow,
} from "./side-payment-rows";
import { acceptsChanges, getTripRecord, rowId, type TripRecord } from "./trips";

/**
 * Side payments (SUC-85, ADR 0010): a sender ticks Side expenses they owe one receiver and pays the total
 * in one transfer, now, during the Trip; the receiver confirms. The client sends only the Trip and the
 * ticked Side expense IDs: the receiver, the sender, every amount and the total come from the database,
 * in integer satang. Each Side expense is paid once (the item row's fixed ID is the lock), a Side payment
 * moves one step at a time (a fixed Change history row ID from `step`), and only a confirmed one reaches a
 * Balance. Nothing here sends a LINE message (the Server Actions do, 1:1 only: SUC-116, ADR 0010 section 7),
 * and none of these is a tool of an AI app.
 *
 * Six mutations, each re-checking everything in `run` that `authorize` checked.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type MemberRow = Awaited<ReturnType<typeof listMemberRows>>[number];

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;
const isMissing = (error: unknown) => (error as { code?: number }).code === 404;

const refuse = (mutation: string, path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);
/** A Side payment moved, or a Side expense in it changed, since the screen showed it. */
const changed = (mutation: string) => refuse(mutation, "step", "changed");
const settlementStarted = (mutation: string) => refuse(mutation, "settlement", "settlement_started");
const inPayment = (mutation: string) => refuse(mutation, "sideExpenseIds", "in_payment");

const fieldsOf = (p: Pick<SidePaymentRow, "amountSatang" | "itemCount" | "fromMemberId" | "toMemberId">, extra: FieldChange[] = []): FieldChange[] => [
  { field: "amountSatang", after: p.amountSatang },
  { field: "itemCount", after: p.itemCount },
  { field: "sender", memberId: p.fromMemberId },
  { field: "receiver", memberId: p.toMemberId },
  ...extra,
];

// ---------------------------------------------------------------- create

/** Strict: an input that names a Member, an amount, a status or a receiver is refused (ADR 0010 test 1). */
const createInput = z.strictObject({
  tripId: rowId,
  sideExpenseIds: z
    .array(rowId)
    .min(1)
    .max(MAX_SIDE_PAYMENT_ITEMS)
    .refine((ids) => new Set(ids).size === ids.length, { params: { code: "duplicate" } }),
});

type Ticked = { sideExpenseId: string; paidByMemberId: string; shareSatang: Satang };
type CreateStanding = { me: MemberRow; receiverId: string; ticked: Ticked[]; total: Satang };

/**
 * Every check of a new Side payment, from the database (ADR 0010 section 1). Throws ForbiddenError for a
 * Member who may not, or a Side expense they may not tick; InvalidInputError for a refusal the screen
 * explains (`settlement_started`, `mixed_payers`, `in_payment`, `too_big`).
 */
async function standingToCreate(ctx: Ctx, mutation: string, input: z.output<typeof createInput>): Promise<CreateStanding> {
  const { db } = ctx;
  const [me, trip] = await Promise.all([writerMemberRow(ctx, input.tripId), getTripRecord(db, input.tripId)]);
  if (!me || !trip || !acceptsChanges(trip)) throw new ForbiddenError(mutation);
  if (await getSettlementRow(db, input.tripId)) throw settlementStarted(mutation);

  const loaded = await Promise.all(
    input.sideExpenseIds.map(async (sideExpenseId) => {
      const [row, shares] = await Promise.all([getSideExpenseRow(db, input.tripId, sideExpenseId), listShareRows(db, sideExpenseId)]);
      return { sideExpenseId, row, share: shares.find((s) => s.memberId === me.$id) };
    }),
  );
  const ticked: Ticked[] = loaded.map(({ sideExpenseId, row, share }) => {
    // Another Trip's, one the actor paid, or one they owe nothing on: no different from one that isn't there.
    // Nor a treat (SUC-113), which nobody pays back.
    if (!row || row.kind || row.paidByMemberId === me.$id || !share || !(share.amountSatang > 0)) throw new ForbiddenError(mutation);
    return { sideExpenseId, paidByMemberId: row.paidByMemberId, shareSatang: share.amountSatang };
  });
  const receiverId = ticked[0]!.paidByMemberId;
  if (ticked.some((t) => t.paidByMemberId !== receiverId)) throw refuse(mutation, "sideExpenseIds", "mixed_payers");
  if (!(await listMemberRows(db, input.tripId)).some((m) => m.$id === receiverId)) throw new ForbiddenError(mutation);

  // The total: the sum of the actor's share rows, whole satang. Checked before anything is written.
  let total = 0;
  for (const t of ticked) {
    assertSatang(t.shareSatang);
    total += t.shareSatang;
  }
  if (total > MAX_SATANG) throw refuse(mutation, "total", "too_big");

  const taken = await Promise.all(
    ticked.map((t) =>
      db
        .getRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpensePaymentItems, rowId: itemRowIdOf(t.sideExpenseId, me.$id) })
        .then(() => true)
        .catch((error: unknown) => {
          if (isMissing(error)) return false;
          throw error;
        }),
    ),
  );
  if (taken.some(Boolean)) throw inPayment(mutation);
  return { me, receiverId, ticked, total };
}

/**
 * A Member makes a Side payment: ticks Side expenses they owe one receiver (the Member who paid them).
 * The receiver, the amounts and the total come from the share rows. One transaction: the Side payment
 * (`to_pay`, step 0), one item row per Side expense with its fixed ID (the lock), an update staged on each
 * Side expense row (an edit or delete saved at the same moment makes the commit fail), and the Change
 * history row `side_payment_created`. Refused: more than 49, a total over MAX_SATANG (`too_big`), a Side
 * expense already in one (`in_payment`), the Settlement started (`settlement_started`).
 */
export const createSideExpensePayment = defineMutation({
  name: "createSideExpensePayment",
  input: createInput,
  authorize: async (ctx, input) => {
    await standingToCreate(ctx, createSideExpensePayment.name, input);
    return true;
  },
  run: async (ctx, input): Promise<{ paymentId: string }> => {
    const { db } = ctx;
    const mutation = createSideExpensePayment.name;
    // Again, just before writing: the actor, the Trip, the Settlement and every share as they are now.
    const { me, receiverId, ticked, total } = await standingToCreate(ctx, mutation, input);
    // The Side payment, an item and a staged update for each Side expense, and the Change history row.
    mustFitOneTransaction(mutation, 2 * ticked.length + 2);

    const paymentId = ID.unique();
    const payment = { amountSatang: total, itemCount: ticked.length, fromMemberId: me.$id, toMemberId: receiverId };
    try {
      await inTransaction(db, async (transactionId) => {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.sideExpensePayments,
          rowId: paymentId,
          data: { tripId: input.tripId, ...payment, status: "to_pay", step: 0 },
          transactionId,
        });
        for (const t of ticked) {
          await db.createRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.sideExpensePaymentItems,
            rowId: itemRowIdOf(t.sideExpenseId, me.$id),
            data: { tripId: input.tripId, paymentId, sideExpenseId: t.sideExpenseId, fromMemberId: me.$id, amountSatang: t.shareSatang },
            transactionId,
          });
          await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: t.sideExpenseId, data: { paidByMemberId: t.paidByMemberId }, transactionId });
        }
        await addChange(
          db,
          { rowId: moveHistoryRowIdOf(paymentId, -1), tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "side_payment_created", targetId: paymentId, fields: fieldsOf(payment) },
          transactionId,
        );
      });
    } catch (error) {
      // The same Side expense and sender again, at the same moment: the first one stands.
      if (isConflict(error)) throw inPayment(mutation);
      throw error;
    }
    return { paymentId };
  },
});

// ---------------------------------------------------------------- moves

const moveInput = z.strictObject({ tripId: rowId, paymentId: rowId, step: z.number().int().min(0).max(1_000_000) });

type Role = "sender" | "receiver" | "on_behalf";
type Standing = {
  me: MemberRow;
  trip: TripRecord;
  payment: SidePaymentRow;
  role: Role;
  /** `on_behalf`: onBehalfOf's `by`; `payer` means the sender closes their own, as nobody else could. */
  by: "creator" | "member" | "payer" | null;
};
/** Who may make a move: the sender, the receiver (or whoever confirms for a Name-only one), or either side. */
type Who = "sender" | "receiver" | "either";

/**
 * Where the actor stands on a Side payment, read from the database, and the Trip's state (ADR 0010
 * sections 1 and 4). The sender must not be a Left member (as markTransferSent); the receiver may be one
 * (as markTransferReceived); a Name-only receiver follows SUC-82 through onBehalfOf. ForbiddenError for
 * anyone else and a Trip that takes no changes; `settlement_started` once the Settlement row exists.
 */
async function standingOn(ctx: Ctx, mutation: string, input: z.output<typeof moveInput>, who: Who): Promise<Standing> {
  const { db } = ctx;
  const [me, trip, payment] = await Promise.all([actorMemberRow(ctx, input.tripId), getTripRecord(db, input.tripId), getSidePaymentRow(db, input.tripId, input.paymentId)]);
  if (!me || !trip || !payment || !acceptsChanges(trip)) throw new ForbiddenError(mutation);
  const isSender = payment.fromMemberId === me.$id && !isLeftMember(me);
  const isReceiver = payment.toMemberId === me.$id;
  const behalf = who === "sender" || isReceiver ? null : onBehalfOf(trip, await listMemberRows(db, input.tripId), payment);
  const onBehalf = behalf?.memberIds.includes(me.$id) ? behalf.by : null;
  const role: Role | null =
    who !== "receiver" && isSender ? "sender" : who !== "sender" && isReceiver ? "receiver" : who !== "sender" && onBehalf ? "on_behalf" : null;
  if (!role) throw new ForbiddenError(mutation);
  if (await getSettlementRow(db, input.tripId)) throw settlementStarted(mutation);
  return { me, trip, payment, role, by: role === "on_behalf" ? onBehalf : null };
}

/** The move reads the Side payment as the screen showed it: its step and its status. */
function mustBeAsShown(mutation: string, payment: SidePaymentRow, input: { step: number }, status: SidePaymentStatus): void {
  if (payment.step !== input.step || payment.status !== status) throw changed(mutation);
}

/**
 * One move, in one transaction: the Change history row with its fixed ID first (a second move from the
 * same step collides and is refused as `changed`), the Side payment's new state with `step` + 1, and what
 * the move needs: the items released (a cancel), or an update staged on every item's Side expense row and
 * every item checked against the Side expense and the sender's share as they are now (sent, confirm:
 * security L1). A Side expense changed or gone refuses the move as `changed`.
 */
async function applyMove(
  ctx: Ctx,
  mutation: string,
  s: Standing,
  spec: { action: ChangeAction; data: Record<string, unknown>; fields?: FieldChange[]; release?: true; guard?: true },
): Promise<void> {
  const { db } = ctx;
  const { me, payment } = s;
  const items = spec.release || spec.guard ? await listItemRowsOf(db, payment.$id) : [];
  // At most 49 items: the Side payment's update, the Change history row and one write per item.
  mustFitOneTransaction(mutation, items.length + 2);
  try {
    await inTransaction(db, async (transactionId) => {
      await addChange(
        db,
        {
          rowId: moveHistoryRowIdOf(payment.$id, payment.step),
          tripId: payment.tripId,
          memberId: me.$id,
          memberName: me.name,
          action: spec.action,
          targetId: payment.$id,
          fields: fieldsOf(payment, spec.fields),
        },
        transactionId,
      );
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpensePayments, rowId: payment.$id, data: { ...spec.data, step: payment.step + 1 }, transactionId });
      if (spec.release) {
        for (const item of items) await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpensePaymentItems, rowId: item.$id, transactionId });
      }
      if (spec.guard) {
        // Staged first, read after: a Side expense saved before this read shows here; one saved after it
        // changes the staged row, so the commit fails (the pattern advances.ts `decide` uses).
        for (const item of items) {
          await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.sideExpenses, rowId: item.sideExpenseId, data: { paidByMemberId: payment.toMemberId }, transactionId });
        }
        await mustMatchSideExpenses(ctx, mutation, payment, items);
      }
    });
  } catch (error) {
    // Two moves from the same step, or a Side expense gone or saved at the same moment.
    if (isConflict(error) || isMissing(error)) throw changed(mutation);
    throw error;
  }
}

/** Every item is still its Side expense's share of the sender, paid by the receiver. Else `changed`. */
async function mustMatchSideExpenses(ctx: Ctx, mutation: string, payment: SidePaymentRow, items: readonly SidePaymentItemRow[]): Promise<void> {
  const { db } = ctx;
  await Promise.all(
    items.map(async (item) => {
      const [expense, shares] = await Promise.all([getSideExpenseRow(db, payment.tripId, item.sideExpenseId), listShareRows(db, item.sideExpenseId)]);
      const share = shares.find((x) => x.memberId === payment.fromMemberId)?.amountSatang;
      if (!expense || expense.kind || expense.paidByMemberId !== payment.toMemberId || share !== item.amountSatang) throw changed(mutation);
    }),
  );
}

/**
 * The sender says they sent it ("โอนแล้ว"): `to_pay` to `sent`. The Side expenses are checked and guarded again.
 * Returns which time round this is (SUC-116): "first", or when the receiver last said it hadn't arrived. An
 * undo clears that, so undo and "sent" again is a round the receiver was already told about.
 */
export const markSideExpensePaymentSent = defineMutation({
  name: "markSideExpensePaymentSent",
  input: moveInput,
  authorize: async (ctx, input) => {
    mustBeAsShown(markSideExpensePaymentSent.name, (await standingOn(ctx, markSideExpensePaymentSent.name, input, "sender")).payment, input, "to_pay");
    return true;
  },
  run: async (ctx, input): Promise<{ round: string }> => {
    const mutation = markSideExpensePaymentSent.name;
    const s = await standingOn(ctx, mutation, input, "sender");
    mustBeAsShown(mutation, s.payment, input, "to_pay");
    await applyMove(ctx, mutation, s, { action: "side_payment_sent", data: { status: "sent", sentAt: new Date().toISOString(), notReceivedAt: null }, guard: true });
    return { round: s.payment.notReceivedAt ?? "first" };
  },
});

/** The sender takes back "โอนแล้ว" until it is confirmed: `sent` to `to_pay`. Once confirmed: refused as `confirmed`. */
export const undoSideExpensePaymentSent = defineMutation({
  name: "undoSideExpensePaymentSent",
  input: moveInput,
  authorize: async (ctx, input) => {
    const { payment } = await standingOn(ctx, undoSideExpensePaymentSent.name, input, "sender");
    if (payment.status === "confirmed") throw refuse(undoSideExpensePaymentSent.name, "payment", "confirmed");
    mustBeAsShown(undoSideExpensePaymentSent.name, payment, input, "sent");
    return true;
  },
  run: async (ctx, input): Promise<void> => {
    const mutation = undoSideExpensePaymentSent.name;
    const s = await standingOn(ctx, mutation, input, "sender");
    if (s.payment.status === "confirmed") throw refuse(mutation, "payment", "confirmed");
    mustBeAsShown(mutation, s.payment, input, "sent");
    await applyMove(ctx, mutation, s, { action: "side_payment_sent_undone", data: { status: "to_pay", sentAt: null } });
  },
});

/**
 * "ยังไม่เข้า": the receiver (or whoever confirms for a Name-only receiver) sends a `sent` Side payment back
 * to `to_pay` and sets `notReceivedAt`. The bills stay locked; no Balance moves.
 */
export const markSideExpensePaymentNotReceived = defineMutation({
  name: "markSideExpensePaymentNotReceived",
  input: moveInput,
  authorize: async (ctx, input) => {
    mustBeAsShown(markSideExpensePaymentNotReceived.name, (await standingOn(ctx, markSideExpensePaymentNotReceived.name, input, "receiver")).payment, input, "sent");
    return true;
  },
  run: async (ctx, input): Promise<void> => {
    const mutation = markSideExpensePaymentNotReceived.name;
    const s = await standingOn(ctx, mutation, input, "receiver");
    mustBeAsShown(mutation, s.payment, input, "sent");
    await applyMove(ctx, mutation, s, { action: "side_payment_not_received", data: { status: "to_pay", sentAt: null, notReceivedAt: new Date().toISOString() } });
  },
});

/**
 * The receiver confirms the money came in: `sent` to `confirmed`, final, no undo. Only the receiver; for a
 * Name-only receiver whoever SUC-82's rule names (the Change history row is then
 * `side_payment_confirmed_on_behalf`, with `soleConfirmer` when the sender closed their own). The Side
 * expenses are checked and guarded again, so a confirmed amount is what the sender's share was.
 */
export const confirmSideExpensePayment = defineMutation({
  name: "confirmSideExpensePayment",
  input: moveInput,
  authorize: async (ctx, input) => {
    mustBeAsShown(confirmSideExpensePayment.name, (await standingOn(ctx, confirmSideExpensePayment.name, input, "receiver")).payment, input, "sent");
    return true;
  },
  run: async (ctx, input): Promise<void> => {
    const mutation = confirmSideExpensePayment.name;
    const s = await standingOn(ctx, mutation, input, "receiver");
    mustBeAsShown(mutation, s.payment, input, "sent");
    const onBehalf = s.role === "on_behalf";
    await applyMove(ctx, mutation, s, {
      action: onBehalf ? "side_payment_confirmed_on_behalf" : "side_payment_confirmed",
      data: { status: "confirmed", confirmedAt: new Date().toISOString(), confirmedByMemberId: s.me.$id },
      fields: s.by === "payer" ? [{ field: "soleConfirmer" }] : [],
      guard: true,
    });
  },
});

/**
 * Either side cancels a Side payment that is still `to_pay`: the sender, or the receiver (a Name-only
 * receiver: whoever may confirm for them). Its items are deleted in the same transaction, so the Side
 * expenses can be ticked, edited and deleted again. A `sent` one can't be cancelled (`sent`): the sender
 * undoes "โอนแล้ว" first.
 */
export const cancelSideExpensePayment = defineMutation({
  name: "cancelSideExpensePayment",
  input: moveInput,
  authorize: async (ctx, input) => {
    const { payment } = await standingOn(ctx, cancelSideExpensePayment.name, input, "either");
    if (payment.status === "sent") throw refuse(cancelSideExpensePayment.name, "payment", "sent");
    mustBeAsShown(cancelSideExpensePayment.name, payment, input, "to_pay");
    return true;
  },
  run: async (ctx, input): Promise<void> => {
    const mutation = cancelSideExpensePayment.name;
    const s = await standingOn(ctx, mutation, input, "either");
    if (s.payment.status === "sent") throw refuse(mutation, "payment", "sent");
    mustBeAsShown(mutation, s.payment, input, "to_pay");
    await applyMove(ctx, mutation, s, { action: "side_payment_cancelled", data: { status: "cancelled" }, release: true });
  },
});
