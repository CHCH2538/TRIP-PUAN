"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { getDataContext, runAction } from "@/server/data";
import { isClosedTripFor } from "@/server/data/pool-expenses";
import { deleteSideExpense, recordSideExpense, updateSideExpense } from "@/server/data/side-expenses";
import { setMyBudget } from "@/server/data/trip-money";
import { sideExpenseInput } from "./form-data";
import type { SideExpenseActionResult } from "./types";

// The page binds tripId (and sideExpenseId). Bound values come back from the browser, so the data
// layer checks them like any other input: authorize decides, never these arguments.
// The redirect queries are the pages' one-time toasts: `added` and `deletedSide` on the list, `edited` on the detail.

const listPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/side-expenses`;
const sideExpensePath = (tripId: string, sideExpenseId: string) => `${listPath(tripId)}/${encodeURIComponent(sideExpenseId)}`;

/** A refusal because the Trip was Closed meanwhile gets its own line; any other stays as it is. */
async function withClosed(tripId: string, result: ActionResult<unknown>): Promise<SideExpenseActionResult> {
  if (result.ok) return { ok: true, data: undefined };
  if (result.error === "forbidden" && (await isClosedTripFor(await getDataContext(), tripId))) return { ok: false, error: "closed" };
  return result;
}

/** Record a Side expense the signed-in Member paid, then back to the list. */
export async function recordSideExpenseAction(tripId: string, _state: SideExpenseActionResult | null, formData: FormData): Promise<SideExpenseActionResult> {
  const result = await runAction(recordSideExpense, sideExpenseInput(tripId, formData));
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${listPath(tripId)}?added=1`);
}

/** Save the changes, then back to the Side expense. */
export async function updateSideExpenseAction(
  tripId: string,
  sideExpenseId: string,
  _state: SideExpenseActionResult | null,
  formData: FormData,
): Promise<SideExpenseActionResult> {
  const result = await runAction(updateSideExpense, { ...sideExpenseInput(tripId, formData), sideExpenseId });
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${sideExpensePath(tripId, sideExpenseId)}?edited=1`);
}

/** Bound to (tripId, sideExpenseId), so the form sends nothing. Then the list. */
export async function deleteSideExpenseAction(tripId: string, sideExpenseId: string): Promise<SideExpenseActionResult> {
  const result = await runAction(deleteSideExpense, { tripId, sideExpenseId });
  if (!result.ok) return withClosed(tripId, result);
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${listPath(tripId)}?deletedSide=1`);
}

/** SUC-113: the signed-in Member's own private budget; an empty amount removes it. Then the รายจ่าย tab. */
export async function setMyBudgetAction(tripId: string, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const amount = formData.get("amount");
  const result = await runAction(setMyBudget, { tripId, amount: typeof amount === "string" ? amount : "" });
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  redirect(`${listPath(tripId)}?budgetSaved=1`);
}
