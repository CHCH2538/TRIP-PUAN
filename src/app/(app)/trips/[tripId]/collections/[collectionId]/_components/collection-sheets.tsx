"use client";

import dynamic from "next/dynamic";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 * Each import() stays written inside its dynamic() so Next can preload it for a server-rendered open sheet.
 * PreloadSheets fetches their code once the page is idle, so a first open doesn't wait for it.
 */

export const DeleteCollectionSheet = dynamic(() => import("./delete-collection-sheet").then((m) => m.DeleteCollectionSheet));
export const StopPlanSheet = dynamic(() => import("./stop-plan-sheet").then((m) => m.StopPlanSheet));
export const EditCollectionSheet = dynamic(() => import("./edit-collection-sheet").then((m) => m.EditCollectionSheet));
export const LowerCollectionSheet = dynamic(() => import("./lower-collection-sheet").then((m) => m.LowerCollectionSheet));
export const RecordPaymentSheet = dynamic(() => import("./record-payment-sheet").then((m) => m.RecordPaymentSheet));

const loaders = [
  () => import("./delete-collection-sheet"),
  () => import("./edit-collection-sheet"),
  () => import("./lower-collection-sheet"),
  () => import("./record-payment-sheet"),
  () => import("./stop-plan-sheet"),
];

/** Render once on the page: fetches the sheets' code after the page has loaded and the browser is idle. */
export function PreloadSheets() {
  usePreloadWhenIdle(loaders);
  return null;
}
