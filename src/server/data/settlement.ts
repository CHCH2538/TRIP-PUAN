import "server-only";
import { createHash } from "node:crypto";
import { Query, type Models } from "node-appwrite";
import { z } from "zod";
import { getStrings } from "@/strings";
import { maskBankAccount, type BankAccount, type MaskedBankAccount } from "@/domain/bank-account";
import type { Satang } from "@/domain/money";
import { maskPromptPayId, type MaskedPromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { onBehalfConfirmers, settlementTransfers, type SettlementTransfer } from "@/domain/settlement";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { getPayeePromptPayFor } from "./account-promptpay";
import { balancesOf, listBalanceRows, poolWalletOf } from "./balance";
import { addChange, type ChangeAction } from "./change-history";
import { actorMemberRow, creatorOrMoneyHolderOfOpenTrip, isLeftMember, listMemberRows, poolWalletRoles, writerMemberRow } from "./collections";
import { forgetReads } from "./dedupe-reads";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { inTransaction, listExpenseRows } from "./pool-expenses";
import { getEffectiveReceivingAccount } from "./pool-wallets";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, getTripRecord, rowId, type TripRecord } from "./trips";

/**
 * The Settlement (SUC-27). The transfers are never stored as a plan: they are worked out every time
 * from the same records and rules as the Balances (SUC-24: approved Advances only, Left members
 * included) and the Pool wallet, which the Money holder pays out or is paid back for
 * (domain/settlement.ts). Only what a receiver marked received is stored, and it stands: the rest is
 * worked out around it.
 *
 * The reads are not one snapshot. A write landing between them makes the Balances disagree with the
 * Pool wallet (settlementTransfers throws a RangeError); the reads run again once, then the caller is
 * asked to try again. Only the Trip ID is logged, never the error's message or an amount.
 *
 * Shapes match app/(app)/trips/[tripId]/settlement/_components/types.ts; hrefs are the page's job.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];
type MemberRow = Awaited<ReturnType<typeof listMemberRows>>[number];

const ROW_LIMIT = 5000;

type SettlementRow = Models.Row & { tripId: string; startedAt: string; startedByMemberId: string; settledAt: string | null };
type TransferRow = Models.Row & {
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountSatang: Satang;
  receivedAt: string;
  receivedByMemberId: string;
};
type SentRow = Models.Row & { tripId: string; fromMemberId: string; toMemberId: string; amountSatang: Satang; sentAt: string };

/**
 * One side of a transfer: a Member, or the Pool wallet, which the Money holder pays out of or is paid
 * back into. The Money holder's side is the Pool wallet only when every satang they move is Pool
 * money: their own Balance lies between 0 and the Pool wallet's position. Otherwise their own money is
 * netted in, and they show as themselves.
 */
export type SettlementParty =
  | { kind: "member"; memberId: string; displayName: string; isMe: boolean }
  | { kind: "pool"; holderName: string; holderIsMe: boolean };

export type SettlementTransferView = {
  /** Still to make: the same for the same two Members. Received: its stored row's ID. */
  transferId: string;
  from: SettlementParty;
  to: SettlementParty;
  satang: Satang;
  /**
   * todo: nothing yet. sent: the payer's heads-up (it closes nothing). received: the receiver confirmed,
   * or someone did on behalf of a Name-only Member.
   */
  status: "todo" | "sent" | "received";
  /** When the payer said they sent it, if they did. */
  sentAt?: string;
  receivedAt?: string;
  /**
   * SUC-82, still to make, the receiver is a Name-only Member: who confirms on their behalf
   * (onBehalfConfirmers), and whether the viewer may. `confirmerName` only for `creator`: the one named
   * person. For the screens only: markTransferReceived works it out again from the Member rows.
   */
  onBehalf?: { by: "creator" | "member" | "payer"; mayConfirm: boolean; confirmerName?: string };
  /** SUC-82, received: confirmed by someone other than the receiver. `sole`: by its payer, as nobody else could. */
  receivedOnBehalf?: { by: string; sole: boolean };
  /** The receiver has a PromptPay on file: the Pool wallet's receiving account, or the Member's own (SUC-38). */
  receiverHasPromptPay: boolean;
  /**
   * The receiver's PromptPay, masked, its last 4 digits, and the QR payload with this exact amount. Only
   * on a transfer the viewer pays, still to make, once the Settlement started and while the Trip is
   * Settling. The page turns the payload into the QR image on the server; the payload itself never
   * reaches the browser. `last4` is worked out here, from the ID: the mask of a national ID ends "70-8".
   */
  qr?: { masked: MaskedPromptPayId; last4: string; payload: string };
};

