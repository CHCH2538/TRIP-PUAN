"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { addDays, addMonths, daysIn, monthOf, monthsBetween, monthWeeks, pickDay, type DateRange } from "@/domain/date-range";
import { formatDate, formatDateRange } from "@/domain/dates";
import { bangkokToday } from "@/domain/trip-phase";
import { format } from "@/strings/format";
import type { Locale } from "@/strings/locale";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { useLocale, useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

/** A picked range in words with its length: "28 ธ.ค. 2569 – 2 ม.ค. 2570 · 6 วัน". `template` has {range} and {days}. */
export function rangeWithDays(template: string, range: DateRange, locale: Locale): string {
  return format(template, { range: formatDateRange(range.start, range.end, locale), days: daysIn(range.start, range.end) });
}

export type DateRangeSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** The range being picked. It is not the form's value until `onUse`. */
  value: DateRange;
  onValueChange: (range: DateRange) => void;
  /** Both days are picked and the person pressed the button. */
  onUse: (range: DateRange) => void;
  /** Bangkok's calendar day, YYYY-MM-DD. Defaults to now. */
  today?: string;
};

/**
 * The sheet a DateRangeField opens (SUC-88): วันไป and วันกลับ read out at the top, months stacked under
 * them with no arrows, and one button that uses the range. Tap the start, then the end; the range is
 * confirmed with the button, so a mistaken second tap never lands silently.
 */
export function DateRangeSheet({ open, onOpenChange, title, value, onValueChange, onUse, today }: DateRangeSheetProps) {
  const t = useText("tp", thTp).dateRange;
  const locale = useLocale();
  const complete = Boolean(value.start && value.end);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <Button block disabled={!complete} onClick={() => onUse(value)}>
          {complete ? rangeWithDays(t.use, value, locale) : t.pickEndFirst}
        </Button>
      }
    >
      {/* Stays in view while the months scroll under it. A read-out, not inputs. */}
      <div className="sticky top-0 z-10 -mx-5 bg-surface-raised px-5 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <ReadOut label={t.start} date={value.start} next={!value.start} />
          <ReadOut label={t.end} date={value.end} next={Boolean(value.start) && !value.end} />
        </div>
        <p aria-live="polite" className="m-0 mt-2 text-small text-ink-muted">
          {complete ? t.hint.range : value.start ? t.hint.start : t.hint.none}
        </p>
      </div>
      <Calendar value={value} today={today ?? bangkokToday()} onPick={(day) => onValueChange(pickDay(value, day))} />
    </Sheet>
  );
}

/** วันไป or วันกลับ. The box the next tap fills has the ink border. */
function ReadOut({ label, date, next }: { label: string; date: string; next: boolean }) {
  const t = useText("tp", thTp).dateRange;
  const locale = useLocale();
  return (
    <div className={cn("border-2 px-3 py-2", next ? "border-ink" : "border-line")}>
      <span className="block text-small text-ink-muted">{label}</span>
      <span className={cn("block text-[17px] leading-[1.35] font-bold", !date && "text-ink-muted")}>{date ? formatDate(date, locale) : t.tapToPick}</span>
    </div>
  );
}

/** How far the months go from this one. Past months stay, because a past Trip can be recorded. */
const MONTHS_BACK = 12;
const MONTHS_AHEAD = 24;

const KEY_MOVES: Readonly<Record<string, (day: string) => string>> = {
  ArrowLeft: (day) => addDays(day, -1),
  ArrowRight: (day) => addDays(day, 1),
  ArrowUp: (day) => addDays(day, -7),
  ArrowDown: (day) => addDays(day, 7),
  PageUp: (day) => addMonths(day, -1),
  PageDown: (day) => addMonths(day, 1),
};

/**
 * The stacked month grids. One day is the tab stop (roving tabindex): the start, else today. Arrows
 * move it by day and by week, Page Up and Page Down by month; Enter or Space picks, as on any button.
 */
