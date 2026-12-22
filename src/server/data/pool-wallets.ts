import "server-only";
import { Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { MaskedPromptPayId, PromptPayId } from "@/domain/promptpay-id";
import { last4Of, maskReceivingMethod, sameReceivingMethod, type MaskedReceivingMethod, type ReceivingMethod } from "@/domain/receiving-method";
import { bangkokDay } from "@/domain/thai-date";
import { requireFreshSignIn } from "../auth/fresh-sign-in";
import { REMOVED_PROMPTPAY_ID } from "../crypto/promptpay-cipher";
import { hashedRowId } from "../limits";
import { listRepaymentRows } from "./advance-repayments";
import { addChange } from "./change-history";
import { forgetReads } from "./dedupe-reads";
import { isLeftMember } from "./collections";
import { shownName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { hasConfirmedPayment } from "./payments";
import { inTransaction, listExpenseRows } from "./pool-expenses";
import { isBankTripAccount, isTripAccountNeverSet } from "./receiving-account";
import { TRIP_ACCOUNT_DELAY_MS, receivingAccountDelay } from "./receiving-account-delay";
import {
  noReceivingMethod,
  openReceivingMethod,
  openTripAccount,
  receivingMethodPath,
  sealedReceivingMethod,
  sealedTripAccount,
  TRIP_ACCOUNT_COLUMNS,
  TRIP_ACCOUNT_WAITING_COLUMNS,
  type ReceivingMethodColumns,
} from "./receiving-method";
import { DATABASE_ID, TABLES } from "./schema";
import { maskedTripAccount, tripAccountChoiceOf, tripAccountFields, tripAccountOfChoice } from "./trip-account";
import { acceptsChanges, creatorOfOpenTrip, getTripRecord, hasPool, mustHavePool, rowId, type TripRecord } from "./trips";

/**
 * Pool wallets (SUC-9): who the Money holder is, and the Trip account every payment into the Pool wallet
 * goes to (GLOSSARY, ADR 0008): a PromptPay ID or, since SUC-86, a bank account, or none yet on a Trip
 * created with "decide later". No number is ever logged or sent to the browser here.
 *
 * Changing the Money holder takes two people: the Trip creator asks a Member (propose), and only
 * that Member, signed in, chooses the Trip account and accepts. Until then nothing changes.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type PoolWalletRow = Models.Row & {
  tripId: string;
  moneyHolderMemberId: string;
  promptPayId: string;
  /** The Member the Trip creator asked to take over, until they accept or decline. */
  pendingHolderMemberId?: string | null;
  /** When the current Money holder took over. Missing on older rows: since the Trip began. */
  holderSince?: string | null;
  /**
   * SUC-62: a replaced receiving account waiting to take effect, sealed under its own column name, when it
   * takes effect, and the Money holder who asked. Read only here; every reader gets the account in use
   * through getEffectiveReceivingAccount.
   */
  pendingPromptPayId?: string | null;
  pendingPromptPayEffectiveAt?: string | null;
  pendingPromptPayRequestedBy?: string | null;
  // SUC-86: the bank columns of the Trip account, in use and waiting, are read and written only through
  // receiving-method.ts (openTripAccount, sealedTripAccount, TRIP_ACCOUNT_WAITING_COLUMNS).
};
type MemberRow = Models.Row & { tripId: string; userId: string | null; name: string; leftAt?: string | null };

export async function getPoolWalletRow(db: Ctx["db"], tripId: string): Promise<PoolWalletRow | null> {
  const { rows } = await db.listRows<PoolWalletRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolWallets,
    queries: [Query.equal("tripId", tripId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

const pendingOf = (wallet: PoolWalletRow | null) => wallet?.pendingHolderMemberId ?? null;

/** The Member who is the Trip's Money holder. */
export async function getMoneyHolderMemberId(db: Ctx["db"], tripId: string): Promise<string | null> {
  return (await getPoolWalletRow(db, tripId))?.moneyHolderMemberId ?? null;
}

/** The Money holder's name as the Trip knows them (the bot's "app" card), or null. */
export async function getMoneyHolderName(db: Ctx["db"], tripId: string): Promise<string | null> {
  const memberId = await getMoneyHolderMemberId(db, tripId);
  if (!memberId) return null;
  try {
    const row = await db.getRow<MemberRow>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.tripId === tripId ? row.name : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/** The Member asked to become Money holder, if a request is open. */
export async function getPendingHolderMemberId(db: Ctx["db"], tripId: string): Promise<string | null> {
  return pendingOf(await getPoolWalletRow(db, tripId));
}

/**
 * The Money holder is fixed once any money has moved through the Pool wallet: a confirmed payment in,
 * or a Pool expense or an Advance pay-back out (what the Pool log and poolWalletOf count). The Settlement
 * gives the Pool wallet's money and its Shortfall to whoever is Money holder now, so a change after that
 * would hand one person's money or Shortfall to another (SUC-56 M2). The one place this rule lives:
 * proposeMoneyHolder, acceptMoneyHolder and S16 (listMembersFor) all ask it.
 * Kept on an object so tests can stand in for it.
 */
export const moneyHolderLock: {
  hasMoneyMoved(db: Ctx["db"], tripId: string): Promise<boolean>;
} = {
  hasMoneyMoved: async (db, tripId) => {
    const [paidIn, expenses, repayments] = await Promise.all([
      hasConfirmedPayment(db, tripId),
      listExpenseRows(db, tripId),
      listRepaymentRows(db, tripId),
    ]);
    return paidIn || expenses.length > 0 || repayments.length > 0;
  },
};

async function getMemberOfTrip(db: Ctx["db"], tripId: string, memberId: string): Promise<MemberRow | null> {
  try {
    const row = await db.getRow<MemberRow>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

async function getMemberByUser(db: Ctx["db"], tripId: string, userId: string): Promise<MemberRow | null> {
  const { rows } = await db.listRows<MemberRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.members,
    queries: [Query.equal("tripId", tripId), Query.equal("userId", userId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

async function setPending(db: Ctx["db"], wallet: PoolWalletRow, memberId: string | null) {
  await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: { pendingHolderMemberId: memberId } });
}

/**
 * Whether the actor is being asked to become Money holder of a Trip that is still open, and the
 * request still stands. Returns their Member ID and the wallet so callers can act on it.
 */
async function openRequestFor(ctx: Ctx, tripId: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, wallet, me] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    getPoolWalletRow(ctx.db, tripId),
    getMemberByUser(ctx.db, tripId, ctx.actor.userId),
  ]);
  // A Left member is read-only (SUC-26): they never answer a request, even one left over from before.
  // Nor on a no-pool Trip (SUC-113), where nobody holds money.
  if (!trip || !acceptsChanges(trip) || !hasPool(trip) || !wallet || !me || isLeftMember(me) || pendingOf(wallet) !== me.$id) return null;
  return { trip, wallet, me };
}

/** S16 / Trip home: the request the actor has to answer, with names only. Null when there is none. */
export async function getMoneyHolderRequestFor(ctx: Ctx, tripId: string): Promise<{ requestedBy: string; currentHolder: string } | null> {
  const request = await openRequestFor(ctx, tripId);
  if (!request) return null;
  const [creator, holder] = await Promise.all([
    getMemberByUser(ctx.db, tripId, request.trip.creatorUserId),
    getMemberOfTrip(ctx.db, tripId, request.wallet.moneyHolderMemberId),
  ]);
  return { requestedBy: creator?.name ?? "", currentHolder: holder?.name ?? "" };
}

/** How long the asked Member sees that their request was cancelled by the lock (the designer says once; a longer window is PM's call). */
const HOLDER_REQUEST_CANCELLED_MS = 24 * 60 * 60_000;

/**
 * The asked Member's next visit after the lock cancelled their request (holder-request-lock.ts): who
 * stays Money holder, by name. Only for the Member it was for, and only if they are not the holder.
 */
export async function getHolderRequestCancelledFor(ctx: Ctx, tripId: string, now = Date.now()): Promise<{ holder: string } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const me = await getMemberByUser(ctx.db, tripId, ctx.actor.userId);
  if (!me) return null;
  const { rows } = await ctx.db.listRows<Models.Row & { targetId: string }>({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [Query.equal("tripId", tripId), Query.equal("action", "holder_request_cancelled"), Query.equal("targetId", me.$id), Query.orderDesc("$createdAt"), Query.limit(1)],
    total: false,
  });
  const latest = rows[0];
  if (!latest || now - Date.parse(latest.$createdAt) >= HOLDER_REQUEST_CANCELLED_MS) return null;
  const holderId = await getMoneyHolderMemberId(ctx.db, tripId);
  if (!holderId || holderId === me.$id) return null;
  const holder = await getMemberOfTrip(ctx.db, tripId, holderId);
  return holder ? { holder: holder.name } : null;
}

/** Cleared when the asked Member leaves the Trip (members.ts removeMember). */
export async function clearPendingHolderIf(db: Ctx["db"], tripId: string, memberId: string): Promise<void> {
  const wallet = await getPoolWalletRow(db, tripId);
  if (wallet && pendingOf(wallet) === memberId) await setPending(db, wallet, null);
}

/** What a set of Receiving method columns holds on a row, as stored: to put a write back exactly. */
const storedIn = (columns: ReceivingMethodColumns, row: PoolWalletRow): Record<string, unknown> =>
  Object.fromEntries(Object.keys(noReceivingMethod(columns)).map((key) => [key, (row as Record<string, unknown>)[key] ?? null]));

const tripInput = z.object({ tripId: rowId });

/**
 * The Trip creator asks a Member who signed in with LINE to become Money holder. Nothing changes
 * until they accept. Asking someone else replaces the request. Only until money first moves through
 * the Pool wallet (moneyHolderLock).
 */
export const proposeMoneyHolder = defineMutation({
  name: "proposeMoneyHolder",
  input: z.object({ tripId: rowId, memberId: rowId }),
  authorize: async (ctx, input) => {
    if (!(await creatorOfOpenTrip(ctx, input.tripId))) return false;
    if (await moneyHolderLock.hasMoneyMoved(ctx.db, input.tripId)) return false;
    const [member, holderId] = await Promise.all([
      getMemberOfTrip(ctx.db, input.tripId, input.memberId),
      getMoneyHolderMemberId(ctx.db, input.tripId),
    ]);
    return member !== null && member.userId !== null && !isLeftMember(member) && member.$id !== holderId;
  },
  run: async ({ db }, input) => {
    // Checked again just before the write: money may have moved since authorize.
    if (await moneyHolderLock.hasMoneyMoved(db, input.tripId)) throw new ForbiddenError("proposeMoneyHolder");
    await mustHavePool("proposeMoneyHolder", db, input.tripId);
    const wallet = await getPoolWalletRow(db, input.tripId);
    if (!wallet) throw new Error("Pool wallet missing");
    await setPending(db, wallet, input.memberId);
  },
});

/**
 * The asked Member accepts and chooses the Trip account (SUC-86, trip-account.ts): a copy of their own
 * Personal account, read on the server, or a separate account for this Trip. The holder, the Trip
 * account and the cleared request are one row update, so they change together or not at all. A new
 * Money holder's account is a first set: it never waits (receiving-account-delay.ts).
 */
export const acceptMoneyHolder = defineMutation({
  name: "acceptMoneyHolder",
  input: z.object({ tripId: rowId, ...tripAccountFields }).transform((sent, ctx) => ({ tripId: sent.tripId, account: tripAccountChoiceOf(sent, ctx) })),
  // Accepting sets where Pool money goes, so it needs a LINE sign-in in the last 10 minutes (SUC-48),
  // `reauth` otherwise. Anyone who wasn't asked is just "not allowed".
  authorize: async (ctx, input) => {
    if (!(await openRequestFor(ctx, input.tripId))) return false;
    if (await moneyHolderLock.hasMoneyMoved(ctx.db, input.tripId)) return false;
    requireFreshSignIn(ctx.actor, "acceptMoneyHolder");
    return true;
  },
  run: async (ctx, input) => {
    // Re-read just before writing: the request may have been cancelled or the lock reached since.
    const request = await openRequestFor(ctx, input.tripId);
    if (!request || (await moneyHolderLock.hasMoneyMoved(ctx.db, input.tripId))) throw new ForbiddenError("acceptMoneyHolder");
    requireFreshSignIn(ctx.actor, "acceptMoneyHolder");
    const { moneyHolderMemberId, holderSince = null } = request.wallet;
    const { pendingPromptPayEffectiveAt = null, pendingPromptPayRequestedBy = null } = request.wallet;
    // Only now, after every check: "use my Personal account" is read for the acceptor themselves.
    const account = sealedTripAccount("acceptMoneyHolder", await tripAccountOfChoice(ctx, input.account, "acceptMoneyHolder"));
    // holderSince changes in the same write as the holder: a Slip check never sees one without the other.
    await ctx.db.updateRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.poolWallets,
      rowId: request.wallet.$id,
      data: {
        moneyHolderMemberId: request.me.$id,
        ...account,
        pendingHolderMemberId: null,
        holderSince: new Date().toISOString(),
        // SUC-62: the old Money holder's waiting account is dropped with them.
        ...NO_WAITING_ACCOUNT,
      },
    });
    // And once more after writing: money that moved in the meantime went through the old Money holder,
    // so the change is put back and refused.
    if (await moneyHolderLock.hasMoneyMoved(ctx.db, input.tripId)) {
      await ctx.db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolWallets,
        rowId: request.wallet.$id,
        data: {
          moneyHolderMemberId,
          ...storedIn(TRIP_ACCOUNT_COLUMNS, request.wallet),
          pendingHolderMemberId: null,
          holderSince,
          ...storedIn(TRIP_ACCOUNT_WAITING_COLUMNS, request.wallet),
          pendingPromptPayEffectiveAt,
          pendingPromptPayRequestedBy,
        },
      });
      throw new ForbiddenError("acceptMoneyHolder");
    }
  },
});

/** The Trip creator withdraws the request. */
export const cancelMoneyHolderRequest = defineMutation({
  name: "cancelMoneyHolderRequest",
  input: tripInput,
  authorize: async (ctx, input) => {
    if (!(await creatorOfOpenTrip(ctx, input.tripId))) return false;
    return (await getPendingHolderMemberId(ctx.db, input.tripId)) !== null;
  },
  run: async ({ db }, input) => {
    const wallet = await getPoolWalletRow(db, input.tripId);
    if (wallet) await setPending(db, wallet, null);
  },
});

/** The asked Member says no. */
export const declineMoneyHolderRequest = defineMutation({
  name: "declineMoneyHolderRequest",
  input: tripInput,
  authorize: async (ctx, input) => (await openRequestFor(ctx, input.tripId)) !== null,
  run: async (ctx, input) => {
    // Only clear the request if it is still this Member's (the creator may have asked someone else).
    const request = await openRequestFor(ctx, input.tripId);
    if (request) await setPending(ctx.db, request.wallet, null);
  },
});

// ---------------------------------------------------------------- SUC-62: the receiving account in use

/** Clears a waiting account (SUC-62), of either Receiving method. Every write that blanks the receiving account spreads it too. */
export const NO_WAITING_ACCOUNT: Record<string, null> = {
  ...noReceivingMethod(TRIP_ACCOUNT_WAITING_COLUMNS),
  pendingPromptPayEffectiveAt: null,
  pendingPromptPayRequestedBy: null,
};

/**
 * SUC-54, ADR 0008 section 9: what a Closed Trip's wallet holds once its Money holder deleted their
 * account: the removed marker, with the bank fields and any waiting account cleared. The one "removed"
 * state: no mutation removes a Trip account (it is only ever replaced).
 */
export const REMOVED_TRIP_ACCOUNT: Record<string, string | null> = {
  ...noReceivingMethod(TRIP_ACCOUNT_COLUMNS),
  promptPayId: REMOVED_PROMPTPAY_ID,
  ...NO_WAITING_ACCOUNT,
};

type WaitingAccount = { method: ReceivingMethod; effectiveAt: string; requestedBy: string };

/**
 * The wallet's waiting account while it still stands, opened from its own columns. Dropped (null, and
 * never applied) once the Trip is Closed or the Money holder who asked for it is no longer the Money
 * holder, or when it can't be read whole.
 */
function waitingAccountOf(wallet: PoolWalletRow, trip: Pick<TripRecord, "closedAt"> | null): WaitingAccount | null {
  const { pendingPromptPayEffectiveAt: effectiveAt, pendingPromptPayRequestedBy: requestedBy } = wallet;
  if (!effectiveAt || !requestedBy) return null;
  if (!trip || trip.closedAt !== null || requestedBy !== wallet.moneyHolderMemberId) return null;
  const method = openReceivingMethod(TRIP_ACCOUNT_WAITING_COLUMNS, wallet);
  return method ? { method, effectiveAt, requestedBy } : null;
}

const isDue = (waiting: WaitingAccount, now = Date.now()) => Date.parse(waiting.effectiveAt) <= now;

/**
 * The Pool wallet as it is now, with a waiting account whose time has come put in place first (SUC-62).
 * Taking effect is lazy, on the first read after its time: every read of the account comes through here,
 * so no payer is ever shown the old account after it, nor the new one before it. The switch and its
 * promptpay_changed row are one transaction, and the row's ID is fixed per waiting account: when two
 * readers race, the second one's write is a 409 that rolls back, so it happens exactly once. An archived
 * Trip waits (read-only) until it is brought back. `trip`: when the caller has read it already.
 */
async function walletNow(db: Ctx["db"], tripId: string, trip?: TripRecord | null): Promise<PoolWalletRow | null> {
  const wallet = await getPoolWalletRow(db, tripId);
  if (!wallet?.pendingPromptPayEffectiveAt || Date.parse(wallet.pendingPromptPayEffectiveAt) > Date.now()) return wallet;
  const tripNow = trip === undefined ? await getTripRecord(db, tripId) : trip;
  const waiting = tripNow && acceptsChanges(tripNow) ? waitingAccountOf(wallet, tripNow) : null;
  if (!waiting || !isDue(waiting)) return wallet;

  const before = openTripAccount(wallet);
  // Opened from the waiting columns and encrypted again under the in-use columns' names.
  const inUse = sealedTripAccount("receivingAccountTakesEffect", waiting.method);
  try {
    await inTransaction(db, async (transactionId) => {
      await addChange(
        db,
        {
          tripId,
          memberId: waiting.requestedBy,
          rowId: hashedRowId("rac", [wallet.$id, waiting.effectiveAt, waiting.requestedBy]),
          action: "promptpay_changed",
          targetId: tripId,
          fields: [{ field: "promptPayId", before: before ? maskedTripAccount(before) : null, after: maskedTripAccount(waiting.method) }],
        },
        transactionId,
      );
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolWallets,
        rowId: wallet.$id,
        data: { ...inUse, ...NO_WAITING_ACCOUNT },
        transactionId,
      });
    });
  } catch (error) {
    // Another reader put it in place first: read what they wrote.
    if ((error as { code?: number }).code !== 409) throw error;
  }
  // SUC-65: on a page's deduped reads, a parallel read sent while the commit was landing may hold the old row.
  forgetReads(db);
  return getPoolWalletRow(db, tripId);
}