export type SettlementView = {
  /** For the C7 progress share text. */
  tripName: string;
  started: boolean;
  startedAt: string | null;
  /** Started, and nothing is left to transfer. A record changed after that can open new transfers. */
  settled: boolean;
  /** When the last transfer was marked received (kept even if a later record change opened new ones). */
  settledAt: string | null;
  /**
   * The Bangkok day (YYYY-MM-DD) of the latest money-record change after the Settlement started, so the
   * transfers were worked out again. Null before it starts and when none changed since.
   */
  recalculatedOn: string | null;
  /** Bind into markTransferReceived: refused (`version` / `changed`) when the Settlement moved on since. */
  version: string;
  /** Not started, and the viewer may start it now. */
  canStart: boolean;
  /** Who may start it: the Trip creator and the Money holder (one name when they are the same Member). */
  starterNames: string[];
  /** Received ones first, oldest first; then the ones still to make, largest first (the greedy's order). */
  transfers: SettlementTransferView[];
};

/** The reads disagreed twice in a row: the screen asks the person to try again. */
export type TryAgain = { tryAgain: true };

/** What the Settlement is now, from one pass of reads. */
type SettlementState = {
  members: MemberRow[];
  holderId: string;
  /** The Money holder's side is the Pool wallet (see SettlementParty). */
  holderIsPool: boolean;
  settlement: SettlementRow | null;
  completed: TransferRow[];
  /** The payers' heads-ups: shown, never counted (the version ignores them). */
  sent: SentRow[];
  remaining: SettlementTransfer[];
  version: string;
};

/** A short fixed ID from its parts: hex, so a valid row ID. */
const fixedId = (...parts: string[]) => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);

/** A transfer still to make, named by its Trip and two Members: the greedy never pairs them twice. */
export const transferIdOf = (tripId: string, t: Pick<SettlementTransfer, "fromMemberId" | "toMemberId">) => fixedId(tripId, t.fromMemberId, t.toMemberId);

/**
 * What a viewer saw: the transfers still to make, and which were marked received. A transfer marked,
 * or any record that changes a transfer, changes it.
 */
