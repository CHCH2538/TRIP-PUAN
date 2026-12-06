import { beforeEach, describe, expect, it, vi } from "vitest";
import { as, bucket, guy, resetSlipTrip, setup, ton } from "@/test/slip-trip";
import { deleteTripMutation, wasTripDeletedFor } from "./trip-lifecycle";

// SUC-57 I2: an old link to a deleted Trip says "deleted" to a signed-in person only. Nobody's Membership
// is kept once a Trip is deleted (SUC-50), so a signed-in person is as close to "a Member" as it can check.
beforeEach(() => {
  resetSlipTrip();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("wasTripDeletedFor (SUC-57 I2)", () => {
  it("says a deleted Trip was deleted to a signed-in person, and nothing without a session", async () => {
    const { tripId } = await setup();
    await deleteTripMutation({ slips: bucket.images, receipts: bucket.images }).execute(ton(), { tripId, name: "ญี่ปุ่น" });
    expect(await wasTripDeletedFor(ton(), tripId)).toBe(true);
    expect(await wasTripDeletedFor(guy(), tripId)).toBe(true);
    expect(await wasTripDeletedFor(as(null), tripId)).toBe(false);
  });
});
