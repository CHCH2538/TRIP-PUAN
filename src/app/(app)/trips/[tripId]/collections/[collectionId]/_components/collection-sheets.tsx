"use client";

import dynamic from "next/dynamic";

/**
 * This page's sheets that open from a step in the URL. The page renders one only while its step is open,
 * so their code (and the Sheet's: vaul, Radix Dialog) loads only then, not with every visit (SUC-107).
 */
export const DeleteCollectionSheet = dynamic(() => import("./delete-collection-sheet").then((m) => m.DeleteCollectionSheet));
export const EditCollectionSheet = dynamic(() => import("./edit-collection-sheet").then((m) => m.EditCollectionSheet));
export const LowerCollectionSheet = dynamic(() => import("./lower-collection-sheet").then((m) => m.LowerCollectionSheet));
export const RecordPaymentSheet = dynamic(() => import("./record-payment-sheet").then((m) => m.RecordPaymentSheet));
