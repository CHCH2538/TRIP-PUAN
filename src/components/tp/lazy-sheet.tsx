"use client";

import dynamic from "next/dynamic";

const loadSheet = () => import("./sheet");

/**
 * The Sheet, with its code (vaul and Radix Dialog) in its own file: a screen that shows a sheet only
 * after a tap loads that code when it first renders one, not with the page (SUC-107). Rendered on the
 * server like the Sheet. Call `preloadSheet()` once the button that opens it is on screen, so the
 * first tap opens it at once.
 */
// The import() stays written inside dynamic() so Next can preload it for a server-rendered open sheet.
export const LazySheet = dynamic(() => import("./sheet").then((m) => m.Sheet));

export function preloadSheet() {
  void loadSheet();
}
