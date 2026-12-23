import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getItineraryFor } from "@/server/data/itinerary";
import { getTripTabBadgesFor } from "@/server/data/trip-tab-badges";
import { deleteItineraryItemAction, moveItineraryItemAction, saveItineraryItemAction } from "./actions";
import { DeleteItinerarySheet } from "./_components/delete-itinerary-sheet";
import { TripTabs } from "../_components/trip-tabs";
import { ItineraryItemSheet } from "./_components/itinerary-item-sheet";
import { ItineraryList } from "./_components/itinerary-list";
import { itineraryHref, itineraryOpenerId, readItineraryTarget } from "./_components/itinerary-order";
import { getLocale, getRequestStrings } from "@/server/locale";

// SUC-19 Itinerary: every Member of the Trip reads it; anyone else gets "not found". Only the Trip
// creator of a Trip that accepts changes (canEdit) gets the sheets, which open from the URL:
// `?item=new` (`&date=` from a day's own add link), `?item=<id>` to edit, `&delete=1` to delete.
export default async function ItineraryPage({ params, searchParams }: PageProps<"/trips/[tripId]/itinerary">) {
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const basePath = `${tripPath}/itinerary`;
  await requireActor(basePath);
  const ctx = await getDataContext();
  // SUC-104: สมาชิก on the bar: a Money holder request waiting for the viewer.
  const [view, badges] = await Promise.all([getItineraryFor(ctx, tripId), getTripTabBadgesFor(ctx, tripId)]);
  if (!view) notFound();

  const { startDate, endDate, today, items, canEdit } = view;
  const param = (name: string) => {
    const value = query[name];
    return typeof value === "string" ? value : null;
  };
  const target = canEdit ? readItineraryTarget({ get: param }) : null;
  const item = target && target.sheet !== "new" ? items.find((i) => i.itemId === target.itemId) : undefined;
  const duringTrip = today >= startDate && today <= endDate;

  return (
    <main className="flex flex-1 flex-col pb-28">
      <TopBar title={getRequestStrings().itinerary.title} backHref={tripPath} />
      <ItineraryList
        tripId={tripId}
        startDate={startDate}
        endDate={endDate}
        today={today}
        items={items}
        canEdit={canEdit}
        basePath={basePath}
        moveAction={canEdit ? moveItineraryItemAction : undefined}
      />
      {target?.sheet === "new" ? (
        <ItineraryItemSheet
          tripId={tripId}
          startDate={startDate}
          endDate={endDate}
          defaultDate={target.date ?? (duringTrip ? today : startDate)}
          action={saveItineraryItemAction}
          closeHref={basePath}
          openerId={itineraryOpenerId(target)}
        />
      ) : target?.sheet === "edit" && item ? (
        <ItineraryItemSheet
          tripId={tripId}
          startDate={startDate}
          endDate={endDate}
          initial={item}
          action={saveItineraryItemAction}
          closeHref={basePath}
          deleteHref={itineraryHref(basePath, { sheet: "delete", itemId: item.itemId })}
          openerId={itineraryOpenerId(target)}
        />
      ) : target?.sheet === "delete" && item ? (
        <DeleteItinerarySheet
          tripId={tripId}
          item={item}
          action={deleteItineraryItemAction}
          closeHref={itineraryHref(basePath, { sheet: "edit", itemId: item.itemId })}
          listHref={basePath}
        />
      ) : null}
      <TripTabs tripId={tripId} phase={view.phase} current="plan" badges={{ members: badges.members }} isNoPool={badges.isNoPool} />
    </main>
  );
}
