import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getTripDetailsFor } from "@/server/data/trip-details";
import { getLocale, getRequestStrings } from "@/server/locale";
import { TripDetailsForm } from "./_components/trip-details-form";

// SUC-79: the Trip creator edits the Trip's name, destination and dates. Anyone else gets "not found",
// the same as Trip settings and a Trip they can't see (getTripDetailsFor answers the creator only).
export default async function TripDetailsPage({ params }: PageProps<"/trips/[tripId]/details">) {
  await getLocale();
  const { tripId } = await params;
  await requireActor(`/trips/${encodeURIComponent(tripId)}/details`);
  const details = await getTripDetailsFor(await getDataContext(), tripId);
  if (!details) notFound();

  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={getRequestStrings().trip.details.title} backHref={`/trips/${details.tripId}/settings`} />
      <TripDetailsForm details={details} />
    </main>
  );
}
