import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { BankAccount } from "@/domain/bank-account";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { maskReceivingMethod, sameReceivingMethod, type MaskedReceivingMethod, type ReceivingMethod } from "@/domain/receiving-method";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { requireFreshSignIn } from "../auth/fresh-sign-in";
import { actorMemberRow, isLeftMember, listMemberRows } from "./collections";
import { forgetReads } from "./dedupe-reads";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { ACCOUNT_CHANGED_NOTICE_MS } from "./pool-wallets";
import { personalAccountDelayRule } from "./receiving-account-delay";
import {
  noReceivingMethod,
  openReceivingMethod,
  PERSONAL_ACCOUNT_COLUMNS,
  PERSONAL_ACCOUNT_WAITING_COLUMNS,
  receivingMethodFields,
  receivingMethodOf,
  receivingMethodPath,
  sealedReceivingMethod,
} from "./receiving-method";
import { DATABASE_ID, TABLES } from "./schema";
import { isTryAgain, readSettlement } from "./settlement";
import { hasOpenSidePayment } from "./side-payment-rows";
import { acceptsChanges, getTripRecord, rowId } from "./trips";

/**
 * A person's Personal account (GLOSSARY, ADR 0008; SUC-38's "own PromptPay"): where other Members pay
 * them directly, in Settlement transfers. It belongs to their account (their LINE user ID), not to a
 * Trip, so it is set once and reused in every Trip. It has one Receiving method at a time: a PromptPay
 * ID, or a bank account (bank, number, name). No QR image is kept.
 *
 * This file is the only reader and writer of the table. What leaves it:
 * - masked, to the person themselves (getMyPersonalAccountFor) and to a Member who owes them, through
 *   the gate (payeeReceivingMethodOf);
 * - in full, only to a Member who owes them right now: inside a PromptPay QR, and from the show / copy
 *   action (revealPayeeAccount), both through the gate; and to the person, in their own data export
 *   (personalAccountForExport), and as the copy they choose to make their Trip's account
 *   (personalAccountToCopy, SUC-86);
 * - that it changed, for 7 days, to a Member who owes them (getPayeeAccountChangedFor).
 * Nobody else, nothing else (no other read, no log, no group message) ever gets any of it.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

/**
 * `promptPayId` null and no bank account: none set, or the person removed theirs (the row stays, see
 * removeMyPersonalAccount). The Receiving method columns are read only through openReceivingMethod.
 */
type PersonalAccountRow = Models.Row & {
  userId: string;
  promptPayId: string | null;
  changedAt?: string | null;
  pendingEffectiveAt?: string | null;
};