function settlementVersionOf(remaining: readonly SettlementTransfer[], completed: readonly Pick<TransferRow, "$id">[]): string {
  const parts = [remaining.map((t) => [t.fromMemberId, t.toMemberId, t.satang]), completed.map((t) => t.$id).toSorted()];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

export async function getSettlementRow(db: Db, tripId: string): Promise<SettlementRow | null> {
  try {
    return await db.getRow<SettlementRow>({ databaseId: DATABASE_ID, tableId: TABLES.settlements, rowId: tripId });
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/**
 * Whether a Slip may be sent or confirmed now (SUC-56 M4): not once the Settlement has started, with a
 * Collection or without. Its transfers are paid by their own QR and marked received here, and nothing
 * links a Slip to one, so the same bank transfer could count twice: as a received transfer and as the
 * Slip's Payment. Before it starts, a confirmed Slip only moves a Balance the transfers are worked out from.
 */
export async function acceptsSlips(db: Db, tripId: string): Promise<boolean> {
  return (await getSettlementRow(db, tripId)) === null;
}

async function listTransferRows(db: Db, tripId: string): Promise<TransferRow[]> {
  const { rows } = await db.listRows<TransferRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.settlementTransfers,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows.toSorted((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.$id.localeCompare(b.$id));
}

async function listSentRows(db: Db, tripId: string): Promise<SentRow[]> {
  const { rows } = await db.listRows<SentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.settlementSent,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows;
}

/**
 * The row ID of the next transfer between two Members: the transfer's ID and how many between them were
 * received before. The received row and the payer's heads-up for it share it.
 */
function nextRowIdOf(tripId: string, completed: readonly TransferRow[], t: SettlementTransfer): string {
  const earlier = completed.filter((c) => c.fromMemberId === t.fromMemberId && c.toMemberId === t.toMemberId).length;
  return `${transferIdOf(tripId, t)}-${earlier}`;
}

/**
 * SUC-82: who confirms this transfer on behalf of its receiver, when that receiver is a Name-only Member
 * (no account on their Member row, as it is now); null for any other receiver. The one place the rule is
 * applied: the permission check (standingOn) and the screens (getSettlementFor) both call it.
 */
function onBehalfOf(trip: TripRecord, members: readonly MemberRow[], t: Pick<SettlementTransfer, "fromMemberId" | "toMemberId">) {
  const receiver = members.find((m) => m.$id === t.toMemberId);
  if (!receiver || receiver.userId) return null;
  return onBehalfConfirmers({
    members: members.map((m) => ({ memberId: m.$id, hasAccount: Boolean(m.userId), left: isLeftMember(m) })),
    creatorMemberId: members.find((m) => m.userId === trip.creatorUserId)?.$id ?? null,
    payerMemberId: t.fromMemberId,
  });
}

/** One pass of reads, worked out. Throws a RangeError when the reads disagreed. Null with no Money holder. */
async function readOnce(db: Db, tripId: string): Promise<SettlementState | null> {
  const [members, rows, expenses, { holderId }, settlement, completed, sent] = await Promise.all([
    listMemberRows(db, tripId),
    listBalanceRows(db, tripId),
    listExpenseRows(db, tripId),
    poolWalletRoles(db, tripId),
    getSettlementRow(db, tripId),
    listTransferRows(db, tripId),
    listSentRows(db, tripId),
  ]);
  // createTrip makes the Trip creator the Money holder, so every Trip has one.
  if (!holderId) return null;
  const balances = balancesOf(
    members.map((m) => m.$id),
    rows,
  );
  const pool = poolWalletOf(rows, expenses);
  const remaining = settlementTransfers({
    balances,
    pool,
    moneyHolderMemberId: holderId,
    completed: completed.map((t) => ({ fromMemberId: t.fromMemberId, toMemberId: t.toMemberId, satang: t.amountSatang })),
  });
  const poolPosition = pool.walletSatang - pool.shortfallSatang;
  const own = balances.get(holderId)?.balanceSatang ?? 0;
  const holderIsPool = poolPosition !== 0 && own >= Math.min(0, poolPosition) && own <= Math.max(0, poolPosition);
  return { members, holderId, holderIsPool, settlement, completed, sent, remaining, version: settlementVersionOf(remaining, completed) };
}

/**
 * readOnce, run again once if its reads disagreed; TryAgain if they disagree twice. The one read of
 * "the Settlement now": SUC-38's payee check should use it too, so the stored transfers count there.
 */
export async function readSettlement(db: Db, tripId: string): Promise<SettlementState | TryAgain | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // A page's database reads each thing once per request (SUC-65): the second pass must read again.
    if (attempt > 0) forgetReads(db);
    try {
      return await readOnce(db, tripId);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // The message carries the satang difference: never log it.
      console.error(`Settlement reads disagreed: trip=${tripId}`);
    }
  }
  return { tryAgain: true };
}

export const isTryAgain = (state: object | null): state is TryAgain => state !== null && "tryAgain" in state;

/**
 * The Change history actions of the money records: each can move a Balance, so the transfers are worked
 * out again. Not a recorded or rejected Advance (only approved ones count), nor the Settlement's own
 * marks, PromptPay, Receipts, Members or the Trip: they move none. An edit or delete of a still-waiting
 * Advance counts too (its row doesn't say whether it was approved): a notice too many, never one missed.
 */
const MONEY_RECORD_ACTIONS = [
  "collection_created",
  "collection_updated",
  "collection_deleted",
  "payment_recorded",
  "payment_confirmed",
  "payment_voided",
  "pool_expense_created",
  "pool_expense_updated",
  "pool_expense_deleted",
  "side_expense_created",
  "side_expense_updated",
  "side_expense_deleted",
  "advance_updated",
  "advance_deleted",
  "advance_approved",
  "advance_repaid",
  // SUC-84: an own-money cost counts the moment it is saved, so all three of its actions move a Balance.
  "own_money_cost_added",
  "own_money_cost_edited",
  "own_money_cost_deleted",
  // SUC-84: a take-back is money out of the Pool wallet and a minus on its payer's Balance. It is refused once
  // the Settlement has started; this counts one saved in the same instant as the start.
  "pool_take_back",
] as const satisfies readonly ChangeAction[];

/** The Bangkok day of the latest money-record change after `startedAt`; null when there is none. */
async function recalculatedOnOf(db: Db, tripId: string, startedAt: string): Promise<string | null> {
  const { rows } = await db.listRows<Models.Row>({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [
      Query.equal("tripId", tripId),
      Query.equal("action", [...MONEY_RECORD_ACTIONS]),
      Query.greaterThan("$createdAt", startedAt),
      Query.orderDesc("$createdAt"),
      Query.limit(1),
    ],
    total: false,
  });
  return rows[0] ? bangkokDay(rows[0].$createdAt) : null;
}

/**
 * The actor's Member row when they may start the Settlement: the Trip creator or the Money holder, not
 * a Left member, of a Trip that accepts changes and is in its Settling phase. Null otherwise.
 */
async function starterOf(ctx: Ctx, tripId: string): Promise<MemberRow | null> {
  const [managerId, trip, me] = await Promise.all([creatorOrMoneyHolderOfOpenTrip(ctx, tripId), getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId)]);
  if (managerId === null || !trip || !me || tripPhaseInfo(trip, bangkokToday()).phase !== "settling") return null;
  return me;
}

/** The Trip creator and the Money holder, by name, once each. */
function starterNamesOf(trip: TripRecord, members: readonly MemberRow[], holderId: string): string[] {
  const creator = members.find((m) => m.userId === trip.creatorUserId);
  const holder = members.find((m) => m.$id === holderId);
  return [...new Set([creator?.name, holder?.name].filter((name): name is string => Boolean(name)))];
}

/**
 * The Settlement as it stands, for a Member of the Trip (a Left member too); null for anyone else.
 * Before it starts, the transfers it would make now.
 */
export async function getSettlementFor(ctx: Ctx, tripId: string, { today = bangkokToday() }: { today?: string } = {}): Promise<SettlementView | TryAgain | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const [me, trip] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(db, tripId)]);
  if (!me || !trip) return null;
  const state = await readSettlement(db, tripId);
  if (state === null || isTryAgain(state)) return state;
  const { members, holderId, holderIsPool, settlement, completed, sent, remaining, version } = state;
  // A heads-up counts only for the amount it was given for: a record that changes the transfer voids it.
  const sentAtOf = (rowId: string, satang: Satang) => sent.find((s) => s.$id === rowId && s.amountSatang === satang)?.sentAt;

  const nameOf = (memberId: string) => members.find((m) => m.$id === memberId)?.name ?? getStrings().account.formerMember;
  const partyOf = (memberId: string): SettlementParty =>
    memberId === holderId && holderIsPool
      ? { kind: "pool", holderName: nameOf(holderId), holderIsMe: holderId === me.$id }
      : { kind: "member", memberId, displayName: nameOf(memberId), isMe: memberId === me.$id };

  // Paying is a write like any other: not on an archived Trip (a Closed one is not Settling either).
  const mayPay = settlement !== null && acceptsChanges(trip) && tripPhaseInfo(trip, today).phase === "settling";
  // Pool money goes where Pool money goes: the Pool wallet's receiving account (as Collection payments),
  // except while a new Money holder is asked, when nobody knows yet whose account to pay (S09).
  // SUC-62: the account in use, never one still waiting to take effect.
  const wallet = holderIsPool ? await getEffectiveReceivingAccount(db, tripId) : null;
  // SUC-86: null too while the Trip has no Trip account (no QR, no number, nothing in its place), and
  // when it is a bank account: that has no QR, and its details are not part of this view (an AI app's
  // tool returns it). The payer's page reads them through tripBankAccountInSettlementOf.
  const poolAccount = wallet && !wallet.pendingHolderMemberId ? wallet.account : null;
  const poolId = poolAccount?.kind === "promptpay" ? poolAccount.id : null;
  /**
   * The QR for a transfer the viewer pays, once started and while Settling. Into the Pool wallet: its
   * receiving account. To a Member: their own PromptPay, only through SUC-38's gate (getPayeePromptPayFor).
   */
  const qrOf = async (t: SettlementTransfer): Promise<SettlementTransferView["qr"] | null> => {
    if (!mayPay || t.fromMemberId !== me.$id) return null;
    if (t.toMemberId === holderId && holderIsPool) return poolId ? { masked: maskPromptPayId(poolId), last4: poolId.value.slice(-4), payload: promptPayPayload(poolId, t.satang) } : null;
    const payee = await getPayeePromptPayFor(ctx, tripId, t.toMemberId, today, t.satang);
    return payee ? { masked: payee.payee.maskedPromptPayId, last4: payee.payee.last4, payload: payee.payload } : null;
  };

  const done = completed.map(
    (t): SettlementTransferView => ({
      transferId: t.$id,
      from: partyOf(t.fromMemberId),
      to: partyOf(t.toMemberId),
      satang: t.amountSatang,
      status: "received",
      ...withSentAt(sentAtOf(t.$id, t.amountSatang)),
      receivedAt: t.receivedAt,
      ...(t.receivedByMemberId !== t.toMemberId && { receivedOnBehalf: { by: nameOf(t.receivedByMemberId), sole: t.receivedByMemberId === t.fromMemberId } }),
      // A Pool transfer has one only when the Trip account is a PromptPay ID (not none, not a bank account).
      receiverHasPromptPay: t.toMemberId === holderId && holderIsPool && poolId !== null,
    }),
  );
  const todo = await Promise.all(
    remaining.map(async (t): Promise<SettlementTransferView> => {
      const qr = await qrOf(t);
      const isPool = t.toMemberId === holderId && holderIsPool;
      const sentAt = sentAtOf(nextRowIdOf(tripId, completed, t), t.satang);
      const behalf = onBehalfOf(trip, members, t);
      return {
        transferId: transferIdOf(tripId, t),
        from: partyOf(t.fromMemberId),
        to: partyOf(t.toMemberId),
        satang: t.satang,
        status: sentAt ? "sent" : "todo",
        ...withSentAt(sentAt),
        ...(behalf && {
          onBehalf: {
            by: behalf.by,
            // Not on a Trip that takes no marks (not started, Closed, archived): nothing to offer there.
            mayConfirm: settlement !== null && acceptsChanges(trip) && behalf.memberIds.includes(me.$id),
            ...(behalf.by === "creator" && { confirmerName: nameOf(behalf.memberIds[0]!) }),
          },
        }),
        // Whether a Member has one is only the payer's to know, through the gate.
        receiverHasPromptPay: isPool ? poolId !== null : Boolean(qr),
        ...(qr && { qr }),
      };
    }),
  );
  return {
    tripName: trip.name,
    started: settlement !== null,
    startedAt: settlement?.startedAt ?? null,
    settled: settlement !== null && remaining.length === 0,
    settledAt: settlement?.settledAt ?? null,
    recalculatedOn: settlement ? await recalculatedOnOf(db, tripId, settlement.startedAt) : null,
    version,
    canStart: settlement === null && (await starterOf(ctx, tripId)) !== null,
    starterNames: starterNamesOf(trip, members, holderId),
    transfers: [...done, ...todo],
  };
}