/** The receiving account payers pay into now, and who holds the money. Never a waiting account. */
export type EffectiveReceivingAccount = {
  moneyHolderMemberId: string;
  /** The Member asked to become Money holder, while that request is open (SUC-9). */
  pendingHolderMemberId: string | null;
  /**
   * The Trip account in use, opened: a PromptPay ID or a bank account. Null when there is none to pay
   * into: not set yet (SUC-86: a Trip created with "decide later"), or removed (SUC-54, a Closed Trip).
   * A caller with null shows no number, no QR and no placeholder (ADR 0008 section 5).
   */
  account: ReceivingMethod | null;
};

/**
 * THE read of a Trip's receiving account (SUC-62): the Pay QR and masked number (payments.ts), the
 * Settlement's Pool QR (settlement.ts), the holder's own views here and their data export all read
 * through it. It puts a waiting account in place once its time has come, and never returns one before.
 */
export async function getEffectiveReceivingAccount(db: Ctx["db"], tripId: string): Promise<EffectiveReceivingAccount | null> {
  const wallet = await walletNow(db, tripId);
  if (!wallet) return null;
  return { moneyHolderMemberId: wallet.moneyHolderMemberId, pendingHolderMemberId: pendingOf(wallet), account: openTripAccount(wallet) };
}

