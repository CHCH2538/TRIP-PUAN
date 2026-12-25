"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { getDataContext, runAction } from "@/server/data";
import { approveAdvance, deleteAdvance, recordAdvance, recordAdvanceRepayment, recordOwnMoneyCost, rejectAdvance, updateAdvance } from "@/server/data/advances";
import { isClosedTripFor } from "@/server/data/pool-expenses";
import { appwriteReceiptImages } from "@/server/data/receipt-images";
import { afterAdvanceRepaid } from "@/server/line/payment-notices";
import { poolExpenseInput } from "../expenses/form-data";
import type { AdvanceActionResult } from "./types";

// SUC-22 Advances. The page binds tripId (and expenseId); bound values come back from the browser, so
// the data layer checks them like any other input. Who paid, the status and every amount owed come
// from the server's records, never the form. Saved, each goes on to the screen that shows the result,
// with a one-time toast the page reads from the records.
// `version` is getAdvanceFor's (or listPendingAdvancesFor's) `version`, bound by the page: the action
// is refused (`version` / `changed`) if the Advance changed since the screen was read. That refusal is
// returned as it is: the screens show "มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ".

const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`;
const advancePath = (tripId: string, expenseId: string) => `${tripPath(tripId)}/advances/${encodeURIComponent(expenseId)}`;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

/** Refused: as it is, except a refusal because the Trip was Closed meanwhile, which gets its own line. */
async function refused(tripId: string, result: Exclude<ActionResult<unknown>, { ok: true }>): Promise<AdvanceActionResult> {
  if (result.error === "forbidden" && (await isClosedTripFor(await getDataContext(), tripId))) return { ok: false, error: "closed" };
  return result;
}

/** Saved: every Trip screen reads it again, then on to `to`. */
function saved(to: string): never {
  revalidatePath("/trips/[tripId]", "layout");
  redirect(to);
}

/** S11 "I paid with my own money". FormData as the Pool expense form: title, amount, spentOn, categoryId, note, chargedTo, member (repeats). */
export async function recordAdvanceAction(tripId: string, _state: AdvanceActionResult | null, formData: FormData): Promise<AdvanceActionResult> {
  const result = await runAction(recordAdvance, poolExpenseInput(tripId, formData));
  if (!result.ok) return refused(tripId, result);
  // The Receipt is attached on the Advance's own screen, which this opens.
  saved(`${advancePath(tripId, result.data.expenseId)}?sent=1`);
}

/**
 * SUC-84: the Money holder's own-money cost. The same FormData as an Advance. It counts at once, so it
 * goes to the detail with the "counted" toast. `runAction` puts the per-person write limit on it (a
 * Pool expense has the same one: WRITES_PER_MINUTE), and the data layer checks the holder again.
 */
export async function recordOwnMoneyCostAction(tripId: string, _state: AdvanceActionResult | null, formData: FormData): Promise<AdvanceActionResult> {
  const result = await runAction(recordOwnMoneyCost, poolExpenseInput(tripId, formData));
  if (!result.ok) return refused(tripId, result);
  saved(`${advancePath(tripId, result.data.expenseId)}?approved=1`);
}

/** Edit an Advance. The same FormData as recording one. A rejected one goes back to wait: "resent". */
export async function updateAdvanceAction(
  tripId: string,
  expenseId: string,
  version: string,
  _state: AdvanceActionResult | null,
  formData: FormData,
): Promise<AdvanceActionResult> {
  const result = await runAction(updateAdvance, { ...poolExpenseInput(tripId, formData), expenseId, version });
  if (!result.ok) return refused(tripId, result);
  saved(`${advancePath(tripId, expenseId)}?${result.data.resubmitted ? "resent" : "edited"}=1`);
}

/** Delete an Advance. Bound to (tripId, expenseId, version), so the form sends nothing. Then the Trip home. */
export async function deleteAdvanceAction(tripId: string, expenseId: string, version: string): Promise<AdvanceActionResult> {
  const result = await runAction(deleteAdvance, { tripId, expenseId, version });
  if (!result.ok) return refused(tripId, result);
  // SUC-21: the Receipt photo goes once the delete is saved. A failure leaves a private file nothing points to.
  if (result.data.receiptFileId) await appwriteReceiptImages().remove(result.data.receiptFileId).catch(() => undefined);
  saved(`${tripPath(tripId)}?deletedAdvance=1`);
}

/**
 * Where a decision goes: `queue` back to S14, anything else to the Advance. Bound by the page, so it
 * comes from the browser: it only ever picks one of these two paths.
 */
const decidedPath = (tripId: string, expenseId: string, on: string, done: "approved" | "rejected") =>
  on === "queue"
    ? `${tripPath(tripId)}/approvals?${done}Advance=${encodeURIComponent(expenseId)}`
    : `${advancePath(tripId, expenseId)}?${done}=1`;

/** Approve. Bound to (tripId, expenseId, version, on); the form sends nothing the server reads. */
export async function approveAdvanceAction(tripId: string, expenseId: string, version: string, on: string): Promise<AdvanceActionResult> {
  const result = await runAction(approveAdvance, { tripId, expenseId, version });
  if (!result.ok) return refused(tripId, result);
  saved(decidedPath(tripId, expenseId, on, "approved"));
}

/** Reject. Bound to (tripId, expenseId, version, on). FormData: `reason` (1–200 characters). */
export async function rejectAdvanceAction(
  tripId: string,
  expenseId: string,
  version: string,
  on: string,
  _state: AdvanceActionResult | null,
  formData: FormData,
): Promise<AdvanceActionResult> {
  const result = await runAction(rejectAdvance, { tripId, expenseId, version, reason: text(formData, "reason") });
  if (!result.ok) return refused(tripId, result);
  saved(decidedPath(tripId, expenseId, on, "rejected"));
}

/**
 * The Money holder pays an approved Advance back early. FormData: `amount` (baht text), `paidOn`
 * (YYYY-MM-DD), `method` ("transfer" | "cash"), `note` (optional, up to 200).
 */
export async function recordAdvanceRepaymentAction(
  tripId: string,
  expenseId: string,
  version: string,
  _state: AdvanceActionResult | null,
  formData: FormData,
): Promise<AdvanceActionResult> {
  const result = await runAction(recordAdvanceRepayment, { tripId, expenseId, version, amount: text(formData, "amount"), paidOn: text(formData, "paidOn"), method: text(formData, "method"), note: text(formData, "note") });
  if (!result.ok) {
    // The sheet's word for "more than the Pool wallet still owes" is `too_big`.
    if (result.error === "invalid") {
      return { ...result, issues: result.issues.map((i) => (i.path === "amount" && i.code === "more_than_owed" ? { ...i, code: "too_big" } : i)) };
    }
    return refused(tripId, result);
  }
  const { repaymentId } = result.data;
  // SUC-116: the Member paid back hears it 1:1, after the response. Never throws.
  after(() => afterAdvanceRepaid(tripId, repaymentId));
  saved(`${advancePath(tripId, expenseId)}?paidBack=${encodeURIComponent(repaymentId)}`);
}
