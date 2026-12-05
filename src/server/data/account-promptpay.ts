import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { maskPromptPayId, parseStoredPromptPayId, type MaskedPromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday, tripPhaseInfo } from "@/domain/trip-phase";
import { requireFreshSignIn } from "../auth/fresh-sign-in";
import { openPromptPayId } from "../crypto/promptpay-cipher";
import { actorMemberRow, listMemberRows } from "./collections";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { ACCOUNT_CHANGED_NOTICE_MS } from "./pool-wallets";
import { receivingAccountFields, receivingAccountOf, sealedReceivingAccount } from "./receiving-account";
import { DATABASE_ID, TABLES } from "./schema";
import { isTryAgain, readSettlement } from "./settlement";
import { getTripRecord, rowId } from "./trips";

/**
 * A person's own PromptPay for Settlement transfers to them (SUC-38). It belongs to their account (their
 * LINE user ID), not to a Trip, so it is set once and reused in every Trip. Only the PromptPay ID is
 * kept, and when it was last changed: no QR image, bank or account name. Only Members who owe this
 * person in a Trip's Settling phase get it, inside a QR (getPayeePromptPayFor), and are told for 7 days
 * that it changed (getPayeeAccountChangedFor); the person sees their own masked; nobody else, nothing
 * else (no other read, no log, no bot message) ever reads this table.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
/** `promptPayId` null: the person removed theirs (the row stays, see removeMyPromptPay). Every read takes it as none set. */
type AccountPromptPayRow = Models.Row & { userId: string; promptPayId: string | null; changedAt?: string | null };

async function rowOf(db: Ctx["db"], userId: string): Promise<AccountPromptPayRow | null> {
  const { rows } = await db.listRows<AccountPromptPayRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.accountPromptPay,
    queries: [Query.equal("userId", userId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

/**
 * Sets or changes the actor's own PromptPay, typed or from their own bank QR, validated exactly as the
 * Money holder's (receiving-account.ts). The row is always the session's: nothing in the input names
 * whose it is. A Left member may set theirs: they may still be owed money. The number already on file is
 * refused as `same` (as the Money holder's change). A change keeps when it changed (`changedAt`, for
 * SUC-48's notice); a first save does not. A number added after one was removed is a change too, even
 * the same number: whoever owes this person may have seen the old one. Returns which toast fits.
 */
export const setMyPromptPay = defineMutation({
  name: "setMyPromptPay",
  input: z.object(receivingAccountFields).transform((sent, ctx) => ({ promptPayId: receivingAccountOf(sent, ctx) })),
  authorize: (ctx) => ctx.actor !== null,
  run: async ({ actor, db }, input): Promise<"saved" | "changed"> => {
    const userId = actor!.userId;
    // Before each write (after reauth and `same`): `unavailable` in Production with no PROMPTPAY_KEY (SUC-53).
    const sealed = () => sealedReceivingAccount("setMyPromptPay", "account_promptpay.promptPayId", input.promptPayId);
    // A change (any row on file, even a removed number) needs a LINE sign-in in the last 10 minutes
    // (SUC-48), checked before `same` so an old session can't test guesses. A first save doesn't.
    // "changed" (not a first save) gets its owner a 1:1 notice from the action (SUC-62, security 12172).
    const update = async (row: AccountPromptPayRow) => {
      requireFreshSignIn(actor, "setMyPromptPay");
      if (row.promptPayId !== null && openPromptPayId("account_promptpay.promptPayId", row.promptPayId) === input.promptPayId) throw new InvalidInputError("setMyPromptPay", [{ path: "promptPayId", code: "same" }]);
      await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.accountPromptPay,
        rowId: row.$id,
        data: { promptPayId: sealed(), changedAt: new Date().toISOString() },
      });
      return "changed" as const;
    };
    const existing = await rowOf(db, userId);
    if (existing) return update(existing);
    try {
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.accountPromptPay, rowId: ID.unique(), data: { userId, promptPayId: sealed() } });
      return "saved";
    } catch (error) {
      // A second tab set one in between: the unique index on userId refused this one; change that row.
      const raced = isConflict(error) ? await rowOf(db, userId) : null;
      if (!raced) throw error;
      return update(raced);
    }
  },
});

/**
 * Removes the actor's own PromptPay: the number is blanked and the row kept, with only `userId` and
 * `changedAt`, so a number added later counts as a change (setMyPromptPay). Nothing to remove is fine.
 */
