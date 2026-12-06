"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { needsFreshSignIn } from "@/server/auth/fresh-sign-in";
import { getDataContext, runAction } from "@/server/data";
import { cancelMyPersonalAccountChange, removeMyPersonalAccount, setMyPersonalAccount } from "@/server/data/account-promptpay";
import { afterOwnAccountCancelled, afterOwnAccountChanged, afterOwnAccountRemoved } from "@/server/line/receiving-account-notices";
import { doneHrefOf, fromTripOf, screenHrefOf } from "./hrefs";

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() ? value : undefined;
};

/**
 * SUC-38, SUC-87: the actor sets or changes their own Personal account's Receiving method, never logged:
 * PromptPay, typed (`promptPayId`) or the text of their own bank QR (`promptPayQr`), or a bank account
 * (`bankCode`, `bankAccountNumber`, `bankAccountName`). The mutation checks every field and refuses the
 * two methods together. Whose it is comes from the session only. The page binds `from` (the Trip whose
 * Members screen opened it); it comes back from the browser, so it only picks a page.
 */
export async function setMyPromptPayAction(from: string | undefined, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(setMyPersonalAccount, {
    receivingMethod: field(formData, "receivingMethod"),
    promptPayId: field(formData, "promptPayId"),
    promptPayQr: field(formData, "promptPayQr"),
    bankCode: field(formData, "bankCode"),
    bankAccountNumber: field(formData, "bankAccountNumber"),
    bankAccountName: field(formData, "bankAccountName"),
  });
  // A set on a sign-in too old (SUC-48, ADR 0008 §4): this screen asks for a fresh one.
  if (needsFreshSignIn(result)) redirect(screenHrefOf(fromTripOf(from), { reauth: true }));
  if (!result.ok) return result;
  revalidatePath("/account/promptpay");
  // SUC-62 (security 12172), ADR 0008 §6: a replace (not a first save) gets its owner a 1:1 notice,
  // whoever's session it was: that it changed, or that the new one waits. Who comes from the session, as
  // in the mutation; a notice failing never fails the change.
  if (result.data !== "saved") {
    const userId = (await getDataContext()).actor?.userId;
    if (userId) after(() => afterOwnAccountChanged(userId));
  }
  redirect(doneHrefOf(fromTripOf(from), result.data));
}

/**
 * ADR 0008 §6: the actor cancels their own replaced Receiving method while it still waits. A normal
 * session is enough (cancelling only keeps the one in use). Reads nothing from the browser. `nothing`:
 * its time had come already.
 */
export async function cancelMyPersonalAccountChangeAction(): Promise<ActionResult<"cancelled" | "nothing">> {
  const result = await runAction(cancelMyPersonalAccountChange, {});
  if (result.ok) revalidatePath("/account/promptpay");
  // SUC-96: a cancelled change gets its owner a 1:1 notice, after the change, whoever's session it was.
  // Who comes from the session; a notice failing never fails the change.
  if (result.ok && result.data === "cancelled") {
    const userId = (await getDataContext()).actor?.userId;
    if (userId) after(() => afterOwnAccountCancelled(userId));
  }
  return result;
}

/** SUC-38: the actor removes their own Receiving method. Reads nothing from the form (state and FormData are ignored). */
export async function removeMyPromptPayAction(from: string | undefined): Promise<ActionResult> {
  const result = await runAction(removeMyPersonalAccount, {});
  if (!result.ok) return result;
  revalidatePath("/account/promptpay");
  // SUC-96: an account that was removed gets its owner a 1:1 notice, after the change (nothing to remove: none).
  if (result.data === "removed") {
    const userId = (await getDataContext()).actor?.userId;
    if (userId) after(() => afterOwnAccountRemoved(userId));
  }
  redirect(doneHrefOf(fromTripOf(from), "removed"));
}
