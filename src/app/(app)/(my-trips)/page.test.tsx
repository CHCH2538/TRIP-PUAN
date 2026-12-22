// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TripCard } from "@/server/data/trips";
import { getStrings, languageLabel } from "@/strings";

vi.mock("@/server/auth/session", () => ({
  requireActor: vi.fn(async () => ({ userId: "U0123456789abcdef0123456789abcdef", name: "แพร" })),
}));
vi.mock("../actions", () => ({ signOut: vi.fn() }));
vi.mock("../../locale-action", () => ({ setLocaleAction: vi.fn() }));
const listMyTrips = vi.fn(async (): Promise<TripCard[]> => []);
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
vi.mock("@/server/data/trips", () => ({ listTripsFor: () => listMyTrips() }));
let userAgent: string | null = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
let localeCookie: string | undefined;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(userAgent ? { "user-agent": userAgent } : {}),
  cookies: async () => ({ get: (name: string) => (name === "tp_locale" && localeCookie ? { value: localeCookie } : undefined) }),
}));

const { default: HomePage } = await import("./page");
const { requireActor } = await import("@/server/auth/session");

const strings = getStrings();

/** The page's props, with an optional query. */
const home = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }) as unknown as PageProps<"/">;

// Unmount each render, so React work queued by one test does not run after jsdom is torn down.
afterEach(cleanup);

function card(overrides: Partial<TripCard>): TripCard {
  return {
    id: "t1",
    name: "ทริป",
    destination: "Tokyo",
    startDate: "2027-04-03",
    endDate: "2027-04-07",
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "moai" },
    phase: "pre-trip",
    group: "upcoming",
    closed: false,
    archived: false,
    isCreator: true,
    memberCount: 6,
    viewerRemainingSatang: null,
    viewerWaitingSatang: 0,
    ...overrides,
  };
}

