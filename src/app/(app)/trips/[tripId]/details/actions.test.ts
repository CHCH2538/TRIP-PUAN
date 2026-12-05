import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/trip-details", () => ({ updateTripDetails: { name: "updateTripDetails" } }));

const { updateTripDetailsAction } = await import("./actions");

const DETAILS = { name: "เชียงใหม่", destination: "เชียงใหม่", startDate: "2026-12-28", endDate: "2027-01-02" };

beforeEach(() => {
  runAction.mockReset();
  redirect.mockClear();
  revalidatePath.mockClear();
});

describe("updateTripDetailsAction (SUC-79)", () => {
  it("saves through the mutation, drops the kept pages, and goes to Trip settings with the toast", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { status: "saved" } });
    await expect(updateTripDetailsAction("t1", DETAILS)).rejects.toThrow("redirect /trips/t1/settings?detailsSaved=1");
    expect(runAction.mock.calls[0]).toEqual([{ name: "updateTripDetails" }, { tripId: "t1", details: DETAILS }]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("goes back quietly when nothing changed", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { status: "unchanged" } });
    await expect(updateTripDetailsAction("t1", DETAILS)).rejects.toThrow("redirect /trips/t1/settings");
    expect(redirect).toHaveBeenCalledWith("/trips/t1/settings");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hands back the Itinerary items the new dates leave out, and stays on the screen", async () => {
    const outside = { count: 2, items: [{ title: "ดอยสุเทพ", date: "2027-01-03" }] };
    runAction.mockResolvedValueOnce({ ok: true, data: { status: "itinerary_outside", ...outside } });
    expect(await updateTripDetailsAction("t1", DETAILS)).toEqual({ ok: true, data: outside });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns a refusal as it is", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    expect(await updateTripDetailsAction("t1", DETAILS)).toEqual({ ok: false, error: "forbidden" });
    expect(redirect).not.toHaveBeenCalled();
  });
});
