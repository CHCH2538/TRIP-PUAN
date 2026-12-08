import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { tripInviteCard } from "@/domain/share-cards";
import { formatDateRange } from "@/domain/dates";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { inviteLinkUrl } from "@/server/data/invite-token";
import { getInviteFor } from "@/server/data/invites";
import { getTripFor } from "@/server/data/trips";
import { format } from "@/strings";
import { TripLookCover } from "../../../_components/trip-look-cover";
import { themeKey } from "../../_components/look-draft";
import { InvitePanel } from "./_components/invite-panel";
import { getLocale, getRawRequestStrings, getRequestStrings } from "@/server/locale";

// S04 Invite: the Trip creator copies or shares the link, turns it off, or makes a new one.
// Anyone else gets "not found": the link is a bearer secret. `?created=1` is the first view after S03.
export default async function InvitePage({ params, searchParams }: PageProps<"/trips/[tripId]/invite">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const justCreated = (await searchParams).created === "1";
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(`${tripPath}/invite`);
  const ctx = await getDataContext();
  const [trip, invite] = await Promise.all([getTripFor(ctx, tripId), getInviteFor(ctx, tripId)]);
  if (!trip || !invite) notFound();

  const t = getRequestStrings().members.invite;
  // The created view needs the link it was made with; a link turned off since falls back to manage.
  const created = justCreated && invite.state === "on";
  let link = null;
  if (invite.state === "on") {
    const url = inviteLinkUrl(invite.token);
    const text = `${format(getRawRequestStrings().members.invite.shareText, { name: trip.name })}\n${url}`;
    const card = tripInviteCard({
      tripName: trip.name,
      themeKey: themeKey(trip.look.theme),
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      joinUrl: url,
    });
    link = { url, shareHref: `https://line.me/R/share?text=${encodeURIComponent(text)}`, messages: [card] };
  }

  return (
    <main className="flex flex-1 flex-col pb-8">
      {/* Just created: a bleed cover and the result say it all (the name is in the result's body), and
          "ไปหน้าทริป" is the way on. Otherwise the manage screen: title, cover, name and dates. */}
      {created ? (
        <TripLookCover look={trip.look} height={176} codeSize={124} bleed className="-mx-4" />
      ) : (
        <>
          <TopBar title={t.title} backHref={`${tripPath}/members`} />
          <TripLookCover look={trip.look} height={112} codeSize={84} className="mt-2" />
          <p className="m-0 mt-3 text-heading">{trip.name}</p>
          <p className="m-0 text-small text-ink-muted">
            {trip.destination} · {formatDateRange(trip.startDate, trip.endDate, locale)}
          </p>
        </>
      )}
      <InvitePanel
        tripId={trip.id}
        state={invite.state}
        link={link}
        created={created ? { tripName: trip.name, tripHref: tripPath } : undefined}
      />
    </main>
  );
}