const withSentAt = (sentAt: string | undefined) => (sentAt ? { sentAt } : {});

/**
 * SUC-86: THE gate of a bank Trip account in the Settlement, opened. Null unless, right now: the caller
 * is a Member with a transfer still to make into the Pool wallet, the Settlement has started, the Trip
 * is Settling and takes changes, and no new Money holder is being asked: the conditions getSettlementFor
 * puts on a Pool `qr`, read again on every call. Never leaves this file whole except through
 * revealTripAccountInSettlement.
 */
async function bankTripAccountInSettlement(ctx: Ctx, tripId: string, today: string): Promise<BankAccount | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { db } = ctx;
  const [me, trip] = await Promise.all([actorMemberRow(ctx, tripId), getTripRecord(db, tripId)]);
  if (!me || !trip || !acceptsChanges(trip) || tripPhaseInfo(trip, today).phase !== "settling") return null;
  const state = await readSettlement(db, tripId);
  if (state === null || isTryAgain(state) || state.settlement === null || !state.holderIsPool) return null;
  if (!state.remaining.some((t) => t.fromMemberId === me.$id && t.toMemberId === state.holderId)) return null;
  const wallet = await getEffectiveReceivingAccount(db, tripId);
  if (!wallet || wallet.pendingHolderMemberId || wallet.account?.kind !== "bank") return null;
  return wallet.account.account;
}