describe("HomePage (my Trips)", () => {
  it("requires sign-in, returning to /", async () => {
    render(await HomePage(home()));
    expect(requireActor).toHaveBeenCalledWith("/");
  });

  it("shows the empty state with Create trip when the person has no Trips", async () => {
    render(await HomePage(home()));
    expect(screen.getAllByText(strings.home.empty).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: strings.home.createTrip })[0]).toHaveProperty(
      "href",
      expect.stringMatching(/\/trips\/new$/),
    );
  });

  it("groups Trips by phase: during the Trip, before it, settling, then closed, each linking to the Trip", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "old", name: "เชียงใหม่", group: "closed", phase: "settling", closed: true }),
      card({ id: "settle", name: "ภูเก็ต", group: "current", phase: "settling" }),
      card({ id: "next", name: "โตเกียว", group: "upcoming" }),
      card({ id: "now", name: "น่าน", group: "current", phase: "trip" }),
    ]);
    const { container } = render(await HomePage(home()));
    const headings = within(container).getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const g = strings.home.groups;
    expect(headings).toEqual([g.trip, g["pre-trip"], g.settling, g.closed]);
    // A Settling Trip is under its own heading, not with the Trip in progress.
    const settling = within(container).getByRole("region", { name: g.settling });
    expect(within(settling).getByRole("link", { name: /ภูเก็ต/ })).toBeTruthy();
    expect(within(container).getByRole("link", { name: /โตเกียว/ })).toHaveProperty(
      "href",
      expect.stringMatching(/\/trips\/next$/),
    );
    expect(within(container).getAllByText(/3–7 เม.ย. · 6 คน/)).toHaveLength(4);
  });

  it("shows each Trip as a tile with its code, marks closed ones, and puts Create trip among the Pre-trip ones", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "now", name: "น่าน", group: "current", phase: "trip", look: { code: "NNT", theme: { kind: "mix", hue: 40, tone: "sod" }, sticker: "snow-capped_mountain" } }),
      card({ id: "old", name: "เชียงใหม่", group: "closed", closed: true }),
    ]);
    const { container } = render(await HomePage(home()));
    const now = within(container).getByRole("link", { name: /น่าน/ });
    expect(now.textContent).toContain("NNT");
    expect(within(container).getByRole("link", { name: /เชียงใหม่/ }).getAttribute("aria-label")).toContain(strings.trip.phase.closed);

    const preTrip = within(container).getByRole("region", { name: strings.home.groups["pre-trip"] });
    expect(within(preTrip).getByRole("link", { name: strings.home.createTrip })).toHaveProperty(
      "href",
      expect.stringMatching(/\/trips\/new$/),
    );
  });

  it("deals the tiles in reading order across sections, Create trip included, with the stagger capped", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "now", name: "น่าน", phase: "trip" }),
      ...["a", "b", "c", "d", "e", "f"].map((id) => card({ id, name: `ทริป ${id}` })),
      card({ id: "old", name: "เชียงใหม่", closed: true }),
    ]);
    const { container } = render(await HomePage(home()));
    const items = [...container.querySelectorAll("section li")] as HTMLElement[];
    // Trip phase (1), Pre-trip (6 + Create trip), Closed (1): 9 tiles, --i 0 to 5 then held at 5.
    expect(items.map((li) => li.style.getPropertyValue("--i"))).toEqual(["0", "1", "2", "3", "4", "5", "5", "5", "5"]);
    for (const li of items) expect(li.className).toMatch(/dealt/);
    // The motion is on the list item; the tile's link keeps its own hover lift.
    expect(within(items[0]!).getByRole("link").getAttribute("style") ?? "").not.toContain("--i");
  });

  it("says on each tile what the viewer still owes, or that they have paid", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "owes", name: "โตเกียว", viewerRemainingSatang: 1_000_000 }),
      card({ id: "paid", name: "โซล", viewerRemainingSatang: 0 }),
      card({ id: "none", name: "น่าน", viewerRemainingSatang: null }),
    ]);
    const { container } = render(await HomePage(home()));
    const tile = (name: RegExp) => within(container).getByRole("link", { name });

    expect(tile(/โตเกียว/).textContent).toContain("ต้องจ่าย ฿10,000");
    expect(tile(/โตเกียว/).getAttribute("aria-label")).toContain("ต้องจ่าย ฿10,000");
    expect(tile(/โซล/).textContent).toContain("จ่ายครบแล้ว");
    // Nothing asked of the viewer: no pill at all.
    expect(tile(/น่าน/).textContent).not.toMatch(/ต้องจ่าย|จ่ายครบแล้ว/);
  });

  it("leaves out what waiting Slips cover, and says it waits when they cover it all", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "part", name: "โตเกียว", viewerRemainingSatang: 1_000_000, viewerWaitingSatang: 400_000 }),
      card({ id: "all", name: "โซล", viewerRemainingSatang: 500_000, viewerWaitingSatang: 500_000 }),
    ]);
    const { container } = render(await HomePage(home()));
    const tile = (name: RegExp) => within(container).getByRole("link", { name });

    expect(tile(/โตเกียว/).textContent).toContain("ต้องจ่าย ฿6,000");
    expect(tile(/โตเกียว/).textContent).not.toContain("รอตรวจสลิป");
    expect(tile(/โซล/).textContent).toContain("รอตรวจสลิป");
    expect(tile(/โซล/).textContent).not.toMatch(/ต้องจ่าย|จ่ายครบแล้ว/);
  });

  it("offers sign-out on the website but not inside LINE", async () => {
    render(await HomePage(home()));
    expect(screen.getByRole("button", { name: strings.home.signOut })).toBeTruthy();
    cleanup();

    userAgent = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.10.0";
    try {
      render(await HomePage(home()));
      expect(screen.queryByRole("button", { name: strings.home.signOut })).toBeNull();
    } finally {
      userAgent = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
    }
  });
  it("opens the account from the foot, beside the language switch, not under LINE's menu (SUC-54, SUC-73)", async () => {
    render(await HomePage(home()));
    const account = screen.getByRole("link", { name: strings.account.title });
    expect(account.getAttribute("href")).toBe("/account");
    // Not in the top bar, which sits right under LINE's ⋯ inside LINE.
    expect(screen.getByRole("heading", { level: 1 }).parentElement!.contains(account)).toBe(false);
    // Next to the language switch, as a visible button of the switch's own height (52px, SUC-114) with its word and the person's own avatar.
    expect(account.parentElement!.contains(screen.getByRole("group", { name: languageLabel }))).toBe(true);
    expect(account.textContent).toBe(strings.account.title);
    expect(account.className).toContain("min-h-[52px]");
    expect(account.querySelector(".size-8")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the language switch at the foot, on the website and inside LINE (SUC-30)", async () => {
    render(await HomePage(home()));
    const web = screen.getByRole("group", { name: languageLabel });
    expect(within(web).getByRole("button", { name: "ไทย" }).getAttribute("aria-pressed")).toBe("true");
    cleanup();

    userAgent = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.10.0";
    try {
      render(await HomePage(home()));
      expect(screen.getByRole("group", { name: languageLabel })).toBeTruthy();
    } finally {
      userAgent = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
    }
  });

  it("marks English as current and writes Trip dates in English for an English reader (SUC-30)", async () => {
    listMyTrips.mockResolvedValueOnce([card({ id: "en", name: "โตเกียว" })]);
    localeCookie = "en";
    try {
      const { container } = render(await HomePage(home()));
      const sw = screen.getByRole("group", { name: languageLabel });
      expect(within(sw).getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("true");
      expect(within(container).getByRole("link", { name: /โตเกียว/ }).textContent).toContain("3–7 Apr");
    } finally {
      localeCookie = undefined;
    }
  });

  it("puts archived Trips in their own group last, with the archived pill (SUC-46)", async () => {
    listMyTrips.mockResolvedValueOnce([
      card({ id: "kept", name: "เชียงใหม่", archived: true, phase: "trip" }),
      card({ id: "live", name: "โตเกียว", phase: "trip" }),
    ]);
    const { container } = render(await HomePage(home()));
    const headings = within(container).getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.at(-1)).toBe(strings.tripLifecycle.archived.group);
    const archivedSection = within(container).getByRole("region", { name: strings.tripLifecycle.archived.group });
    const kept = within(archivedSection).getByRole("link", { name: /เชียงใหม่/ });
    expect(kept.textContent).toContain(strings.tripLifecycle.archived.pill);
    expect(within(archivedSection).queryByRole("link", { name: /โตเกียว/ })).toBeNull();
  });

  it("says the Trip was deleted after a delete, and not otherwise", async () => {
    render(await HomePage(home({ deletedTrip: "1" })));
    expect(await screen.findByText(strings.tripLifecycle.toast.deleted)).toBeTruthy();
    cleanup();
    render(await HomePage(home()));
    expect(screen.queryByText(strings.tripLifecycle.toast.deleted)).toBeNull();
  });
});