export const removeMyPromptPay = defineMutation({
  name: "removeMyPromptPay",
  input: z.object({}),
  authorize: (ctx) => ctx.actor !== null,
  run: async ({ actor, db }) => {
    const row = await rowOf(db, actor!.userId);
    if (!row?.promptPayId) return;
    try {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.accountPromptPay, rowId: row.$id, data: { promptPayId: null } });
    } catch (error) {
      if ((error as { code?: number }).code !== 404) throw error;
    }
  },
});

/** The actor's own PromptPay, masked, for their settings screen. Null when signed out or none is set. */
export async function getMyPromptPayFor(ctx: Ctx): Promise<{ kind: PromptPayId["kind"]; masked: MaskedPromptPayId; last4: string } | null> {
  if (!ctx.actor) return null;
  const row = await rowOf(ctx.db, ctx.actor.userId);
  const id = row?.promptPayId ? parseStoredPromptPayId(openPromptPayId("account_promptpay.promptPayId", row.promptPayId)) : null;
  return id ? { kind: id.kind, masked: maskPromptPayId(id), last4: id.value.slice(-4) } : null;
}

/**
 * THE Settlement gate: true when the Trip's Settlement (SUC-27) has a transfer still to make from
 * `fromMemberId` to `toMemberId`. The same read as the Settlement screen (readSettlement): the Money
 * holder counts with the Pool wallet they hold, and a transfer already received no longer counts.
 * False while the reads disagree (readSettlement logs the Trip ID only).
 */
export async function owesInSettlement(db: Ctx["db"], tripId: string, fromMemberId: string, toMemberId: string): Promise<boolean> {
  const state = await readSettlement(db, tripId);
  if (!state || isTryAgain(state)) return false;
  return state.remaining.some((t) => t.fromMemberId === fromMemberId && t.toMemberId === toMemberId);
}

export type PayeePromptPayView = {
  payee: { memberId: string; displayName: string; maskedPromptPayId: MaskedPromptPayId };
  /** The PromptPay QR payload to the payee: with the transfer's amount when one is given (SUC-27). */
  payload: string;
};

/**
 * The payee's PromptPay as a QR, for the actor to pay them in the Settlement (SUC-38). Null unless all
 * hold: the actor is a Member of the Trip (a Left member too: their Balance still counts); the Trip is in
 * its Settling phase (not Closed, not archived); the payee is another Member of the same Trip, with an
 * account; the actor owes the payee (owesInSettlement); and the payee has set a PromptPay. The number is
 * read only after every check passes, and leaves only inside the payload and masked. `satang`: the
 * transfer's amount, as the server worked it out, put in the QR so the bank app fills it in.
 */
export async function getPayeePromptPayFor(
  ctx: Ctx,
  tripId: string,
  payeeMemberId: string,
  today: string = bangkokToday(),
  satang?: Satang,
): Promise<PayeePromptPayView | null> {
  const gated = await payeeRowFor(ctx, tripId, payeeMemberId, today);
  const id = gated && parseStoredPromptPayId(openPromptPayId("account_promptpay.promptPayId", gated.promptPayId));
  if (!gated || !id) return null;
  const { payee } = gated;
  return { payee: { memberId: payee.$id, displayName: payee.name, maskedPromptPayId: maskPromptPayId(id) }, payload: promptPayPayload(id, satang) };
}

/**
 * SUC-48's notice for a Settlement transfer to a Member: the payee changed their PromptPay (not a first
 * save) in the last 7 days. Who and the Bangkok day, never the number. Through the same gate as
 * getPayeePromptPayFor: null unless the actor owes the payee, in the Settling phase, both Members.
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
 * The gate both reads above share. The payee's Member row and their PromptPay with when it changed,
 * when all hold: the actor is a Member of the Trip (a Left member too: their Balance still counts); the
 * Trip is in its Settling phase (not Closed, not archived); the payee is another Member of the same Trip,
 * with an account; the actor owes the payee (owesInSettlement); and the payee has a number set (a removed
 * one is none). The row is read only after every check.
 */
async function payeeRowFor(ctx: Ctx, tripId: string, payeeMemberId: string, today: string) {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(payeeMemberId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me || me.$id === payeeMemberId) return null;
  const [trip, members] = await Promise.all([getTripRecord(db, tripId), listMemberRows(db, tripId)]);
  if (!trip || trip.archivedAt !== null || tripPhaseInfo(trip, today).phase !== "settling") return null;
  const payee = members.find((m) => m.$id === payeeMemberId);
  if (!payee?.userId) return null;
  if (!(await owesInSettlement(db, tripId, me.$id, payee.$id))) return null;

  const row = await rowOf(db, payee.userId);
  return row?.promptPayId ? { payee, promptPayId: row.promptPayId, changedAt: row.changedAt ?? null } : null;
}