/**
 * SUC-86, ADR 0008 section 7.1: a bank Trip account as the payer of a transfer into the Pool wallet
 * sees it on a page: the bank, the last 4 digits and the shortened account name. Its own read, through
 * the gate above, and not a field of getSettlementFor's view: that view is also what an AI app's tool
 * returns, and an account's details never go there (ADR 0008 section 8).
 */
export async function tripBankAccountInSettlementOf(ctx: Ctx, tripId: string, today: string = bangkokToday()): Promise<MaskedBankAccount | null> {
  const account = await bankTripAccountInSettlement(ctx, tripId, today);
  return account && maskBankAccount(account);
}

/**
 * SUC-86, ADR 0008 section 7.3: a bank Trip account's whole number and account name, for the Settlement's
 * show / copy action only (a POST server action, rate-limited per person, never a tool of an AI app).
 * The same gate, read again on every call.
 */
export async function revealTripAccountInSettlement(
  ctx: Ctx,
  tripId: string,
  today: string = bangkokToday(),
): Promise<({ kind: "bank" } & Pick<BankAccount, "number" | "name">) | null> {
  const account = await bankTripAccountInSettlement(ctx, tripId, today);
  return account && { kind: "bank", number: account.number, name: account.name };
}

// ---------------------------------------------------------------- mutations

