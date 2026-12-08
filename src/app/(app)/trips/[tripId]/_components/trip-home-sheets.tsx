"use client";

import dynamic from "next/dynamic";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";

/**
 * The Trip home's sheets that open from a step in the URL (`?add=1`, `?close=1`). The page renders one
 * only while its step is open, so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not
 * with every Trip home (SUC-107). Rendered on the server like any client component.
 * Each import() stays written inside its dynamic() so Next can preload it for a server-rendered open sheet.
 * PreloadSheets fetches their code once the page is idle, so a first open doesn't wait for it.
 */

export const AddExpenseSheet = dynamic(() => import("./add-expense-sheet").then((m) => m.AddExpenseSheet));
export const CloseTripSheet = dynamic(() => import("./close-trip-sheet").then((m) => m.CloseTripSheet));

const loaders = [
  () => import("./add-expense-sheet"),
  () => import("./close-trip-sheet"),
];

/** Render once on the page: fetches the sheets' code after the page has loaded and the browser is idle. */
export function PreloadSheets() {
  usePreloadWhenIdle(loaders);
  return null;
}
