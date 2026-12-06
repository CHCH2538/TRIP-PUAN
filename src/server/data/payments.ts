import "server-only";
import { createHash } from "node:crypto";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { isPayingEarly } from "@/domain/collections";
import { isVoidablePayment, isVoidedPayment } from "@/domain/payments";
import { maskBankAccount, type BankAccount, type MaskedBankAccount } from "@/domain/bank-account";
import type { Satang } from "@/domain/money";
import { maskPromptPayId, type MaskedPromptPayId } from "@/domain/promptpay-id";
import type { ReceivingMethod } from "@/domain/receiving-method";
import { getEffectiveReceivingAccount } from "./pool-wallets";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { bangkokToday } from "@/domain/trip-phase";
import { addChange } from "./change-history";
import { cancelHolderRequestOnLock } from "./holder-request-lock";
import {
  actorMemberRow,
  creatorOrMoneyHolderOfOpenTrip,
  getCollectionRow,
  isLeftMember,
  listMemberRows,
  owedSatangOf,
  poolWalletRoles,
  standingOf,
  writerMemberRow,
} from "./collections";
import { bahtAmount, choice, receivedDate } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsSlips } from "./settlement";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * Payments into the Pool wallet (SUC-10, SUC-11). A confirmed payment is money in: the Pool log's
 * "เงินเข้า" entries are the confirmed payments (no separate table). An overpayment is recorded in
 * full; the excess stays in the Member's Balance and never lowers another Collection.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type PaymentRow = Models.Row & {
  tripId: string;
  collectionId: string;
  memberId: string;
  amountSatang: number;
  status: "waiting" | "confirmed";
  via: "manual" | "slip";
  method?: "transfer" | "cash" | null;
  receivedDate?: string;
  /** SUC-56 M5: set once the Money holder voided it. */
  voidedAt?: string | null;
};

async function anyPayment(db: Ctx["db"], queries: string[]): Promise<boolean> {
  const { rows } = await db.listRows<PaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.payments,
    queries: [...queries, Query.select(["$id"]), Query.limit(1)],
    total: false,
  });
  return rows.length > 0;
}

/**
 * True when the Member has a payment (waiting or confirmed) or a Slip that is not rejected (a draft,
 * waiting or confirmed one): they can't be removed, or a Slip would become a payment for nobody
 * (SUC-56 M3). A rejected Slip counts for nothing.
 */
export async function hasMoneyRecorded(db: Ctx["db"], tripId: string, memberId: string): Promise<boolean> {
  if (await anyPayment(db, [Query.equal("tripId", tripId), Query.equal("memberId", memberId)])) return true;
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.slips,
    queries: [
      Query.equal("tripId", tripId),
      Query.equal("memberId", memberId),
      Query.equal("status", ["draft", "waiting", "confirmed"]),
      Query.select(["$id"]),
      Query.limit(1),
    ],
    total: false,
  });
  return rows.length > 0;
}

/**
 * True once the Trip has any payment row at all: waiting, confirmed, recorded by hand or voided. The
 * receiving-account delay rule's "something was paid" (SUC-62, receiving-account-delay.ts).
 */
export function hasAnyPayment(db: Ctx["db"], tripId: string): Promise<boolean> {
  return anyPayment(db, [Query.equal("tripId", tripId)]);
}

/** True once any payment into the Trip's Pool wallet is confirmed: the Money holder is then fixed. */
export function hasConfirmedPayment(db: Ctx["db"], tripId: string): Promise<boolean> {
  return anyPayment(db, [Query.equal("tripId", tripId), Query.equal("status", "confirmed")]);
}

/**
 * Slips waiting for the Money holder in a Trip (S14's queue), and whose they are (Member IDs, each once).
 * For the Money holder's own eyes only: the bot shows it in their 1:1 status reply, never in a group.
 * A Slip for a Collection waits as a waiting payment; one with no Collection has no payment until it is
 * confirmed, so those are counted from the Slips themselves.
 */
