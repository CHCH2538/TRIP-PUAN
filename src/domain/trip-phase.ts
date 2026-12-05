/**
 * A Trip's phase follows its dates (GLOSSARY: Pre-trip phase, Trip phase, Settling phase).
 * A phase is worked out from the dates, never stored. The Settling phase is also a gate, checked on the
 * server: starting the Settlement and paying its transfers (settlement.ts), closing the Trip
 * (close-trip.ts) and showing a payee's account to a payer (account-promptpay.ts) all need it. So a
 * change to a Trip's dates can open or shut those. Closed is a separate state, set in Stage 3.
 * Dates are calendar dates ("YYYY-MM-DD") with no time zone; "today" is the Bangkok calendar day.
 */

import { bangkokDay } from "./thai-date";

export type TripPhase ="pre-trip" | "trip" | "settling";

/** How "my Trips" groups a Trip: happening now (Trip or Settling phase), upcoming, or closed. */
export type TripGroup = "current" | "upcoming" | "closed";

type TripDates = { startDate: string; endDate: string };

/** True for a real calendar date written as YYYY-MM-DD. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Today's date in Bangkok (UTC+7, no daylight saving) as YYYY-MM-DD. */
export function bangkokToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function tripPhase(trip: TripDates, today: string): TripPhase {
  if (today < trip.startDate) return "pre-trip";
  if (today <= trip.endDate) return "trip";
  return "settling";
}

export function tripGroup(trip: TripDates & { closedAt: string | null }, today: string): TripGroup {
  if (trip.closedAt) return "closed";
  return tripPhase(trip, today) === "pre-trip" ? "upcoming" : "current";
}

/** Whole days from one calendar date to another. */
const daysFrom = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** The Trip home's phase chip numbers: days to go, or which day of the Trip it is. Closed beats the dates. */
export type TripPhaseInfo =
  | { phase: "pre-trip"; daysToStart: number }
  | { phase: "trip"; day: number; days: number }
  | { phase: "settling" }
  | { phase: "closed"; closedOn: string };

export function tripPhaseInfo(trip: TripDates & { closedAt: string | null }, today: string): TripPhaseInfo {
  if (trip.closedAt) return { phase: "closed", closedOn: bangkokDay(trip.closedAt) };
  switch (tripPhase(trip, today)) {
    case "pre-trip":
      return { phase: "pre-trip", daysToStart: daysFrom(today, trip.startDate) };
    case "trip":
      return { phase: "trip", day: daysFrom(trip.startDate, today) + 1, days: daysFrom(trip.startDate, trip.endDate) + 1 };
    case "settling":
      return { phase: "settling" };
  }
}
