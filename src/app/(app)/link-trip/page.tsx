import { redirect } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { formatDateRange } from "@/domain/dates";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getGroupLinkFor } from "@/server/data/group-links";
import { listTripsFor } from "@/server/data/trips";
import { format } from "@/strings";
import { themeKey } from "../trips/_components/look-draft";
import { LinkTripPicker, type LinkableTrip } from "./_components/link-trip-picker";
import { getLocale, getRequestStrings } from "@/server/locale";

// "ผูกทริป" from the bot's join message (SUC-47): pick which Trip to link to the group. Built only from
// reads that already filter by the signed-in person: listTripsFor (my Trips) and getGroupLinkFor (null
// unless I created the Trip and it is open). An archived Trip is left out here too (SUC-46). No group ID reaches this page; linking is the code.
export default async function LinkTripPage() {
  const locale = await getLocale();
  await requireActor("/link-trip");
  const ctx = await getDataContext();
  const strings = getRequestStrings();
  const mine = (await listTripsFor(ctx)).filter((trip) => trip.isCreator && !trip.closed && !trip.archived);
  const links = await Promise.all(mine.map((trip) => getGroupLinkFor(ctx, trip.id)));
  const trips: LinkableTrip[] = mine.flatMap((trip, i) => {
    const link = links[i];
    if (!link) return [];
    return [
      {
        id: trip.id,
        name: trip.name,
        meta: `${formatDateRange(trip.startDate, trip.endDate, locale)} · ${format(strings.home.members, { count: trip.memberCount })}`,
        theme: themeKey(trip.look.theme),
        code: trip.look.code,
        linked: link.isLinked,
      },
    ];
  });
  // One Trip: nothing to choose, straight to its code.
  if (trips.length === 1) redirect(`/trips/${encodeURIComponent(trips[0]!.id)}/line-group`);

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={strings.lineGroup.picker.title} backHref="/" />
      <LinkTripPicker trips={trips} newTripHref="/trips/new" />
    </main>
  );
}
