"use client";

// S09 Pay sheet (SUC-11) in the preview: each button opens one state. Dev only.
import { useState } from "react";
import { Button } from "@/components/tp/button";
import { PaySheet, type PaySheetProps } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/pay/_components/pay-sheet";
import { maskPromptPayId } from "@/domain/promptpay-id";
import { sampleQrSvg } from "./fixtures";

const PHONE_MASK = maskPromptPayId({ kind: "phone", value: "0812344821" });
const NATIONAL_ID_MASK = maskPromptPayId({ kind: "national-id", value: "1101700230708" });

const STATES: Array<{ id: string; label: string; props: PaySheetProps }> = [
  {
    id: "qr",
    label: "qr",
    props: {
      qrSvg: sampleQrSvg(7),
      satang: 1000000,
      collectionNumber: 1,
      dueDate: "2027-01-15",
      isEarly: false,
      holder: { displayName: "แพร", maskedPromptPayId: PHONE_MASK },
      slipHref: "#paysheet",
      closeHref: "/dev/preview#paysheet",
    },
  },
  {
    id: "early",
    label: "early",
    props: {
      qrSvg: sampleQrSvg(4),
      satang: 500000,
      collectionNumber: 2,
      dueDate: "2027-03-01",
      isEarly: true,
      holder: { displayName: "แพร", maskedPromptPayId: PHONE_MASK },
      slipHref: "#paysheet",
      closeHref: "/dev/preview#paysheet",
    },
  },
  {
    id: "national-id",
    label: "national ID + name",
    props: {
      qrSvg: sampleQrSvg(5),
      satang: 1250050,
      collectionNumber: 3,
      collectionName: "ค่ามัดจำที่พักเกียวโต",
      dueDate: "2027-03-20",
      isEarly: false,
      holder: { displayName: "ต้นกล้า", maskedPromptPayId: NATIONAL_ID_MASK },
      slipHref: "#paysheet",
      closeHref: "/dev/preview#paysheet",
    },
  },
];

export function PaySheetDemo() {
  const [shown, setShown] = useState<{ id: string; key: number } | null>(null);
  const state = STATES.find((s) => s.id === shown?.id);
  return (
    <div className="flex flex-wrap gap-2" lang="en">
      {STATES.map((s) => (
        <Button key={s.id} size="sm" variant="secondary" onClick={() => setShown({ id: s.id, key: Date.now() })}>
          {s.label}
        </Button>
      ))}
      {state && shown ? <PaySheet key={shown.key} {...state.props} /> : null}
    </div>
  );
}
