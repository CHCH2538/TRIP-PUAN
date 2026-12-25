"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import { confirmSlip, rejectSlip } from "@/server/data/slip-review";
import { celebrateAfterConfirm } from "@/server/line/celebrations";
import { afterSlipConfirmed, afterSlipRejected } from "@/server/line/payment-notices";

const approvalsPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/approvals`;
const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

/**
 * S14 amount. FormData: `amount` (baht text) and `checkedBank` ("true" when ticked). The Slip, the
 * Member and every rule come from the server's records; the server decides whether the tick is needed.
 * Done, it goes back to the queue with `?confirmed=<slipId>&payment=<paymentId>`: the page reads the
 * toast, and any celebration card to share, from the records.
 */
export async function confirmSlipAction(tripId: string, slipId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(confirmSlip, {
    tripId,
    slipId,
    amount: text(formData, "amount"),
    checkedBank: text(formData, "checkedBank") === "true",
  });
  if (!result.ok) return result;
  // Saved: now the celebration card (SUC-45), if this made a Collection fully paid. Never throws.
  await celebrateAfterConfirm(tripId, result.data.paymentId);
  // SUC-116: the payer hears it 1:1, after the response. Never throws.
  after(() => afterSlipConfirmed(tripId, slipId));
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${approvalsPath(tripId)}?confirmed=${encodeURIComponent(slipId)}&payment=${encodeURIComponent(result.data.paymentId)}`);
}

/**
 * S14 reject. FormData: `reason` (1–200 characters), shown only to the Member who sent the Slip.
 * Done, it goes back to the queue with `?rejected=<slipId>` for the toast.
 */
export async function rejectSlipAction(tripId: string, slipId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(rejectSlip, { tripId, slipId, reason: text(formData, "reason") });
  if (!result.ok) return result;
  after(() => afterSlipRejected(tripId, slipId));
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${approvalsPath(tripId)}?rejected=${encodeURIComponent(slipId)}`);
}
