import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bucket, fake, resetSlipTrip } from "@/test/slip-trip";
import { TABLES } from "./schema";
import { DELETE_SETTLE_MS, finishPendingTripDeletions, TRIP_DELETE_BUDGET_MS } from "./trip-lifecycle";

// SUC-57 L3: the daily cron finishes every cut-off Trip delete it can in one run, not just ten.
const tripFiles = () => ({ slips: bucket.images, receipts: bucket.images });
const NOW = new Date("2027-01-10T20:00:00.000Z").getTime();

/** Trips marked for deleting `ago` ms before now, each with one leftover row. */
function markedTrips(prefix: string, count: number, ago: number) {
  for (let i = 0; i < count; i++) {
    const tripId = `${prefix}${String(i).padStart(2, "0")}`;
    fake.tables(TABLES.trips).push({ $id: tripId, deletingAt: new Date(NOW - ago).toISOString() });
    fake.tables(TABLES.members).push({ $id: `m-${tripId}`, tripId });
  }
}
const tripIds = () => fake.tables(TABLES.trips).map((t) => t.$id);

beforeEach(() => {
  resetSlipTrip();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("finishPendingTripDeletions (SUC-57 L3)", () => {
  it("finishes more than ten Trips in one run", async () => {
    markedTrips("old", 25, DELETE_SETTLE_MS);
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(25);
    expect(tripIds()).toEqual([]);
    expect(fake.tables(TABLES.members)).toEqual([]);
  });

  it("gets past Trips it can't remove yet, and ends", async () => {
    // Twelve still settling, listed first: they stay, and the run still reaches the one after them.
    markedTrips("new", 12, 0);
    markedTrips("old", 1, DELETE_SETTLE_MS);
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(13);
    expect(tripIds()).toHaveLength(12);
    expect(tripIds()).not.toContain("old00");
    // Their rows were still swept.
    expect(fake.tables(TABLES.members)).toEqual([]);
  });

  it("stops starting new Trips when its time is up; the next run takes the rest", async () => {
    markedTrips("old", 10, DELETE_SETTLE_MS);
    // Each Trip takes a quarter of the budget.
    const getRow = fake.db.getRow.bind(fake.db);
    vi.spyOn(fake.db, "getRow").mockImplementation(async (params) => {
      vi.setSystemTime(Date.now() + TRIP_DELETE_BUDGET_MS / 4);
      return getRow(params as never);
    });
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(4);
    expect(tripIds()).toHaveLength(6);
    vi.mocked(fake.db.getRow).mockRestore();
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(6);
    expect(tripIds()).toEqual([]);
  });
});
