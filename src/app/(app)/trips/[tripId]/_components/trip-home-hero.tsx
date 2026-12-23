import Link from "next/link";
import { Archive, CalendarDays, ChevronDown, Clock, Lock, Plus, Settings } from "lucide-react";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { IconButton } from "@/components/tp/icon-button";
import { LinkPendingTurn } from "@/components/tp/link-pending-turn";
import { Pill } from "@/components/tp/pill";
import { Sticker } from "@/components/tp/sticker";
import { tripStyle } from "@/components/tp/trip-style";
import { formatDate, formatDateRange } from "@/domain/dates";
import { buttonOnTrip, resolveTripColors, switcherLens } from "@/domain/trip-theme";
import { format, getStrings } from "@/strings";
import { ADD_EXPENSE_OPENER_ID } from "./add-expense";
import type { HomeTrip, PhaseInfo } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";
import type { Locale } from "@/strings/locale";

export type TripHomeHeroProps = {
  trip: HomeTrip;
  phaseInfo: PhaseInfo;
  /** Shows the gear while the Trip is not Closed, or while it is archived (to bring it back or delete it). */
  isCreator: boolean;
  /** An Archived Trip: a "เก็บแล้ว" chip in place of the phase chip. */
  archived?: boolean;
  isMoneyHolder: boolean;
  /** My Trips. */
  tripsHref: string;
  settingsHref: string;
  /** "เพิ่มรายจ่าย" under the header: a link to `?add=1`, which opens the sheet. Only when it has an option to offer. */
  addExpenseHref?: string;
  /** Its words, when not "เพิ่มรายจ่าย" of a pool Trip (SUC-113). */
  addExpenseLabel?: string;
};

type Strings = ReturnType<typeof getStrings>["tripHome"];

/** A solid pill in the Trip's own text colour, so it never sinks into a dark Trip colour (ink on navy). */
const onTripSolid = "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]";

/** The sun pill on a sun or near-sun Trip colour takes an outline, or only its words would show. */
const SUN = [0xff, 0xd8, 0x4d];
const isNearSun = (hex: string) => SUN.every((channel, i) => Math.abs(channel - parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)) <= 48);

function PhaseChip({ info, t, locale, sunClass }: { info: PhaseInfo; t: Strings; locale: Locale; sunClass?: string }) {
  switch (info.phase) {
    case "pre-trip":
      return (
        <Pill variant="sun" icon={CalendarDays} className={sunClass}>
          {info.daysToStart === 1 ? t.chip.preTripTomorrow : format(t.chip.preTrip, { days: info.daysToStart })}
        </Pill>
      );
    case "trip":
      return (
        <Pill variant="sun" icon={CalendarDays} className={sunClass}>
          {format(t.chip.trip, { day: info.day, days: info.days })}
        </Pill>
      );
    case "settling":
      return (
        <Pill variant="sun" icon={Clock} className={sunClass}>
          {t.chip.settling}
        </Pill>
      );
    case "closed":
      return (
        <Pill variant="paid" icon={Lock} className={onTripSolid}>
          {/* With the Pool figures off the hero (SUC-102), the chip carries the date the Trip closed. */}
          {format(t.hero.closed, { date: formatDate(info.closedOn, locale) })}
        </Pill>
      );
  }
}

/**
 * S06 hero: the Trip's colour once, at the top. A glass switcher, the gear, the big code with the
 * sticker, dates and the phase chip. The Pool wallet's figures are on the กองกลาง tab (SUC-102).
 * The Trip's name is the screen's h1.
 */
