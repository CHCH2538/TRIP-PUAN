"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import type { Satang } from "@/domain/money";
import { parsePartAmount, type PartAmountError } from "@/domain/part-pay";
import { revealAccount } from "@/server/account-reveal";
import { getDataContext, runAction } from "@/server/data";
import { createCollection, deleteCollection, lowerCollectionAmount, settlementStartedForMember, updateCollection } from "@/server/data/collections";
import { createMonthlyCollections, stopMonthlyPlan } from "@/server/data/monthly-collections";
import { ForbiddenError, InvalidInputError } from "@/server/data/mutation";
import { getPartPayQrFor, recordPayment, revealTripAccountForCollection, type RevealedTripAccount } from "@/server/data/payments";
import { checkLimit, WRITES_PER_MINUTE } from "@/server/limits";
import { getLocale, stringsFor } from "@/server/locale";
import { celebrateAfterConfirm } from "@/server/line/celebrations";
import { qrSvg } from "@/server/qr-svg";
import { editCollectionInput, isMonthly, monthlyCollectionInput, newCollectionInput, recordPaymentInput, toNewCollectionResult } from "./form-data";

// The page binds tripId (and collectionId). Bound values come back from the browser, so the data
// layer checks them like any other input: authorize decides, never these arguments.

const collectionPath = (tripId: string, collectionId: string) =>
  `/trips/${encodeURIComponent(tripId)}/collections/${encodeURIComponent(collectionId)}`;

/**
 * S07: start a Collection, then land on it with the share prompt (S08 created). With "ทุกเดือน"
 * (ADR 0012) the plan's Collections are made at once, and the share prompt opens on the first one.
 */