const tryAgain = (mutation: string) => new InvalidInputError(mutation, [{ path: "settlement", code: "try_again" }]);
const changed = (mutation: string) => new InvalidInputError(mutation, [{ path: "version", code: "changed" }]);
/** SUC-82: the heads-up can't be taken back, its transfer was received since. */
const received = (mutation: string) => new InvalidInputError(mutation, [{ path: "transfer", code: "received" }]);
const closed = (mutation: string) => new InvalidInputError(mutation, [{ path: "trip", code: "closed" }]);
const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/**
 * The Trip creator or Money holder starts the Settlement in the Settling phase. Starting again does
 * nothing: the row ID is the Trip's, so two starts at once collide and the second is "already started".
 * With nothing to transfer, it is settled at once.
 */
export const startSettlement = defineMutation({
  name: "startSettlement",
  input: z.object({ tripId: rowId }),
  authorize: async (ctx, input) => (await starterOf(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ alreadyStarted: boolean }> => {
    const { db } = ctx;
    // Re-read just before writing: the actor may have stopped running the Trip's money since authorize.
    const me = await starterOf(ctx, input.tripId);
    if (!me) throw new ForbiddenError(startSettlement.name);
    if (await getSettlementRow(db, input.tripId)) return { alreadyStarted: true };
    const state = await readSettlement(db, input.tripId);
    if (isTryAgain(state)) throw tryAgain(startSettlement.name);
    if (!state) throw new ForbiddenError(startSettlement.name);

    const now = new Date().toISOString();
    const isSettled = state.remaining.length === 0;
    const by = { tripId: input.tripId, memberId: me.$id, memberName: me.name, targetId: input.tripId };
    try {
      await inTransaction(db, async (transactionId) => {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.settlements,
          rowId: input.tripId,
          data: { tripId: input.tripId, startedAt: now, startedByMemberId: me.$id, settledAt: isSettled ? now : null },
          transactionId,
        });
        await addChange(db, { ...by, action: "settlement_started" }, transactionId);
        if (isSettled) await addChange(db, { ...by, action: "settlement_settled" }, transactionId);
      });
    } catch (error) {
      if (isConflict(error)) return { alreadyStarted: true };
      throw error;
    }
    return { alreadyStarted: false };
  },
});

const receiveInput = z.object({
  tripId: rowId,
  transferId: z.string().regex(/^[0-9a-f]{24}$/),
  version: z.string().regex(/^[0-9a-f]{16}$/),
});

type Standing = {
  me: MemberRow;
  state: SettlementState;
  transfer: SettlementTransfer;
  /** SUC-82: set when the actor confirms on behalf of a Name-only receiver; `payer` when nobody else could. */
  onBehalf: "creator" | "member" | "payer" | null;
};
type Side = "fromMemberId" | "toMemberId";

/**
 * Where the actor stands on a transfer still to make. Only its payer (side `fromMemberId`) or receiver
 * (`toMemberId`: the Money holder for the Pool wallet) may mark it, once the Settlement started. A Left
 * member may receive (marking received only lowers what they are owed, and the Settlement can't settle
 * without them) but not mark sent. A Name-only receiver can never confirm, so whoever onBehalfOf names
 * may receive for them (SUC-82): never a Left member, and the payer only when nobody else can. `changed` when the transfer or the version is no longer the current
 * one; `closed` on a Trip that accepts no changes.
 */
async function standingOn(ctx: Ctx, input: z.output<typeof receiveInput>, side: Side): Promise<"forbidden" | "closed" | "changed" | "tryAgain" | Standing> {
  const memberRowOf = side === "toMemberId" ? actorMemberRow : writerMemberRow;
  const [me, trip] = await Promise.all([memberRowOf(ctx, input.tripId), getTripRecord(ctx.db, input.tripId)]);
  if (!me || !trip) return "forbidden";
  if (!acceptsChanges(trip)) return "closed";
  const state = await readSettlement(ctx.db, input.tripId);
  if (isTryAgain(state)) return "tryAgain";
  if (!state || !state.settlement) return "forbidden";
  const transfer = state.remaining.find((t) => transferIdOf(input.tripId, t) === input.transferId);
  const behalf = transfer && side === "toMemberId" ? onBehalfOf(trip, state.members, transfer) : null;
  const onBehalf = behalf?.memberIds.includes(me.$id) ? behalf.by : null;
  if (transfer && transfer[side] !== me.$id && !onBehalf) return "forbidden";
  if (!transfer || state.version !== input.version) return "changed";
  return { me, state, transfer, onBehalf };
}

