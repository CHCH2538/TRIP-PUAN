"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { closeTrip as thCloseTrip } from "@/strings/th/close-trip";

/** A Settlement transfer nobody has confirmed yet, as the close sheet lists it. Names already as the list shows them. */
export type CloseTripOpenTransfer = {
  transferId: string;
  /** "นุ่น", or "กองกลาง (แพรโอน)". */
  from: string;
  to: string;
  satang: Satang;
  /** sent: the payer tapped โอนแล้ว, the receiver hasn't confirmed. */
  status: "todo" | "sent";
};

/** `changed`: a transfer was confirmed or worked out again after the sheet opened. Nothing was closed. */
export type CloseTripResult = ActionResult | { ok: false; error: "changed" };
export type CloseTripAction = (state: CloseTripResult | null, formData: FormData) => Promise<CloseTripResult>;

export type CloseTripSectionProps = {
  /** The Trip creator. Everyone else sees one line once every transfer is received, and nothing before. */
  canClose: boolean;
  received: number;
  total: number;
  /** For everyone else's line. */
  creatorName: string;
  /** Opens CloseTripSheet (the page's `?close=1`). With canClose. */
  sheetHref?: string;
  /** The link's id, for focus to come back to on close. */
  openerId?: string;
};

/**
 * The end of the Settling phase on the Trip home, under the Settlement. The Trip creator gets "ปิดทริป":
 * the primary once every transfer is received, a quieter secondary before that, because closing early
 * is allowed but not the way to go.
 */
export function CloseTripSection({ canClose, received, total, creatorName, sheetHref, openerId }: CloseTripSectionProps) {
  const t = useText("closeTrip", thCloseTrip).section;
  const ready = received >= total;
  if (!canClose) {
    return ready ? (
      <p className="m-0 mt-space-5 flex items-start gap-2 text-body text-ink-muted">
        <Icon icon={Lock} className="mt-0.5 shrink-0" />
        {format(t.waiting, { name: creatorName })}
      </p>
    ) : null;
  }
  return (
    <Section title={t.title}>
      <p className="m-0 mt-1.5 text-body text-pretty">{ready ? t.ready : format(t.notReady, { left: total - received })}</p>
      {sheetHref ? (
        <Link
          id={openerId}
          href={sheetHref}
          scroll={false}
          className={cn(buttonVariants({ variant: ready ? "primary" : "secondary", block: true }), "mt-4")}
        >
          <Icon icon={Lock} />
          <span>{t.button}</span>
        </Link>
      ) : null}
    </Section>
  );
}
