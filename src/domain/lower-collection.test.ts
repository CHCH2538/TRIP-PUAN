import { describe, expect, it } from "vitest";
import { lowerAllSummary, lowerOneExtra } from "./lower-collection";

const baht = (n: number) => n * 100;
const member = (owed: number, paid = 0) => ({ owedSatang: baht(owed), paidSatang: baht(paid) });

// SUC-106: what lowering a Collection for everyone does, worked out from the rows on screen. Counts and
// satang only; the server decides the real result (ADR 0011).
describe("lowerAllSummary", () => {
  it("works out the totals: everyone at the old amount comes down to the new one", () => {
    const rows = Array.from({ length: 6 }, () => member(4_000));
    expect(lowerAllSummary(rows, baht(3_000))).toEqual({
      oldTotalSatang: baht(24_000),
      newTotalSatang: baht(18_000),
      extraCount: 0,
      extraSatang: null,
      keptCount: 0,
    });
  });

  it("an own amount at or below the new one stays, and exempt Members (฿0) count among them", () => {
    const s = lowerAllSummary([member(4_000), member(3_500), member(3_000), member(0), member(5_000)], baht(3_000));
    // 4,000, 3,500 and 5,000 come down to 3,000; 3,000 and 0 stay.
    expect(s.oldTotalSatang).toBe(baht(4_000 + 3_500 + 3_000 + 0 + 5_000));
    expect(s.newTotalSatang).toBe(baht(3_000 + 3_000 + 3_000 + 0 + 3_000));
    expect(s.keptCount).toBe(2);
  });

  it("counts who paid more than they now owe, with the extra when it is the same for all of them", () => {
    const s = lowerAllSummary([member(4_000, 4_000), member(4_000, 4_000), member(4_000, 1_000), member(4_000)], baht(3_000));
    expect(s.extraCount).toBe(2);
    expect(s.extraSatang).toBe(baht(1_000));
  });

  it("gives no single extra when the extras differ", () => {
    const s = lowerAllSummary([member(4_000, 4_000), member(4_000, 3_500)], baht(3_000));
    expect(s.extraCount).toBe(2);
    expect(s.extraSatang).toBeNull();
  });

  it("a part payment at or below the new amount is not paid more", () => {
    const s = lowerAllSummary([member(4_000, 3_000), member(4_000, 2_000)], baht(3_000));
    expect(s.extraCount).toBe(0);
    expect(s.extraSatang).toBeNull();
  });

  it("measures the extra against what a Member will owe, not against the Collection", () => {
    // Owes 2,000 (own amount), paid 2,500, new 3,000: they stay at 2,000, so the extra is 500.
    const s = lowerAllSummary([member(2_000, 2_500)], baht(3_000));
    expect(s).toMatchObject({ extraCount: 1, extraSatang: baht(500), keptCount: 1 });
  });

  it("keeps satang exact", () => {
    const s = lowerAllSummary([{ owedSatang: 400_050, paidSatang: 400_050 }], 300_025);
    expect(s.newTotalSatang).toBe(300_025);
    expect(s.extraSatang).toBe(100_025);
  });
});

describe("lowerOneExtra", () => {
  it("is what the Member paid above their new amount, or null when they paid no more than it", () => {
    expect(lowerOneExtra(baht(4_000), baht(0))).toBe(baht(4_000));
    expect(lowerOneExtra(baht(1_000), baht(2_500))).toBeNull();
    expect(lowerOneExtra(baht(2_500), baht(2_500))).toBeNull();
    expect(lowerOneExtra(0, 0)).toBeNull();
  });
});
