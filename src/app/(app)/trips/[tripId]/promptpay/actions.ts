"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { needsFreshSignIn } from "@/server/auth/fresh-sign-in";
import { runAction } from "@/server/data";
import { changeReceivingAccount } from "@/server/data/pool-wallets";
import { backHrefOf, changeHrefOf } from "./back-href";

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() ? value : undefined;
};

/**
 * SUC-48: the Money holder changes the receiving account. The page binds tripId and `from`; both come
 * back from the browser, so the data layer checks tripId like any input and `from` only picks one of
 * two fixed pages. The form sends `promptPayId` (typed) or `promptPayQr` (the QR's text), never logged.
 */
export async function changeReceivingAccountAction(
  tripId: string,
  from: string | undefined,
  _state: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runAction(changeReceivingAccount, {
    tripId,
    promptPayId: field(formData, "promptPayId"),
    promptPayQr: field(formData, "promptPayQr"),
  });
  // The sign-in got too old while the form was open: this screen asks for a fresh one (SUC-48).
  if (needsFreshSignIn(result)) redirect(changeHrefOf(tripId, from));
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  // SUC-62: `waiting` when the new account waits 12 hours; the page reads when from the Trip itself.
  redirect(`${backHrefOf(tripId, from)}?accountChanged=${result.data.effectiveAt ? "waiting" : "1"}`);
}
