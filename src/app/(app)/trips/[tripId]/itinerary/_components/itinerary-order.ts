// The Itinerary's order, days and links (SUC-19). Pure. The rules the server applies too (moveItem,
// isMapUrl, the limits) live in @/domain/itinerary; they are re-exported here for the screen.
import { isMapUrl, sameSlot, type ItineraryEntry } from "@/domain/itinerary";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import type { Locale } from "@/strings/locale";

export { isMapUrl, MAP_URL_MAX, moveItem, NOTE_MAX, TITLE_MAX, type ItineraryEntry } from "@/domain/itinerary";

export type ItineraryDay = {
  date: string;
  /** 1 for the Trip's first day. null: the date is outside the Trip's dates now. */
  dayNumber: number | null;
  /** In display order (sortDay). */
  items: ItineraryEntry[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** A guard against a bad range: no Trip lists more days than this. */
const MAX_DAYS = 366;

const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Every date of the Trip, first to last. */
export function tripDays(startDate: string, endDate: string): string[] {
  const start = dayMs(startDate);
  const end = dayMs(endDate);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  const count = Math.min((end - start) / DAY_MS + 1, MAX_DAYS);
  return Array.from({ length: count }, (_, i) => isoDay(start + i * DAY_MS));
}

/** 1 for the Trip's first day; null outside the Trip's dates. */
export function dayNumber(date: string, startDate: string, endDate: string): number | null {
  if (date < startDate || date > endDate) return null;
  return (dayMs(date) - dayMs(startDate)) / DAY_MS + 1;
}

/**
 * One day in display order: items with a time first, earliest first; then items without a time.
 * Ties (no time, or the same time) keep their saved order, which is the order of `items`.
 */
export function sortDay(items: ItineraryEntry[]): ItineraryEntry[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const at = a.item.time;
      const bt = b.item.time;
      if (at && bt && at !== bt) return at < bt ? -1 : 1;
      if (at && !bt) return -1;
      if (!at && bt) return 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

/**
 * Every Trip day, each with its items (an empty day stays, so the plan reads as days), then any dates
 * outside the Trip, earliest first, so nothing goes missing when the Trip's dates change.
 * `items` is in saved order.
 */
export function groupItinerary(items: ItineraryEntry[], startDate: string, endDate: string): ItineraryDay[] {
  const byDate = new Map<string, ItineraryEntry[]>();
  for (const item of items) {
    const list = byDate.get(item.date);
    if (list) list.push(item);
    else byDate.set(item.date, [item]);
  }
  const inTrip = tripDays(startDate, endDate);
  const days: ItineraryDay[] = inTrip.map((date, i) => ({ date, dayNumber: i + 1, items: sortDay(byDate.get(date) ?? []) }));
  const inTripSet = new Set(inTrip);
  const off = [...byDate.keys()].filter((date) => !inTripSet.has(date)).sort();
  for (const date of off) days.push({ date, dayNumber: null, items: sortDay(byDate.get(date)!) });
  return days;
}

/**
 * The Trip home's next items: up to three from `today` on, in the order the Itinerary shows them,
 * today's marked. Only the Trip's own days: an item dated outside them is never "next".
 */
export function nextItinerary(items: ItineraryEntry[], startDate: string, endDate: string, today: string) {
  return groupItinerary(items, startDate, endDate)
    .filter((day) => day.dayNumber !== null && day.date >= today)
    .flatMap((day) => day.items.map((item) => ({ ...item, isToday: day.date === today })))
    .slice(0, 3);
}

/** Where an item sits among the items it can swap with. count 1: it can't move (its time places it). */
export function slotPosition(items: ItineraryEntry[], itemId: string): { position: number; count: number } | null {
  const item = items.find((i) => i.itemId === itemId);
  if (!item) return null;
  const slot = items.filter((i) => sameSlot(i, item));
  return { position: slot.findIndex((i) => i.itemId === itemId) + 1, count: slot.length };
}

/**
 * The map link to open, or undefined for anything that is not http(s). Opened from LINE's in-app
 * browser, `openExternalBrowser=1` asks LINE to hand it to the phone's browser or map app.
 */
export function mapHref(value: string | undefined): string | undefined {
  if (!value || !isMapUrl(value)) return undefined;
  const url = new URL(value.trim());
  url.searchParams.set("openExternalBrowser", "1");
  return url.toString();
}

/** "ส." / "Sat" for a YYYY-MM-DD date. */
function weekday(date: string, t: Strings["itinerary"]): string {
  return t.weekdays[new Date(dayMs(date)).getUTCDay()]!;
}

/** "วันที่ 1 · ส. 15 ม.ค.", or "ส. 20 ม.ค. · นอกวันทริป" outside the Trip's dates; in the viewer's language. */
export function dayLabel(date: string, number: number | null, t: Strings["itinerary"], locale: Locale): string {
  const values = { number: number ?? 0, weekday: weekday(date, t), date: formatDate(date, locale) };
  return format(number === null ? t.offTrip : t.day, values);
}

/** What the sheet on the Itinerary screen shows, from its URL. */
export type ItinerarySheetTarget =
  | { sheet: "new"; date?: string }
  | { sheet: "edit"; itemId: string }
  | { sheet: "delete"; itemId: string };

/**
 * The Itinerary screen's sheet links: `?item=new` (with `&date=` from a day's own add link),
 * `?item=<id>` to edit, `?item=<id>&delete=1` to confirm a delete.
 */
export function itineraryHref(basePath: string, target?: ItinerarySheetTarget): string {
  if (!target) return basePath;
  const params = new URLSearchParams();
  if (target.sheet === "new") {
    params.set("item", "new");
    if (target.date) params.set("date", target.date);
  } else {
    params.set("item", target.itemId);
    if (target.sheet === "delete") params.set("delete", "1");
  }
  return `${basePath}?${params.toString()}`;
}

/** Reads the URL back: the page renders the matching sheet. null for no sheet. */
export function readItineraryTarget(params: { get(name: string): string | null }): ItinerarySheetTarget | null {
  const item = params.get("item");
  if (!item) return null;
  if (item === "new") {
    const date = params.get("date");
    return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { sheet: "new", date } : { sheet: "new" };
  }
  return params.get("delete") === "1" ? { sheet: "delete", itemId: item } : { sheet: "edit", itemId: item };
}

/** The ID of what opens a sheet, so focus goes back to it when the sheet closes (useReturnFocus). */
export function itineraryOpenerId(target: ItinerarySheetTarget): string {
  if (target.sheet === "new") return target.date ? `itinerary-add-${target.date}` : "itinerary-add";
  return `itinerary-edit-${target.itemId}`;
}

/** The anchor of a day on the Itinerary screen: Trip home can link straight to today. */
export const itineraryDayAnchor = (date: string) => `day-${date}`;
