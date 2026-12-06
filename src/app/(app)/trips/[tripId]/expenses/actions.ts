"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { getDataContext, runAction } from "@/server/data";
import { addExpenseCategory, deletePoolExpense, isClosedTripFor, recordPoolExpense, updatePoolExpense } from "@/server/data/pool-expenses";
import { appwriteReceiptImages } from "@/server/data/receipt-images";
import { attachReceipt, waiveReceipt } from "@/server/data/receipts";
import { readImageUpload } from "@/server/limits";
import type { AddCategoryResult, ExpenseActionResult } from "./_components/types";
import { poolExpenseInput } from "./form-data";

// The page binds tripId (and expenseId). Bound values come back from the browser, so the data layer
// checks them like any other input: authorize decides, never these arguments.

const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`;
const expensePath = (tripId: string, expenseId: string) => `${tripPath(tripId)}/expenses/${encodeURIComponent(expenseId)}`;

/** A refusal because the Trip was Closed meanwhile gets its own line; any other stays as it is. */
async function withClosed(tripId: string, result: ActionResult<unknown>): Promise<ExpenseActionResult> {
  if (result.ok) return { ok: true, data: undefined };
  if (result.error === "forbidden" && (await isClosedTripFor(await getDataContext(), tripId))) return { ok: false, error: "closed" };
  return result;
}

/** S11: record a Pool expense, then back to the Pool log where it now shows as money out. */
export async function recordPoolExpenseAction(tripId: string, _state: ExpenseActionResult | null, formData: FormData): Promise<ExpenseActionResult> {
  const result = await runAction(recordPoolExpense, poolExpenseInput(tripId, formData));
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${tripPath(tripId)}/pool-log?added=1`);
}

/**
 * S11 edit: save the changes, then back to the expense. `version` is getPoolExpenseFor's, bound by the
 * page: refused (`version` / `changed`) if someone changed the expense since (SUC-57 L5), returned as it is.
 */
export async function updatePoolExpenseAction(
  tripId: string,
  expenseId: string,
  version: string,
  _state: ExpenseActionResult | null,
  formData: FormData,
): Promise<ExpenseActionResult> {
  const result = await runAction(updatePoolExpense, { ...poolExpenseInput(tripId, formData), expenseId, version });
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${expensePath(tripId, expenseId)}?edited=1`);
}

/** S13 delete: bound to (tripId, expenseId), so the form sends nothing. Then the Pool log. */
export async function deletePoolExpenseAction(tripId: string, expenseId: string): Promise<ExpenseActionResult> {
  const result = await runAction(deletePoolExpense, { tripId, expenseId });
  if (!result.ok) return withClosed(tripId, result);
  // SUC-21: the Receipt photo goes once the delete is saved. A failure leaves a private file nothing points to.
  if (result.data.receiptFileId) await appwriteReceiptImages().remove(result.data.receiptFileId).catch(() => undefined);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${tripPath(tripId)}/pool-log?deletedExpense=1`);
}

/** S11 "เพิ่มหมวด": called directly by the form. A name the Trip already has comes back as `duplicate`. */
export async function addExpenseCategoryAction(tripId: string, name: string): Promise<AddCategoryResult> {
  const result = await runAction(addExpenseCategory, { tripId, name });
  if (!result.ok) return result;
  if ("duplicateOf" in result.data) return { ok: false, error: "duplicate", existingId: result.data.duplicateOf };
  revalidatePath("/trips/[tripId]", "layout");
  return { ok: true, data: result.data.category };
}

/**
 * SUC-21: attach (or replace) the expense's Receipt photo. Bound to (tripId, expenseId); the form sends
 * `receipt`, the photo File, after the browser shrinks it (like prepareSlipImage). Refusals: `invalid`
 * with `receipt` required, too_big or not_image; `forbidden`; `closed`.
 */
export async function attachReceiptAction(
  tripId: string,
  expenseId: string,
  _state: ExpenseActionResult | null,
  formData: FormData,
): Promise<ExpenseActionResult> {
  const upload = await readImageUpload(formData.get("receipt"));
  if (!upload.ok) return { ok: false, error: "invalid", issues: [{ path: "receipt", code: upload.code }] };
  const result = await runAction(attachReceipt({ images: appwriteReceiptImages() }), { tripId, expenseId, image: upload.bytes });
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  return { ok: true, data: undefined };
}

/** SUC-21: the Trip creator or Money holder waives the Receipt. Bound to (tripId, expenseId); the form sends nothing. */
export async function waiveReceiptAction(tripId: string, expenseId: string): Promise<ExpenseActionResult> {
  const result = await runAction(waiveReceipt, { tripId, expenseId });
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  return { ok: true, data: undefined };
}
