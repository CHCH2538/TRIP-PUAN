"use server";

import type { ActionResult } from "@/lib/action-result";
import { revealAccount } from "@/server/account-reveal";
import { revealTripAccountForCollection, type RevealedTripAccount } from "@/server/data/payments";

/**
 * SUC-86, ADR 0008 §7.3: the Pay screen's show / copy action for a Trip account that is a bank account
 * (a PromptPay Trip account is paid by its QR and is never handed out here).
 *
 * The limit, the refusals and the logging are revealAccount's, shared with every show / copy action.
 * The gate runs again on every call, inside revealTripAccountForCollection: the caller must still owe
 * this Collection right now, with no Slip waiting, on a Trip that takes payments. Both arguments come
 * back from the browser, so the data layer checks them like any other input.
 */
export async function revealTripAccountAction(tripId: string, collectionId: string): Promise<ActionResult<RevealedTripAccount>> {
  return revealAccount("revealTripAccountForCollection", (ctx) => revealTripAccountForCollection(ctx, tripId, collectionId));
}
