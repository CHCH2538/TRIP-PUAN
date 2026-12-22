import { headers } from "next/headers";
import Link from "next/link";
import { Archive, Lock, Plus } from "lucide-react";
import { AddTripTile, TripTile, TripTiles, type TripTileProps } from "@/components/tp/trip-tile";
import { Avatar } from "@/components/tp/avatar";
import { Button } from "@/components/tp/button";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { Sticker } from "@/components/tp/sticker";
import { TopBar } from "@/components/tp/top-bar";
import { formatBaht } from "@/domain/money";
import { formatDateRange } from "@/domain/dates";
import type { TripPhase } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { listTripsFor, type TripCard } from "@/server/data/trips";
import { format } from "@/strings";
import type { Locale } from "@/strings/locale";
import { isInsideLine } from "@/lib/inside-line";
import { themeKey } from "../trips/_components/look-draft";
import { setLocaleAction } from "../../locale-action";
import { signOut } from "../actions";
import { SavedToast } from "../trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { dealt } from "./_components/deal";
import { getLocale, getRequestStrings } from "@/server/locale";

/** My Trips sections: each Trip's phase from the server, or closed; archived Trips last (SUC-46). */
type Section = TripPhase | "closed" | "archived";
const SECTION_ORDER: Section[] = ["trip", "pre-trip", "settling", "closed", "archived"];
const sectionOf = (trip: TripCard): Section => (trip.archived ? "archived" : trip.closed ? "closed" : trip.phase);

// S02 All trips: tiles in each Trip's colours, grouped by phase (during the Trip, before it,
// settling, closed). A Trip in its Trip phase gets a wide tile; Create trip is the dashed tile among
// the Pre-trip ones. The tiles deal in one after another when the screen opens (deal.ts).
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const locale = await getLocale();
  const actor = await requireActor("/");
  const deletedTrip = (await searchParams).deletedTrip === "1";
  const strings = getRequestStrings();
  const trips = await listTripsFor(await getDataContext());
  // Sign-out belongs to the website (S18). Inside LINE it would log the person out of a screen they
  // reach from their group chat.
  const insideLine = isInsideLine((await headers()).get("user-agent"));

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={strings.home.heading} />

      {trips.length === 0 ? (
        <section className="flex flex-col items-center pt-7 text-center">
          <Sticker id="luggage" size={96} priority />
          <h2 className="m-0 mt-4 text-heading">{strings.home.empty}</h2>
          <p className="m-0 mt-1.5 text-body text-ink-muted">{strings.home.emptyLead}</p>
          <Link href="/trips/new" className={buttonVariants({ block: true, className: "mt-6" })}>
            <Icon icon={Plus} />
            {strings.home.createTrip}
          </Link>
        </section>
      ) : (
        dealSections(trips).map(({ section, inSection, first }) => (
          <section key={section} aria-labelledby={`group-${section}`}>
            <h2 id={`group-${section}`} className="m-0 mt-6 mb-2.5 text-label text-ink-muted">
              {section === "archived" ? strings.tripLifecycle.archived.group : strings.home.groups[section]}
            </h2>
            <TripTiles>
              {inSection.map((trip, i) => (
                <TripTile key={trip.id} {...tileProps(trip, locale)} {...dealt(first + i)} />
              ))}
              {section === "pre-trip" ? (
                <AddTripTile href="/trips/new" label={strings.home.createTrip} {...dealt(first + inSection.length)} />
              ) : null}
            </TripTiles>
          </section>
        ))
      )}

      {/* After a delete (SUC-46): the Trip is gone, so the toast shows here. */}
      {deletedTrip ? <SavedToast message={strings.tripLifecycle.toast.deleted} clearHref="/" /> : null}

      {/* SUC-30: the language switch shows inside LINE too; sign-out stays website-only. */}
      <div className="mt-auto flex flex-col items-center gap-2 pt-8">
        {/* S18 (SUC-54): the person's own blobatar and the word open their account. At the foot, not the
            top bar's corner, which sits under LINE's menu button (SUC-73). */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/account" className={buttonVariants({ variant: "secondary", size: "sm", className: "min-h-[52px] pl-2.5" })}>
            <Avatar name={actor.name} size="sm" />
            {strings.account.title}
          </Link>
          <LanguageSwitch current={locale} action={setLocaleAction} />
        </div>
        {insideLine ? null : (
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              {strings.home.signOut}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}

/**
 * The sections that show, in order, each with the deal index of its first tile: the tiles deal in
 * reading order across sections, so the cascade runs top to bottom once. Pre-trip always shows: it
 * holds the Create trip tile.
 */
function dealSections(trips: TripCard[]) {
  let next = 0;
  return SECTION_ORDER.flatMap((section) => {
    const inSection = trips.filter((t) => sectionOf(t) === section);
    if (inSection.length === 0 && section !== "pre-trip") return [];
    const first = next;
    next += inSection.length + (section === "pre-trip" ? 1 : 0);
    return [{ section, inSection, first }];
  });
}

function tileProps(trip: TripCard, locale: Locale): TripTileProps {
  const strings = getRequestStrings();
  const meta = `${formatDateRange(trip.startDate, trip.endDate, locale)} · ${format(strings.home.members, { count: trip.memberCount })}`;
  // The section heading names the phase; the pill is for what the viewer must do (A-5) and for closed,
  // which is a word plus the lock. Owed leaves out what waiting Slips cover; when they cover it all,
  // the viewer only waits for the Money holder.
  const toPay = (trip.viewerRemainingSatang ?? 0) - trip.viewerWaitingSatang;
  const status: TripTileProps["status"] = trip.archived
    ? { text: strings.tripLifecycle.archived.pill, variant: "line", icon: Archive }
    : trip.closed
      ? // SUC-28: solid, so a Closed Trip's pill differs from an Archived one's outline.
        { text: strings.trip.phase.closed, variant: "paid", icon: Lock }
      : trip.viewerRemainingSatang === null
        ? undefined
        : toPay > 0
          ? { text: format(strings.home.owes, { amount: formatBaht(toPay) }), variant: "unpaid" }
          : trip.viewerRemainingSatang > 0
            ? { text: strings.home.waiting, variant: "wait" }
            : { text: strings.home.paid, variant: "paid" };
  return {
    href: `/trips/${trip.id}`,
    theme: themeKey(trip.look.theme),
    code: trip.look.code,
    sticker: trip.look.sticker,
    name: trip.name,
    meta,
    status,
    wide: !trip.closed && !trip.archived && trip.phase === "trip",
    closed: trip.closed,
    archived: trip.archived,
  };
}
