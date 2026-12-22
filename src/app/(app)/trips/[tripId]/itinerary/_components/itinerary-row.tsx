import type { ReactNode } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { mapHref, type ItineraryEntry } from "./itinerary-order";
import { useText } from "@/strings/text";
import { itinerary as thItinerary } from "@/strings/th/itinerary";

export type ItineraryRowProps = {
  item: ItineraryEntry;
  /** The Trip creator's controls at the end: edit, or move up and down. */
  trailing?: ReactNode;
  /** Off while reordering, so the only controls are the arrows. */
  showMap?: boolean;
};

/**
 * One Itinerary item: the time in a ruled column (a dash when there is none), the title, the note
 * as written (line breaks kept), and the map link as a round button that leaves the app.
 */
export function ItineraryRow({ item, trailing, showMap = true }: ItineraryRowProps) {
  const t = useText("itinerary", thItinerary);
  const map = showMap ? mapHref(item.mapUrl) : undefined;
  return (
    <li className="flex items-start gap-3 border-b border-line py-3">
      <span className="grid min-h-6 w-16 shrink-0 border-r-2 border-ink pr-2">
        {item.time ? (
          <span className="font-display text-[16px] leading-[1.4] font-bold tabular-nums">{item.time}</span>
        ) : (
          <>
            <span aria-hidden="true" className="text-[16px] leading-[1.4] font-bold text-ink-muted">
              –
            </span>
            <span className="sr-only">{t.noTime}</span>
          </>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[16px] leading-[1.4] font-semibold [overflow-wrap:anywhere]">{item.title}</p>
        {item.note ? (
          <p className="m-0 mt-0.5 text-[14px] leading-[1.5] whitespace-pre-line text-ink-muted [overflow-wrap:anywhere]">{item.note}</p>
        ) : null}
        {map ? (
          <a
            href={map}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={format(t.mapLabel, { title: item.title })}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2 gap-1.5 px-3.5")}
          >
            <Icon icon={MapPin} size={18} />
            {t.map}
            <Icon icon={ExternalLink} size={16} />
          </a>
        ) : null}
      </div>
      {/* -mt-[11px]: the 44px button's icon centres on the title's first line. */}
      {trailing ? <div className="-mt-[11px] -mb-1 -mr-2 flex shrink-0 flex-col">{trailing}</div> : null}
    </li>
  );
}