export async function countPendingApprovals(db: Ctx["db"], tripId: string): Promise<{ count: number; memberIds: string[] }> {
  const waiting = (tableId: string) =>
    db.listRows<Models.Row & { memberId: string; collectionId?: string | null }>({
      databaseId: DATABASE_ID,
      tableId,
      queries: [Query.equal("tripId", tripId), Query.equal("status", "waiting"), Query.select(["$id", "memberId", "collectionId"]), Query.limit(1000)],
      total: false,
    });
  const [{ rows: payments }, { rows: slips }] = await Promise.all([waiting(TABLES.payments), waiting(TABLES.slips)]);
  const rows = [...payments, ...slips.filter((s) => !s.collectionId)];
  return { count: rows.length, memberIds: [...new Set(rows.map((p) => p.memberId))] };
}

// ---------------------------------------------------------------- reads

export type PayView =
  | {
      state: "owes";
      /** What the Member still owes for this Collection: the QR's exact amount. */
      satang: Satang;
      /** The PromptPay QR payload, built here from the stored PromptPay ID. Becomes the QR image only. */
      payload: string;
      holder: { displayName: string; maskedPromptPayId: MaskedPromptPayId };
      collection: { number: number; name: string | null; dueDate: string };
      isEarly: boolean;
    }
  /**
   * SUC-86: the same, when the Trip account is a bank account (ADR 0008): no QR. Masked only: the bank,
   * the last 4 digits and the shortened account name. The whole number and name come only from the show
   * / copy action (revealTripAccountForCollection).
   */
  | {
      state: "owes_bank";
      satang: Satang;
      holder: { displayName: string; account: MaskedBankAccount };
      collection: { number: number; name: string | null; dueDate: string };
      isEarly: boolean;
    }
  /** Paid, exempt, or nothing left to pay. */
  | { state: "nothing" }
  /** A Slip waits for the Money holder: the Member is not asked to pay again (SUC-13). */
  | { state: "slip_waiting" }
  /** A new Money holder is asked and hasn't answered: whose account the QR should pay is unknown, so no QR. */
  | { state: "holder_changing" }
  /**
   * SUC-86: the Trip has no Trip account to pay into (created with "decide later", none set since). No
   * QR, no number, no placeholder (ADR 0008 section 5): the screen says there is no account yet. Who is
   * reading and the Trip creator's name are for its words only (the Trip creator holds the role meanwhile).
   */
  | { state: "no_account"; isCreator: boolean; creatorName: string }
  /** SUC-56: a Closed or archived Trip records no payment, so offering a QR would take money that is never recorded. */
  | { state: "trip_ended" }
  /** SUC-26: a Left member sends no Slip, so gets no QR: the Money holder records what they pay. */
  | { state: "view_only" };

type OwedPayView = Extract<PayView, { state: "owes" }>;
/** What the viewer owes for a Collection, with the Trip account to pay it into, opened. Never leaves this file. */
type OwedGate = { state: "owed"; account: ReceivingMethod } & Pick<OwedPayView, "satang" | "collection" | "isEarly"> & { holderName: string };

/**
 * S09: the viewer's own amount still owed for a Collection, and how to pay it: the QR for a PromptPay
 * Trip account, the masked bank details for a bank account. Members only (null otherwise). The amount
 * comes from the records, never from the request; a raw PromptPay ID never leaves this file except
 * inside the payload, and a bank account number only through revealTripAccountForCollection.
 */
export async function getPayFor(ctx: Ctx, tripId: string, collectionId: string, today: string = bangkokToday()): Promise<PayView | null> {
  const gate = await payGate(ctx, tripId, collectionId, today);
  if (gate?.state !== "owed") return gate;
  const { account, holderName, satang, collection, isEarly } = gate;
  if (account.kind === "bank") return { state: "owes_bank", satang, holder: { displayName: holderName, account: maskBankAccount(account.account) }, collection, isEarly };
  return {
    state: "owes",
    satang,
    payload: promptPayPayload(account.id, satang),
    holder: { displayName: holderName, maskedPromptPayId: maskPromptPayId(account.id) },
    collection,
    isEarly,
  };
}

