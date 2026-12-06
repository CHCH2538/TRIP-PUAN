// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";
import { TripTabs, tripTabItems } from "./trip-tabs";

vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));

afterEach(cleanup);

const labels = getStrings().tripHome.tabs;

describe("tripTabItems", () => {
  it("Pre-trip and Trip: ของฉัน, กองกลาง, แผน, สมาชิก, each to its own screen", () => {
    for (const phase of ["pre-trip", "trip"] as const) {
      const items = tripTabItems({ tripId: "t1", phase, current: "pool", labels });
      expect(items.map((i) => [i.label, i.href])).toEqual([
        ["ของฉัน", "/trips/t1"],
        ["กองกลาง", "/trips/t1/pool-log"],
        ["แผน", "/trips/t1/itinerary"],
        ["สมาชิก", "/trips/t1/members"],
      ]);
    }
  });

  it("Settling and Closed: no แผน", () => {
    for (const phase of ["settling", "closed"] as const) {
      const items = tripTabItems({ tripId: "t1", phase, current: "mine", labels });
      expect(items.map((i) => i.label)).toEqual(["ของฉัน", "กองกลาง", "สมาชิก"]);
    }
  });

  it("marks only the current tab, and puts the approvals count on ของฉัน only", () => {
    const items = tripTabItems({ tripId: "t1", phase: "trip", current: "plan", approvalsCount: 3, labels });
    expect(items.filter((i) => i.current).map((i) => i.label)).toEqual(["แผน"]);
    expect(items.filter((i) => i.count).map((i) => [i.label, i.count])).toEqual([["ของฉัน", 3]]);
  });

  it("encodes the Trip ID in every link", () => {
    const items = tripTabItems({ tripId: "a/b", phase: "trip", current: "mine", labels });
    expect(items.map((i) => i.href)).toEqual(["/trips/a%2Fb", "/trips/a%2Fb/pool-log", "/trips/a%2Fb/itinerary", "/trips/a%2Fb/members"]);
  });
});

describe("TripTabs", () => {
  it("renders the Trip menu with the current tab marked", () => {
    render(<TripTabs tripId="t1" phase="settling" current="members" />);
    const nav = screen.getByRole("navigation", { name: "เมนูทริป" });
    expect(within(nav).getAllByRole("link")).toHaveLength(3);
    expect(within(nav).getByRole("link", { name: "สมาชิก" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "ของฉัน" }).getAttribute("aria-current")).toBeNull();
  });
});
