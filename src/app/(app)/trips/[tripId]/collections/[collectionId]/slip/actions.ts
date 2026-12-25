"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import { appwriteSlipImages } from "@/server/data/slip-images";
import { sendSlip, sendUnreadableSlip, type SlipOutcome as SentOutcome } from "@/server/data/slips";
import { afterSlipSent } from "@/server/line/payment-notices";
import { inAppSlipCheck } from "@/server/slip-check";
import { readImageUpload } from "@/server/limits";
import type { SlipOutcome } from "./_components/types";

// S09 upload / S10 (SUC-12). The page binds tripId and collectionId; the data layer checks them like any
// other input. The form sends the image or a draft's slipId, never an amount: what a Slip stands for
// comes from the records. Nothing from the Slip is logged here or below.

const invalid = (path: string, code: string): ActionResult<SlipOutcome> => ({ ok: false, error: "invalid", issues: [{ path, code }] });

export async function sendSlipAction(
  tripId: string,
  collectionId: string,
  _state: ActionResult<SlipOutcome> | null,
  formData: FormData,
): Promise<ActionResult<SlipOutcome>> {
  let result: ActionResult<SentOutcome>;
  if (formData.get("intent") === "send_unreadable") {
    const slipId = formData.get("slipId");
    if (typeof slipId !== "string") return invalid("slipId", "invalid");
    result = await runAction(sendUnreadableSlip, { tripId, collectionId, slipId });
  } else {
    const upload = await readImageUpload(formData.get("slip"));
    if (!upload.ok) return invalid("slip", upload.code);
    result = await runAction(sendSlip({ images: appwriteSlipImages(), check: inAppSlipCheck }), { tripId, collectionId, image: upload.bytes });
  }
  if (result.ok && result.data.outcome === "sent") {
    const { slipId } = result.data;
    // SUC-116: the Money holder hears it 1:1, after the response. Never throws.
    after(() => afterSlipSent(tripId, slipId));
    revalidatePath("/trips/[tripId]", "layout");
  }
  return result;
}
