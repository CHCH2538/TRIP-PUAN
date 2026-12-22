import Link from "next/link";
import type { ComponentProps, CSSProperties } from "react";
import { Lock, Plus, type LucideIcon } from "lucide-react";
import type { StickerId } from "@/domain/stickers";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { liftOnPress } from "./lift";
import { Pill, type PillVariant } from "./pill";
import { Sticker } from "./sticker";
import { tripStyle, type TripThemeProp } from "./trip-style";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

/** Two tiles per row; a wide tile (the Trip in progress) takes the full row. */
export function TripTiles({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("m-0 grid list-none grid-cols-2 gap-3 p-0", className)} {...props} />;
}

const tileBase = cn("relative flex h-full flex-col border-2 border-ink bg-surface-raised text-ink no-underline", liftOnPress);

export type TripTileProps = {
  href: string;
  /** The Trip's stored colour key: "mint" or "mix-200-sod". */
  theme: TripThemeProp;
  code: string;
  sticker: StickerId;
  name: string;
  /** Dates and member count: "3–7 เม.ย. · 6 คน". */
  meta: string;
  /** What the viewer must do, as a pill: "ต้องจ่าย ฿10,000". */
  status?: { text: string; variant: PillVariant; icon?: LucideIcon };
  wide?: boolean;
  /**
   * A Closed Trip: done and square, so it keeps its colours, like a finished record (SUC-28). The
   * section and the "ปิดทริปแล้ว" pill say it is over.
   */
  closed?: boolean;
  /** An Archived Trip: put away, so the cover goes grey. Its pill says "เก็บแล้ว". Grey means archived only. */
  archived?: boolean;
  /** On the list item, for the screen's entrance motion (My Trips deals the tiles in). */
  className?: string;
  style?: CSSProperties;
};

/** One Trip on All trips: a cover in the Trip's colours, then name, meta and one status pill. */
export function TripTile({ href, theme, code, sticker, name, meta, status, wide, closed, archived, className, style }: TripTileProps) {
  const label = [name, meta, status?.text].filter(Boolean).join(" · ");
  return (
    <li className={cn("min-w-0", wide && "col-span-2", className)} style={style}>
      <Link href={href} aria-label={label} className={tileBase} style={tripStyle(theme)}>
        <span
          aria-hidden="true"
          className={cn(
            "relative block overflow-hidden border-b-2 border-ink bg-trip text-on-trip",
            wide ? "h-[136px]" : "h-[92px]",
            archived && "grayscale-100 contrast-90",
          )}
        >
          <span
            className={cn(
              "absolute rounded-full bg-trip-accent",
              wide ? "-top-10 -right-10 size-[150px]" : "-top-[26px] -right-[26px] size-24",
            )}
          />
          <span
            className={cn(
              "absolute bottom-[-0.13em] left-2.5 font-display leading-[0.86] font-extrabold tracking-[-0.045em] text-trip-code",
              wide ? "text-[84px]" : "text-[46px]",
            )}
          >
            {code}
          </span>
          <Sticker
            id={sticker}
            size={wide ? 68 : 46}
            className={cn("absolute", wide ? "top-3.5 right-3.5" : "top-2 right-2")}
          />
          {closed && !archived ? (
            // The Closed seal: a round plate (surface on ink) that reads on every Trip colour.
            <span className="absolute top-2 left-2 grid size-8 place-items-center rounded-full border-2 border-ink bg-surface-raised text-ink">
              <Icon icon={Lock} size={16} strokeWidth={2.5} />
            </span>
          ) : null}
        </span>
        <span className="flex flex-1 flex-col gap-0.5 px-3 pt-2.5 pb-3">
          {/* Two lines at most, so tiles in a row stay even; a long unbroken name wraps inside the tile. The
              link's aria-label carries the full name. */}
          <span className="line-clamp-2 text-body leading-[1.3] font-bold break-words [overflow-wrap:anywhere]">{name}</span>
          <span className="text-small text-ink-muted">{meta}</span>
          {status ? (
            <Pill variant={status.variant} icon={status.icon} wrap className="mt-auto translate-y-1.5 self-start">
              {status.text}
            </Pill>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

/** The dashed "create a Trip" tile with the round sun plus. */
export function AddTripTile({
  href,
  label,
  className,
  style,
}: {
  href: string;
  label?: string;
  /** On the list item, like TripTile's. */
  className?: string;
  style?: CSSProperties;
}) {
  const t = useText("tp", thTp);
  return (
    <li className={className} style={style}>
      <Link
        href={href}
        className={cn(
          tileBase,
          "min-h-[190px] items-center justify-center gap-2.5 border-dashed bg-transparent text-body font-bold",
        )}
      >
        <span className="grid size-14 place-items-center rounded-full bg-sun text-on-sun">
          <Icon icon={Plus} size={26} strokeWidth={2.75} />
        </span>
        <span>{label ?? t.addTrip}</span>
      </Link>
    </li>
  );
}
