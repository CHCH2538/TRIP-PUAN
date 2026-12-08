"use client";

import dynamic from "next/dynamic";

const loadSheet = () => import("./sheet");

/**
 * The Sheet, with its code (vaul and Radix Dialog) in its own file: a screen that shows a sheet only
 * after a tap loads that code when it first renders one, not with the page (SUC-107). Rendered on the
 * server like the Sheet. Call `preloadSheet()` once the button that opens it is on screen, so the
 * first tap opens it at once.
 */
export const LazySheet = dynamic(() => loadSheet().then((m) => m.Sheet));

export function preloadSheet() {
  void loadSheet();
}