// ---------------------------------------------------------------- SUC-48: the receiving account

/** The actor's Member row when they are the current Money holder of an open Trip, with the wallet as it is now. */
async function currentHolderOf(ctx: Ctx, tripId: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), getMemberByUser(ctx.db, tripId, ctx.actor.userId)]);
  // A Left member is read-only (SUC-26): they never set or change where Pool money goes.
  // Nobody holds money on a no-pool Trip (SUC-113).
  if (!trip || !acceptsChanges(trip) || !hasPool(trip) || !me || isLeftMember(me)) return null;
  const wallet = await walletNow(ctx.db, tripId, trip);
  if (!wallet || wallet.moneyHolderMemberId !== me.$id) return null;
  return { trip, wallet, me };
}

type ChangeInput = { tripId: string; account: ReturnType<typeof tripAccountChoiceOf> };

async function changeNow(ctx: Ctx, input: ChangeInput): Promise<{ effectiveAt: string | null; firstSet?: true }> {
  // Checked again just before the write, not only in authorize.
  const holder = await currentHolderOf(ctx, input.tripId);
  if (!holder) throw new ForbiddenError("changeReceivingAccount");
  requireFreshSignIn(ctx.actor, "changeReceivingAccount");
  const { trip, wallet, me } = holder;
  // Only now, after every check: "use my Personal account" is read for the Money holder themselves.
  const method = await tripAccountOfChoice(ctx, input.account, "changeReceivingAccount");
  const current = openTripAccount(wallet);
  const waiting = waitingAccountOf(wallet, trip);
  if ((current && sameReceivingMethod(current, method)) || (waiting && sameReceivingMethod(waiting.method, method))) {
    throw new InvalidInputError("changeReceivingAccount", [{ path: receivingMethodPath(method), code: "same" }]);
  }
  // Both sealed before any write, so "unavailable" (SUC-53) never leaves half a change.
  const sealedInUse = sealedTripAccount("changeReceivingAccount", method);
  const sealedWaiting = sealedReceivingMethod("changeReceivingAccount", TRIP_ACCOUNT_WAITING_COLUMNS, method);
  const { db } = ctx;
  const row = { tripId: input.tripId, memberId: me.$id, memberName: me.name, targetId: input.tripId };
  const masked = { before: current ? maskedTripAccount(current) : null, after: maskedTripAccount(method) };
  // A first set only on a Trip created with no Trip account, while none was ever set. Anything else on
  // file makes this a replace, and the rule module alone says how long either waits.
  const firstSet = isTripAccountNeverSet(wallet.promptPayId);
  const delayNow = async () => (await receivingAccountDelay(db, input.tripId, { replacing: !firstSet })).delayMs;
  const walletWrite = (data: Record<string, unknown>, transactionId: string) =>
    db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data, transactionId });

  let delayMs = await delayNow();
  const switched = delayMs === 0;
  if (switched) {
    try {
      await inTransaction(db, async (transactionId) => {
        // A first set is written only while no Trip account was ever set, read again here, so two first sets
        // racing can't both pass as "first" (and the later one skip the wait). The later one starts over as a replace.
        if (firstSet) {
          forgetReads(db);
          const latest = await getPoolWalletRow(db, input.tripId);
          if (!latest || !isTripAccountNeverSet(latest.promptPayId)) throw new FirstSetTaken();
        }
        await walletWrite({ ...sealedInUse, ...NO_WAITING_ACCOUNT }, transactionId);
        await addChange(
          db,
          firstSet
            ? { ...row, action: "promptpay_set", fields: [{ field: "promptPayId", after: masked.after }] }
            : { ...row, action: "promptpay_changed", fields: [{ field: "promptPayId", ...masked }] },
          transactionId,
        );
      });
    } catch (error) {
      if (!(error instanceof FirstSetTaken)) throw error;
      forgetReads(db);
      return changeNow(ctx, input);
    }
    // And once more after writing (security 12191): a Slip or payment that came in meanwhile means the
    // change must wait after all, so it is put back and waits.
    delayMs = await delayNow();
    if (delayMs === 0) return { effectiveAt: null, ...(firstSet && { firstSet }) };
  }
  const effectiveAt = new Date(Date.now() + delayMs).toISOString();
  await inTransaction(db, async (transactionId) => {
    await walletWrite(
      { ...storedIn(TRIP_ACCOUNT_COLUMNS, wallet), ...sealedWaiting, pendingPromptPayEffectiveAt: effectiveAt, pendingPromptPayRequestedBy: me.$id },
      transactionId,
    );
    if (switched) {
      await addChange(db, { ...row, action: "promptpay_changed", fields: [{ field: "promptPayId", before: masked.after, after: masked.before }] }, transactionId);
    }
    await addChange(
      db,
      { ...row, action: "promptpay_change_requested", fields: [{ field: "promptPayId", ...masked }, { field: "effectiveAt", after: effectiveAt }] },
      transactionId,
    );
  });
  return { effectiveAt };
}

