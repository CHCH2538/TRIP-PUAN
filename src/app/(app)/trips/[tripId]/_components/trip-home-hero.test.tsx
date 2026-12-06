// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { POOL_PRE, homeProps } from "./home-fixtures";
import { TripHomeHero, type TripHomeHeroProps } from "./trip-home-hero";

afterEach(cleanup);

const base = homeProps();

function renderHero(props: Partial<TripHomeHeroProps> = {}) {
  return render(
    <TripHomeHero
      trip={base.trip}
      phaseInfo={base.phaseInfo}
      pool={POOL_PRE}
      balance={null}
      isCreator={false}
      isMoneyHolder={false}
      tripsHref="/"
      settingsHref="/trips/t1/settings"
      {...props}
    />,
  );
}

const bar = () => screen.queryByRole("progressbar");

describe("TripHomeHero", () => {
  it("names the Trip in the h1, as a switcher back to My Trips", () => {
    renderHero();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("โตเกียว 5 วัน");
    expect(screen.getByRole("link", { name: "สลับทริป ตอนนี้: โตเกียว 5 วัน" }).getAttribute("href")).toBe("/");
    expect(screen.getByText("โตเกียว · 3–7 เม.ย. · 6 คน")).toBeTruthy();
  });

  it("pre-trip: the Pool wallet with collected against the target", () => {
    renderHero();
    expect(screen.getByText("ก่อนเดินทาง · อีก 120 วัน")).toBeTruthy();
    expect(screen.getByText("กองกลาง")).toBeTruthy();
    expect(screen.getByText("เก็บแล้ว ฿40,000 จากเป้า ฿60,000")).toBeTruthy();
    expect(bar()?.getAttribute("aria-valuenow")).toBe("67");
    // The bar has its own short name: the amounts are in the line under it, read once (C-24).
    expect(bar()?.getAttribute("aria-label")).toBe("เก็บเงินเข้ากองกลาง");
  });

  it("pre-trip with no Collection: no bar, says no money yet", () => {
    renderHero({ pool: { ...POOL_PRE, walletSatang: 0, collectedSatang: 0, targetSatang: 0 } });
    expect(bar()).toBeNull();
    expect(screen.getByText("ยังไม่มีเงินเข้า")).toBeTruthy();
  });

  // SUC-63: a Pool expense before the Trip starts can already leave a Shortfall. The hero says so,
  // the same way the Trip phase does, while the wallet stays at ฿0.
  it("pre-trip with a Shortfall and no target: says no money yet and the Shortfall", () => {
    renderHero({
      pool: { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 15_000, shortfallSatang: 15_000 },
    });
    expect(screen.getByText("ยังไม่มีเงินเข้า · ขาด ฿150")).toBeTruthy();
    expect(bar()).toBeNull();
  });

  it("pre-trip with a Shortfall and a target: collected of target, the Shortfall, and the collected bar", () => {
    renderHero({
      pool: { walletSatang: 0, collectedSatang: 0, targetSatang: 6_000_000, spentSatang: 15_000, shortfallSatang: 15_000 },
    });
    expect(screen.getByText("เก็บแล้ว ฿0 จากเป้า ฿60,000 · ขาด ฿150")).toBeTruthy();
    expect(bar()?.getAttribute("aria-valuenow")).toBe("0");
    expect(bar()?.getAttribute("aria-label")).toBe("เก็บเงินเข้ากองกลาง");
  });

  it("clamps an overpaid target to a full bar", () => {
    renderHero({ pool: { ...POOL_PRE, collectedSatang: 6_500_000, walletSatang: 6_500_000 } });
    expect(bar()?.getAttribute("aria-valuenow")).toBe("100");
  });

  it("trip: what is left, spent of collected, and the Shortfall in words", () => {
    renderHero({
      phaseInfo: { phase: "trip", day: 4, days: 5 },
      pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 },
    });
    expect(screen.getByText("ระหว่างทริป · วันที่ 4 จาก 5")).toBeTruthy();
    expect(screen.getByText("กองกลางเหลือ")).toBeTruthy();
    expect(screen.getByText("ใช้ไป ฿63,240 จาก ฿60,000 · ขาด ฿3,240")).toBeTruthy();
    expect(bar()?.getAttribute("aria-valuenow")).toBe("100");
    expect(bar()?.getAttribute("aria-label")).toBe("ใช้เงินกองกลาง");
  });

  it("settling: my Balance with a sign and a word", () => {
    renderHero({ phaseInfo: { phase: "settling" }, balance: { satang: -77_000, hasShares: true } });
    expect(screen.getByText("ยอดของฉัน")).toBeTruthy();
    expect(screen.getByText("ต้องจ่าย")).toBeTruthy();
    renderHero({ phaseInfo: { phase: "settling" }, balance: { satang: 108_000, hasShares: true } });
    expect(screen.getByText("ได้คืน")).toBeTruthy();
    expect(document.body.textContent).toContain("+฿1,080");
  });

  it("settling without a Balance falls back to the Pool wallet", () => {
    renderHero({ phaseInfo: { phase: "settling" }, pool: { ...POOL_PRE, collectedSatang: 6_000_000 } });
    expect(screen.getByText("ช่วงเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByText("กองกลางเหลือ")).toBeTruthy();
  });

  it("closed: the date and everyone at ฿0, no gear", () => {
    renderHero({ phaseInfo: { phase: "closed", closedOn: "2027-04-12" }, isCreator: true });
    expect(screen.getByText("ปิดทริปแล้ว 12 เม.ย.")).toBeTruthy();
    expect(screen.getByText("ทุกคนเหลือ ฿0")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ตั้งค่าทริป" })).toBeNull();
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
          pool={POOL_PRE}
          balance={null}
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
