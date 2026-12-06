import Link from "next/link";
import { Archive, CalendarDays, ChevronDown, Clock, Lock, Plus, Settings } from "lucide-react";
import { buttonVariants, Icon, IconButton, LinkPendingTurn, Pill, PoolHero, Sticker, tripStyle } from "@/components/tp";
import { formatBaht } from "@/domain/money";
import { formatDate, formatDateRange } from "@/domain/dates";
import { resolveTripColors, switcherLens } from "@/domain/trip-theme";
import { format, getStrings } from "@/strings";
import type { HomeBalance, HomePool, HomeTrip, PhaseInfo } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";
import type { Locale } from "@/strings/locale";

export type TripHomeHeroProps = {
  trip: HomeTrip;
  phaseInfo: PhaseInfo;
  pool: HomePool;
  balance: HomeBalance | null;
  /** Shows the gear while the Trip is not Closed, or while it is archived (to bring it back or delete it). */
  isCreator: boolean;
  /** An Archived Trip: a "เก็บแล้ว" chip in place of the phase chip. */
  archived?: boolean;
  isMoneyHolder: boolean;
  /** My Trips. */
  tripsHref: string;
  settingsHref: string;
  /** SUC-28, Closed: transfers still open when it closed. Above 0, the hero says so instead of "ทุกคนเหลือ ฿0". */
  closedUnsettled?: number;
  /** S11 "เพิ่มรายจ่าย" in the Pool wallet block. Only for the Trip creator or Money holder of an open Trip. */
  addExpenseHref?: string;
  /** SUC-86: the line under an empty Pool wallet while the Trip has no Trip account, in place of "ยังไม่มีเงินเข้า". */
  emptyPoolSub?: string;
};

type Strings = ReturnType<typeof getStrings>["tripHome"];

/** A solid pill in the Trip's own text colour, so it never sinks into a dark Trip colour (ink on navy). */
const onTripSolid = "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]";

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

function PhaseChip({ info, t }: { info: PhaseInfo; t: Strings }) {
  switch (info.phase) {
    case "pre-trip":
      return (
        <Pill variant="sun" icon={CalendarDays}>
          {info.daysToStart === 1 ? t.chip.preTripTomorrow : format(t.chip.preTrip, { days: info.daysToStart })}
        </Pill>
      );
    case "trip":
      return (
        <Pill variant="sun" icon={CalendarDays}>
          {format(t.chip.trip, { day: info.day, days: info.days })}
        </Pill>
      );
    case "settling":
      return (
        <Pill variant="sun" icon={Clock}>
          {t.chip.settling}
        </Pill>
      );
    case "closed":
      return (
        <Pill variant="paid" icon={Lock} className={onTripSolid}>
          {t.chip.closed}
        </Pill>
      );
  }
}

type Figures = {
  label: string;
  satang: number;
  sub?: string;
  plus?: boolean;
  value?: string;
  progress?: { value: number; label: string };
};

/** Adds "ขาด ฿x" to the line under the Pool wallet while there is a Shortfall (pre-trip and Trip phase alike). */
function withShortfall(sub: string, pool: HomePool, t: Strings): string {
  if (pool.shortfallSatang <= 0) return sub;
  return `${sub} · ${format(t.hero.shortfall, { amount: formatBaht(pool.shortfallSatang) })}`;
}

/** The Pool part of the hero: label, big number, progress and the line under it, by phase. */
function poolFigures(info: PhaseInfo, pool: HomePool, balance: HomeBalance | null, t: Strings, heroUnsettled: string, locale: Locale, closedUnsettled = 0, emptySub = t.hero.noMoney): Figures {
  const b = formatBaht;
  if (info.phase === "closed") {
    return {
      label: format(t.hero.closed, { date: formatDate(info.closedOn, locale) }),
      satang: 0,
      value:
        closedUnsettled > 0
          ? format(heroUnsettled, { left: closedUnsettled })
          : format(t.hero.closedValue, { amount: b(0) }),
    };
  }
  if (info.phase === "settling" && balance) {
    const word = balance.satang > 0 ? t.hero.owed : balance.satang < 0 ? t.hero.owes : t.hero.even;
    return { label: t.hero.myBalance, satang: balance.satang, plus: true, sub: word };
  }
  if (info.phase === "pre-trip") {
    if (pool.targetSatang <= 0) return { label: t.hero.pool, satang: pool.walletSatang, sub: withShortfall(emptySub, pool, t) };
    const sub = withShortfall(format(t.hero.collected, { collected: b(pool.collectedSatang), target: b(pool.targetSatang) }), pool, t);
    return {
      label: t.hero.pool,
      satang: pool.walletSatang,
      sub,
      progress: { value: pct(pool.collectedSatang, pool.targetSatang), label: t.hero.progress.collected },
    };
  }
  // Trip phase, and Settling before a Balance exists: what is left, and how much was spent of what came in.
  if (pool.collectedSatang <= 0 && pool.spentSatang <= 0) {
    return { label: t.hero.poolLeft, satang: pool.walletSatang, sub: emptySub };
  }
  const sub = withShortfall(format(t.hero.spent, { spent: b(pool.spentSatang), collected: b(pool.collectedSatang) }), pool, t);
  return {
    label: t.hero.poolLeft,
    satang: pool.walletSatang,
    sub,
    progress: {
      value: pool.shortfallSatang > 0 ? 100 : pct(pool.spentSatang, pool.collectedSatang),
      label: t.hero.progress.spent,
    },
  };
}

/**
 * S06 hero: the Trip's colour once, at the top. A glass switcher, the gear, the big code with the
 * sticker, dates and the phase chip, then the Pool wallet (or, when Settling, my Balance).
 * The Trip's name is the screen's h1.
 */
export function TripHomeHero({
  trip,
  phaseInfo,
  pool,
  balance,
  isCreator,
  archived = false,
  isMoneyHolder,
  tripsHref,
  settingsHref,
  addExpenseHref,
  closedUnsettled = 0,
  emptyPoolSub,
}: TripHomeHeroProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.tripHome;
  const figures = poolFigures(phaseInfo, pool, balance, t, strings.closeTrip.closed.heroUnsettled, locale, closedUnsettled, emptyPoolSub);
  // The switcher's lens: white over light Trip colours, navy smoke over dark ones, in light and dark mode
  // alike, so it only ever adds contrast to the name on it (trip-theme.test.ts checks every colour).
  const lens = switcherLens(resolveTripColors(trip.look.theme));

  return (
    <div
      className="tp-on-trip relative isolate -mx-4 overflow-hidden bg-trip text-on-trip"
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
            <PhaseChip info={phaseInfo} t={t} />
          )}
          {isMoneyHolder ? (
            <Pill variant="paid" icon={null} className={onTripSolid}>
              {t.moneyHolder}
            </Pill>
          ) : null}
        </div>
      </div>
      <PoolHero
        label={figures.label}
        satang={figures.satang}
        plus={figures.plus}
        value={figures.value}
        progress={figures.progress}
        sub={figures.sub}
        action={
          addExpenseHref ? (
            <Link href={addExpenseHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Icon icon={Plus} />
              <span>{strings.expenses.form.titleNew}</span>
            </Link>
          ) : undefined
        }
        // One accent disc per hero: PoolHero's own disc gives way to the header's; its outlined square stays.
        className="mt-2 bg-transparent px-4 [&>span:first-child]:hidden"
      />
    </div>
  );
}
