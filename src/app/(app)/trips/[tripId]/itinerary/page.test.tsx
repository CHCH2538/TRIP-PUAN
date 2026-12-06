// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ItineraryView } from "@/server/data/itinerary";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getItineraryFor = vi.fn<(ctx: unknown, tripId: string) => Promise<ItineraryView | null>>(async () => null);
vi.mock("@/server/data/itinerary", () => ({ getItineraryFor: (ctx: unknown, tripId: string) => getItineraryFor(ctx, tripId) }));
const tabBadges = vi.fn(async () => ({ mine: 0, members: 0 }));
vi.mock("@/server/data/trip-tab-badges", () => ({ getTripTabBadgesFor: () => tabBadges() }));
vi.mock("./actions", () => ({
  saveItineraryItemAction: async () => null,
  moveItineraryItemAction: async () => null,
  deleteItineraryItemAction: async () => null,
}));

const { default: ItineraryPage } = await import("./page");

// A 3-day Trip, 15 to 17 Jan 2028. Two untimed items on day 1 can swap places.
const view = (over: Partial<ItineraryView> = {}): ItineraryView => ({
  phase: "pre-trip",
  startDate: "2028-01-15",
  endDate: "2028-01-17",
  today: "2027-12-01",
  items: [
    { itemId: "i1", date: "2028-01-15", title: "ตลาดเย็น" },
    { itemId: "i2", date: "2028-01-15", title: "ร้านของหวาน" },
    { itemId: "i3", date: "2028-01-16", time: "09:00", title: "อาหารเช้าที่โรงแรม" },
  ],
  canEdit: true,
  ...over,
});

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/itinerary">;

/** The Trip menu's links in order: [href, aria-current]. Independent of the labels' catalogue joiners. */
const tabLinks = () =>
  [...screen.getByRole("navigation", { name: "เมนูทริป" }).querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")]);

const daySelect = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "วันไหน" });

beforeAll(() => {
  // The sheets (vaul) ask for these; jsdom has neither.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

describe("Itinerary page (SUC-19)", () => {
  it("asks for sign-in back to the Itinerary, and is not found for anyone who isn't a Member", async () => {
    await expect(ItineraryPage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/itinerary");
    expect(getItineraryFor).toHaveBeenLastCalledWith({}, "t1");
  });

  it("shows every Member the days under กำหนดการ, with the way back to the Trip home", async () => {
    getItineraryFor.mockResolvedValueOnce(view({ canEdit: false }));
    render(await ItineraryPage(props()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("กำหนดการ");
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
    expect(screen.getByText("อาหารเช้าที่โรงแรม")).toBeTruthy();
  });

  it("shows the Trip's four tabs with แผน the current one, in Pre-trip and the Trip, and three once settling", async () => {
    for (const phase of ["pre-trip", "trip"] as const) {
      getItineraryFor.mockResolvedValueOnce(view({ phase }));
      render(await ItineraryPage(props()));
      expect(tabLinks()).toEqual([
        ["/trips/t1", null],
        ["/trips/t1/pool-log", null],
        ["/trips/t1/itinerary", "page"],
        ["/trips/t1/members", null],
      ]);
      cleanup();
    }
    // Reached by its link while settling: the bar has no แผน to mark.
    getItineraryFor.mockResolvedValueOnce(view({ phase: "settling" }));
    render(await ItineraryPage(props()));
    expect(tabLinks().map(([href]) => href)).toEqual(["/trips/t1", "/trips/t1/pool-log", "/trips/t1/members"]);
  });

  it("shows what waits on the viewer on สมาชิก only (SUC-104)", async () => {
    tabBadges.mockResolvedValueOnce({ mine: 5, members: 1 });
    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props()));
    const links = within(screen.getByRole("navigation", { name: "เมนูทริป" })).getAllByRole("link");
    expect(links.map((a) => /รอ/.test(a.textContent ?? ""))).toEqual([false, false, false, true]);
    expect(links[3]!.textContent).toContain("1 รายการรอคุณตอบ");
  });

  it("gives a plain Member no add, edit or reorder, and opens no sheet from the URL", async () => {
    const queries: Record<string, string>[] = [{}, { item: "new" }, { item: "i1" }, { item: "i1", delete: "1" }];
    for (const query of queries) {
      getItineraryFor.mockResolvedValueOnce(view({ canEdit: false }));
      render(await ItineraryPage(props(query)));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryByRole("link", { name: "เพิ่มกำหนดการ" })).toBeNull();
      expect(screen.queryByRole("link", { name: /แก้ไข/ })).toBeNull();
      expect(screen.queryByRole("button", { name: "จัดลำดับ" })).toBeNull();
      cleanup();
    }
  });

  it("gives the Trip creator add, edit and reorder", async () => {
    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props()));
    expect(screen.getByRole("link", { name: "เพิ่มกำหนดการ" }).getAttribute("href")).toBe("/trips/t1/itinerary?item=new");
    expect(screen.getByRole("link", { name: "แก้ไข ตลาดเย็น" }).getAttribute("href")).toBe("/trips/t1/itinerary?item=i1");
    expect(screen.getByRole("button", { name: "จัดลำดับ" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the add sheet on the day from the URL, else today during the Trip, else day 1", async () => {
    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props({ item: "new", date: "2028-01-17" })));
    expect(screen.getByRole("dialog", { name: "เพิ่มกำหนดการ" })).toBeTruthy();
    expect(daySelect().value).toBe("2028-01-17");
    cleanup();

    getItineraryFor.mockResolvedValueOnce(view({ today: "2028-01-16" }));
    render(await ItineraryPage(props({ item: "new" })));
    expect(daySelect().value).toBe("2028-01-16");
    cleanup();

    // Before the Trip, and after it: day 1.
    for (const today of ["2027-12-01", "2028-01-20"]) {
      getItineraryFor.mockResolvedValueOnce(view({ today }));
      render(await ItineraryPage(props({ item: "new" })));
      expect(daySelect().value).toBe("2028-01-15");
      cleanup();
    }
  });

  it("opens the edit sheet and its delete step for an item of the Trip, and nothing for an unknown one", async () => {
    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props({ item: "i3" })));
    expect(screen.getByRole("dialog", { name: "แก้ไขกำหนดการ" })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "ทำอะไร" }).value).toBe("อาหารเช้าที่โรงแรม");
    cleanup();

    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props({ item: "i3", delete: "1" })));
    expect(screen.getByRole("dialog", { name: "ลบ “อาหารเช้าที่โรงแรม”?" })).toBeTruthy();
    cleanup();

    getItineraryFor.mockResolvedValueOnce(view());
    render(await ItineraryPage(props({ item: "gone" })));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
