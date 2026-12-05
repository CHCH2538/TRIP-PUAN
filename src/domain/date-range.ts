/**
 * A range of calendar days as the date range picker works with it (SUC-88): the taps that make one,
 * and the month grids it draws. Dates are "YYYY-MM-DD" with no time zone, months "YYYY-MM". Pure, and
 * no date library: every step goes through UTC midnight, which has no daylight saving.
 */

/** `start` and `end` are "" until they are picked. */
export type DateRange = { start: string; end: string };

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/**
 * The range after a tap on `day`. The first tap sets the start; a tap on or after the start sets the
 * end (the same day twice is a one-day range); a tap before the start moves the start there. Once both
 * are set, any tap starts a new range.
 */
export function pickDay(range: DateRange, day: string): DateRange {
  if (!range.start || range.end || day < range.start) return { start: day, end: "" };
  return { start: range.start, end: day };
}

/** How many days the range covers, both ends counted: a one-day Trip is 1. */
export function daysIn(start: string, end: string): number {
  return Math.round((utc(end).getTime() - utc(start).getTime()) / 86_400_000) + 1;
}

export function addDays(date: string, days: number): string {
  const moved = utc(date);
  moved.setUTCDate(moved.getUTCDate() + days);
  return iso(moved);
}

/** The same day in another month, or that month's last day when it is shorter (31 Jan → 28 Feb). */
export function addMonths(date: string, months: number): string {
  const from = utc(date);
  const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return iso(first);
}

/** "2026-12-28" → "2026-12". */
export const monthOf = (date: string) => date.slice(0, 7);

/** Every month from `first` to `last`, both included. */
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  for (let day = `${first}-01`; monthOf(day) <= last; day = addMonths(day, 1)) months.push(monthOf(day));
  return months;
}

/** A month as weeks of seven days, Sunday first; null where the week belongs to another month. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const cells: (string | null)[] = Array.from({ length: utc(first).getUTCDay() }, () => null);
  for (let day = first; monthOf(day) === month; day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