export async function createCollectionAction(tripId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  if (isMonthly(formData)) {
    const input = monthlyCollectionInput(tripId, formData);
    // A plan with no typed name is called "ออมรายเดือน" / "ออมรายสัปดาห์" (in the creator's language), so its rounds read "ออมรายเดือน 2/6".
    if (!input.name.trim()) {
      const names = stringsFor(await getLocale()).collections.new.monthly;
      input.name = input.cadence === "weekly" ? names.weeklyDefaultName : names.defaultName;
    }
    const monthly = await runAction(createMonthlyCollections, input);
    if (!monthly.ok) return toNewCollectionResult(monthly);
    revalidatePath("/trips/[tripId]", "layout");
    redirect(`${collectionPath(tripId, monthly.data.collectionIds[0]!)}?created=1`);
  }
  const result = await runAction(createCollection, newCollectionInput(tripId, formData));
  if (!result.ok) return toNewCollectionResult(result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${collectionPath(tripId, result.data.collectionId)}?created=1`);
}

/** S08 record: the Trip creator or Money holder records a payment by hand, then back to the Collection
 * with `?recorded=<memberId>` for the one-time "saved" toast (the page checks the id is a Member), and
 * `&payment=<paymentId>` for the celebration card to share, which the page reads from the records. */
export async function recordPaymentAction(
  tripId: string,
  collectionId: string,
  _state: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const input = recordPaymentInput(tripId, collectionId, formData);
  const result = await runAction(recordPayment, input);
  if (!result.ok) return result;
  // Saved: now the celebration card (SUC-45), if this made the Collection fully paid. Never throws.
  await celebrateAfterConfirm(tripId, result.data.paymentId);
  revalidatePath("/trips/[tripId]", "layout");
  const paymentId = encodeURIComponent(result.data.paymentId);
  redirect(`${collectionPath(tripId, collectionId)}?recorded=${encodeURIComponent(input.memberId)}&payment=${paymentId}`);
}

/** S08 edit: the Trip creator or Money holder changes the name or due date, then back to the Collection. */
export async function updateCollectionAction(
  tripId: string,
  collectionId: string,
  _state: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(updateCollection, editCollectionInput(tripId, collectionId, formData));
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  redirect(collectionPath(tripId, collectionId));
}

/**
 * S08 delete: only while nothing is paid or waiting (otherwise `forbidden`). Then the Trip home with
 * `?deleted=<number>` for the one-time toast. Bound to (tripId, collectionId); usable as a useActionState action.
 */
export async function deleteCollectionAction(tripId: string, collectionId: string): Promise<ActionResult> {
  const result = await runAction(deleteCollection, { tripId, collectionId });
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`/trips/${encodeURIComponent(tripId)}?deleted=${result.data.collectionNumber}`);
}

/** SUC-109 (ADR 0012): the Trip creator stops the monthly plan this Collection is a month of, then lands on the Trip home. */
export async function stopMonthlyPlanAction(tripId: string, collectionId: string): Promise<ActionResult> {
  const result = await runAction(stopMonthlyPlan, { tripId, collectionId });
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`/trips/${encodeURIComponent(tripId)}?planStopped=${result.data.removed}`);
}

/**
 * SUC-86, ADR 0008 §7.3: the Pay screen's show / copy action for a Trip account that is a bank account
 * (a PromptPay Trip account is paid by its QR and is never handed out here). A read: it changes nothing.
 *
 * The limit, the refusals and the logging are revealAccount's, shared with every show / copy action.
 * The gate runs again on every call, inside revealTripAccountForCollection: the caller must still owe
 * this Collection right now, with no Slip waiting, on a Trip that takes payments. Both arguments come
 * back from the browser, so the data layer checks them like any other input.
 */
export async function revealTripAccountAction(tripId: string, collectionId: string): Promise<ActionResult<RevealedTripAccount>> {
  return revealAccount("revealTripAccountForCollection", (ctx) => revealTripAccountForCollection(ctx, tripId, collectionId));
}

/**
 * SUC-105: what "ทำ QR ใหม่" answers with (a useActionState state). `text` is the baht the payer typed,
 * handed back so the field keeps it on an error. A QR comes back only on `ok`. `owed_changed`: more than
 * is owed now, or the gate no longer lets the payer pay (a Slip waits, the Trip ended): the page is read
 * again. Nothing here holds an ID or a number of the Trip account: only the QR's picture.
 */
export type PartPayQrState =
  | { ok: true; text: string; svg: string; satang: Satang; owedSatang: Satang }
  | { ok: false; text: string; error: PartAmountError | "owed_changed" | "rate_limited" | "failed"; owedSatang?: Satang };

/**
 * SUC-105, S09: a PromptPay QR for part of what the payer owes. A POST Server Action bound to the Trip
 * and Collection; the payer is the signed-in person, never a field of the form. The tap is counted per
 * person first. The typed baht is parsed here (the browser's check is only there to answer faster), and
 * getPartPayQrFor runs the Pay screen's own gate and checks 0 < amount <= what is still owed. Nothing is
 * stored; a failure logs the error's name only.
 */
export async function makePartPayQrAction(tripId: string, collectionId: string, _state: PartPayQrState | null, formData: FormData): Promise<PartPayQrState> {
  const typed = formData.get("amount");
  const text = typeof typed === "string" ? typed : "";
  try {
    const ctx = await getDataContext();
    if (!ctx.actor) return { ok: false, text, error: "failed" };
    if (!(await checkLimit(ctx.db, "part-pay-qr", ctx.actor.userId, { perMinute: WRITES_PER_MINUTE, failClosed: true }))) {
      return { ok: false, text, error: "rate_limited" };
    }
    const amount = parsePartAmount(text);
    if (!amount.ok) return { ok: false, text, error: amount.error };
    const qr = await getPartPayQrFor(ctx, tripId, collectionId, amount.satang);
    if (qr.ok) return { ok: true, text, svg: qrSvg(qr.payload), satang: qr.satang, owedSatang: qr.owedSatang };
    return { ok: false, text, error: "owed_changed", ...(qr.reason === "owed_changed" && { owedSatang: qr.owedSatang }) };
  } catch (error) {
    console.error("makePartPayQr failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, text, error: "failed" };
  }
}

/**
 * SUC-106 (ADR 0011): what "ลดจำนวนเงิน" answers with (a useActionState state). `amount_changed`: the amount
 * the screen showed is not the live one (reload it). `not_lower`: a raise or an equal amount.
 * `settlement_started`: refused because the Settlement began, said only to an active Member of the Trip.
 */
export type LowerCollectionState =
  | { ok: true }
  | {
      ok: false;
      error: PartAmountError | "amount_changed" | "not_lower" | "invalid" | "forbidden" | "settlement_started" | "rate_limited" | "failed";
    };

/**
 * SUC-106: the Trip creator lowers a Collection's amount, for everyone or (with `memberId`) for one Member.
 * Bound to the Trip and Collection. The form carries `amount` (typed baht), `expected` (the satang the
 * screen showed) and optionally `memberId`; the server parses the first two (C3), counts the tap per
 * person first, failing closed (C4), and lowerCollectionAmount checks the gate, that the Collection and
 * the Member belong to the Trip (C1, C2) and that the amount is lower. Nothing is pushed to LINE (C6).
 */
export async function lowerCollectionAmountAction(
  tripId: string,
  collectionId: string,
  _state: LowerCollectionState | null,
  formData: FormData,
): Promise<LowerCollectionState> {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  let ctx: Awaited<ReturnType<typeof getDataContext>> | undefined;
  try {
    ctx = await getDataContext();
    if (!ctx.actor) return { ok: false, error: "forbidden" };
    if (!(await checkLimit(ctx.db, "lower-collection", ctx.actor.userId, { perMinute: WRITES_PER_MINUTE, failClosed: true }))) {
      return { ok: false, error: "rate_limited" };
    }
    const memberId = field("memberId");
    const amount = parsePartAmount(field("amount"), { allowZero: memberId !== "" });
    if (!amount.ok) return { ok: false, error: amount.error };
    const expected = field("expected");
    if (!/^\d{1,15}$/.test(expected)) return { ok: false, error: "invalid" };
    await lowerCollectionAmount.execute(ctx, {
      tripId,
      collectionId,
      ...(memberId !== "" && { memberId }),
      expectedSatang: Number(expected),
      newSatang: amount.satang,
    });
    revalidatePath("/trips/[tripId]", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof ForbiddenError) {
      // Only an active Member is told why: anyone else gets the plain refusal and learns nothing about the Trip.
      const started = ctx ? await settlementStartedForMember(ctx, tripId).catch(() => false) : false;
      return { ok: false, error: started ? "settlement_started" : "forbidden" };
    }
    if (error instanceof InvalidInputError) {
      const code = error.issues[0]?.code;
      return { ok: false, error: code === "amount_changed" || code === "not_lower" || code === "too_small" ? code : "invalid" };
    }
    console.error("lowerCollectionAmount failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, error: "failed" };
  }
}
