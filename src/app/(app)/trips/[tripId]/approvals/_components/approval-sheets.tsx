"use client";

import dynamic from "next/dynamic";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 */
export const RejectAdvanceSheet = dynamic(() => import("../../advances/_components/reject-advance-sheet").then((m) => m.RejectAdvanceSheet));
export const ConfirmSlipSheet = dynamic(() => import("./confirm-slip-sheet").then((m) => m.ConfirmSlipSheet));
export const RejectSlipSheet = dynamic(() => import("./reject-slip-sheet").then((m) => m.RejectSlipSheet));
