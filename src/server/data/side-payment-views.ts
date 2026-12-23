import "server-only";
import type { Satang } from "@/domain/money";
import { effectiveStatusOf, isLiveStatus, type SidePaymentStatus } from "@/domain/side-payments";
import { actorMemberRow, isLeftMember, listMemberRows } from "./collections";
import type { MutationContext } from "./mutation";
import { onBehalfOf } from "./on-behalf";
import { memberRef, type ExpenseMember } from "./pool-expenses";
import { getSettlementRow } from "./settlement-row";
import { isHiddenFrom } from "./side-expense-visibility";
import { getSideExpenseRow, listSideExpenseRows, listSideExpenseShareRowsOfTrip } from "./side-expenses";
import { getSidePaymentRow, listItemRowsOf, listItemRowsOfSideExpense, listItemRowsOfTrip, listSidePaymentRows } from "./side-payment-rows";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * What the Side payment screens read (SUC-85, ADR 0010). Reads only: every rule is in side-payments.ts, which
 * checks again on every move. A person who is not a Member of the Trip, and for one payment anyone who is not
 * on it, gets null (a page answers "not found").
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

export type ChoiceBill = {
  sideExpenseId: string;
  title: string;
  spentOn: string;
  /** How many Members share it. */
  shareCount: number;
  /** The viewer's own share: what ticking it pays. */
  satang: Satang;
  /** Set when the bill is already in a Side payment that is live (to_pay or sent): it has no tick box. */
  paymentId: string | null;
};

export type ChoiceGroup = {
  payee: ExpenseMember;
  bills: ChoiceBill[];
  /** What this payee owes the viewer on Side expenses the viewer paid and nobody has paid yet. No netting here. */
  alsoOwesMeSatang: Satang;
};

/** A sent Side payment the viewer is to confirm: as the receiver, or for a Name-only receiver (SUC-82). */
export type AwaitingPayment = {
  paymentId: string;
  sender: ExpenseMember;
  receiver: ExpenseMember;
  itemCount: number;
  satang: Satang;
  /** The viewer confirms for the receiver, who has no account. */
  forNameOnly: boolean;
};

export type SidePaymentChoices = {
  groups: ChoiceGroup[];
  /** Sent, not yet confirmed, and the viewer may confirm them (never after the Settlement starts): the Trip home section. */
  awaitingMe: AwaitingPayment[];
  /** The viewer may make a Side payment: the Trip takes changes, the Settlement has not started, they have not left. */
  canPay: boolean;
  settlementStarted: boolean;
  /** Every bill the viewer owes that has not been paid (ticked or not): the Trip home row. */
  unpaidCount: number;
  unpaidSatang: Satang;
};

