"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import { markTransferReceived, markTransferSent, startSettlement, undoTransferSent } from "@/server/data/settlement";
import type { SettlementActionResult } from "./_components/types";
import { transferHref } from "./view-data";

// SUC-27 Settlement. The page binds tripId; bound values come back from the browser, so the data layer
// checks them like any other input. The sheet's forms send only `transferId` and `version`: who pays
// whom and how much always come from the server's own working out, never the form.

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

/** Every Trip screen reads the Settlement again. */
const saved = () => revalidatePath("/trips/[tripId]", "layout");

/** "เริ่มเคลียร์เงิน" (S06c): the Trip creator or the Money holder. The form sends nothing the server reads. */
export async function startSettlementAction(tripId: string): Promise<ActionResult> {
  const result = await runAction(startSettlement, { tripId });
  if (!result.ok) return result;
  saved();
  return { ok: true, data: undefined };
}

/** A refusal the sheet has its own line for (`changed`, `closed`); anything else as it is. */
function refused(result: Exclude<ActionResult<unknown>, { ok: true }>): SettlementActionResult {
  if (result.error !== "invalid") return result;
  if (result.issues.some((i) => i.path === "version" && i.code === "changed")) return { ok: false, error: "changed" };
  if (result.issues.some((i) => i.path === "trip" && i.code === "closed")) return { ok: false, error: "closed" };
  if (result.issues.some((i) => i.path === "transfer" && i.code === "received")) return { ok: false, error: "received" };
  return result;
}

const sheetInput = (tripId: string, formData: FormData) => ({ tripId, transferId: text(formData, "transferId"), version: text(formData, "version") });

/** S15 "โอนแล้ว": the payer's heads-up. FormData `transferId`, `version`. */
export async function markTransferSentAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(markTransferSent, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  saved();
  return { ok: true, data: undefined };
}

/**
 * S15 "ยกเลิก โอนแล้ว" (SUC-82): the payer takes their heads-up back, until the transfer is received.
 * FormData `transferId`, `version`. On success it opens the sheet again with `undone=1`, for the toast.
 */
export async function undoTransferSentAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(undoTransferSent, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  saved();
  redirect(`${transferHref(tripId, result.data.transferId)}&undone=1`);
}

/**
 * S15 "ได้รับแล้ว": the receiver closes the transfer; "ยืนยันแทน" (SUC-82): whoever the server allows
 * closes it for a Name-only receiver, through the same mutation. FormData `transferId`, `version`. On success it opens
 * the received transfer's sheet with `celebrate=1`: the person who tapped sees the celebration once; any
 * later visit, and everyone else, gets its still end frame.
 */
export async function receiveTransferAction(tripId: string, _state: SettlementActionResult | null, formData: FormData): Promise<SettlementActionResult> {
  const result = await runAction(markTransferReceived, sheetInput(tripId, formData));
  if (!result.ok) return refused(result);
  saved();
  redirect(`${transferHref(tripId, result.data.transferId)}&celebrate=1`);
}