export function TripHomeHero({
  trip,
  phaseInfo,
  isCreator,
  archived = false,
  isMoneyHolder,
  tripsHref,
  settingsHref,
  addExpenseHref,
  addExpenseLabel,
}: TripHomeHeroProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.tripHome;
  // The switcher's lens: white over light Trip colours, navy smoke over dark ones, in light and dark mode
  // alike, so it only ever adds contrast to the name on it (trip-theme.test.ts checks every colour).
  const colors = resolveTripColors(trip.look.theme);
  const lens = switcherLens(colors);
  const addButton = buttonOnTrip(colors);

  return (
    <div
      className="tp-on-trip relative isolate -mx-4 overflow-hidden bg-trip pb-5 text-on-trip"
      style={tripStyle(trip.look.theme)}
    >
      {/* SUC-73: the row starts 20px down (pt-5), clear of LINE's back, close and menu buttons above
          it. The disc and the sticker moved down the same 12px, so the row, the disc, the sticker and the
          code band sit as they did. */}
      <span
        aria-hidden="true"
        className="absolute -top-10 -right-11 -z-10 size-[168px] rounded-full bg-trip-accent"
      />
      <Sticker
        id={trip.look.sticker}
        size={60}
        priority
        className="absolute top-16 right-[18px] z-[1] rotate-8"
      />
      <div className="relative z-[2] flex items-center gap-1.5 px-4 pt-5">
        {/* The accent disc reaches 124px in from the right edge at this height. Ending the switcher 120px
            short of the row (plus its 16px padding) keeps the name, the chevron and the focus ring on the
            plain field; a long name ends in an ellipsis and its full text is the link's name. */}
        <h1 className="m-0 min-w-0 max-w-[calc(100%-120px)] flex-1">
          <Link
            href={tripsHref}
            aria-label={format(t.switcher, { name: trip.name })}
            className="tp-glass group -ml-1 inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full pr-3 pl-4 text-section leading-[1.2] text-on-trip no-underline [-webkit-backdrop-filter:blur(6px)] [backdrop-filter:blur(6px)]"
            // Colours from code only (switcherLens), never from data. No saturate: the field under the lens
            // stays the exact colour the contrast test measures.
            style={{ background: `color-mix(in srgb, ${lens.tint} ${lens.alpha * 100}%, transparent)` }}
          >
            {/* 1.4 leading so Thai stacked marks are not clipped by truncate. */}
            <span className="truncate leading-[1.4]">{trip.name}</span>
            {/* Flips up on press and while My Trips loads, where the Trip cards deal in. */}
            <LinkPendingTurn turn="flip">
              <Icon icon={ChevronDown} size={18} />
            </LinkPendingTurn>
          </Link>
        </h1>
        {isCreator && (archived || phaseInfo.phase !== "closed") ? (
          // A plate of the field under the gear: fg on bg is ≥ 4.5:1 in every theme, where fg on the accent
          // disc is not (forest 1.21). The focus ring is drawn inside the plate, also fg on bg. SUC-73: a 2px
          // fg ring round the plate, so it reads as a button and not a bare icon on the disc.
          <IconButton
            href={settingsHref}
            icon={Settings}
            pendingTurn="notch"
            label={strings.trip.settings.title}
            className="ml-auto border-2 border-current bg-trip hover:bg-trip focus-visible:outline-offset-[-5px]"
          />
        ) : null}
      </div>
      <div aria-hidden="true" className="relative mt-1 h-[62px] overflow-hidden border-b-2 border-current">
        <span className="absolute bottom-[-0.15em] left-2.5 font-display text-[76px] leading-[0.86] font-extrabold tracking-[-0.05em] text-trip-code">
          {trip.look.code}
        </span>
      </div>
      <div className="px-4">
        <p className="m-0 mt-2.5 text-[14px] leading-[1.45] font-medium">
          {format(t.meta, {
            destination: trip.destination,
            dates: formatDateRange(trip.startDate, trip.endDate, locale),
            count: trip.memberCount,
          })}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {archived ? (
            <Pill variant="paid" icon={Archive} className={onTripSolid}>
              {strings.tripLifecycle.archived.pill}
            </Pill>
          ) : (
            <PhaseChip info={phaseInfo} t={t} locale={locale} sunClass={isNearSun(colors.bg) ? "border-[var(--fg)]" : undefined} />
          )}
          {isMoneyHolder ? (
            <Pill variant="paid" icon={null} className={onTripSolid}>
              {t.moneyHolder}
            </Pill>
          ) : null}
        </div>
      </div>
      {addExpenseHref ? (
        <div className="px-4 pt-3.5">
          {/* The one thing done most on a Trip: a full-width solid block, not an outline. Its colours come from
              buttonOnTrip, never from data; ink would sink into a navy Trip. */}
          <Link
            id={ADD_EXPENSE_OPENER_ID}
            href={addExpenseHref}
            scroll={false}
            className={buttonVariants({ block: true })}
            style={{ background: addButton.bg, color: addButton.text }}
          >
            <Icon icon={Plus} size={22} strokeWidth={3} />
            <span>{addExpenseLabel ?? t.addExpense.button}</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
