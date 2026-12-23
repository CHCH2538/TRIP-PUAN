"use client";

import dynamic from "next/dynamic";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 * Each import() stays written inside its dynamic() so Next can preload it for a server-rendered open sheet.
 * PreloadSheets fetches their code once the page is idle, so a first open doesn't wait for it.
 */

export const ArchiveTripSheet = dynamic(() => import("./archive-trip-sheet").then((m) => m.ArchiveTripSheet));
export const BudgetSheet = dynamic(() => import("./budget-sheet").then((m) => m.BudgetSheet));
export const MoneyModeSheet = dynamic(() => import("./money-mode-sheet").then((m) => m.MoneyModeSheet));
export const DeleteTripSheet = dynamic(() => import("./delete-trip-sheet").then((m) => m.DeleteTripSheet));

const loaders = [
  () => import("./archive-trip-sheet"),
  () => import("./delete-trip-sheet"),
  () => import("./budget-sheet"),
  () => import("./money-mode-sheet"),
];

/** Render once on the page: fetches the sheets' code after the page has loaded and the browser is idle. */
export function PreloadSheets() {
  usePreloadWhenIdle(loaders);
  return null;
}
