"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { revealAccount } from "@/server/account-reveal";
import { getDataContext, runAction } from "@/server/data";
import { revealPayeeAccount, type RevealedPayeeAccount } from "@/server/data/account-promptpay";
import { ACCOUNT_REVEALS_PER_MINUTE, checkLimit } from "@/server/limits";
import {
  getSettlementFor,
  isTryAgain,
  markTransferReceived,
  markTransferSent,
  revealTripAccountInSettlement,
  startSettlement,
  undoTransferSent,
} from "@/server/data/settlement";
import { afterTransferReceived, afterTransferSent } from "@/server/line/payment-notices";
import type { SettlementActionResult } from "./_components/types";
import { qrOf, transferHref } from "./view-data";

// SUC-27 Settlement. The page binds tripId; bound values come back from the browser, so the data layer
// checks them like any other input. The sheet's forms send only `transferId` and `version`: who pays
// whom and how much always come from the server's own working out, never the form.

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

/** Every Trip screen reads the Settlement again. */
const saved = () => revalidatePath("/trips/[tripId]", "layout");

/** "เริ่มเคลียร์เงิน" (S06c): the Trip creator or the Money holder. The form sends nothing the server reads. */
export async function startSettlementAction(tripId: string): Promise<ActionResult> {
  const result = await runAction(startSettlement, { tripId });
  if (!result.ok) return result;
  saved();
  return { ok: true, data: undefined };
}

/** A refusal the sheet has its own line for (`changed`, `closed`); anything else as it is. */
function refused(result: Exclude<ActionResult<unknown>, { ok: true }>): SettlementActionResult {
  if (result.error !== "invalid") return result;
  if (result.issues.some((i) => i.path === "version" && i.code === "changed")) return { ok: false, error: "changed" };
  if (result.issues.some((i) => i.path === "trip" && i.code === "closed")) return { ok: false, error: "closed" };
  if (result.issues.some((i) => i.path === "transfer" && i.code === "received")) return { ok: false, error: "received" };
  return result;
}

const sheetInput = (tripId: string, formData: FormData) => ({ tripId, transferId: text(formData, "transferId"), version: text(formData, "version") });

/** S15 "โอนแล้ว": the payer's heads-up. FormData `transferId`, `version`. */
export async function markTransferSentAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(markTransferSent, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  const { sentRowId } = result.data;
  // SUC-116: the receiver hears it 1:1, after the response. Null: it was marked already. Never throws.
  if (sentRowId) after(() => afterTransferSent(tripId, sentRowId));
  saved();
  return { ok: true, data: undefined };
}

/**
 * S15 "ยกเลิก โอนแล้ว" (SUC-82): the payer takes their heads-up back, until the transfer is received.
 * FormData `transferId`, `version`. On success it opens the sheet again with `undone=1`, for the toast.
 */
export async function undoTransferSentAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(undoTransferSent, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  saved();
  redirect(`${transferHref(tripId, result.data.transferId)}&undone=1`);
}

/**
 * S15 "ได้รับแล้ว": the receiver closes the transfer; "ยืนยันแทน" (SUC-82): whoever the server allows
 * closes it for a Name-only receiver, through the same mutation. FormData `transferId`, `version`. On success it opens
 * the received transfer's sheet with `celebrate=1`: the person who tapped sees the celebration once; any
 * later visit, and everyone else, gets its still end frame.
 */
export async function receiveTransferAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(markTransferReceived, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  const { transferId } = result.data;
  after(() => afterTransferReceived(tripId, transferId));
  saved();
  redirect(`${transferHref(tripId, result.data.transferId)}&celebrate=1`);
}

/**
 * SUC-87, ADR 0008 §7.3: the show / copy action, the only way a receiver's whole account number (and a
 * bank account's whole name) leaves the server. A Server Action, so a POST that Next.js answers with
 * `no-store`; never a GET route, never a URL, never a tool of an AI app.
 *
 * Counted per person before anything is read, and refused when the counter can't be reached
 * (revealAccount, shared by every show / copy action). The gate runs again on every call, inside
 * revealPayeeAccount: the caller must owe that Member in this Trip's started Settlement right now. Both
 * arguments come back from the browser, so the data layer checks them like any other input. The answer
 * is not logged, stored or cached here.
 */
export async function revealPayeeAccountAction(tripId: string, payeeMemberId: string): Promise<ActionResult<RevealedPayeeAccount>> {
  return revealAccount("revealPayeeAccount", (ctx) => revealPayeeAccount(ctx, tripId, payeeMemberId));
}

/**
 * SUC-86: the same for a transfer into the Pool wallet, when the Trip account is a bank account (a
 * PromptPay Trip account is paid by its QR and is never handed out here). The gate runs again on every
 * call, inside revealTripAccountInSettlement: the caller must still owe the Pool wallet in this Trip's
 * started Settlement right now, with no new Money holder being asked.
 */
export async function revealPoolAccountAction(tripId: string): Promise<ActionResult<NonNullable<Awaited<ReturnType<typeof revealTripAccountInSettlement>>>>> {
  return revealAccount("revealTripAccountInSettlement", (ctx) => revealTripAccountInSettlement(ctx, tripId));
}

/**
 * SUC-87: one transfer's pay QR as a picture, for "บันทึก QR" on the payer's card. The Trip home's first
 * render carries no QR (as before SUC-87, only the transfer a payer opens has one in its page, S15):
 * the card asks for it on the tap.
 *
 * No new way to a QR: it reads the Settlement as the viewer (getSettlementFor), which puts a QR only on
 * a transfer the viewer pays, still to make, once started and while the Trip is Settling, and makes the
 * picture with S15's own qrOf. A QR holds the whole PromptPay ID, so the tap is counted per person
 * before anything is read, and refused when the counter can't be reached. Both arguments come back from
 * the browser; anything the read has no QR for is one plain refusal. Nothing is logged, stored or cached.
 */
export async function loadPayQrAction(tripId: string, transferId: string): Promise<ActionResult<{ svg: string }>> {
  try {
    const ctx = await getDataContext();
    if (!ctx.actor) return { ok: false, error: "forbidden" };
    if (!(await checkLimit(ctx.db, "pay-qr", ctx.actor.userId, { perMinute: ACCOUNT_REVEALS_PER_MINUTE, failClosed: true }))) {
      return { ok: false, error: "rate_limited" };
    }
    const view = await getSettlementFor(ctx, tripId);
    const transfer = view && !isTryAgain(view) ? view.transfers.find((t) => t.transferId === transferId) : undefined;
    const qr = transfer ? qrOf(transfer) : undefined;
    return qr ? { ok: true, data: { svg: qr.svg } } : { ok: false, error: "forbidden" };
  } catch (error) {
    console.error("loadPayQr failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, error: "failed" };
  }
}