/**
 * SUC-105: S09 "เปลี่ยนจำนวน". A PromptPay QR for part of what the viewer owes. `refused`: anything the
 * Pay screen would not show a QR for (not a Member, a Left member, a Closed Trip, a Slip waiting, a new
 * Money holder, nothing owed, a bank Trip account). `invalid`: not a whole number of satang above 0.
 * `owed_changed`: more than is owed now, which says what is.
 */
export type PartPayQr =
  | { ok: true; payload: string; satang: Satang; owedSatang: Satang }
  | { ok: false; reason: "refused" | "invalid" }
  | { ok: false; reason: "owed_changed"; owedSatang: Satang };

/**
 * The same gate as getPayFor, then the amount: 0 < amountSatang <= what is still owed. The Member is
 * always the viewer (ctx.actor): the request names no Member, so no one can make a QR for someone else.
 * The amount is the one thing the browser chooses, and it can only be less than or equal to the records'.
 */
export async function getPartPayQrFor(ctx: Ctx, tripId: string, collectionId: string, amountSatang: number, today: string = bangkokToday()): Promise<PartPayQr> {
  const gate = await payGate(ctx, tripId, collectionId, today);
  if (gate?.state !== "owed" || gate.account.kind !== "promptpay") return { ok: false, reason: "refused" };
  if (!Number.isSafeInteger(amountSatang) || amountSatang < 1) return { ok: false, reason: "invalid" };
  if (amountSatang > gate.satang) return { ok: false, reason: "owed_changed", owedSatang: gate.satang };
  return { ok: true, payload: promptPayPayload(gate.account.id, amountSatang), satang: amountSatang, owedSatang: gate.satang };
}

/** What the show / copy action hands a payer of a Collection: a bank Trip account's whole number and name. */
export type RevealedTripAccount = { kind: "bank" } & Pick<BankAccount, "number" | "name">;

/**
 * SUC-86, ADR 0008 section 7.3: the Trip account's whole number and account name, for the Pay screen's
 * show / copy action only (a POST server action, rate-limited per person, never a tool of an AI app).
 * Null unless the same gate as the Pay screen passes right now: the caller is a Member who still owes
 * this Collection, with no Slip waiting, on a Trip that takes payments, with no new Money holder being
 * asked. A bank account only: a PromptPay Trip account is paid by its QR, as before.
 */
export async function revealTripAccountForCollection(ctx: Ctx, tripId: string, collectionId: string, today: string = bangkokToday()): Promise<RevealedTripAccount | null> {
  const gate = await payGate(ctx, tripId, collectionId, today);
  if (gate?.state !== "owed" || gate.account.kind !== "bank") return null;
  return { kind: "bank", number: gate.account.account.number, name: gate.account.account.name };
}

