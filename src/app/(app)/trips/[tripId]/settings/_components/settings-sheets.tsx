"use client";

import dynamic from "next/dynamic";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 */
export const ArchiveTripSheet = dynamic(() => import("./archive-trip-sheet").then((m) => m.ArchiveTripSheet));
export const DeleteTripSheet = dynamic(() => import("./delete-trip-sheet").then((m) => m.DeleteTripSheet));
