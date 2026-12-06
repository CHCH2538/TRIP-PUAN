"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/data";
import { updateTripDetails, type ItineraryItemsOutside } from "@/server/data/trip-details";

/**
 * SUC-79: the Trip creator saves the Trip's name, destination and dates. Saved: Trip settings, with a
 * toast. Nothing changed: Trip settings, quietly. New dates that leave Itinerary items out come back as
 * data, so the form can name them and keep what was typed.
 *
 * `tripId` and `details` come back from the browser, so the data layer checks them like any other
 * input: authorize decides (the Trip creator only), never these arguments.
 */
export async function updateTripDetailsAction(tripId: string, details: unknown): Promise<ActionResult<ItineraryItemsOutside>> {
  const result = await runAction(updateTripDetails, { tripId, details });
  if (!result.ok) return result;
  if (result.data.status === "itinerary_outside") return { ok: true, data: { count: result.data.count, items: result.data.items } };
  const settings = `/trips/${encodeURIComponent(tripId)}/settings`;
  if (result.data.status === "unchanged") redirect(settings);
  revalidatePath("/", "layout"); // the name and dates show on My Trips and on every page of the Trip
  redirect(`${settings}?detailsSaved=1`);
}
