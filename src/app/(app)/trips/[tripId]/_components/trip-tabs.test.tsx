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

  it("marks only the current tab", () => {
    const items = tripTabItems({ tripId: "t1", phase: "trip", current: "plan", labels });
    expect(items.filter((i) => i.current).map((i) => i.label)).toEqual(["แผน"]);
    expect(items.some((i) => i.count)).toBe(false);
  });

  it("puts a badge on ของฉัน and on สมาชิก, never on กองกลาง or แผน", () => {
    const items = tripTabItems({ tripId: "t1", phase: "trip", current: "plan", badges: { mine: 3, members: 2 }, labels });
    expect(items.filter((i) => i.count).map((i) => [i.label, i.count])).toEqual([["ของฉัน", 3], ["สมาชิก", 2]]);
  });

  it("shows only the badge that has a count", () => {
    const items = tripTabItems({ tripId: "t1", phase: "pre-trip", current: "mine", badges: { mine: 0, members: 1 }, labels });
    expect(items.filter((i) => i.count).map((i) => [i.label, i.count])).toEqual([["สมาชิก", 1]]);
  });

  it("shows no badge in the Closed phase", () => {
    const items = tripTabItems({ tripId: "t1", phase: "closed", current: "mine", badges: { mine: 3, members: 2 }, labels });
    expect(items.some((i) => i.count)).toBe(false);
  });

  it("gives each badge its own countLabel", () => {
    const countLabels = { mine: "{count} to approve", members: "{count} {count|item|items} waiting for you" };
    const items = tripTabItems({ tripId: "t1", phase: "trip", current: "mine", badges: { mine: 3, members: 1 }, labels, countLabels });
    expect(items.filter((i) => i.count).map((i) => i.countLabel)).toEqual(["3 to approve", "1 item waiting for you"]);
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

  it("reads each badge out in its own words", () => {
    render(<TripTabs tripId="t1" phase="trip" current="plan" badges={{ mine: 2, members: 1 }} />);
    const nav = screen.getByRole("navigation", { name: "เมนูทริป" });
    expect(within(nav).getByRole("link", { name: /ของฉัน.*2 รายการรออนุมัติ/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /สมาชิก.*1 รายการรอคุณตอบ/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: "กองกลาง" })).toBeTruthy();
  });
});
