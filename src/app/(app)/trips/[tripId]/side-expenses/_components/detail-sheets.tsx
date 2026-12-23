"use client";

import dynamic from "next/dynamic";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";

/**
 * This page's sheets that open from a step in the URL: their code loads only while one is open, or once the page
 * is idle (SUC-107, as settings-sheets.tsx). Each import() stays written inside its dynamic() so Next can preload
 * it for a server-rendered open sheet.
 */

export const SideExpenseForm = dynamic(() => import("./side-expense-form").then((m) => m.SideExpenseForm));
export const DeleteSideExpenseSheet = dynamic(() => import("./delete-side-expense-sheet").then((m) => m.DeleteSideExpenseSheet));

const loaders = [() => import("./side-expense-form"), () => import("./delete-side-expense-sheet")];

/** Render once on the page: fetches the sheets' code after the page has loaded and the browser is idle. */
export function PreloadSheets() {
  usePreloadWhenIdle(loaders);
  return null;
}
