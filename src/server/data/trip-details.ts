import "server-only";
import { z } from "zod";
import { tripDateIssue, tripRangeIssue, tripTextIssue } from "@/domain/trip-input-limits";
import { bangkokToday } from "@/domain/trip-phase";
import { addChange, type ChangeAction, type FieldChange } from "./change-history";
import { actorMemberRow } from "./collections";
import { listItemsOutside } from "./itinerary";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { inTransaction } from "./pool-expenses";
import { DATABASE_ID, TABLES } from "./schema";
import { getSettlementRow } from "./settlement";
import { creatorOfTrip, rowId, tripDetailsInput } from "./trips";

/**
 * SUC-79: the Trip creator edits the Trip's name, destination and dates after creating it. Nobody else
 * can, the Money holder included. A Closed or archived Trip takes no change; the dates also lock once
 * the Settlement has started, and new dates must still cover every Itinerary item. Each detail that
 * changed gets its own Change history row, written with the Trip in one transaction. A date change
 * sends nothing to the LINE group.
 *
 * SUC-93: a detail that changed must pass the Trip input limits (src/domain/trip-input-limits.ts), under
 * the paths and codes createTrip refuses with. A detail that did not change is never checked, so a Trip
 * saved before the limits can still have its other details edited. The dates are one detail: once
 * either changes, both must be inside the year window and the range no longer than the longest Trip.
 *
 * The Settlement is checked before the write and again after it, as acceptMoneyHolder does: if it
 * started in between, the old dates are written back, with a Change history row that shows it.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

/** At most this many Itinerary items are named when new dates leave some out. */
const NAMED_ITEMS = 3;

const NAME = "updateTripDetails";

/** The Itinerary items new dates would leave out: how many, and the first few (date order) to name. */
export type ItineraryItemsOutside = { count: number; items: Array<{ title: string; date: string }> };

export type UpdateTripDetailsResult =
  | { status: "saved" }
  /** Nothing differs from what is saved: no write, no Change history row. */
  | { status: "unchanged" }
  /** The new dates leave Itinerary items out. Nothing was saved. */
  | ({ status: "itinerary_outside" } & ItineraryItemsOutside);

export const updateTripDetails = defineMutation({
  name: NAME,
  input: z.object({ tripId: rowId, details: tripDetailsInput }),
  // The Trip creator, whatever state the Trip is in: `run` says why a Closed or archived Trip refuses.
  authorize: async (ctx, input) => (await creatorOfTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<UpdateTripDetailsResult> => {
    const { db } = ctx;
    const { tripId, details: next } = input;
    // Read again just before writing: the Trip may have closed, or the Settlement started, since authorize.
    const [trip, me] = await Promise.all([creatorOfTrip(ctx, tripId), actorMemberRow(ctx, tripId)]);
    if (!trip || !me) throw new ForbiddenError(NAME);
    if (trip.archivedAt !== null) throw new InvalidInputError(NAME, [{ path: "trip", code: "archived" }]);
    if (trip.closedAt !== null) throw new InvalidInputError(NAME, [{ path: "trip", code: "closed" }]);

    const datesChanged = next.startDate !== trip.startDate || next.endDate !== trip.endDate;
    const changes: Array<{ action: ChangeAction; fields: FieldChange[] }> = [];
    if (next.name !== trip.name) changes.push({ action: "trip_renamed", fields: [{ field: "name", before: trip.name, after: next.name }] });
    if (next.destination !== trip.destination) {
      changes.push({ action: "trip_destination_changed", fields: [{ field: "destination", before: trip.destination, after: next.destination }] });
    }
    if (datesChanged) {
      changes.push({
        action: "trip_dates_changed",
        fields: [
          { field: "startDate", before: trip.startDate, after: next.startDate },
          { field: "endDate", before: trip.endDate, after: next.endDate },
        ],
      });
    }
    if (changes.length === 0) return { status: "unchanged" };

    if (datesChanged && (await getSettlementRow(db, tripId))) throw new InvalidInputError(NAME, [{ path: "dates", code: "settlement_started" }]);

    // SUC-93: the Trip input limits, on what changed only. After the dates lock: locked dates can't be fixed.
    const limits: Array<[path: string, code: string | null]> = [];
    if (next.name !== trip.name) limits.push(["details.name", tripTextIssue(next.name)]);
    if (next.destination !== trip.destination) limits.push(["details.destination", tripTextIssue(next.destination)]);
    if (datesChanged) {
      const today = bangkokToday();
      limits.push(
        ["details.startDate", tripDateIssue(next.startDate, today)],
        ["details.endDate", tripDateIssue(next.endDate, today)],
        ["details.endDate", tripRangeIssue(next.startDate, next.endDate)],
      );
    }
    const overLimit = limits.flatMap(([path, code]) => (code ? [{ path, code }] : []));
    if (overLimit.length > 0) throw new InvalidInputError(NAME, overLimit);

    if (datesChanged) {
      const outside = await listItemsOutside(db, tripId, next.startDate, next.endDate);
      if (outside.length > 0) return { status: "itinerary_outside", count: outside.length, items: outside.slice(0, NAMED_ITEMS) };
    }

    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId, data: next, transactionId });
      for (const change of changes) {
        await addChange(db, { tripId, memberId: me.$id, memberName: me.name, targetId: tripId, ...change }, transactionId);
      }
    });

    // The Settlement may have started between the check above and this write. Its dates must be the
    // ones it started on, so the old dates go back, and the Change history shows both moves. A new
    // name or destination stays: those are free to change during the Settlement.
    if (datesChanged && (await getSettlementRow(db, tripId))) {
      await inTransaction(db, async (transactionId) => {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId, data: { startDate: trip.startDate, endDate: trip.endDate }, transactionId });
        await addChange(
          db,
          {
            tripId,
            memberId: me.$id,
            memberName: me.name,
            targetId: tripId,
            action: "trip_dates_changed",
            fields: [
              { field: "startDate", before: next.startDate, after: trip.startDate },
              { field: "endDate", before: next.endDate, after: trip.endDate },
            ],
          },
          transactionId,
        );
      });
      throw new InvalidInputError(NAME, [{ path: "dates", code: "settlement_started" }]);
    }
    return { status: "saved" };
  },
});

/** Why the dates can't change: the Settlement has started, or the Trip is Closed or archived. */
export type TripDatesLock = "settlement" | "closed" | "archived";

export type TripDetailsView = {
  tripId: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  datesLock: TripDatesLock | null;
  /** A Closed or archived Trip: nothing here can change. */
  readOnly: boolean;
};

/** What the edit screen shows, for the Trip creator only. Null for anyone else. */
export async function getTripDetailsFor(ctx: Ctx, tripId: string): Promise<TripDetailsView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, settlement] = await Promise.all([creatorOfTrip(ctx, tripId), getSettlementRow(ctx.db, tripId)]);
  if (!trip) return null;
  const datesLock: TripDatesLock | null = trip.archivedAt !== null ? "archived" : trip.closedAt !== null ? "closed" : settlement ? "settlement" : null;
  const { name, destination, startDate, endDate } = trip;
  return { tripId, name, destination, startDate, endDate, datesLock, readOnly: datesLock === "archived" || datesLock === "closed" };
}
