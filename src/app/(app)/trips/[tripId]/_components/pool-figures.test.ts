import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { en } from "@/strings/en";
import type { HomePool } from "./types";
import { poolTabFigures } from "./pool-figures";

const t = getStrings().tripHome;
const pool = (overrides: Partial<HomePool> = {}): HomePool => ({
  walletSatang: 180_000,
  collectedSatang: 300_000,
  targetSatang: 1_500_000,
  spentSatang: 120_000,
  shortfallSatang: 0,
  ...overrides,
});

describe("poolTabFigures", () => {
  it("Pre-trip: what is collected of the target, with a progress bar", () => {
    const f = poolTabFigures({ phase: "pre-trip", daysToStart: 30 }, pool({ walletSatang: 300_000, spentSatang: 0 }), t, "th");
    expect(f).toMatchObject({ label: "กองกลาง", satang: 300_000, sub: "เก็บแล้ว ฿3,000 จากเป้า ฿15,000", progress: { value: 20 } });
  });

  it("Pre-trip with no Collection: the empty line, no bar", () => {
    const f = poolTabFigures({ phase: "pre-trip", daysToStart: 30 }, pool({ targetSatang: 0, collectedSatang: 0, walletSatang: 0 }), t, "th", "ยังไม่มีรอบเก็บเงิน");
    expect(f.progress).toBeUndefined();
    expect(f.sub).toBe("ยังไม่มีรอบเก็บเงิน");
  });

  it.each([
    ["Trip", { phase: "trip" as const, day: 2, days: 5 }],
    ["Settling", { phase: "settling" as const }],
    ["Closed", { phase: "closed" as const, closedOn: "2027-04-20" }],
  ])("%s: what is left and what was spent, never a Balance or the Closed line", (_name, info) => {
    const f = poolTabFigures(info, pool(), t, "th");
    expect(f).toMatchObject({ label: "กองกลางเหลือ", satang: 180_000, sub: "ใช้ไป ฿1,200 จาก ฿3,000", progress: { value: 40 } });
    expect(f.value).toBeUndefined();
    expect(f.plus).toBeUndefined();
  });

  it("adds the Shortfall to the line, and fills the bar", () => {
    const f = poolTabFigures({ phase: "trip", day: 1, days: 5 }, pool({ walletSatang: 0, spentSatang: 450_000, shortfallSatang: 150_000 }), t, "th");
    expect(f.sub).toBe("ใช้ไป ฿4,500 จาก ฿3,000 · ขาด ฿1,500");
    expect(f.progress?.value).toBe(100);
  });

  it("speaks English from the English catalogue", () => {
    const f = poolTabFigures({ phase: "trip", day: 1, days: 5 }, pool(), en.tripHome, "en");
    expect(f.label).toBe(en.tripHome.hero.poolLeft);
    expect(f.sub).toContain("฿1,200");
  });

  it("a Closed Trip's Pool tab shows no shortfall, even when the Pool once fell short", () => {
    const f = poolTabFigures({ phase: "closed", closedOn: "2026-03-20" }, pool({ walletSatang: 0, spentSatang: 450_000, shortfallSatang: 150_000 }), t, "th");
    expect(f.sub).not.toContain("1,500");
    expect(f.sub).not.toContain("ขาด");
  });
});
