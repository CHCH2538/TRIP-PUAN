// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { homeProps } from "./home-fixtures";
import { TripHomeHero, type TripHomeHeroProps } from "./trip-home-hero";

afterEach(cleanup);

const base = homeProps();

function renderHero(props: Partial<TripHomeHeroProps> = {}) {
  return render(
    <TripHomeHero
      trip={base.trip}
      phaseInfo={base.phaseInfo}
      isCreator={false}
      isMoneyHolder={false}
      tripsHref="/"
      settingsHref="/trips/t1/settings"
      {...props}
    />,
  );
}

describe("TripHomeHero", () => {
  it("names the Trip in the h1, as a switcher back to My Trips", () => {
    renderHero();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("โตเกียว 5 วัน");
    expect(screen.getByRole("link", { name: "สลับทริป ตอนนี้: โตเกียว 5 วัน" }).getAttribute("href")).toBe("/");
    expect(screen.getByText("โตเกียว · 3–7 เม.ย. · 6 คน")).toBeTruthy();
  });

  // SUC-102: the Pool wallet's figures live on the กองกลาง tab (pool-figures.ts); the hero is the header only.
  it.each([
    [{ phase: "pre-trip", daysToStart: 120 }],
    [{ phase: "trip", day: 4, days: 5 }],
    [{ phase: "settling" }],
    [{ phase: "closed", closedOn: "2027-04-12" }],
  ] as const)("%j: no Pool wallet figures, bar or Balance in the hero", (phaseInfo) => {
    renderHero({ phaseInfo });
    expect(screen.queryByText("กองกลาง")).toBeNull();
    expect(screen.queryByText("กองกลางเหลือ")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText("ยอดของฉัน")).toBeNull();
    expect(document.body.textContent).not.toContain("฿");
  });

  it("closed: the chip says when it closed and the gear is gone", () => {
    renderHero({ phaseInfo: { phase: "closed", closedOn: "2027-04-12" }, isCreator: true });
    expect(screen.getByText(/^ปิดทริปแล้ว 12/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ตั้งค่าทริป" })).toBeNull();
  });

  it("the เพิ่มรายจ่าย button is a full-width solid block to ?add=1 under the header, shown when it is given an href", () => {
    renderHero({ addExpenseHref: "/trips/t1?add=1" });
    const add = screen.getByRole("link", { name: "เพิ่มรายจ่าย" });
    expect(add.getAttribute("href")).toBe("/trips/t1?add=1");
    // The id is where focus comes back to when the sheet closes.
    expect(add.id).toBe("add-expense");
    expect(add.querySelector("svg")).toBeTruthy();
    // Bold and clear on every Trip colour (the owner, SUC-113): never the outline of a secondary button.
    for (const name of ["w-full", "shadow-offset"]) expect(add.className.split(" ")).toContain(name);
    expect(add.style.background).toBe("rgb(10, 15, 44)");
    expect(add.style.color).toBe("rgb(244, 239, 230)");
    cleanup();
    renderHero({ addExpenseHref: "/s?side=new", addExpenseLabel: "Add spending" });
    expect(screen.getByRole("link", { name: "Add spending" })).toBeTruthy();
    cleanup();
    renderHero();
    expect(screen.queryByRole("link", { name: "เพิ่มรายจ่าย" })).toBeNull();
  });

  it("turns the switcher's chevron and the gear on press and while the next screen loads", () => {
    renderHero({ isCreator: true });
    const switcher = screen.getByRole("link", { name: "สลับทริป ตอนนี้: โตเกียว 5 วัน" });
    expect(switcher.className).toContain("group");
    const chevron = switcher.querySelector("svg")!.parentElement!.getAttribute("class")!;
    expect(chevron).toContain("group-active:rotate-180");
    expect(chevron).toContain("data-[pending]:rotate-180");
    expect(chevron).toContain("motion-reduce:transition-none");
    const gear = screen.getByRole("link", { name: "ตั้งค่าทริป" });
    expect(gear.querySelector("svg")!.parentElement!.getAttribute("class")).toContain("data-[pending]:rotate-60");
  });

  it("keeps the switcher and the gear clear of LINE's header, and rings the gear so it reads as a button (SUC-73)", () => {
    renderHero({ isCreator: true });
    const row = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(row.className).toContain("pt-5");
    const gear = screen.getByRole("link", { name: "ตั้งค่าทริป" });
    expect(row.contains(gear)).toBe(true);
    expect(gear.className).toContain("border-2");
    expect(gear.className).toContain("border-current");
    expect(gear.className).not.toContain("border-0");
  });

  it("shows the gear to the Trip creator and the badge to the Money holder", () => {
    renderHero({ isCreator: true, isMoneyHolder: true });
    expect(screen.getByRole("link", { name: "ตั้งค่าทริป" }).getAttribute("href")).toBe("/trips/t1/settings");
    expect(screen.getByText("คนถือเงิน")).toBeTruthy();
  });

  it("says tomorrow instead of 1 day", () => {
    renderHero({ phaseInfo: { phase: "pre-trip", daysToStart: 1 } });
    expect(screen.getByText("ก่อนเดินทาง · พรุ่งนี้")).toBeTruthy();
  });
});

// SUC-63 item 7: the place is what the Trip creator typed (a required field, no default), so it is
// never translated. In English everything around it is English: the dates, the joiners, "people".
describe("TripHomeHero in English: the destination line", () => {
  const renderEnglish = (destination: string) =>
    render(
      <StringsProvider locale="en" strings={en}>
        <TripHomeHero
          trip={{ ...base.trip, destination, startDate: "2026-12-18", endDate: "2026-12-24" }}
          phaseInfo={base.phaseInfo}
          isCreator={false}
          isMoneyHolder={false}
          tripsHref="/"
          settingsHref="/trips/t1/settings"
        />
      </StringsProvider>,
    );

  it("keeps a destination typed in Thai exactly as typed, with English around it", () => {
    renderEnglish("ริโอ");
    expect(screen.getByText("ริโอ · 18–24 Dec · 6 people")).toBeTruthy();
  });

  it("keeps a destination typed in English as typed", () => {
    renderEnglish("Rio de Janeiro");
    expect(screen.getByText("Rio de Janeiro · 18–24 Dec · 6 people")).toBeTruthy();
  });
});
