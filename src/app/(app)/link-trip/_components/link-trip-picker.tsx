import Link from "next/link";
import { Link2, Plus } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { ResultState } from "@/components/tp/result-state";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle, type TripThemeProp } from "@/components/tp/trip-style";
import { useStrings } from "@/strings/use-strings";

export type LinkableTrip = {
  id: string;
  name: string;
  /** Dates and member count, as on My Trips. */
  meta: string;
  theme: TripThemeProp;
  code: string;
  /** Already linked to a group: shown, not hidden. Its link screen can move it to this group. */
  linked: boolean;
};

export type LinkTripPickerProps = {
  /** Only Trips the viewer created that are open. Filtered on the server; never anyone else's. */
  trips: LinkableTrip[];
  newTripHref: string;
};

/** The Trip's code on its own colour: tells Trips apart at a glance, as the tiles do. */
function TripMark({ theme, code }: { theme: TripThemeProp; code: string }) {
  return (
    <span
      aria-hidden="true"
      style={tripStyle(theme)}
      className="grid size-11 shrink-0 place-items-center border-2 border-ink bg-trip font-display text-[13px] font-extrabold tracking-[-0.02em] text-trip-code"
    >
      {code}
    </span>
  );
}

/**
 * "ผูกทริป" from the bot's join message (SUC-47): which of my Trips goes with the group. Each row opens
 * that Trip's "ผูกกลุ่ม LINE" screen, which gives the code to type in the group. With none, the way on
 * is to create one.
 */
export function LinkTripPicker({ trips, newTripHref }: LinkTripPickerProps) {
  const t = useStrings().lineGroup.picker;
  if (trips.length === 0) {
    return (
      <ResultState
        icon={Link2}
        title={t.emptyTitle}
        body={t.emptyBody}
        className="flex-1"
        action={
          <Link href={newTripHref} className={buttonVariants({ block: true })}>
            <Icon icon={Plus} />
            {t.create}
          </Link>
        }
      />
    );
  }
  return (
    <section aria-labelledby="link-trip-lead" className="mt-space-4">
      <h2 id="link-trip-lead" className="m-0 text-section">
        {t.lead}
      </h2>
      <p className="m-0 mt-1 text-small text-ink-muted">{t.help}</p>
      <List className="mt-space-3 border-t border-line">
        {trips.map((trip) => (
          <ListRow
            key={trip.id}
            href={`/trips/${encodeURIComponent(trip.id)}/line-group`}
            lead={<TripMark theme={trip.theme} code={trip.code} />}
            title={trip.name}
            sub={trip.meta}
            end={trip.linked ? <Pill variant="paid">{t.linked}</Pill> : undefined}
            chevron
          />
        ))}
      </List>
    </section>
  );
}
