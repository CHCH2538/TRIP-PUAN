"use client";

import dynamic from "next/dynamic";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 * Each import() stays written inside its dynamic() so Next can preload it for a server-rendered open sheet.
 * PreloadSheets fetches their code once the page is idle, so a first open doesn't wait for it.
 */

export const RejectAdvanceSheet = dynamic(() => import("../../advances/_components/reject-advance-sheet").then((m) => m.RejectAdvanceSheet));
export const ConfirmSlipSheet = dynamic(() => import("./confirm-slip-sheet").then((m) => m.ConfirmSlipSheet));
export const RejectSlipSheet = dynamic(() => import("./reject-slip-sheet").then((m) => m.RejectSlipSheet));

const loaders = [
  () => import("../../advances/_components/reject-advance-sheet"),
  () => import("./confirm-slip-sheet"),
  () => import("./reject-slip-sheet"),
];

/** Render once on the page: fetches the sheets' code after the page has loaded and the browser is idle. */
export function PreloadSheets() {
  usePreloadWhenIdle(loaders);
  return null;
}
