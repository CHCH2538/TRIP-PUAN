import type { Metadata } from "next";
import { getReadContext } from "@/server/data";
import { getLeftViewerFor } from "@/server/data/balance";
import { wasTripDeletedFor } from "@/server/data/trip-lifecycle";
import { getTripFor, tripNameFor } from "@/server/data/trips";
import { ArchivedBanner } from "../_components/archived-banner";
import { HiddenOnPath } from "../_components/hidden-on-path";
import { LeftMemberBanner } from "../_components/left-member-banner";
import { TripDeletedScreen } from "../_components/trip-deleted-screen";
import { unarchiveTripAction } from "./settings/actions";
import { getLocale } from "@/server/locale";

// Every Trip screen's browser tab reads "<Trip name> · ทริปป่วน" (the root layout's template). Only a
// Member gets the name; anyone else keeps the app name, so a shared link never leaks it.
export async function generateMetadata({ params }: LayoutProps<"/trips/[tripId]">): Promise<Metadata> {
  const { tripId } = await params;
  const name = await tripNameFor(await getReadContext(), tripId);
  return name ? { title: name } : {};
}

// SUC-46, for every Trip screen: an Archived Trip shows its read-only banner on top (with "เอาทริป
// กลับมา" for the Trip creator); a deleted Trip's old link shows "this Trip was deleted" instead of
// "not found", to a signed-in person only (SUC-57). Neither says anything to someone who isn't a Member
// of a live Trip.
//
// SUC-26: a Left member sees, on every Trip screen, that the Trip is view-only for them, with their own
// Balance one tap away. Not on their own Balance screen, which shows the banner itself, and not on an
// Archived Trip: one banner per screen, and the Trip home's Balance row still shows their Balance.
export default async function TripLayout({ children, params }: LayoutProps<"/trips/[tripId]">) {
  await getLocale();
  const { tripId } = await params;
  const ctx = await getReadContext();
  const [trip, left] = await Promise.all([getTripFor(ctx, tripId), getLeftViewerFor(ctx, tripId)]);
  if (!trip) return (await wasTripDeletedFor(ctx, tripId)) ? <TripDeletedScreen /> : children;
  if (!trip.archived && !left) return children;
  const balancePath = left ? `/trips/${encodeURIComponent(trip.id)}/balance/${encodeURIComponent(left.memberId)}` : "";
  return (
    <>
      {trip.archived ? (
        <ArchivedBanner
          // Edge to edge, like the Trip home hero: the root layout pads 16px.
          className="-mx-4"
          tripId={trip.id}
          isCreator={trip.isCreator}
          {...(trip.isCreator && { unarchiveAction: unarchiveTripAction.bind(null, trip.id) })}
        />
      ) : null}
      {left && !trip.archived ? (
        <HiddenOnPath path={balancePath}>
          <LeftMemberBanner className="-mx-4" balanceSatang={left.balanceSatang} hasShares={left.hasShares} balanceHref={balancePath} />
        </HiddenOnPath>
      ) : null}
      {children}
    </>
  );
}