/** A first set found the Trip account already set when it came to write: it is a replace now (security, #287 LOW 1). */
class FirstSetTaken extends Error {}

/**
 * The current Money holder sets or replaces the Trip account (SUC-48, SUC-86), at any time: before or
 * after payments are confirmed. Who the Money holder is stays locked as before; the Trip creator can't
 * set or change someone else's account. Payments already confirmed are untouched. The account is chosen
 * as trip-account.ts says: a copy of the holder's own Personal account (the request carries no number),
 * or a separate one, typed or from their own bank QR. The same account again is refused (`same`),
 * comparing the opened values, and so is the one already waiting. Change history keeps masked values.
 *
 * There is no way to remove a Trip account here or anywhere: once set it is only replaced (ADR 0008
 * section 5), so remove-then-set can never skip the wait.
 *
 * SUC-62: how long the new account waits is receiving-account-delay.ts's alone. The first Trip account
 * of a Trip created with none is a first set: never a wait (promptpay_set). With no wait a replace takes
 * effect at once (promptpay_changed in the same transaction). Asked again after the write: if anything was
 * paid in between, the change is put back and waits like any other. With a wait, the old account stays in
 * use; the new one waits (promptpay_change_requested), replacing any that waited before and restarting
 * the time. Returns when it takes effect (null for now), and `firstSet` when it was the Trip's first.
 */
