import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getNewCollectionFor } from "@/server/data/collections";
import { getTopUpFor } from "@/server/data/pool-expenses";
import { createCollectionAction } from "../actions";
import { NewCollectionForm } from "./_components/new-collection-form";
import { getLocale, getRequestStrings } from "@/server/locale";

// S07 New Collection: the Trip creator or Money holder only. Anyone else gets "not found".
// `?topUp=1` (the Shortfall prompt) prefills each Member's share of the Shortfall, while there is one.
export default async function NewCollectionPage({ params, searchParams }: PageProps<"/trips/[tripId]/collections/new">) {
  await getLocale();
  const { tripId } = await params;
  const { topUp: wantsTopUp } = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(`${tripPath}/collections/new`);
  const ctx = await getDataContext();
  const [form, topUp] = await Promise.all([getNewCollectionFor(ctx, tripId), wantsTopUp === "1" ? getTopUpFor(ctx, tripId) : null]);
  if (!form) notFound();
  const today = bangkokToday();

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={getRequestStrings().collections.new.title} backHref={tripPath} />
      <NewCollectionForm
        members={form.members}
        leftMembers={form.leftMembers}
        collectionNumber={form.collectionNumber}
        topUp={topUp ?? undefined}
        today={today}
        defaultUntilDate={form.tripStartDate && form.tripStartDate >= today ? form.tripStartDate : undefined}
        action={createCollectionAction.bind(null, tripId)}
      />
    </main>
  );
}