async function rowOf(db: Ctx["db"], userId: string): Promise<PersonalAccountRow | null> {
  const { rows } = await db.listRows<PersonalAccountRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.accountPromptPay,
    queries: [Query.equal("userId", userId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;
const isGone = (error: unknown) => (error as { code?: number }).code === 404;

const writeRow = (db: Ctx["db"], row: PersonalAccountRow, data: Record<string, string | null>) =>
  db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.accountPromptPay, rowId: row.$id, data });

// ---------------------------------------------------------------- a Receiving method that waits

/** Clears a waiting Receiving method. Every write that puts one in use, or removes one, spreads it too. */
const NO_WAITING = { ...noReceivingMethod(PERSONAL_ACCOUNT_WAITING_COLUMNS), pendingEffectiveAt: null };

const inUseOf = (row: PersonalAccountRow) => openReceivingMethod(PERSONAL_ACCOUNT_COLUMNS, row);

/** The row's waiting Receiving method and when it takes effect, or null when nothing waits. */
function waitingOf(row: PersonalAccountRow): { method: ReceivingMethod; effectiveAt: string } | null {
  if (!row.pendingEffectiveAt) return null;
  const method = openReceivingMethod(PERSONAL_ACCOUNT_WAITING_COLUMNS, row);
  return method ? { method, effectiveAt: row.pendingEffectiveAt } : null;
}

/**
 * The person's row as it is now, with a waiting Receiving method whose time has come put in use first
 * (ADR 0008 §6). Taking effect is lazy, on the first read after its time: every read of the account
 * comes through here, so no payer is shown the old account after it, nor the new one before it. The
 * waiting values are opened and encrypted again under the in-use columns' names; `changedAt` becomes
 * the time it took effect, so payers get the 7-day "account changed" notice from then.
 *
 * The row is read again just before the write and left alone if the waiting set is no longer the one
 * read (cancelled, replaced or already put in use). Two readers that both pass write the same values.
 */
async function rowNow(db: Ctx["db"], userId: string): Promise<PersonalAccountRow | null> {
  const row = await rowOf(db, userId);
  if (!row?.pendingEffectiveAt || Date.parse(row.pendingEffectiveAt) > Date.now()) return row;
  const waiting = waitingOf(row);
  // A waiting set that can't be read as a whole is dropped, never put in use.
  const data = waiting
    ? { ...sealedReceivingMethod("personalAccountTakesEffect", PERSONAL_ACCOUNT_COLUMNS, waiting.method), ...NO_WAITING, changedAt: waiting.effectiveAt }
    : NO_WAITING;
  forgetReads(db);
  const latest = await rowOf(db, userId);
  if (!latest || latest.pendingEffectiveAt !== row.pendingEffectiveAt) return latest;
  try {
    await writeRow(db, latest, data);
  } catch (error) {
    // The person deleted their account meanwhile.
    if (!isGone(error)) throw error;
  }
  // SUC-65: on a page's deduped reads, a parallel read sent while the write was landing may hold the old row.
  forgetReads(db);
  return rowOf(db, userId);
}

// ---------------------------------------------------------------- the person's own changes

/**
 * Sets or replaces the actor's own Receiving method: a PromptPay ID, typed or from their own bank QR, or
 * a bank account, validated on the server (receiving-method.ts). The row is always the session's:
 * nothing in the input names whose it is. A Left member may set theirs: they may still be owed money.
 *
 * Every set needs a LINE sign-in in the last 10 minutes (ADR 0008 §4, ADR 0006), checked in `authorize`
 * and again in `run`, before `same` so an old session can't test guesses. The method already in use, or
 * already waiting, is refused as `same`, comparing opened values.
 *
 * A first save (no row on file) is in use at once: `saved`. Anything else is a replace, a set after a
 * removal and a switch of method too, and receiving-account-delay.ts alone decides how long it waits
 * (ADR 0008 §6: every replace waits 1 hour, whoever owes the person or nobody):
 * - a wait: the method in use stays; the new one is kept in the waiting columns with when it takes
 *   effect, replacing any that waited before and restarting the time: `waiting`;
 * - no wait, should the rule ever say so: in use at once, with when it changed (`changedAt`, for payers'
 *   notice): `changed`.
 * Returns which toast and 1:1 notice fit.
 */
export const setMyPersonalAccount = defineMutation({
  name: "setMyPersonalAccount",
  input: z.object(receivingMethodFields).transform((sent, ctx) => ({ method: receivingMethodOf(sent, ctx) })),
  authorize: (ctx) => {
    if (ctx.actor === null) return false;
    requireFreshSignIn(ctx.actor, "setMyPersonalAccount");
    return true;
  },
  run: async ({ actor, db }, { method }): Promise<"saved" | "changed" | "waiting"> => {
    requireFreshSignIn(actor, "setMyPersonalAccount");
    const userId = actor!.userId;
    const replace = async (row: PersonalAccountRow) => {
      const inUse = inUseOf(row);
      const waiting = waitingOf(row);
      if ((inUse && sameReceivingMethod(inUse, method)) || (waiting && sameReceivingMethod(waiting.method, method))) {
        throw new InvalidInputError("setMyPersonalAccount", [{ path: receivingMethodPath(method), code: "same" }]);
      }
      const { delayMs } = personalAccountDelayRule({ replacing: true });
      // Not under today's rule (every replace waits); the rule module alone decides, so both are handled.
      if (delayMs === 0) {
        await writeRow(db, row, { ...sealedReceivingMethod("setMyPersonalAccount", PERSONAL_ACCOUNT_COLUMNS, method), ...NO_WAITING, changedAt: new Date().toISOString() });
        return "changed" as const;
      }
      const effectiveAt = new Date(Date.now() + delayMs).toISOString();
      await writeRow(db, row, { ...sealedReceivingMethod("setMyPersonalAccount", PERSONAL_ACCOUNT_WAITING_COLUMNS, method), pendingEffectiveAt: effectiveAt });
      return "waiting" as const;
    };
    const existing = await rowNow(db, userId);
    if (existing) return replace(existing);
    // Encrypted before the write: `unavailable` in Production with no PROMPTPAY_KEY (SUC-53).
    const data = { userId, ...sealedReceivingMethod("setMyPersonalAccount", PERSONAL_ACCOUNT_COLUMNS, method) };
    try {
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.accountPromptPay, rowId: ID.unique(), data });
      return "saved";
    } catch (error) {
      // A second tab set one in between: the unique index on userId refused this one; replace that row.
      const raced = isConflict(error) ? await rowNow(db, userId) : null;
      if (!raced) throw error;
      return replace(raced);
    }
  },
});