export const changeReceivingAccount = defineMutation({
  name: "changeReceivingAccount",
  input: z.object({ tripId: rowId, ...tripAccountFields }).transform((sent, ctx) => ({ tripId: sent.tripId, account: tripAccountChoiceOf(sent, ctx) })),
  // Only the Money holder, signed in with LINE in the last 10 minutes (`reauth` otherwise, before `same`
  // can say anything about the number on file). Anyone else is just "not allowed".
  authorize: async (ctx, input) => {
    if ((await currentHolderOf(ctx, input.tripId)) === null) return false;
    requireFreshSignIn(ctx.actor, "changeReceivingAccount");
    return true;
  },
  run: (ctx, input) => changeNow(ctx, input),
});

/** The Money holder or the Trip creator of an open Trip with a waiting account (SUC-62), with what they need to cancel it. */
async function cancellerOf(ctx: Ctx, tripId: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), getMemberByUser(ctx.db, tripId, ctx.actor.userId)]);
  if (!trip || !acceptsChanges(trip) || !me || isLeftMember(me)) return null;
  // Read as it is now: one whose time has come has taken effect and can't be cancelled any more.
  const wallet = await walletNow(ctx.db, tripId, trip);
  const waiting = wallet && waitingAccountOf(wallet, trip);
  if (!wallet || !waiting || isDue(waiting)) return null;
  const allowed = me.$id === wallet.moneyHolderMemberId || trip.creatorUserId === ctx.actor.userId;
  return allowed ? { wallet, waiting, me } : null;
}

