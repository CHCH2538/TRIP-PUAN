"use client";

// SUC-28 close a Trip, for the design system preview (dev only). Example people and amounts only.
import { useState, type ReactNode } from "react";
import { Archive, Lock } from "lucide-react";
import { Button } from "@/components/tp/button";
import { TripTile, TripTiles } from "@/components/tp/trip-tile";
import type { Satang } from "@/domain/money";
import { CloseTripSection, type CloseTripAction, type CloseTripOpenTransfer } from "@/app/(app)/trips/[tripId]/_components/close-trip";
import { CloseTripSheet, type CloseTripSheetProps } from "@/app/(app)/trips/[tripId]/_components/close-trip-sheet";
import { getStrings } from "@/strings";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const okAction: CloseTripAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const changedAction: CloseTripAction = async () => {
  await wait(800);
  return { ok: false, error: "changed" };
};
const forbiddenAction: CloseTripAction = async () => ({ ok: false, error: "forbidden" });

const OPEN: CloseTripOpenTransfer[] = [
  { transferId: "x1", from: "นุ่น", to: "ต้น", satang: 77_000 as Satang, status: "todo" },
  { transferId: "x2", from: "กาย", to: "ต้น", satang: 31_000 as Satang, status: "sent" },
];

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div className="border-2 border-dashed border-line px-4 pb-4">{children}</div>
    </div>
  );
}

type SheetDemo = { key: string; label: string; props: Omit<CloseTripSheetProps, "closeHref" | "tripId"> };
const SHEETS: SheetDemo[] = [
  { key: "ready", label: "every transfer received", props: { open: [], total: 4, action: okAction } },
  { key: "unsettled", label: "2 of 4 open: tick, then close", props: { open: OPEN, total: 4, action: okAction } },
  { key: "changed", label: "someone confirmed meanwhile (tick, then press)", props: { open: OPEN.slice(0, 1), total: 4, action: changedAction } },
  { key: "forbidden", label: "not the Trip creator", props: { open: [], total: 4, action: forbiddenAction } },
];

export function CloseTripDemos() {
  const [open, setOpen] = useState<{ key: string; n: number } | null>(null);
  const sheet = SHEETS.find((s) => s.key === open?.key);
  const t = getStrings();

  return (
    <>
      <h3 className="m-0 mt-6 text-[15px] font-bold" lang="en">
        Trip home, Settling: under the Settlement
      </h3>
      <State label="Trip creator · every transfer received: the primary">
        <CloseTripSection canClose received={4} total={4} creatorName="ต้น" sheetHref="#close-sheets" />
      </State>
      <State label="Trip creator · 2 still open: a quieter secondary">
        <CloseTripSection canClose received={2} total={4} creatorName="ต้น" sheetHref="#close-sheets" />
      </State>
      <State label="everyone else · every transfer received (nothing before that)">
        <CloseTripSection canClose={false} received={4} total={4} creatorName="ต้น" />
      </State>

      <h3 id="close-sheets" className="m-0 mt-8 scroll-mt-4 text-[15px] font-bold" lang="en">
        Close sheet: open one
      </h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {SHEETS.map((s) => (
          <Button key={s.key} size="sm" variant="secondary" onClick={() => setOpen({ key: s.key, n: (open?.n ?? 0) + 1 })}>
            <span lang="en">{s.label}</span>
          </Button>
        ))}
      </div>
      {sheet && open ? <CloseTripSheet key={`${sheet.key}-${open.n}`} {...sheet.props} tripId="t1" closeHref="#close-sheets" /> : null}

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">
        My Trips: Closed keeps its colours, Archived goes grey
      </h3>
      <div className="mt-3">
        <TripTiles>
          <TripTile
            href="#close"
            theme="mint"
            code="KBV"
            sticker="luggage"
            name="กระบี่"
            meta="3–7 เม.ย. · 4 คน"
            status={{ text: t.trip.phase.closed, variant: "line", icon: Lock }}
            closed
          />
          <TripTile
            href="#close"
            theme="tangerine"
            code="CNX"
            sticker="airplane"
            name="เชียงใหม่ ปีใหม่"
            meta="28 ธ.ค. – 1 ม.ค. · 6 คน"
            status={{ text: t.tripLifecycle.archived.pill, variant: "line", icon: Archive }}
            archived
          />
        </TripTiles>
      </div>
    </>
  );
}