/** THE gate of the Pay screen: every state but "owes", or what is owed with the Trip account opened. */
async function payGate(ctx: Ctx, tripId: string, collectionId: string, today: string): Promise<Exclude<PayView, { state: "owes" | "owes_bank" }> | OwedGate | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(collectionId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [collection, trip] = await Promise.all([getCollectionRow(db, tripId, collectionId), getTripRecord(db, tripId)]);
  if (!collection || !trip) return null;
  // The same rule the Slip and recordPayment paths use: no QR where a payment can never be recorded.
  if (!acceptsChanges(trip)) return { state: "trip_ended" };
  if (isLeftMember(me)) return { state: "view_only" };

  const [owedSatang, { rows: mine }] = await Promise.all([
    owedSatangOf(db, collection, me.$id),
    db.listRows<PaymentRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.payments,
      queries: [Query.equal("collectionId", collectionId), Query.equal("memberId", me.$id), Query.limit(100)],
      total: false,
    }),
  ]);
  const { remainingSatang } = standingOf(owedSatang, mine);
  if (remainingSatang === 0) return { state: "nothing" };
  if (mine.some((p) => p.status === "waiting")) return { state: "slip_waiting" };

  const [wallet, members, { rows: collections }] = await Promise.all([
    // SUC-62: the account in use, never one still waiting to take effect.
    getEffectiveReceivingAccount(db, tripId),
    listMemberRows(db, tripId),
    db.listRows<Models.Row & { dueDate: string }>({
      databaseId: DATABASE_ID,
      tableId: TABLES.collections,
      queries: [Query.equal("tripId", tripId), Query.select(["$id", "dueDate"]), Query.limit(100)],
      total: false,
    }),
  ]);
  if (wallet?.pendingHolderMemberId) return { state: "holder_changing" };
  const holder = wallet ? members.find((m) => m.$id === wallet.moneyHolderMemberId) : undefined;
  if (!wallet || !holder) throw new Error("Pool wallet has no Money holder");
  if (!wallet.account) {
    const creator = members.find((m) => m.userId === trip.creatorUserId);
    return { state: "no_account", isCreator: creator?.$id === me.$id, creatorName: creator?.name ?? "" };
  }

  return {
    state: "owed",
    account: wallet.account,
    holderName: holder.name,
    satang: remainingSatang,
    collection: { number: collection.number, name: collection.name, dueDate: collection.dueDate },
    isEarly: isPayingEarly({
      dueDate: collection.dueDate,
      otherDueDates: collections.filter((c) => c.$id !== collectionId).map((c) => c.dueDate),
      today,
    }),
  };
}

// ---------------------------------------------------------------- mutations

/**
 * SUC-56 M5: the payment's row ID, from the record form's one-time key. The same form sent twice
 * (a double tap, a retry) names the same row, so the second write is a 409. 36 hex characters: the
 * longest row ID Appwrite takes. The Trip is in the hash, so a key can never reach another Trip's row.
 */
const paymentIdOf = (tripId: string, requestKey: string) =>
  createHash("sha256").update(`${tripId}|${requestKey}`).digest("hex").slice(0, 36);

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/**
 * SUC-56 M5 (PM, 5 Dec 2026): no payment recorded by hand once the Settlement has started. Its
 * transfers are paid and marked received instead, and nothing links a hand-recorded payment to one,
 * so the same bank transfer could count twice. The same rule as Slips (acceptsSlips, SUC-56 M4).
 */
const settling = () => new InvalidInputError("recordPayment", [{ path: "amount", code: "settling" }]);

/**
 * S08 record: the Trip creator or Money holder records a payment they received (cash, a transfer
 * whose Slip never came, a name-only Member). Confirmed at once, as money into the Pool wallet, with
 * who recorded it. Less than owed leaves the Member part paid; more stays in their Balance.
 *
 * `requestKey` (SUC-56 M5): the form's one-time key. Sent again, the payment it saved comes back and
 * nothing is written twice; with another Member, Collection or amount, it is refused; while the first
 * send is still writing, the second fails (nothing is written twice) and a retry gets the answer. Without a key
 * (a form opened before it had one) each send is a new payment, as before.
 */