/**
 * SUC-62: the Money holder or the Trip creator cancels a waiting receiving account before it takes effect.
 * A normal session is enough: cancelling only keeps the account in use. Anyone else is "not allowed".
 * Its own Change history row names who cancelled, with the waiting account masked.
 */
export const cancelReceivingAccountChange = defineMutation({
  name: "cancelReceivingAccountChange",
  input: tripInput,
  authorize: async (ctx, input) => (await cancellerOf(ctx, input.tripId)) !== null,
  run: async (ctx, input) => {
    // Again just before the write: it may have taken effect or been cancelled since.
    const canceller = await cancellerOf(ctx, input.tripId);
    if (!canceller) throw new ForbiddenError("cancelReceivingAccountChange");
    const { wallet, waiting, me } = canceller;
    const masked = maskedTripAccount(waiting.method);
    await inTransaction(ctx.db, async (transactionId) => {
      await ctx.db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: NO_WAITING_ACCOUNT, transactionId });
      await addChange(
        ctx.db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          memberName: me.name,
          action: "promptpay_change_cancelled",
          targetId: input.tripId,
          fields: [{ field: "pendingPromptPayId", before: masked }],
        },
        transactionId,
      );
    });
  },
});

/** A waiting receiving account as a Member of the Trip sees it (SUC-62): last 4 digits only, never more. */
export type WaitingReceivingAccount = {
  /** The new account's last 4 digits, and the one in use now. */
  last4: string;
  oldLast4: string;
  /** ISO times: when it takes effect, and when it was asked for. */
  effectiveAt: string;
  requestedAt: string;
  /** Who asked for it: the Money holder, or the Trip creator. */
  requestedByName: string;
  /** The Money holder and the Trip creator: the two who can cancel. One person when holderIsCreator. */
  holderName: string;
  creatorName: string;
  holderIsCreator: boolean;
  /** The viewer is the Money holder or the Trip creator. */
  canCancel: boolean;
};