/** The Side expenses the viewer owes other Members, by payer, with what each payer owes the viewer. Null for a non-Member. */
export async function getSidePaymentChoicesFor(ctx: Ctx, tripId: string): Promise<SidePaymentChoices | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const [me, trip, members, expenses, shares, payments] = await Promise.all([
    actorMemberRow(ctx, tripId),
    getTripRecord(db, tripId),
    listMemberRows(db, tripId),
    listSideExpenseRows(db, tripId),
    listSideExpenseShareRowsOfTrip(db, tripId),
    listSidePaymentRows(db, tripId),
  ]);
  if (!me || !trip) return null;
  const settlement = await getSettlementRow(db, tripId);
  // The Trip home reads this too: a Trip with no Side payment reads no item rows.
  const items = payments.length > 0 ? await listItemRowsOfTrip(db, tripId) : [];
  const started = settlement !== null;
  const statusOf = new Map(payments.map((p) => [p.$id, effectiveStatusOf(p.status, started)]));
  // The state of one owed share: paid (a confirmed item), in a live payment, or free to tick.
  const stateOf = (sideExpenseId: string, memberId: string): { paid: boolean; paymentId: string | null } => {
    const mine = items.filter((i) => i.sideExpenseId === sideExpenseId && i.fromMemberId === memberId);
    return {
      paid: mine.some((i) => statusOf.get(i.paymentId) === "confirmed"),
      paymentId: mine.find((i) => isLiveStatus(statusOf.get(i.paymentId) ?? "cancelled"))?.paymentId ?? null,
    };
  };
  const byPayee = new Map<string, ChoiceGroup>();
  let unpaidCount = 0;
  let unpaidSatang = 0;
  for (const row of expenses.toSorted((a, b) => b.spentOn.localeCompare(a.spentOn) || b.$createdAt.localeCompare(a.$createdAt))) {
    // SUC-113: a treat, or a bill for its payer alone: nobody owes a share of it.
    if (row.kind) continue;
    const expenseShares = shares.filter((s) => s.sideExpenseId === row.$id);
    if (row.paidByMemberId !== me.$id) {
      const own = expenseShares.find((s) => s.memberId === me.$id)?.amountSatang ?? 0;
      if (own > 0 && !stateOf(row.$id, me.$id).paid) {
        const group = byPayee.get(row.paidByMemberId) ?? { payee: memberRef(row.paidByMemberId, members, me.$id), bills: [], alsoOwesMeSatang: 0 };
        group.bills.push({ sideExpenseId: row.$id, title: row.title ?? "", spentOn: row.spentOn, shareCount: expenseShares.length, satang: own, paymentId: stateOf(row.$id, me.$id).paymentId });
        byPayee.set(row.paidByMemberId, group);
        unpaidCount += 1;
        unpaidSatang += own;
      }
    } else {
      // The viewer paid: what each other Member's share still owes them, unless it is paid or in a payment.
      for (const s of expenseShares) {
        if (s.memberId === me.$id || !(s.amountSatang > 0)) continue;
        const state = stateOf(row.$id, s.memberId);
        if (state.paid || state.paymentId) continue;
        const group = byPayee.get(s.memberId) ?? { payee: memberRef(s.memberId, members, me.$id), bills: [], alsoOwesMeSatang: 0 };
        group.alsoOwesMeSatang += s.amountSatang;
        byPayee.set(s.memberId, group);
      }
    }
  }
  const order = new Map(members.map((m, i) => [m.$id, i]));
  const groups = [...byPayee.values()].filter((g) => g.bills.length > 0).toSorted((a, b) => (order.get(a.payee.memberId) ?? 0) - (order.get(b.payee.memberId) ?? 0));
  const awaitingMe = payments.flatMap((p): AwaitingPayment[] => {
    if (effectiveStatusOf(p.status, started) !== "sent") return [];
    const behalf = onBehalfOf(trip, members, p);
    const forNameOnly = p.toMemberId !== me.$id && (behalf?.memberIds.includes(me.$id) ?? false);
    if (p.toMemberId !== me.$id && !forNameOnly) return [];
    return [{ paymentId: p.$id, sender: memberRef(p.fromMemberId, members, me.$id), receiver: memberRef(p.toMemberId, members, me.$id), itemCount: p.itemCount, satang: p.amountSatang, forNameOnly }];
  });
  return { groups, awaitingMe, canPay: acceptsChanges(trip) && !started && !isLeftMember(me), settlementStarted: started, unpaidCount, unpaidSatang };
}

export type SideExpensePaymentState = {
  /** "paid": a share is confirmed. "pending": a share is in a payment not confirmed yet. Else null: no lock line. */
  lock: "pending" | "paid" | null;
  /** Each sharing Member whose share is in a live or confirmed payment: a pill for "sent" and "confirmed". */
  shares: Array<{ memberId: string; state: "to_pay" | "sent" | "confirmed" }>;
  /** Payments not yet sent that the viewer (the receiver, or for a Name-only receiver whoever confirms) may cancel. */
  cancels: Array<{ paymentId: string; step: number; senderName: string }>;
};

/** What the Side expense detail shows of its payments (SUC-85), for any Member of the Trip. Null for anyone else. */
export async function getSideExpensePaymentStateFor(ctx: Ctx, tripId: string, sideExpenseId: string): Promise<SideExpensePaymentState | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(sideExpenseId).success) return null;
  const { db } = ctx;
  const [me, trip, items] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(db, tripId), listItemRowsOfSideExpense(db, tripId, sideExpenseId)]);
  if (!me || !trip) return null;
  if (items.length === 0) return { lock: null, shares: [], cancels: [] };
  const [members, payments, settlement] = await Promise.all([listMemberRows(db, tripId), listSidePaymentRows(db, tripId), getSettlementRow(db, tripId)]);
  const started = settlement !== null;
  const paymentById = new Map(payments.map((p) => [p.$id, p]));
  const shares: SideExpensePaymentState["shares"] = [];
  const cancels: SideExpensePaymentState["cancels"] = [];
  for (const item of items) {
    const payment = paymentById.get(item.paymentId);
    const state = payment ? effectiveStatusOf(payment.status, started) : "cancelled";
    if (!payment || state === "cancelled") continue;
    shares.push({ memberId: item.fromMemberId, state });
    if (state === "to_pay" && (payment.toMemberId === me.$id || (onBehalfOf(trip, members, payment)?.memberIds.includes(me.$id) ?? false))) {
      cancels.push({ paymentId: payment.$id, step: payment.step, senderName: memberRef(payment.fromMemberId, members, me.$id).displayName });
    }
  }
  const lock = shares.some((s) => s.state === "confirmed") ? "paid" : shares.length > 0 ? "pending" : null;
  return { lock, shares, cancels };
}