/**
 * Removes the actor's own Receiving method, and any waiting one: every value is blanked and the row
 * kept, with only `userId` and `changedAt`, so a method added later is a replace (setMyPersonalAccount)
 * and can't skip the wait. Nothing to remove is fine: `nothing` (SUC-96: the bot tells the person only
 * when something went).
 */
export const removeMyPersonalAccount = defineMutation({
  name: "removeMyPersonalAccount",
  input: z.object({}),
  authorize: (ctx) => ctx.actor !== null,
  run: async ({ actor, db }): Promise<"removed" | "nothing"> => {
    const row = await rowOf(db, actor!.userId);
    const blank = { ...noReceivingMethod(PERSONAL_ACCOUNT_COLUMNS), ...NO_WAITING };
    if (!row || Object.keys(blank).every((key) => ((row as Record<string, unknown>)[key] ?? null) === null)) return "nothing";
    try {
      await writeRow(db, row, blank);
    } catch (error) {
      if (!isGone(error)) throw error;
    }
    return "removed";
  },
});

/**
 * The actor cancels their own waiting Receiving method before it takes effect (ADR 0008 §6). A normal
 * session is enough: cancelling only keeps the method already in use. Only the person themselves: the
 * row is the session's. `nothing`: none was waiting, or its time had come and it is in use.
 */
export const cancelMyPersonalAccountChange = defineMutation({
  name: "cancelMyPersonalAccountChange",
  input: z.object({}),
  authorize: (ctx) => ctx.actor !== null,
  run: async ({ actor, db }): Promise<"cancelled" | "nothing"> => {
    // Read as it is now: one whose time has come has taken effect and can't be cancelled any more.
    const row = await rowNow(db, actor!.userId);
    if (!row?.pendingEffectiveAt) return "nothing";
    try {
      await writeRow(db, row, NO_WAITING);
    } catch (error) {
      if (!isGone(error)) throw error;
    }
    return "cancelled";
  },
});

// ---------------------------------------------------------------- the person's own views

export type MyPersonalAccount = {
  /** The Receiving method in use: what a Member who owes them is shown. Null when none is set. */
  method: MaskedReceivingMethod | null;
  /** A replaced one still waiting, and when it takes effect. */
  waiting: { method: MaskedReceivingMethod; effectiveAt: string } | null;
  /**
   * True when the person has a row and no method is in use: they removed theirs (a waiting one may sit
   * in it). Their next set is then a replace and waits (setMyPersonalAccount decides that when it runs;
   * this only lets their own screen say so before the save). False with no row, and with a method in
   * use. Nothing of the removed account, and no time, is kept or told.
   */
  rowWithNoMethodInUse: boolean;
};

/**
 * The actor's own Personal account for their Account screen and their 1:1 notices: masked, as for
 * everyone (ADR 0008 §7). Null when signed out.
 */
export async function getMyPersonalAccountFor(ctx: Ctx): Promise<MyPersonalAccount | null> {
  if (!ctx.actor) return null;
  const row = await rowNow(ctx.db, ctx.actor.userId);
  const inUse = row && inUseOf(row);
  const waiting = row && waitingOf(row);
  return {
    method: inUse ? maskReceivingMethod(inUse) : null,
    waiting: waiting ? { method: maskReceivingMethod(waiting.method), effectiveAt: waiting.effectiveAt } : null,
    rowWithNoMethodInUse: row !== null && !inUse,
  };
}

/**
 * ADR 0008 §9: the person's own Personal account in full, for their own data export only
 * (account-export.ts passes the signed-in person's ID, never one from a request). The method in use and
 * any waiting one. Null when they have no row.
 */
export async function personalAccountForExport(db: Ctx["db"], userId: string): Promise<{ inUse: ReceivingMethod | null; waiting: { method: ReceivingMethod; effectiveAt: string } | null } | null> {
  const row = await rowNow(db, userId);
  return row ? { inUse: inUseOf(row), waiting: waitingOf(row) } : null;
}

/**
 * SUC-86, ADR 0008 section 1: the person's own Receiving method in use, opened, for the one copy made
 * when they choose "use my Personal account" as a Trip account (trip-account.ts passes the signed-in
 * person's ID, never one from a request). Never a waiting one. Null when they have none. The caller
 * encrypts it again under the Trip's own columns; after that the two are separate.
 */