function standingOrThrow(standing: Awaited<ReturnType<typeof standingOn>>, mutation: string): Standing {
  if (standing === "forbidden") throw new ForbiddenError(mutation);
  if (standing === "closed") throw closed(mutation);
  if (standing === "changed") throw changed(mutation);
  if (standing === "tryAgain") throw tryAgain(mutation);
  return standing;
}

/**
 * The payer says they sent a transfer: a heads-up for the receiver, shown to every Member. It closes
 * nothing (only the receiver does) and changes no version; no LINE push. Change history (SUC-61):
 * settlement_transfer_sent, in the same transaction. It shares the received row's ID, so a double tap
 * stores one; a heads-up for an amount a record has since changed is given again for the new amount.
 */
export const markTransferSent = defineMutation({
  name: "markTransferSent",
  input: receiveInput,
  authorize: async (ctx, input) => (await standingOn(ctx, input, "fromMemberId")) !== "forbidden",
  run: async (ctx, input): Promise<{ transferId: string }> => {
    const { db } = ctx;
    const { me, state, transfer } = standingOrThrow(await standingOn(ctx, input, "fromMemberId"), markTransferSent.name);
    const rowId = nextRowIdOf(input.tripId, state.completed, transfer);
    const sentAt = new Date().toISOString();
    const earlier = state.sent.find((s) => s.$id === rowId);
    if (earlier?.amountSatang === transfer.satang) return { transferId: input.transferId };
    const data = { tripId: input.tripId, fromMemberId: transfer.fromMemberId, toMemberId: transfer.toMemberId, amountSatang: transfer.satang, sentAt };
    try {
      await inTransaction(db, async (transactionId) => {
        if (earlier) {
          await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.settlementSent, rowId, data: { amountSatang: transfer.satang, sentAt }, transactionId });
        } else {
          await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.settlementSent, rowId, data, transactionId });
        }
        await addChange(
          db,
          {
            tripId: input.tripId,
            memberId: me.$id,
            memberName: me.name,
            action: "settlement_transfer_sent",
            targetId: rowId,
            fields: [{ field: "amountSatang", after: transfer.satang, memberId: transfer.toMemberId }],
          },
          transactionId,
        );
      });
    } catch (error) {
      // Two taps at once: the first one stands.
      if (!isConflict(error)) throw error;
    }
    return { transferId: input.transferId };
  },
});

/**
 * SUC-82: the payer takes back "โอนแล้ว" while the transfer is not received: the heads-up row goes, with a
 * Change history row (settlement_transfer_sent_undone), in one transaction. Only the payer, standing as
 * for markTransferSent. Once received, the transfer is no longer one still to make, so this is refused
 * and the heads-up stays with it: received is final. The refusal is `received` when the payer's heads-up
 * now belongs to a received transfer (the sheet says who confirmed), else `changed`. With no heads-up
 * for the current amount it does nothing. No LINE push, here or on sending again.
 */
export const undoTransferSent = defineMutation({
  name: "undoTransferSent",
  input: receiveInput,
  authorize: async (ctx, input) => (await standingOn(ctx, input, "fromMemberId")) !== "forbidden",
  run: async (ctx, input): Promise<{ transferId: string }> => {
    const { db } = ctx;
    const standing = await standingOn(ctx, input, "fromMemberId");
    if (standing === "changed" && (await sentWasReceived(ctx, input))) throw received(undoTransferSent.name);
    const { me, state, transfer } = standingOrThrow(standing, undoTransferSent.name);
    const rowId = nextRowIdOf(input.tripId, state.completed, transfer);
    const sent = state.sent.find((s) => s.$id === rowId);
    if (sent?.amountSatang !== transfer.satang) return { transferId: input.transferId };
    try {
      await inTransaction(db, async (transactionId) => {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.settlementSent, rowId, transactionId });
        await addChange(
          db,
          {
            tripId: input.tripId,
            memberId: me.$id,
            memberName: me.name,
            action: "settlement_transfer_sent_undone",
            targetId: rowId,
            fields: [{ field: "amountSatang", before: transfer.satang, memberId: transfer.toMemberId }],
          },
          transactionId,
        );
      });
    } catch (error) {
      // Two taps at once: the first one took it back.
      if ((error as { code?: number }).code !== 404 && !isConflict(error)) throw error;
    }
    return { transferId: input.transferId };
  },
});

/**
 * Whether the actor's heads-up for this transfer now sits on a received transfer (they share a row ID).
 * Never while a transfer with that ID is still to make: the pair was received before and is open again,
 * so a stale undo is `changed`, not `received`.
 */