/**
 * The waiting receiving account of a Trip the actor belongs to, for the banners on its money screens and
 * the change screen (SUC-62). Null when nothing waits, or for anyone who isn't a Member. Read as it is
 * now: one whose time has come has taken effect and shows no more.
 */
export async function getWaitingReceivingAccountFor(ctx: Ctx, tripId: string): Promise<WaitingReceivingAccount | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), getMemberByUser(ctx.db, tripId, ctx.actor.userId)]);
  if (!trip || !acceptsChanges(trip) || !me) return null;
  const wallet = await walletNow(ctx.db, tripId, trip);
  const waiting = wallet && waitingAccountOf(wallet, trip);
  if (!wallet || !waiting || isDue(waiting)) return null;
  const old = openTripAccount(wallet);
  if (!old) return null;
  const [requester, holder, creator] = await Promise.all([
    getMemberOfTrip(ctx.db, tripId, waiting.requestedBy),
    wallet.moneyHolderMemberId ? getMemberOfTrip(ctx.db, tripId, wallet.moneyHolderMemberId) : null,
    getMemberByUser(ctx.db, tripId, trip.creatorUserId),
  ]);
  return {
    last4: last4Of(maskReceivingMethod(waiting.method)),
    oldLast4: last4Of(maskReceivingMethod(old)),
    effectiveAt: new Date(waiting.effectiveAt).toISOString(),
    // A waiting account always waited the whole delay from when it was asked (receiving-account-delay.ts).
    requestedAt: new Date(Date.parse(waiting.effectiveAt) - TRIP_ACCOUNT_DELAY_MS).toISOString(),
    requestedByName: requester ? shownName(requester.name) : "",
    holderName: holder ? shownName(holder.name) : "",
    creatorName: creator ? shownName(creator.name) : "",
    holderIsCreator: !!holder && !!creator && holder.$id === creator.$id,
    canCancel: me.$id === wallet.moneyHolderMemberId || trip.creatorUserId === ctx.actor.userId,
  };
}

/**
 * For the change screen's sheet (SUC-62): whether a new account would wait now. The Money holder only;
 * false for anyone else, and for the first Trip account of a Trip created with none (SUC-86).
 */
export async function receivingAccountChangeWaitsFor(ctx: Ctx, tripId: string): Promise<boolean> {
  const holder = await currentHolderOf(ctx, tripId);
  if (!holder) return false;
  return (await receivingAccountDelay(ctx.db, tripId, { replacing: !isTripAccountNeverSet(holder.wallet.promptPayId) })).delayMs > 0;
}

/**
 * The Trip account as its Money holder sees it (SUC-86): masked, as for everyone (ADR 0008 section 7).
 * `method` null while none is set. Null for anyone else: nobody but the Money holder sets or replaces it.
 */
export async function getTripAccountFor(ctx: Ctx, tripId: string): Promise<{ method: MaskedReceivingMethod | null } | null> {
  const holder = await currentHolderOf(ctx, tripId);
  if (!holder) return null;
  const account = openTripAccount(holder.wallet);
  return { method: account ? maskReceivingMethod(account) : null };
}

/**
 * The Trip account as its Money holder sees it on the change screen, when it is a PromptPay ID: masked.
 * Null for anyone else, and when it is a bank account or not set (getTripAccountFor has those).
 */
export async function getReceivingAccountFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ kind: PromptPayId["kind"]; masked: MaskedPromptPayId; last4: string } | null> {
  const method = (await getTripAccountFor(ctx, tripId))?.method;
  return method?.kind === "promptpay" ? { kind: method.idKind, masked: method.masked, last4: method.last4 } : null;
}

/** How long Members see that the receiving account changed (S09 pay, the Collection screen). */
export const ACCOUNT_CHANGED_NOTICE_MS = 7 * 24 * 60 * 60_000;

type ChangeRow = Models.Row & { memberName: string | null };

/**
 * The latest change of the receiving account, while it is under 7 days old: who changed it and the
 * Bangkok day. Never an ID, not even masked. Null otherwise.
 */
