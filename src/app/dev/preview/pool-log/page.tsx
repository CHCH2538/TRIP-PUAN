import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { tripStyle } from "@/components/tp/trip-style";
import { PoolLogScreen } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-screen";
import { poolLogMoreHref, readPoolLogFilters } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-href";
import { isPreviewEnabled } from "../enabled";
import { STAGE2_ENTRIES, STAGE2_OPTIONS, STAGE2_TOTALS, filterPoolLog } from "../pool-log-fixtures";

export const metadata: Metadata = { title: "Pool log preview", robots: { index: false, follow: false } };

const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

const BASE = "/dev/preview/pool-log";

/** S12 with working filters and paging on Stage 2 sample data (payments and Pool expenses), wired the way the real page will be. Dev only. */
export default async function PoolLogPreview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!enabled) notFound();
  const filters = readPoolLogFilters(await searchParams);
  const { entries, match, total } = filterPoolLog(filters, STAGE2_ENTRIES);
  return (
    <main className="pb-24" style={tripStyle("tomato")}>
      <TopBar title="กองกลาง" backHref="/dev/preview#poollog" />
      <PoolLogScreen
        totals={STAGE2_TOTALS}
        entries={entries}
        filters={filters}
        filterOptions={STAGE2_OPTIONS}
        match={match}
        basePath={BASE}
        historyHref={`${BASE}/history`}
        moreHref={total > entries.length ? poolLogMoreHref(BASE, filters) : undefined}
      />
    </main>
  );
}
