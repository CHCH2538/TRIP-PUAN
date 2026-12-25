"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import {
  cancelSideExpensePayment,
  confirmSideExpensePayment,
  createSideExpensePayment,
  markSideExpensePaymentNotReceived,
  markSideExpensePaymentSent,
  undoSideExpensePaymentSent,
} from "@/server/data/side-payments";
import { afterSidePaymentConfirmed, afterSidePaymentNotReceived, afterSidePaymentSent } from "@/server/line/payment-notices";
import { paymentPath } from "./paths";

// SUC-85 Side payments (ADR 0010). The page binds tripId; bound values come back from the browser, so the data
// layer checks them like any other input. The forms send only IDs: which Side expenses were ticked, or which
// payment and the step the screen showed. The receiver, every amount and the total come from the server's own
// working out, never the form (security: the server sets the amount).

/** A refusal a screen has its own line for. Anything else is passed on as `invalid`, `forbidden` or `failed`. */
export type SidePaymentRefusal = "settlement_started" | "too_big" | "in_payment" | "changed" | "sent" | "confirmed";
export type SidePaymentActionResult = ActionResult | { ok: false; error: SidePaymentRefusal };
export type SidePaymentAction = (state: SidePaymentActionResult | null, formData: FormData) => Promise<SidePaymentActionResult>;

const REFUSALS: ReadonlyArray<{ code: string; error: SidePaymentRefusal }> = [
  { code: "settlement_started", error: "settlement_started" },
  { code: "too_big", error: "too_big" },
  { code: "in_payment", error: "in_payment" },
  { code: "changed", error: "changed" },
  { code: "sent", error: "sent" },
  { code: "confirmed", error: "confirmed" },
];

function refused(result: Exclude<ActionResult<unknown>, { ok: true }>): SidePaymentActionResult {
  if (result.error !== "invalid") return result;
  const hit = REFUSALS.find((r) => result.issues.some((i) => i.code === r.code));
  return hit ? { ok: false, error: hit.error } : result;
}

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

const saved = () => revalidatePath("/trips/[tripId]", "layout");

/** "จ่าย{name}ตอนนี้": FormData `sideExpenseId` once per ticked bill. On success the payment's own screen opens. */
export async function createSidePaymentAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  const sideExpenseIds = formData.getAll("sideExpenseId").filter((v): v is string => typeof v === "string");
  const result = await runAction(createSideExpensePayment, { tripId, sideExpenseIds });
  if (!result.ok) return refused(result);
  saved();
  redirect(paymentPath(tripId, result.data.paymentId));
}

const moveInput = (tripId: string, formData: FormData) => ({ tripId, paymentId: text(formData, "paymentId"), step: Number(text(formData, "step")) });

type Move<Data> = Parameters<typeof runAction<Data>>[0];
type MoveOptions<Data> = {
  /** The toast's word in the address the browser goes to; without it the screen stays. */
  then?: string;
  landOn?: string;
  /** SUC-116: the other side's 1:1 LINE message, sent after the response. Never throws. */
  notify?: (paymentId: string, data: Data) => Promise<void>;
};

async function move<Data>(mutation: Move<Data>, tripId: string, formData: FormData, { then, landOn, notify }: MoveOptions<Data> = {}): Promise<SidePaymentActionResult> {
  const input = moveInput(tripId, formData);
  const result = await runAction(mutation, input);
  if (!result.ok) return refused(result);
  if (notify) after(() => notify(input.paymentId, result.data));
  saved();
  if (then) redirect(`${landOn ?? paymentPath(tripId, input.paymentId)}?${then}=1`);
  return { ok: true, data: undefined };
}

/** A row ID, as the data layer takes one (trips.ts `rowId`). */
const ROW_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

/**
 * Where a cancel started on a Side expense's detail lands: that Side expense. A fixed word and a row ID, built
 * into a path of this Trip; anything else (no word, another word, an ID that isn't one) is the payment page.
 */
function sideExpenseLandingOf(tripId: string, formData: FormData): string | undefined {
  const id = text(formData, "sideExpenseId");
  if (text(formData, "origin") !== "side-expense" || !ROW_ID.test(id)) return undefined;
  return `/trips/${encodeURIComponent(tripId)}/side-expenses/${encodeURIComponent(id)}`;
}

/** "โอนให้{name}แล้ว": the sender's heads-up. FormData `paymentId`, `step`. */
export async function markSentAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  return move(markSideExpensePaymentSent, tripId, formData, { notify: (paymentId, { round }) => afterSidePaymentSent(tripId, paymentId, round) });
}

/** "ยกเลิก “โอนแล้ว”": the sender takes it back until it is confirmed. */
export async function undoSentAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  return move(undoSideExpensePaymentSent, tripId, formData);
}

/** "ยังไม่เข้า": the receiver (or whoever confirms for a Name-only receiver) sends it back to "ยังไม่โอน". */
export async function notReceivedAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  return move(markSideExpensePaymentNotReceived, tripId, formData, { notify: (paymentId) => afterSidePaymentNotReceived(tripId, paymentId) });
}

/** "เงินเข้าแล้ว ยืนยัน": opens the payment with `confirmed=1`, for the toast. */
export async function confirmSidePaymentAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  return move(confirmSideExpensePayment, tripId, formData, { then: "confirmed", notify: (paymentId) => afterSidePaymentConfirmed(tripId, paymentId) });
}

/**
 * "โอนแล้ว ยืนยันเลย": the sender closes their own payment to a Name-only receiver as nobody else can confirm
 * (SUC-82 solo). The two existing moves, one after the other: "sent" at the step shown, then the confirm at the
 * next step. The server's own rule decides who may confirm, so anyone else is refused as `forbidden` (the payment
 * is then only "sent", which the sender may always do). FormData `from` is the status the screen showed: `sent`
 * skips the first move. No LINE message (SUC-116): the sender did both. Opens the payment with `confirmed=1`, for the toast.
 */
export async function soloConfirmAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  const { paymentId, step } = moveInput(tripId, formData);
  const alreadySent = text(formData, "from") === "sent";
  if (!alreadySent) {
    const sent = await runAction(markSideExpensePaymentSent, { tripId, paymentId, step });
    if (!sent.ok) return refused(sent);
  }
  const result = await runAction(confirmSideExpensePayment, { tripId, paymentId, step: alreadySent ? step : step + 1 });
  saved();
  if (!result.ok) return refused(result);
  redirect(`${paymentPath(tripId, paymentId)}?confirmed=1`);
}

/**
 * "ยกเลิกการโอนนี้": either side, while it is not sent. Opens the payment with `cancelled=1`, for the toast; from
 * the Side expense detail (FormData `origin=side-expense` and `sideExpenseId`) it opens that Side expense instead.
 */
export async function cancelSidePaymentAction(tripId: string, _state: SidePaymentActionResult | null, formData: FormData): Promise<SidePaymentActionResult> {
  return move(cancelSideExpensePayment, tripId, formData, { then: "cancelled", landOn: sideExpenseLandingOf(tripId, formData) });
}
