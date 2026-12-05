"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import { cancelReceivingAccountChange } from "@/server/data/pool-wallets";

/**
 * SUC-62: the Money holder or the Trip creator cancels a new account that is still waiting. A normal
 * session is enough (cancelling only keeps the account everyone already pays into). No bot message:
 * the banner going away, and the history row, say it. tripId comes back from the browser, so the
 * mutation checks it like any input.
 */
export async function cancelReceivingAccountChangeAction(tripId: string): Promise<ActionResult> {
  const result = await runAction(cancelReceivingAccountChange, { tripId });
  if (!result.ok) return result;
  revalidatePath("/trips/[tripId]", "layout");
  return { ok: true, data: undefined };
}
