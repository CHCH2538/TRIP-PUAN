import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { canRecordAdvanceFor, listMyAdvancesFor } from "@/server/data/advances";
import { getLocale } from "@/server/locale";
import { MyAdvancesScreen } from "./_components/my-advances";
import { advanceHref, myAdvanceRowData, myAdvancesPath } from "./row-data";

// SUC-22 "สำรองจ่ายของฉัน", behind the Trip home's "ดูทั้งหมด": the viewer's own Advances, any status.
// Only their own, whoever they are. Anyone who isn't a Member gets "not found". Recording one opens the
// Advance sheet on the Pool log, for any Member of a Trip that takes changes (not Closed, not archived).
export default async function MyAdvancesPage({ params }: PageProps<"/trips/[tripId]/advances">) {
  await getLocale();
  const { tripId } = await params;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(myAdvancesPath(tripId));
  const ctx = await getDataContext();
  const [mine, canRecord] = await Promise.all([listMyAdvancesFor(ctx, tripId), canRecordAdvanceFor(ctx, tripId)]);
  if (!mine) notFound();

  return (
    <main className="flex flex-1 flex-col pb-8">
      <MyAdvancesScreen
        rows={mine.map(myAdvanceRowData)}
        hrefFor={(advanceId) => advanceHref(tripId, advanceId)}
        backHref={tripPath}
        addHref={canRecord ? `${tripPath}/pool-log?advance=new` : undefined}
      />
    </main>
  );
}