export const recordPayment = defineMutation({
  name: "recordPayment",
  input: z.object({
    tripId: rowId,
    collectionId: rowId,
    memberId: rowId,
    amount: bahtAmount,
    receivedDate,
    method: choice(["transfer", "cash"]),
    note: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((note) => note || null),
    requestKey: z.uuid().optional(),
  }),
  authorize: async (ctx, input) => {
    if (!(await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId))) return false;
    // While a new Money holder is asked, nobody knows whose account the money is in (security, SUC-9).
    if ((await poolWalletRoles(ctx.db, input.tripId)).pendingHolderId !== null) return false;
    if (!(await getCollectionRow(ctx.db, input.tripId, input.collectionId))) return false;
    const members = await listMemberRows(ctx.db, input.tripId);
    if (!members.some((m) => m.$id === input.memberId)) return false;
    // Only someone who may record learns why: the Settlement has started.
    if (!(await acceptsSlips(ctx.db, input.tripId))) throw settling();
    return true;
  },
  run: async (ctx, input): Promise<{ paymentId: string }> => {
    const { db } = ctx;
    // Re-read just before writing: since authorize, the Trip creator may have asked a new Money holder,
    // the actor may have stopped being Money holder, or the Trip may have closed.
    const [me, managerId, { pendingHolderId }] = await Promise.all([
      actorMemberRow(ctx, input.tripId),
      creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId),
      poolWalletRoles(db, input.tripId),
    ]);
    if (!me || managerId === null || pendingHolderId !== null) throw new ForbiddenError("recordPayment");
    if (!(await acceptsSlips(db, input.tripId))) throw settling();
    const paymentId = input.requestKey ? paymentIdOf(input.tripId, input.requestKey) : ID.unique();
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.payments,
        rowId: paymentId,
        data: {
          tripId: input.tripId,
          collectionId: input.collectionId,
          memberId: input.memberId,
          amountSatang: input.amount,
          status: "confirmed",
          via: "manual",
          method: input.method,
          receivedDate: input.receivedDate,
          note: input.note,
          recordedByMemberId: me.$id,
          confirmedAt: new Date().toISOString(),
        },
        transactionId,
      });
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          action: "payment_recorded",
          targetId: paymentId,
          fields: [
            { field: "amountSatang", after: input.amount, memberId: input.memberId },
            { field: "method", after: input.method },
            { field: "receivedDate", after: input.receivedDate },
            ...(input.note ? [{ field: "note", after: input.note }] : []),
          ],
        },
        transactionId,
      );
      await cancelHolderRequestOnLock(db, input.tripId, transactionId);
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      if (!input.requestKey || !isConflict(error)) throw error;
      // The same form, sent again: the same answer, if it is the same payment.
      const saved = await getPaymentRow(db, paymentId);
      // Still being written by the first send: an error now, and a retry (same key) gets the answer.
      if (!saved) throw error;
      const isSame =
        saved.tripId === input.tripId && saved.collectionId === input.collectionId && saved.memberId === input.memberId && saved.amountSatang === input.amount;
      // A voided payment doesn't count: "saved" would be a false answer.
      if (!isSame || isVoidedPayment(saved)) throw new ForbiddenError("recordPayment");
    }
    return { paymentId };
  },
});

async function getPaymentRow(db: Ctx["db"], paymentId: string): Promise<PaymentRow | null> {
  try {
    return await db.getRow<PaymentRow>({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: paymentId });
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

// ---------------------------------------------------------------- void (SUC-56 M5)

/**
 * The actor's Member row when they may void payments in this Trip: the Money holder (whose account
 * the money went to, so who knows it never came), not a Left member, of a Trip that accepts changes
 * (not Closed, not archived), with no new Money holder asked. Not the Trip creator.
 */
async function moneyHolderOfOpenTrip(ctx: Ctx, tripId: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me, { holderId, pendingHolderId }] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    writerMemberRow(ctx, tripId),
    poolWalletRoles(ctx.db, tripId),
  ]);
  if (!trip || !acceptsChanges(trip) || !me || me.$id !== holderId || pendingHolderId !== null) return null;
  return me;
}

/** A payment of this Trip the Money holder may void (domain/payments.ts), or null. */
async function voidablePaymentOf(db: Ctx["db"], tripId: string, paymentId: string): Promise<PaymentRow | null> {
  const payment = await getPaymentRow(db, paymentId);
  return payment && payment.tripId === tripId && isVoidablePayment(payment) ? payment : null;
}

/**
 * Once the Settlement has started, its transfers are worked out from the payments: a void would move
 * them after people were told what to pay. The same moment as for Slips and recording (acceptsSlips).
 */
