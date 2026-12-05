/**
 * Dates and times in the person's language (SUC-30). Thai is exactly what thai-date.ts has always shown
 * (Buddhist-era years); English is day-month-year with Gregorian years: "3 Apr", "3–7 Apr", "3 Apr 2027".
 * Times are Bangkok time in both. Pure: no react, next or server imports.
 */
import type { Locale } from "@/strings/locale";
import { bangkokDay, formatThaiDate, formatThaiDateRange, formatThaiTime, thaiDateLabel } from "./thai-date";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return { year, month: MONTHS[month - 1]!, day };
}

function englishDate(date: string): string {
  const { day, month } = parts(date);
  return `${day} ${month}`;
}

/** "3 เม.ย." / "3 Apr" for a YYYY-MM-DD date. */
export function formatDate(date: string, locale: Locale): string {
  return locale === "en" ? englishDate(date) : formatThaiDate(date);
}

/** A Trip's dates: "3–7 Apr", "28 Mar – 2 Apr", "3 Apr"; across years both ends get the year. */
export function formatDateRange(start: string, end: string, locale: Locale): string {
  if (locale !== "en") return formatThaiDateRange(start, end);
  const a = parts(start);
  const b = parts(end);
  if (start === end) return englishDate(start);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} – ${b.day} ${b.month}`;
  return `${a.day}–${b.day} ${b.month}`;
}

/** The chosen date with its year, under a native date input: "3 เม.ย. 2570" / "3 Apr 2027". Nothing for a partial value. */
export function dateLabel(date: string, locale: Locale): string | undefined {
  const thai = thaiDateLabel(date); // also the real-date check
  if (locale !== "en" || thai === undefined) return thai;
  return `${englishDate(date)} ${parts(date).year}`;
}

/** A moment in Bangkok time: "14:32" on `today` (YYYY-MM-DD, Bangkok), else "3 Jan, 14:32". Thai: "14:32 น.", "3 ม.ค. 14:32 น.". */
export function formatTime(isoTimestamp: string, today: string, locale: Locale): string {
  if (locale !== "en") return formatThaiTime(isoTimestamp, today);
  const day = bangkokDay(isoTimestamp);
  const time = new Date(Date.parse(isoTimestamp) + 7 * 60 * 60 * 1000).toISOString().slice(11, 16);
  return day === today ? time : `${englishDate(day)}, ${time}`;
}

/** A moment always with its day, in Bangkok time: "6 ธ.ค. 14:30 น." / "6 Dec, 14:30" (SUC-62's notices). */
export const formatDayTime = (isoTimestamp: string, locale: Locale): string => formatTime(isoTimestamp, "", locale);