export async function personalAccountToCopy(db: Ctx["db"], userId: string): Promise<ReceivingMethod | null> {
  const row = await rowNow(db, userId);
  return row ? inUseOf(row) : null;
}

// ---------------------------------------------------------------- what a Member who owes them gets

/**
 * A Trip's Settlement as far as one transfer goes: still to make from one Member to another's own
 * Personal account, and whether the Settlement has started. A transfer to the Money holder while they
 * stand for the Pool wallet (`holderIsPool`) is paid into the Trip account, so it is none here
 * (ADR 0008 §7.2): their Personal account is never handed out for it, whoever asks.
 */
async function owing(db: Ctx["db"], tripId: string, fromMemberId: string, toMemberId: string): Promise<{ started: boolean } | null> {
  const state = await readSettlement(db, tripId);
  if (!state || isTryAgain(state)) return null;
  if (toMemberId === state.holderId && state.holderIsPool) return null;
  return state.remaining.some((t) => t.fromMemberId === fromMemberId && t.toMemberId === toMemberId) ? { started: state.settlement !== null } : null;
}

/**
 * THE Settlement gate: true when the Trip's Settlement (SUC-27) has a transfer still to make from
 * `fromMemberId` to `toMemberId` themselves. The same read as the Settlement screen (readSettlement); a
 * transfer already received no longer counts, and one into the Pool wallet the Money holder holds never
 * does (see `owing`). False while the reads disagree (readSettlement logs the Trip ID only).
 */
export async function owesInSettlement(db: Ctx["db"], tripId: string, fromMemberId: string, toMemberId: string): Promise<boolean> {
  return (await owing(db, tripId, fromMemberId, toMemberId)) !== null;
}

export type PayeePromptPayView = {
  /** `last4`: the ID's last 4 digits as digits (the mask of a national ID ends "70-8"). */
  payee: { memberId: string; displayName: string; maskedPromptPayId: MaskedPromptPayId; last4: string };
  /** The PromptPay QR payload to the payee: with the transfer's amount when one is given (SUC-27). */
  payload: string;
};

/**
 * The payee's PromptPay as a QR, for the actor to pay them in the Settlement (SUC-38). Null unless the
 * gate (payeeRowFor) passes and the payee's Receiving method in use is PromptPay. The number leaves
 * only inside the payload and masked. `satang`: the transfer's amount, as the server worked it out, put
 * in the QR so the bank app fills it in.
 */
export async function getPayeePromptPayFor(
  ctx: Ctx,
  tripId: string,
  payeeMemberId: string,
  today: string = bangkokToday(),
  satang?: Satang,
): Promise<PayeePromptPayView | null> {
  const view = await payeeReceivingMethodOf(ctx, tripId, payeeMemberId, today, satang);
  if (view?.method.kind !== "promptpay" || view.payload === null) return null;
  return { payee: { ...view.payee, maskedPromptPayId: view.method.masked, last4: view.method.last4 }, payload: view.payload };
}

export type PayeeReceivingMethodView = {
  payee: { memberId: string; displayName: string };
  /** Masked: the last 4 digits, and for a bank account the bank and a shortened account name. */
  method: MaskedReceivingMethod;
  /** PromptPay only: the QR payload to the payee, with the transfer's amount when one is given. A bank account has no QR. */
  payload: string | null;
};

/**
 * The payee's Receiving method in use, for the actor to pay them in the Settlement: masked, with the
 * QR payload when it is PromptPay (ADR 0008 §7). Null unless the gate (payeeRowFor) passes. Never a
 * waiting method. Not named get…For on purpose: the payload carries a whole PromptPay ID, so it is not
 * one of the reads an AI app's tools may import (src/server/mcp/imports.test.ts).
 */
export async function payeeReceivingMethodOf(
  ctx: Ctx,
  tripId: string,
  payeeMemberId: string,
  today: string = bangkokToday(),
  satang?: Satang,
): Promise<PayeeReceivingMethodView | null> {
  const gated = await payeeRowFor(ctx, tripId, payeeMemberId, today);
  if (!gated) return null;
  const { payee, method } = gated;
  return {
    payee: { memberId: payee.$id, displayName: payee.name },
    method: maskReceivingMethod(method),
    payload: method.kind === "promptpay" ? promptPayPayload(method.id, satang) : null,
  };
}