function Calendar({ value, today, onPick }: { value: DateRange; today: string; onPick: (day: string) => void }) {
  const t = useText("tp", thTp).dateRange;
  const locale = useLocale();
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  // Fixed while the sheet is open: the months don't jump as days are tapped.
  const [opened] = useState(() => {
    const from = [monthOf(addMonths(today, -MONTHS_BACK)), monthOf(value.start || today)].toSorted()[0]!;
    const to = [monthOf(addMonths(today, MONTHS_AHEAD)), monthOf(value.end || value.start || today)].toSorted()[1]!;
    return { months: monthsBetween(from, to), month: monthOf(value.start || today) };
  });
  const [focusDay, setFocusDay] = useState(value.start || today);
  const shownYear = (year: number) => (locale === "en" ? year : year + 543);

  // On open: the month of the start (or this month) sits right under the read-out. Set straight on the
  // sheet's scrolling body (this component's parent), so nothing animates and the page behind never moves.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const section = root?.querySelector<HTMLElement>(`[data-month="${opened.month}"]`);
    if (root?.parentElement && section) root.parentElement.scrollTop = section.offsetTop - root.offsetTop;
  }, [opened.month]);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = KEY_MOVES[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step(focusDay);
    if (!opened.months.includes(monthOf(next))) return;
    flushSync(() => setFocusDay(next));
    rootRef.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  };

  const dayName = (day: string) => {
    const [year, month, date] = day.split("-").map(Number) as [number, number, number];
    const name = format(t.day, { day: date, month: t.months[month - 1]!, year: shownYear(year) });
    if (day === value.start && day === value.end) return format(t.dayStartAndEnd, { date: name });
    if (day === value.start) return format(t.dayStart, { date: name });
    if (day === value.end) return format(t.dayEnd, { date: name });
    return value.end && day > value.start && day < value.end ? format(t.dayInRange, { date: name }) : name;
  };

  return (
    <div ref={rootRef} onKeyDown={move}>
      {opened.months.map((month) => {
        const [year, monthNumber] = month.split("-").map(Number) as [number, number];
        const name = t.months[monthNumber - 1]!;
        const headingId = `${baseId}-${month}`;
        return (
          <section key={month} data-month={month} className="pt-4">
            <h3 id={headingId} className="m-0 text-section">
              {month.slice(0, 4) === today.slice(0, 4) ? name : format(t.monthYear, { month: name, year: shownYear(year) })}
            </h3>
            <div role="grid" aria-labelledby={headingId} className="mt-1">
              <div role="row" className="grid grid-cols-7">
                {t.weekdays.map((weekday, index) => (
                  <span key={index} role="columnheader" aria-label={t.weekdayNames[index]} className="grid h-10 place-items-center text-small text-ink-muted">
                    {weekday}
                  </span>
                ))}
              </div>
              {monthWeeks(month).map((week, weekIndex) => (
                <div key={weekIndex} role="row" className="grid grid-cols-7">
                  {week.map((day, index) =>
                    day ? (
                      <Day
                        key={day}
                        day={day}
                        value={value}
                        isToday={day === today}
                        tabStop={day === focusDay}
                        name={dayName(day)}
                        onPick={() => {
                          setFocusDay(day);
                          onPick(day);
                        }}
                      />
                    ) : (
                      <span key={index} role="gridcell" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * One day: a 44px round target in a 48px row. Start and end are filled ink circles; the days between
 * sit on a straight sun band that runs to the cell edges and joins the two circles. Today has an ink ring.
 */
function Day({ day, value, isToday, tabStop, name, onPick }: { day: string; value: DateRange; isToday: boolean; tabStop: boolean; name: string; onPick: () => void }) {
  const isEdge = day === value.start || day === value.end;
  const between = Boolean(value.end) && day > value.start && day < value.end;
  // A one-day range has no band.
  const band = !value.end || value.start === value.end ? null : between ? "inset-x-0" : day === value.start ? "right-0 left-1/2" : day === value.end ? "right-1/2 left-0" : null;
  return (
    <div role="gridcell" aria-selected={isEdge} className="relative grid h-12 place-items-center">
      {band ? <span aria-hidden="true" className={cn("absolute inset-y-1.5 bg-sun", band)} /> : null}
      <button
        type="button"
        data-day={day}
        tabIndex={tabStop ? 0 : -1}
        aria-label={name}
        aria-current={isToday ? "date" : undefined}
        onClick={onPick}
        className={cn(
          "relative grid size-11 scroll-mt-32 scroll-mb-4 cursor-pointer place-items-center rounded-full border-2 border-transparent bg-transparent p-0 font-[inherit] text-[16px] leading-none tabular-nums",
          isEdge ? "bg-ink font-bold text-surface" : between ? "text-on-sun" : "text-ink",
          isToday && !isEdge && "border-ink font-bold",
        )}
      >
        {Number(day.slice(8))}
      </button>
    </div>
  );
}
