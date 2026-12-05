// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TripView } from "@/server/data/trips";
import { getStrings } from "@/strings";

vi.mock("@/server/data", () => ({ getReadContext: async () => ({ db: {} }) }));
const getTrip = vi.fn(async (): Promise<TripView | null> => null);
vi.mock("@/server/data/trips", () => ({ getTripFor: () => getTrip(), tripNameFor: async () => null }));
const deleted = vi.fn(async () => false);
vi.mock("@/server/data/trip-lifecycle", () => ({ wasTripDeletedFor: () => deleted() }));
vi.mock("./settings/actions", () => ({ unarchiveTripAction: vi.fn() }));
const leftViewer = vi.fn(async (): Promise<{ memberId: string; balanceSatang: number | null; hasShares: boolean } | null> => null);
vi.mock("@/server/data/balance", () => ({ getLeftViewerFor: () => leftViewer() }));
const pathname = vi.fn(() => "/trips/t1");
vi.mock("next/navigation", () => ({ usePathname: () => pathname() }));

const { default: TripLayout } = await import("./layout");
const t = getStrings().tripLifecycle;

afterEach(cleanup);

const trip: TripView = {
  id: "t1",
  name: "ญี่ปุ่นหน้าหนาว",
  destination: "Tokyo",
  startDate: "2027-04-03",
  endDate: "2027-04-07",
  look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
  phase: "pre-trip",
  group: "upcoming",
  closed: false,
  archived: false,
  isCreator: false,
};
const open = async () =>
  render(
    await TripLayout({ params: Promise.resolve({ tripId: "t1" }), children: <p>the screen</p> } as unknown as LayoutProps<"/trips/[tripId]">),
  );

describe("Trip layout (SUC-46)", () => {
  it("shows the screen as it is for a live Trip", async () => {
    getTrip.mockResolvedValueOnce(trip);
    await open();
    expect(screen.getByText("the screen")).toBeTruthy();
    expect(screen.queryByText(t.archived.title)).toBeNull();
  });

  it("puts the read-only banner above an archived Trip's screen, with bring-back for the creator only", async () => {
    getTrip.mockResolvedValueOnce({ ...trip, archived: true });
    await open();
    expect(screen.getByText(t.archived.title)).toBeTruthy();
    expect(screen.getByText("the screen")).toBeTruthy();
    expect(screen.queryByText(t.settings.unarchive)).toBeNull();
    cleanup();

    getTrip.mockResolvedValueOnce({ ...trip, archived: true, isCreator: true });
    await open();
    expect(screen.getByText(t.settings.unarchive)).toBeTruthy();
  });

  it("says a deleted Trip was deleted, instead of the screen", async () => {
    deleted.mockResolvedValueOnce(true);
    await open();
    expect(screen.getByText(t.deleted.title)).toBeTruthy();
    expect(screen.queryByText("the screen")).toBeNull();
  });

  it("leaves a Trip the person can't see to the screen (its own not found)", async () => {
    await open();
    expect(screen.getByText("the screen")).toBeTruthy();
    expect(screen.queryByText(t.deleted.title)).toBeNull();
  });
});

describe("Trip layout: Left member (SUC-26)", () => {
  const b = getStrings().leftMember.banner;

  it("tells a Left member the Trip is view-only, with their own Balance one tap away", async () => {
    getTrip.mockResolvedValueOnce(trip);
    leftViewer.mockResolvedValueOnce({ memberId: "m4", balanceSatang: -20_000, hasShares: true });
    await open();
    expect(screen.getByText(b.title)).toBeTruthy();
    expect(screen.getByText("the screen")).toBeTruthy();
    expect(screen.getByRole("link", { name: /ยอดของฉัน/ }).getAttribute("href")).toBe("/trips/t1/balance/m4");
  });

  it("leaves their own Balance screen to show the banner itself", async () => {
    getTrip.mockResolvedValueOnce(trip);
    leftViewer.mockResolvedValueOnce({ memberId: "m4", balanceSatang: null, hasShares: false });
    pathname.mockReturnValueOnce("/trips/t1/balance/m4");
    await open();
    expect(screen.queryByText(b.title)).toBeNull();
    expect(screen.getByText("the screen")).toBeTruthy();
  });

  it("shows nothing extra to a Member who hasn't left", async () => {
    getTrip.mockResolvedValueOnce(trip);
    await open();
    expect(screen.queryByText(b.title)).toBeNull();
  });

  it("shows only the Archived banner on an archived Trip: one banner per screen", async () => {
    getTrip.mockResolvedValueOnce({ ...trip, archived: true });
    leftViewer.mockResolvedValueOnce({ memberId: "m4", balanceSatang: 0, hasShares: true });
    await open();
    expect(screen.getByText(t.archived.title)).toBeTruthy();
    expect(screen.queryByText(b.title)).toBeNull();
    expect(screen.getByText("the screen")).toBeTruthy();
  });
});
