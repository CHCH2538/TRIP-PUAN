import "server-only";
import { Query, type Models } from "node-appwrite";
import type { ReceivingMethod } from "@/domain/receiving-method";
import { personalAccountForExport } from "./account-promptpay";
import type { BillKind } from "@/domain/trip-budget";
import { effectiveStatusOf } from "@/domain/side-payments";
import { listEvery, membershipRowsOf, type MembershipRow } from "./account-rows";
import type { MutationContext } from "./mutation";
import { isAdvanceRow, listAllExpenseRows, type ExpenseRow } from "./pool-expenses";
import { getEffectiveReceivingAccount } from "./pool-wallets";
import { TABLES } from "./schema";
import { getSettlementRow } from "./settlement-row";
import { listSidePaymentRows } from "./side-payment-rows";
import { getTripRecord, hasPool } from "./trips";

/**
 * Download my data (SUC-54, PDPA): the signed-in person's own data as one JSON file. Their profile and
 * own PromptPay, the Trips they are in, and the records they made or that were recorded for them. Only
 * their own: no other person's name, LINE user ID, PromptPay or Balance. Every field is picked by name,
 * so a column added later never slips in. Money is integer satang, dates as stored.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

type PaymentRow = Models.Row & {
  collectionId: string | null;
  memberId: string;
  amountSatang: number;
  status: string;
  via: string;
  method?: string | null;
  receivedDate: string;
  note?: string | null;
  recordedByMemberId?: string | null;
  confirmedAt?: string | null;
  voidedAt?: string | null;
};
type SlipRow = Models.Row & {
  collectionId: string | null;
  status: string;
  qrStatus: string;
  sentAt?: string | null;
  decidedAt?: string | null;
  rejectReason?: string | null;
};
type SideExpenseRow = Models.Row & { title: string | null; amountSatang: number; spentOn: string; categoryId: string; note: string | null; kind?: BillKind | null };

export type MyTripData = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  closed: boolean;
  archived: boolean;
  me: {
    memberId: string;
    name: string;
    joinedAt: string;
    leftAt: string | null;
    isTripCreator: boolean;
    isMoneyHolder: boolean;
    /** SUC-113: the private budget they set for themselves on this Trip. Only there when they set one. */
    privateBudgetSatang?: number;
  };
  /** The PromptPay this Trip's Members pay into: only when it is theirs (they are the Money holder). */
  receivingPromptPayId?: string;
  /** SUC-86: the same, when the Trip account they set is a bank account. Never both. */
  receivingBankAccount?: NonNullable<AccountData["bankAccount"]>;
  /** Payments they made, and those they recorded as Trip creator or Money holder (whose: not named). */
  payments: Array<{
    id: string;
    collectionId: string | null;
    amountSatang: number;
    status: string;
    via: string;
    method: string | null;
    receivedDate: string;
    note: string | null;
    confirmedAt: string | null;
    /** SUC-56 M5: voided by the Money holder; it stays on record but counts nowhere. */
    voidedAt: string | null;
    createdAt: string;
    paidByMe: boolean;
    recordedByMe: boolean;
  }>;
  slips: Array<{ id: string; collectionId: string | null; status: string; qrStatus: string; sentAt: string | null; decidedAt: string | null; rejectReason: string | null }>;
  /** Pool expenses they recorded. */
  poolExpenses: Array<ExpenseData>;
  /** Advances they paid with their own money. */
  advances: Array<ExpenseData & { status: string | null }>;
  /** Side expenses they paid. */
  sideExpenses: Array<ExpenseData & { /** SUC-113: a treat, or a bill they hid from the others. Only there when it is one. */ kind?: BillKind }>;
  /**
   * Side payments they sent or received (SUC-85). Only the Side payment itself: amount, status as it reads now
   * (an unconfirmed one reads cancelled once the Settlement has started) and which side they were. The other
   * Member is not named.
   */
  sidePayments: Array<{ id: string; amountSatang: number; itemCount: number; status: string; sentAt: string | null; confirmedAt: string | null; createdAt: string; iSent: boolean }>;
};

type ExpenseData = { id: string; title: string | null; amountSatang: number; spentOn: string; categoryId: string; note: string | null; createdAt: string };

/** A Receiving method in full, for its owner's export: a PromptPay ID or a bank account, never both. */
type AccountData = { promptPayId: string | null; bankAccount: { bankCode: string; accountNumber: string; accountName: string } | null };

const accountData = (method: ReceivingMethod | null): AccountData => ({
  promptPayId: method?.kind === "promptpay" ? method.id.value : null,
  bankAccount: method?.kind === "bank" ? { bankCode: method.account.bankCode, accountNumber: method.account.number, accountName: method.account.name } : null,
});

export type MyData = {
  exportedAt: string;
  /**
   * `promptPayId` and `bankAccount`: their Personal account's Receiving method in use, in full (ADR 0008
   * §9: in their own export only). `waitingAccount`: a replaced one still waiting to take effect.
   */
  profile: { lineUserId: string; name: string } & AccountData & { waitingAccount: (AccountData & { effectiveAt: string }) | null };
  trips: MyTripData[];
};

