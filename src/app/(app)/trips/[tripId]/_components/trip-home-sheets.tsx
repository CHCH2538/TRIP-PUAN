"use client";

import dynamic from "next/dynamic";

/**
 * The Trip home's sheets that open from a step in the URL (`?add=1`, `?close=1`). The page renders one
 * only while its step is open, so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not
 * with every Trip home (SUC-107). Rendered on the server like any client component.
 */
export const AddExpenseSheet = dynamic(() => import("./add-expense-sheet").then((m) => m.AddExpenseSheet));
export const CloseTripSheet = dynamic(() => import("./close-trip-sheet").then((m) => m.CloseTripSheet));