async function sentWasReceived(ctx: Ctx, input: z.output<typeof receiveInput>): Promise<boolean> {
  const [me, state] = await Promise.all([actorMemberRow(ctx, input.tripId), readSettlement(ctx.db, input.tripId)]);
  if (!me || !state || isTryAgain(state)) return false;
  if (state.remaining.some((t) => transferIdOf(input.tripId, t) === input.transferId)) return false;
  return state.completed.some((c) => c.fromMemberId === me.$id && c.$id.startsWith(`${input.transferId}-`) && state.sent.some((s) => s.$id === c.$id));
}

/**
 * The receiver marks a transfer received: it is stored, and stands. The row ID is fixed by the two
 * Members and how many transfers between them were received before, so a double tap (or two at once)
 * collides and is the same answer, while a pair that a later record change opens again can be received
 * again. When nothing is left, the Settlement is settled.
 *
 * SUC-82: for a Name-only receiver, whoever standingOn allows marks it on their behalf. Same input, same
 * checks, same stored row (`receivedByMemberId` is who confirmed); the Change history row is
 * settlement_transfer_received_on_behalf: who confirmed (memberId), for whom (the amount's memberId) and
 * the payer, with `soleConfirmer` when the payer closed their own because nobody else could. No LINE push.
 */
export const markTransferReceived = defineMutation({
  name: "markTransferReceived",
  input: receiveInput,
  authorize: async (ctx, input) => (await standingOn(ctx, input, "toMemberId")) !== "forbidden",
  run: async (ctx, input): Promise<{ transferId: string; settled: boolean }> => {
    const { db } = ctx;
    const { me, state, transfer, onBehalf } = standingOrThrow(await standingOn(ctx, input, "toMemberId"), markTransferReceived.name);
    const transferId = nextRowIdOf(input.tripId, state.completed, transfer);
    const history: Pick<Parameters<typeof addChange>[1], "action" | "fields"> = onBehalf
      ? {
          action: "settlement_transfer_received_on_behalf",
          fields: [
            { field: "amountSatang", after: transfer.satang, memberId: transfer.toMemberId },
            { field: "payer", memberId: transfer.fromMemberId },
            ...(onBehalf === "payer" ? [{ field: "soleConfirmer" }] : []),
          ],
        }
      : { action: "settlement_transfer_received", fields: [{ field: "amountSatang", after: transfer.satang, memberId: transfer.fromMemberId }] };
    try {
      await inTransaction(db, async (transactionId) => {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.settlementTransfers,
          rowId: transferId,
          data: {
            tripId: input.tripId,
            fromMemberId: transfer.fromMemberId,
            toMemberId: transfer.toMemberId,
            amountSatang: transfer.satang,
            receivedAt: new Date().toISOString(),
            receivedByMemberId: me.$id,
          },
          transactionId,
        });
        await addChange(
          db,
          {
            rowId: transferId,
            tripId: input.tripId,
            memberId: me.$id,
            memberName: me.name,
            ...history,
            targetId: transferId,
          },
          transactionId,
        );
      });
    } catch (error) {
      // The same transfer, marked at the same time: it is received once, and this is the same answer.
      if (!isConflict(error)) throw error;
    }
    return { transferId, settled: await settleIfDone(db, input.tripId, me) };
  },
});

/**
 * After a transfer is received: if nothing is left, write settledAt and the settled row. Two last
 * transfers received at once both see nothing left; the settled row's fixed ID (by how many were
 * received) lets only one write it. True when it wrote, or another did: nothing is left.
 *
 * Like a mutation's run, it checks the Trip again just before writing (SUC-57 I4): a closeTrip or
 * archive landing since the transfer was stored gets no settled mark written after it.
 */
async function settleIfDone(db: Db, tripId: string, me: MemberRow): Promise<boolean> {
  const [state, trip] = await Promise.all([readSettlement(db, tripId), getTripRecord(db, tripId)]);
  if (!trip || !acceptsChanges(trip)) return false;
  // Not sure now: the Settlement screen works `settled` out again when it is read.
  if (!state || isTryAgain(state) || !state.settlement || state.remaining.length > 0) return false;
  const now = new Date().toISOString();
  try {
    await inTransaction(db, async (transactionId) => {
      await addChange(
        db,
        {
          rowId: fixedId(tripId, "settled", String(state.completed.length)),
          tripId,
          memberId: me.$id,
          memberName: me.name,
          action: "settlement_settled",
          targetId: tripId,
        },
        transactionId,
      );
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.settlements, rowId: tripId, data: { settledAt: now }, transactionId });
    });
  } catch (error) {
    if (!isConflict(error)) throw error;
  }
  return true;
}
