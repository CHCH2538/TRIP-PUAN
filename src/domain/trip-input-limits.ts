/**
 * Limits on what a Trip's typed details may hold (SUC-93, agreed with security on 6 Dec 2026): how far
 * its dates may be from today, how long it may run, and which characters its name and destination may
 * not carry (they go as typed onto LINE cards). The one place for these rules and their numbers.
 *
 * One function per field, each giving an issue code or null, so Create trip checks every field and Edit
 * trip checks only a field that changed. The server decides (src/server/data/trips.ts); a form only
 * mirrors a check to save a round trip. No read applies them: a Trip saved before the limits still loads.
 * Pure: no react, next or server imports.
 */
import { daysIn } from "./date-range";

/** A Trip date's year may be this many years before the Bangkok calendar year of today. */
export const TRIP_YEARS_BACK = 1;
/** A Trip date's year may be this many years after the Bangkok calendar year of today. */
export const TRIP_YEARS_AHEAD = 3;
/** The most days a Trip runs, both ends counted: start and end on the same day is 1. */
export const TRIP_MAX_DAYS = 366;

/**
 * One date of a Trip, its start or its end ("YYYY-MM-DD"): "too_far" when its year is outside the
 * window around `today`'s year. `today` is the Bangkok calendar day (bangkokToday).
 */
export function tripDateIssue(date: string, today: string): "too_far" | null {
  const year = Number(date.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  return year < thisYear - TRIP_YEARS_BACK || year > thisYear + TRIP_YEARS_AHEAD ? "too_far" : null;
}

/** A Trip's start and end together: "too_long" past TRIP_MAX_DAYS. */
export function tripRangeIssue(startDate: string, endDate: string): "too_long" | null {
  return daysIn(startDate, endDate) > TRIP_MAX_DAYS ? "too_long" : null;
}

/**
 * Never in a Trip's name or destination: every control character (Cc), the text-direction marks,
 * embeddings, overrides and isolates (U+061C, U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), the
 * line and paragraph separators (U+2028, U+2029), the byte order mark (U+FEFF) and the soft hyphen
 * (U+00AD). U+200C and U+200D stay: emoji sequences and some scripts need them.
 */
const NOT_ALLOWED = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF\u00AD]/u;

/** A Trip's name or its destination: "bad_character" when it holds a character from the list above. */
export function tripTextIssue(value: string): "bad_character" | null {
  return NOT_ALLOWED.test(value) ? "bad_character" : null;
}
