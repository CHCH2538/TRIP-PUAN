"use client";

// SUC-46 archive and delete a Trip, for the design system preview (dev only).
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Archive } from "lucide-react";
import { TripTile, TripTiles } from "@/components/tp/trip-tile";
import { buttonVariants } from "@/components/tp/button-variants";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { ArchivedBanner } from "@/app/(app)/trips/_components/archived-banner";
import { TripDeletedScreen } from "@/app/(app)/trips/_components/trip-deleted-screen";
import { ArchiveTripSheet } from "@/app/(app)/trips/[tripId]/settings/_components/archive-trip-sheet";
import { DeleteTripSheet } from "@/app/(app)/trips/[tripId]/settings/_components/delete-trip-sheet";
import { TripLifecycleSection, lifecycleOpenerIds } from "@/app/(app)/trips/[tripId]/settings/_components/trip-lifecycle-section";
import { getStrings } from "@/strings";

const HERE = "/dev/preview#lifecycle";
const sheetHref = (sheet: string) => `/dev/preview?lifecycle=${sheet}#lifecycle`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const okAction: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const failedAction: FormAction = async () => {
  await wait(600);
  return { ok: false, error: "failed" };
};
const forbiddenAction: FormAction = async () => ({ ok: false, error: "forbidden" });

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

function SheetFromQuery() {
  const sheet = useSearchParams().get("lifecycle");
  if (sheet === "archive") {
    return <ArchiveTripSheet tripId="t1" action={okAction} closeHref={HERE} openerId={lifecycleOpenerIds.archive} />;
  }
  if (sheet === "delete" || sheet === "delete-even" || sheet === "delete-failed") {
    return (
      <DeleteTripSheet
        tripId="t1"
        key={sheet}
        tripName="เชียงใหม่ ปีใหม่"
        memberCount={sheet === "delete-even" ? 2 : 6}
        poolSatang={sheet === "delete-even" ? 0 : 1_250_000}
        hasOpenBalance={sheet !== "delete-even"}
        hasMoney={sheet !== "delete-even"}
        archiveHref={sheetHref("archive")}
        action={sheet === "delete-failed" ? failedAction : okAction}
        closeHref={HERE}
        openerId={lifecycleOpenerIds.delete}
      />
    );
  }
  if (sheet === "delete-forbidden") {
    return (
      <DeleteTripSheet
        tripId="t1"
        tripName="ทริป"
        memberCount={3}
        poolSatang={0}
        hasOpenBalance={false}
        hasMoney={false}
        archiveHref={sheetHref("archive")}
        action={forbiddenAction}
        closeHref={HERE}
      />
    );
  }
  return null;
}

export function TripLifecycleDemos() {
  const t = getStrings().tripLifecycle;
  return (
    <>
      <State label="Trip settings, last section (Trip creator only): open Trip">
        <TripLifecycleSection
          tripId="t1"
          archived={false}
          archiveHref={sheetHref("archive")}
          deleteHref={sheetHref("delete")}
          unarchiveAction={okAction}
        />
      </State>
      <State label="… archived Trip: bring it back in one press">
        <TripLifecycleSection tripId="t1" archived archiveHref={sheetHref("archive")} deleteHref={sheetHref("delete")} unarchiveAction={okAction} />
      </State>
      <State label="other sheets">
        <div className="flex flex-wrap gap-2">
          <Link href={sheetHref("delete-even")} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            delete, no money
          </Link>
          <Link href={sheetHref("delete-failed")} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            delete, fails
          </Link>
          <Link href={sheetHref("delete-forbidden")} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            delete, not the creator (type ทริป)
          </Link>
        </div>
      </State>

      <State label="ArchivedBanner: a Member">
        <ArchivedBanner tripId="t1" isCreator={false} />
      </State>
      <State label="ArchivedBanner: the Trip creator">
        <ArchivedBanner tripId="t1" isCreator unarchiveAction={okAction} />
      </State>

      <State label="My Trips: the archived group, last">
        <h3 className="m-0 mb-2.5 text-label text-ink-muted">{t.archived.group}</h3>
        <TripTiles>
          <TripTile
            href="#lifecycle"
            theme="tangerine"
            code="CNX"
            sticker="airplane"
            name="เชียงใหม่ ปีใหม่"
            meta="28 ธ.ค. – 1 ม.ค. · 6 คน"
            status={{ text: t.archived.pill, variant: "line", icon: Archive }}
            archived
          />
          <TripTile
            href="#lifecycle"
            theme="mint"
            code="KBV"
            sticker="luggage"
            name="กระบี่"
            meta="3–7 เม.ย. · 4 คน"
            status={{ text: t.archived.pill, variant: "line", icon: Archive }}
            archived
          />
        </TripTiles>
      </State>

      <State label="A deleted Trip, from an old link">
        <div className="flex min-h-[560px] flex-col border-2 border-dashed border-line px-4">
          <TripDeletedScreen />
        </div>
      </State>

      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}