const voidSettling = () => new InvalidInputError("voidPayment", [{ path: "payment", code: "settling" }]);

/** One void per payment, ever: a second write of it is a 409 and rolls its transaction back. */
const voidChangeId = (paymentId: string) => createHash("sha256").update(`${paymentId}|void`).digest("hex").slice(0, 36);

/** The Pool log: whether the viewer may void payments here now, so voidable rows open the confirm sheet. */
export async function canVoidPaymentsFor(ctx: Ctx, tripId: string): Promise<boolean> {
  return (await moneyHolderOfOpenTrip(ctx, tripId)) !== null && (await acceptsSlips(ctx.db, tripId));
}

export type VoidPaymentView = {
  paymentId: string;
  memberName: string;
  collectionId: string;
  collectionNumber: number;
  satang: Satang;
  method: "transfer" | "cash" | null;
  receivedDate: string;
};

/** The confirm sheet: the payment as it was recorded. Null unless the viewer may void it now. */
export async function getVoidPaymentFor(ctx: Ctx, tripId: string, paymentId: string): Promise<VoidPaymentView | null> {
  if (!rowId.safeParse(paymentId).success || !(await canVoidPaymentsFor(ctx, tripId))) return null;
  const payment = await voidablePaymentOf(ctx.db, tripId, paymentId);
  if (!payment) return null;
  const [members, collection] = await Promise.all([listMemberRows(ctx.db, tripId), getCollectionRow(ctx.db, tripId, payment.collectionId)]);
  const member = members.find((m) => m.$id === payment.memberId);
  if (!member || !collection) return null;
  return {
    paymentId: payment.$id,
    memberName: member.name,
    collectionId: collection.$id,
    collectionNumber: collection.number,
    satang: payment.amountSatang,
    method: payment.method ?? null,
    receivedDate: payment.receivedDate ?? "",
  };
}

/**
 * SUC-56 M5: the Money holder voids a payment recorded by hand (saved twice, or money that never
 * came). The row stays, marked voided, and counts nowhere (domain/payments.ts); the Change history
 * keeps who voided it, the amount, and the reason if one was given. Not once the Settlement has started.
 */
export const voidPayment = defineMutation({
  name: "voidPayment",
  input: z.object({
    tripId: rowId,
    paymentId: rowId,
    reason: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((reason) => reason || null),
  }),
  authorize: async (ctx, input) => {
    if (!(await moneyHolderOfOpenTrip(ctx, input.tripId))) return false;
    if (!(await voidablePaymentOf(ctx.db, input.tripId, input.paymentId))) return false;
    // Only the Money holder learns why: the Settlement has started.
    if (!(await acceptsSlips(ctx.db, input.tripId))) throw voidSettling();
    return true;
  },
  run: async (ctx, input): Promise<{ paymentId: string }> => {
    const { db } = ctx;
    // Re-read just before writing: the holder, the Trip, the payment or the Settlement may have moved.
    const [me, payment] = await Promise.all([moneyHolderOfOpenTrip(ctx, input.tripId), voidablePaymentOf(db, input.tripId, input.paymentId)]);
    if (!me || !payment) throw new ForbiddenError("voidPayment");
    if (!(await acceptsSlips(db, input.tripId))) throw voidSettling();
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.payments,
        rowId: payment.$id,
        data: { voidedAt: new Date().toISOString(), voidedByMemberId: me.$id },
        transactionId,
      });
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          memberName: me.name,
          rowId: voidChangeId(payment.$id),
          action: "payment_voided",
          targetId: payment.$id,
          fields: [{ field: "amountSatang", before: payment.amountSatang, memberId: payment.memberId }],
          ...(input.reason ? { reason: input.reason } : {}),
        },
        transactionId,
      );
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      // Voided by a send at the same moment: done already.
      if (!isConflict(error)) throw error;
    }
    return { paymentId: payment.$id };
  },
});
