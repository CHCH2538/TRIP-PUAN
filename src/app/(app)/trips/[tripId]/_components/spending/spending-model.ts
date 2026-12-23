// Presentation helpers for SUC-25's charts: which rows show, whole percents, the day series. The amounts
// themselves come from the server (approved Pool expenses only); nothing here decides what was spent.
import { splitSatang, type Satang } from "@/domain/money";
import type { SpendingCategory, SpendingDay } from "./types";

/** The Trip home shows up to 6 categories; with 7 or more, the top 5 and one "อีก n หมวด" row. */
export const CATEGORY_TOP = 5;
export const CATEGORY_KEEP = 6;
/** Up to this many day columns print their amount on top and the full date under; more go compact. */
export const DAY_FULL_MAX = 5;

export type CategoryRow =
  | { kind: "category"; category: SpendingCategory; percent: number }
  | { kind: "more"; count: number; satang: Satang; names: string[]; percent: number };

/** Biggest first; equal amounts keep the order the server sent (the Trip's category order). The "personal" row (SUC-113) is last. */
export function sortCategories(categories: readonly SpendingCategory[]): SpendingCategory[] {
  return categories
    .map((category, index) => ({ category, index }))
    .filter(({ category }) => category.satang > 0)
    .sort((a, b) => Number(a.category.isPersonal ?? false) - Number(b.category.isPersonal ?? false) || b.category.satang - a.category.satang || a.index - b.index)
    .map(({ category }) => category);
}

/** Whole percents that always add up to 100 (largest remainder), or all 0 when nothing was spent. */
export function wholePercents(values: readonly Satang[]): number[] {
  if (values.length === 0 || !values.some((v) => v > 0)) return values.map(() => 0);
  return splitSatang(100, values);
}

/** The chart's rows: every category up to 6; 7 or more fold everything after the top 5. */
export function categoryRows(categories: readonly SpendingCategory[]): CategoryRow[] {
  const all = sortCategories(categories);
  const personal = all.filter((c) => c.isPersonal);
  const sorted = all.filter((c) => !c.isPersonal);
  const shown = sorted.length <= CATEGORY_KEEP ? sorted : sorted.slice(0, CATEGORY_TOP);
  const rest = sorted.slice(shown.length);
  const restSatang = rest.reduce((sum, c) => sum + c.satang, 0);
  const percents = wholePercents([...shown.map((c) => c.satang), ...(rest.length ? [restSatang] : []), ...personal.map((c) => c.satang)]);
  const rows: CategoryRow[] = shown.map((category, i) => ({ kind: "category", category, percent: percents[i]! }));
  if (rest.length) {
    rows.push({ kind: "more", count: rest.length, satang: restSatang, names: rest.map((c) => c.name), percent: percents[shown.length]! });
  }
  for (const category of personal) rows.push({ kind: "category", category, percent: percents.at(-1)! });
  return rows;
}

export type DayState = "past" | "today" | "future";
export type DayPoint = SpendingDay & { state: DayState };

export type DaySeries = {
  points: DayPoint[];
  /** Days up to and including today. */
  sofar: number;
  /** Spent on Trip days so far (the expenses before the Trip are not in it). */
  daysSatang: Satang;
  /** daysSatang ÷ sofar, today included, rounded to whole baht. 0 before the first day. */
  averageSatang: Satang;
  /** The largest day so far, the scale's top. 0 when nothing was spent on a Trip day. */
  maxSatang: Satang;
  /** The first day with the largest amount, for the compact key. */
  highest: DayPoint | null;
};

/** `today` is the Bangkok day (YYYY-MM-DD); later days are still to come and show no amount. */
export function daySeries(days: readonly SpendingDay[], today: string): DaySeries {
  const points: DayPoint[] = days.map((d) => ({ ...d, state: d.date === today ? "today" : d.date > today ? "future" : "past" }));
  const done = points.filter((p) => p.state !== "future");
  const daysSatang = done.reduce((sum, p) => sum + p.satang, 0);
  const averageSatang = done.length ? Math.round(daysSatang / done.length / 100) * 100 : 0;
  const maxSatang = done.reduce((max, p) => Math.max(max, p.satang), 0);
  const highest = maxSatang > 0 ? (done.find((p) => p.satang === maxSatang) ?? null) : null;
  return { points, sofar: done.length, daysSatang, averageSatang, maxSatang, highest };
}

/** Bar length as a share of the largest, 0–100, with a 2% sliver so a small amount still shows. */
export function barPercent(satang: Satang, max: Satang): number {
  if (satang <= 0 || max <= 0) return 0;
  return Math.max(2, Math.min(100, (satang / max) * 100));
}