/** What the show / copy action hands a payer: the whole number, and for a bank account the whole account name. */
export type RevealedPayeeAccount = { kind: "promptpay"; number: string } | ({ kind: "bank" } & Pick<BankAccount, "number" | "name">);

/**
 * ADR 0008 §7: the payee's whole account number (and whole account name, for a bank account), for the
 * show / copy action only: a POST server action that calls this on every tap, is rate-limited per
 * person, and never keeps the answer. Never part of a page's first render, never a tool of an AI app.
 *
 * Null unless the gate (payeeRowFor) passes right now AND the Trip's Settlement has started: so never
 * once the transfer is received, the Trip is Closed or archived, or for anyone who doesn't owe the
 * payee. Null too for a PromptPay ID that is a national ID number: that one is paid by QR only.
 */
export async function revealPayeeAccount(ctx: Ctx, tripId: string, payeeMemberId: string, today: string = bangkokToday()): Promise<RevealedPayeeAccount | null> {
  const gated = await payeeRowFor(ctx, tripId, payeeMemberId, today);
  if (!gated?.mayReveal) return null;
  const { method } = gated;
  if (method.kind === "bank") return { kind: "bank", number: method.account.number, name: method.account.name };
  return method.id.kind === "national-id" ? null : { kind: "promptpay", number: method.id.value };
}

/**
 * The 7-day notice for a Settlement transfer to a Member (SUC-48, ADR 0008 §6): the payee replaced
 * their Receiving method (not a first save), a bank account and a switch of method too, in the last 7
 * days. Who and the Bangkok day, never the account. Through the same gate as the account itself: null
 * unless the actor owes the payee, in the Settling phase, both Members.
 */
export async function getPayeeAccountChangedFor(
  ctx: Ctx,
  tripId: string,
  payeeMemberId: string,
  today: string = bangkokToday(),
  now: number = Date.now(),
): Promise<{ holderName: string; changedOn: string } | null> {
  const gated = await payeeRowFor(ctx, tripId, payeeMemberId, today);
  const changedAt = gated?.changedAt;
  if (!gated || !changedAt || now - Date.parse(changedAt) >= ACCOUNT_CHANGED_NOTICE_MS) return null;
  return { holderName: gated.payee.name, changedOn: bangkokDay(changedAt) };
}

/**
 * The gate every read above shares. The payee's Member row and their Receiving method in use, opened,
 * with when it changed, when all hold: the actor is a Member of the Trip (a Left member too: their
 * Balance still counts); the payee is another Member of the same Trip, with an account; and the actor
 * owes the payee themselves, one of two ways: in the Settlement (the Trip is in its Settling phase, not
 * Closed, not archived, and a transfer is still to make, and not one into the Pool wallet the payee
 * holds as Money holder: see `owing`), or in a Side payment (SUC-85, ADR 0010: to_pay or sent, the Trip
 * takes changes, the Settlement has not started; the Personal account, even for a Money holder); and
 * the payee has a method set (a removed one is none; a waiting one is not
 * it). The row is read, and its values opened, only after every check. `mayReveal`: the show / copy action
 * may answer: the Settlement has started, or the way in is a Side payment (SUC-85).
 */
async function payeeRowFor(ctx: Ctx, tripId: string, payeeMemberId: string, today: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(payeeMemberId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me || me.$id === payeeMemberId) return null;
  const [trip, members] = await Promise.all([getTripRecord(db, tripId), listMemberRows(db, tripId)]);
  if (!trip) return null;
  const payee = members.find((m) => m.$id === payeeMemberId);
  if (!payee?.userId) return null;
  // Two ways in. The Settlement's: the Settling phase and a transfer still to make. SUC-85's (ADR 0010
  // section 3): a Side payment to this payee that is to_pay or sent, while the Trip takes changes and
  // the Settlement has not started; effectiveStatusOf decides that, so it never needs the Settling phase.
  const owes = trip.archivedAt === null && tripPhaseInfo(trip, today).phase === "settling" ? await owing(db, tripId, me.$id, payee.$id) : null;
  // A Left member keeps no way to the receiver's account: they can no longer move the payment either.
  const sidePayment = acceptsChanges(trip) && !isLeftMember(me) && (await hasOpenSidePayment(db, tripId, me.$id, payee.$id));
  if (!owes && !sidePayment) return null;

  const row = await rowNow(db, payee.userId);
  const method = row && inUseOf(row);
  return row && method ? { payee, method, changedAt: row.changedAt ?? null, mayReveal: sidePayment || owes!.started } : null;
}
