// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TripDetailsView } from "@/server/data/trip-details";
import { getStrings } from "@/strings";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound(), useRouter: () => ({ refresh: vi.fn(), back: vi.fn(), push: vi.fn() }) }));
const requireActor = vi.fn<(next: string) => Promise<{ userId: string; name: string }>>(async () => ({ userId: "U1", name: "ต้น" }));
vi.mock("@/server/auth/session", () => ({ requireActor: (next: string) => requireActor(next) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getDetails = vi.fn<(ctx: unknown, tripId: string) => Promise<TripDetailsView | null>>(async () => null);
vi.mock("@/server/data/trip-details", () => ({ getTripDetailsFor: (ctx: unknown, tripId: string) => getDetails(ctx, tripId) }));
vi.mock("./actions", () => ({ updateTripDetailsAction: vi.fn() }));

const { default: TripDetailsPage } = await import("./page");
const strings = getStrings();

afterEach(cleanup);

const open = () => TripDetailsPage({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve({}) } as PageProps<"/trips/[tripId]/details">);

describe("Edit trip details (SUC-79)", () => {
  it("is not found for anyone the server doesn't answer: not the Trip creator, not a Member, no such Trip", async () => {
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/details");
    expect(getDetails).toHaveBeenCalledWith({}, "t1");
  });

  it("shows the Trip creator the form, and goes back to Trip settings", async () => {
    getDetails.mockResolvedValueOnce({
      tripId: "t1",
      name: "ญี่ปุ่นหน้าหนาว",
      destination: "Tokyo",
      startDate: "2027-04-03",
      endDate: "2027-04-07",
      datesLock: null,
      readOnly: false,
    });
    render(await open());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(strings.trip.details.title);
    expect((screen.getByLabelText(strings.createTrip.details.name) as HTMLInputElement).value).toBe("ญี่ปุ่นหน้าหนาว");
    expect(screen.getByRole("link", { name: strings.tp.back }).getAttribute("href")).toBe("/trips/t1/settings");
  });
});