export async function getAccountChangedNotice(
  db: Ctx["db"],
  tripId: string,
  now = Date.now(),
): Promise<{ holderName: string; changedOn: string; bank: boolean } | null> {
  const { rows } = await db.listRows<ChangeRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [Query.equal("tripId", tripId), Query.equal("action", "promptpay_changed"), Query.orderDesc("$createdAt"), Query.limit(1)],
    total: false,
  });
  const latest = rows[0];
  if (!latest || now - Date.parse(latest.$createdAt) >= ACCOUNT_CHANGED_NOTICE_MS) return null;
  // `bank`: the account now in use is a bank account, whose pay page has no QR (the notice's words differ).
  // Read from the stored marker alone: nothing is decrypted to learn the kind.
  const wallet = await getPoolWalletRow(db, tripId);
  const bank = wallet !== null && isBankTripAccount(wallet.promptPayId);
  return { holderName: latest.memberName ? shownName(latest.memberName) : "", changedOn: bangkokDay(latest.$createdAt), bank };
}

// ---------------------------------------------------------------- SUC-62: notices

/** How long every Member sees a receiving account changed with no wait (designer 12208 §4g). */
export const ACCOUNT_CHANGED_BANNER_MS = 24 * 60 * 60_000;

/**
 * The latest change of the receiving account while it is under 24 hours old, for the banner on the
 * Trip's money screens (SUC-62 §4g): who changed it, the new account's last 4 digits (from the masked
 * value the history row keeps) and when. A Member only; null otherwise.
 */
export async function getRecentReceivingAccountChangeFor(
  ctx: Ctx,
  tripId: string,
  now = Date.now(),
): Promise<RecentReceivingAccountChange | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const me = await getMemberByUser(ctx.db, tripId, ctx.actor.userId);
  if (!me) return null;
  const { rows } = await ctx.db.listRows<ChangeRow & { fields: string | null }>({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    queries: [Query.equal("tripId", tripId), Query.equal("action", "promptpay_changed"), Query.orderDesc("$createdAt"), Query.limit(1)],
    total: false,
  });
  const latest = rows[0];
  if (!latest || now - Date.parse(latest.$createdAt) >= ACCOUNT_CHANGED_BANNER_MS) return null;
  let after: unknown;
  try {
    after = (JSON.parse(latest.fields ?? "[]") as { field?: string; after?: unknown }[]).find((f) => f.field === "promptPayId")?.after;
  } catch {
    return null;
  }
  const last4 = typeof after === "string" ? after.replace(/\D/g, "").slice(-4) : "";
  if (last4.length !== 4) return null;
  return { name: latest.memberName ? shownName(latest.memberName) : "", last4, changedAt: new Date(latest.$createdAt).toISOString() };
}

/** A recent change of the receiving account, for SUC-62 §4g's banner. */
export type RecentReceivingAccountChange = { name: string; last4: string; changedAt: string };

/**
 * What a Trip's money screens say about its receiving account (SUC-62 §4): a waiting change if there is
 * one, else a change from the last 24 hours, else nothing. Never both: while a new account waits, the
 * banner about it is the one that matters. Members only.
 */
export async function getReceivingAccountStatusFor(
  ctx: Ctx,
  tripId: string,
  now = Date.now(),
): Promise<{ waiting: WaitingReceivingAccount | null; recent: RecentReceivingAccountChange | null }> {
  const waiting = await getWaitingReceivingAccountFor(ctx, tripId);
  return { waiting, recent: waiting ? null : await getRecentReceivingAccountChangeFor(ctx, tripId, now) };
}

/** What the bot's notices about the receiving account say (SUC-62 PR C). Last 4 digits only, and the LINE user IDs to send to. */
export type ReceivingAccountNoticeFacts = {
  trip: TripRecord;
  holder: { memberId: string; name: string; userId: string | null };
  creator: { name: string; userId: string };
  /** The account in use now: its last 4 digits. */
  last4: string | null;
  waiting: { last4: string; oldLast4: string; effectiveAt: string } | null;
};

/** Read after a change is committed, for its notices. Null when the Trip or its wallet is gone, or it is Closed or archived. */
export async function receivingAccountNoticeFacts(db: Ctx["db"], tripId: string): Promise<ReceivingAccountNoticeFacts | null> {
  if (!rowId.safeParse(tripId).success) return null;
  const trip = await getTripRecord(db, tripId);
  if (!trip || !acceptsChanges(trip)) return null;
  const wallet = await walletNow(db, tripId, trip);
  if (!wallet) return null;
  const [holder, creator] = await Promise.all([getMemberOfTrip(db, tripId, wallet.moneyHolderMemberId), getMemberByUser(db, tripId, trip.creatorUserId)]);
  const account = openTripAccount(wallet);
  const inUse = account && last4Of(maskReceivingMethod(account));
  const waiting = waitingAccountOf(wallet, trip);
  const next = waiting && !isDue(waiting) ? last4Of(maskReceivingMethod(waiting.method)) : null;
  return {
    trip,
    holder: { memberId: wallet.moneyHolderMemberId, name: holder ? shownName(holder.name) : "", userId: holder?.userId ?? null },
    creator: { name: creator ? shownName(creator.name) : "", userId: trip.creatorUserId },
    last4: inUse,
    waiting: waiting && next && inUse ? { last4: next, oldLast4: inUse, effectiveAt: new Date(waiting.effectiveAt).toISOString() } : null,
  };
}
