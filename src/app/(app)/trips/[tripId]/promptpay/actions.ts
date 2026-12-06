"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { needsFreshSignIn } from "@/server/auth/fresh-sign-in";
import { runAction } from "@/server/data";
import { changeReceivingAccount } from "@/server/data/pool-wallets";
import { afterReceivingAccountChange } from "@/server/line/receiving-account-notices";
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
    // SUC-86: "personal" comes alone (the server copies the Money holder's own Personal account); the
    // data layer refuses it with any account field (trip-account.ts).
    tripAccount: field(formData, "tripAccount"),
    promptPayId: field(formData, "promptPayId"),
    promptPayQr: field(formData, "promptPayQr"),
  });
  // The sign-in got too old while the form was open: this screen asks for a fresh one (SUC-48).
  if (needsFreshSignIn(result)) redirect(changeHrefOf(tripId, from));
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  // SUC-62: the bot tells the Money holder, the Trip creator and the group once the change is saved and
  // the page has gone back. A notice that can't go out never undoes or fails the change.
  after(() => afterReceivingAccountChange(tripId));
  // SUC-62: `waiting` when the new account waits 12 hours; the page reads when from the Trip itself.
  // SUC-86: `set` for the Trip's first Trip account, which never waits.
  redirect(`${backHrefOf(tripId, from)}?accountChanged=${result.data.effectiveAt ? "waiting" : result.data.firstSet ? "set" : "1"}`);
}