const expenseData = (row: Pick<ExpenseRow, "$id" | "amountSatang" | "spentOn" | "categoryId" | "note" | "$createdAt"> & { title: string | null }): ExpenseData => ({
  id: row.$id,
  title: row.title,
  amountSatang: row.amountSatang,
  spentOn: row.spentOn,
  categoryId: row.categoryId,
  note: row.note ?? null,
  createdAt: row.$createdAt,
});

async function tripData(ctx: Ctx, me: MembershipRow): Promise<MyTripData | null> {
  const { db } = ctx;
  const { tripId, $id: memberId } = me;
  const trip = await getTripRecord(db, tripId);
  if (!trip) return null;
  const [wallet, payments, slips, expenses, sideExpenses, sidePayments, settlement] = await Promise.all([
    getEffectiveReceivingAccount(db, tripId),
    listEvery<PaymentRow>(db, TABLES.payments, [Query.equal("tripId", tripId)]),
    listEvery<SlipRow>(db, TABLES.slips, [Query.equal("tripId", tripId), Query.equal("memberId", memberId)]),
    listAllExpenseRows(db, tripId),
    listEvery<SideExpenseRow>(db, TABLES.sideExpenses, [Query.equal("tripId", tripId), Query.equal("paidByMemberId", memberId)]),
    listSidePaymentRows(db, tripId),
    getSettlementRow(db, tripId),
  ]);
  const isMoneyHolder = wallet?.moneyHolderMemberId === memberId;
  // The Trip account they set as its Money holder, in full (ADR 0008 section 9): a PromptPay ID as
  // before SUC-86, or a bank account.
  const tripAccount = isMoneyHolder ? wallet.account : null;
  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    closed: trip.closedAt !== null,
    archived: trip.archivedAt !== null,
    me: {
      memberId,
      name: me.name,
      joinedAt: me.$createdAt,
      leftAt: me.leftAt ?? null,
      isTripCreator: trip.creatorUserId === ctx.actor!.userId,
      isMoneyHolder: isMoneyHolder && hasPool(trip),
      ...(trip.budget?.type === "private" && typeof me.budgetSatang === "number" && { privateBudgetSatang: me.budgetSatang }),
    },
    ...(tripAccount?.kind === "promptpay" ? { receivingPromptPayId: tripAccount.id.value } : {}),
    ...(tripAccount?.kind === "bank" ? { receivingBankAccount: accountData(tripAccount).bankAccount! } : {}),
    payments: payments
      .filter((p) => p.memberId === memberId || p.recordedByMemberId === memberId)
      .map((p) => ({
        id: p.$id,
        collectionId: p.collectionId ?? null,
        amountSatang: p.amountSatang,
        status: p.status,
        via: p.via,
        method: p.method ?? null,
        receivedDate: p.receivedDate,
        note: p.note ?? null,
        confirmedAt: p.confirmedAt ?? null,
        voidedAt: p.voidedAt ?? null,
        createdAt: p.$createdAt,
        paidByMe: p.memberId === memberId,
        recordedByMe: p.recordedByMemberId === memberId,
      })),
    slips: slips.map((s) => ({
      id: s.$id,
      collectionId: s.collectionId ?? null,
      status: s.status,
      qrStatus: s.qrStatus,
      sentAt: s.sentAt ?? null,
      decidedAt: s.decidedAt ?? null,
      rejectReason: s.rejectReason ?? null,
    })),
    poolExpenses: expenses.filter((e) => !isAdvanceRow(e) && e.recordedByMemberId === memberId).map(expenseData),
    advances: expenses
      .filter((e) => e.paidByMemberId === memberId)
      .map((e) => ({ ...expenseData(e), status: (e as ExpenseRow & { advanceStatus?: string | null }).advanceStatus ?? null })),
    sideExpenses: sideExpenses.map((e) => ({ ...expenseData(e), ...(e.kind && { kind: e.kind }) })),
    sidePayments: sidePayments
      .filter((p) => p.fromMemberId === memberId || p.toMemberId === memberId)
      .map((p) => ({
        id: p.$id,
        amountSatang: p.amountSatang,
        itemCount: p.itemCount,
        status: effectiveStatusOf(p.status, settlement !== null),
        sentAt: p.sentAt ?? null,
        confirmedAt: p.confirmedAt ?? null,
        createdAt: p.$createdAt,
        iSent: p.fromMemberId === memberId,
      })),
  };
}

/** The signed-in person's own data, or null when signed out. */
export async function getMyDataFor(ctx: Ctx): Promise<MyData | null> {
  if (!ctx.actor) return null;
  const { db, actor } = ctx;
  // Their own Personal account, read where every read of it is (account-promptpay.ts), by the session's ID.
  const [memberships, account] = await Promise.all([membershipRowsOf(db, actor.userId), personalAccountForExport(db, actor.userId)]);
  const trips: MyTripData[] = [];
  // One Trip at a time: a person in many Trips must not fan out hundreds of reads at once.
  for (const me of memberships) {
    const trip = await tripData(ctx, me);
    if (trip) trips.push(trip);
  }
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      lineUserId: actor.userId,
      name: actor.name,
      ...accountData(account?.inUse ?? null),
      waitingAccount: account?.waiting ? { ...accountData(account.waiting.method), effectiveAt: account.waiting.effectiveAt } : null,
    },
    trips,
  };
}
