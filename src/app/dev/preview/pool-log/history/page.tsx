import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { ChangeHistory } from "@/app/(app)/trips/[tripId]/pool-log/history/_components/change-history";
import { isPreviewEnabled } from "../../enabled";
import { CHANGES, EXPENSE_CHANGES } from "../../pool-log-fixtures";

/** Stage 2: Pool expense changes (April) come after the Collection ones, so they lead. */
const ALL_CHANGES = [...EXPENSE_CHANGES, ...CHANGES];

export const metadata: Metadata = { title: "Change history preview", robots: { index: false, follow: false } };

const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

const HERE = "/dev/preview/pool-log/history";

/** Change history on sample data, Pool expenses included; `?record=c2` or `?record=x3` shows one record. Dev only. */
export default async function ChangeHistoryPreview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!enabled) notFound();
  const { record } = await searchParams;
  const changes = typeof record === "string" ? ALL_CHANGES.filter((c) => c.subject.recordId === record) : ALL_CHANGES;
  const subject = changes[0]?.subject;
  return (
    <main className="pb-24">
      <TopBar title="ประวัติการแก้ไข" backHref="/dev/preview/pool-log" />
      <ChangeHistory changes={changes} recordFilter={typeof record === "string" && subject ? { subject, clearHref: HERE } : undefined} />
    </main>
  );
}
