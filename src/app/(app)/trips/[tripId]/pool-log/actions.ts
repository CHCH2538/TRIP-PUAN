"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { getDataContext, runAction } from "@/server/data";
import { takeBackFromPool } from "@/server/data/advances";
import { voidPayment } from "@/server/data/payments";
import { isClosedTripFor } from "@/server/data/pool-expenses";
import type { AdvanceActionResult } from "../advances/types";

// The page binds tripId and paymentId. Bound values come back from the browser, so the data layer
// checks them like any other input: authorize decides, never these arguments.

/** SUC-56 M5: the Money holder voids a payment recorded by hand, then back to the Pool log with the toast. */
export async function voidPaymentAction(tripId: string, paymentId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const reason = formData.get("reason");
  const result = await runAction(voidPayment, { tripId, paymentId, reason: typeof reason === "string" ? reason : "" });
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`/trips/${encodeURIComponent(tripId)}/pool-log?voided=1`);
}

/**
 * SUC-84: the Money holder takes money back from the Pool wallet for their own-money costs. The page binds
 * the Trip and the `version` of what the sheet showed; FormData: `amount` (baht text). That is all the
 * client sends: the server works out the most allowed and which costs it covers (`takeBackFromPool`), and
 * `runAction` puts the per-person write limit on it. A refusal comes back as it is, except one because
 * the Trip was Closed meanwhile.
 */
export async function takeBackFromPoolAction(tripId: string, version: string, _state: AdvanceActionResult | null, formData: FormData): Promise<AdvanceActionResult> {
  const amount = formData.get("amount");
  const result = await runAction(takeBackFromPool, { tripId, amount: typeof amount === "string" ? amount : "", version });
  if (!result.ok) {
    if (result.error === "forbidden" && (await isClosedTripFor(await getDataContext(), tripId))) return { ok: false, error: "closed" };
    return result;
  }
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`/trips/${encodeURIComponent(tripId)}/pool-log?takenBack=1`);
}