export type SidePaymentItemView = { sideExpenseId: string; title: string; spentOn: string; satang: Satang };

export type SidePaymentView = {
  paymentId: string;
  tripId: string;
  /** The move the screen's forms send back: a stale one is refused as `changed`. */
  step: number;
  /** As effectiveStatusOf reads it: an unconfirmed payment is cancelled once the Settlement has started. */
  status: SidePaymentStatus;
  sender: ExpenseMember;
  receiver: ExpenseMember;
  amountSatang: Satang;
  items: SidePaymentItemView[];
  sentAt: string | null;
  notReceivedAt: string | null;
  /**
   * Where the viewer stands: the sender, the receiver, or (a Name-only receiver) a Member who confirms for
   * them. `mayConfirm`: the receiver, or whoever the SUC-82 rule names. `solo`: the sender, who confirms
   * their own because nobody else can.
   */
  viewerRole: "sender" | "receiver" | "on_behalf";
  mayConfirm: boolean;
  solo: boolean;
  /** The receiver has no account on their Member row (SUC-82). */
  receiverIsNameOnly: boolean;
  /** When it was confirmed (ISO), and whether the sender closed their own as nobody else could (SUC-82 solo). */
  confirmedAt: string | null;
  confirmedSole: boolean;
  /** Not confirmed when the Settlement started, so it reads as cancelled (worked out, never stored). Both sides see the notice. */
  cancelledBySettlement: boolean;
  /** The Trip takes changes and the Settlement has not started: the moves may be offered. */
  canAct: boolean;
};

/** One Side payment, for its sender, its receiver and whoever confirms for a Name-only receiver. Null for anyone else. */
export async function getSidePaymentFor(ctx: Ctx, tripId: string, paymentId: string): Promise<SidePaymentView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(paymentId).success) return null;
  const { db } = ctx;
  const [me, trip, members, payment, settlement] = await Promise.all([
    actorMemberRow(ctx, tripId),
    getTripRecord(db, tripId),
    listMemberRows(db, tripId),
    getSidePaymentRow(db, tripId, paymentId),
    getSettlementRow(db, tripId),
  ]);
  if (!me || !trip || !payment) return null;
  const behalf = onBehalfOf(trip, members, payment);
  const confirmsForThem = behalf?.memberIds.includes(me.$id) ?? false;
  const viewerRole = payment.fromMemberId === me.$id ? "sender" : payment.toMemberId === me.$id ? "receiver" : confirmsForThem ? "on_behalf" : null;
  if (!viewerRole) return null;
  const started = settlement !== null;
  const itemRows = await listItemRowsOf(db, paymentId);
  const items = await Promise.all(
    itemRows.map(async (item): Promise<SidePaymentItemView> => {
      const expense = await getSideExpenseRow(db, tripId, item.sideExpenseId);
      // SUC-113: a cancelled payment's bill may have become its payer's own, and hidden, since.
      if (expense && isHiddenFrom(expense, me.$id)) return { sideExpenseId: item.sideExpenseId, title: "", spentOn: "", satang: item.amountSatang };
      return { sideExpenseId: item.sideExpenseId, title: expense?.title ?? "", spentOn: expense?.spentOn ?? "", satang: item.amountSatang };
    }),
  );
  return {
    paymentId,
    tripId,
    step: payment.step,
    status: effectiveStatusOf(payment.status, started),
    sender: memberRef(payment.fromMemberId, members, me.$id),
    receiver: memberRef(payment.toMemberId, members, me.$id),
    amountSatang: payment.amountSatang,
    items: items.toSorted((a, b) => b.spentOn.localeCompare(a.spentOn)),
    sentAt: payment.sentAt ?? null,
    notReceivedAt: payment.notReceivedAt ?? null,
    viewerRole,
    mayConfirm: payment.toMemberId === me.$id || confirmsForThem,
    solo: viewerRole === "sender" && confirmsForThem && behalf?.by === "payer",
    receiverIsNameOnly: behalf !== null,
    cancelledBySettlement: started && (payment.status === "to_pay" || payment.status === "sent"),
    confirmedAt: payment.confirmedAt ?? null,
    confirmedSole: payment.status === "confirmed" && behalf !== null && payment.confirmedByMemberId === payment.fromMemberId,
    canAct: acceptsChanges(trip) && !started,
  };
}
