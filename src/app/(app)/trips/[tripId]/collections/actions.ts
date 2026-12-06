"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { revealAccount } from "@/server/account-reveal";
import { runAction } from "@/server/data";
import { createCollection, deleteCollection, updateCollection } from "@/server/data/collections";
import { recordPayment, revealTripAccountForCollection, type RevealedTripAccount } from "@/server/data/payments";
import { celebrateAfterConfirm } from "@/server/line/celebrations";
import { editCollectionInput, newCollectionInput, recordPaymentInput, toNewCollectionResult } from "./form-data";

// The page binds tripId (and collectionId). Bound values come back from the browser, so the data
// layer checks them like any other input: authorize decides, never these arguments.

const collectionPath = (tripId: string, collectionId: string) =>
  `/trips/${encodeURIComponent(tripId)}/collections/${encodeURIComponent(collectionId)}`;

/** S07: start a Collection, then land on it with the share prompt (S08 created). */
export async function createCollectionAction(tripId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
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
