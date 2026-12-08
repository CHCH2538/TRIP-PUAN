import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getChangeHistoryFor } from "@/server/data/pool-log";
import { POOL_LOG_LIMIT, readPoolLogFilters } from "../_components/pool-log-href";
import { ChangeHistory } from "./_components/change-history";
import { getLocale, getRequestStrings } from "@/server/locale";

// Change history: every Member of the Trip sees the same read-only list; anyone else gets "not found".
// `?record=<id>` narrows it to one Collection or payment; `?limit=` pages like the Pool log.
export default async function ChangeHistoryPage({ params, searchParams }: PageProps<"/trips/[tripId]/pool-log/history">) {
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const poolLogPath = `/trips/${encodeURIComponent(tripId)}/pool-log`;
  const path = `${poolLogPath}/history`;
  await requireActor(path);
  const record = typeof query.record === "string" && query.record ? query.record : undefined;
  const { limit } = readPoolLogFilters({ limit: query.limit });
  const view = await getChangeHistoryFor(await getDataContext(), tripId, {
    ...(record && { record }),
    ...(limit && { limit }),
  });
  if (!view) notFound();

  const shown = limit ?? POOL_LOG_LIMIT.start;
  const more = new URLSearchParams({
    ...(view.record && { record: view.record.recordId }),
    limit: String(Math.min(shown + POOL_LOG_LIMIT.step, POOL_LOG_LIMIT.max)),
  });

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={getRequestStrings().poolLog.history.title} backHref={poolLogPath} />
      <ChangeHistory
        changes={view.changes}
        recordFilter={view.record ? { subject: view.record, clearHref: path } : undefined}
        moreHref={view.hasMore && shown < POOL_LOG_LIMIT.max ? `${path}?${more}` : undefined}
      />
    </main>
  );
}
