import { describe, expect, it } from "vitest";
import { MAX_MONTHLY_COLLECTIONS, monthlyCollections, monthlyDueDate, planCadence, weeklyDueDate } from "./monthly-collections";

const plan = (input: Partial<Parameters<typeof monthlyCollections>[0]>) =>
  monthlyCollections({ firstDueDate: "2027-01-05", amountSatang: 50_000, untilDate: null, targetSatang: null, ...input });

const dates = (result: ReturnType<typeof monthlyCollections>) => (result.ok ? result.collections.map((c) => c.dueDate) : result.problem);
const amounts = (result: ReturnType<typeof monthlyCollections>) => (result.ok ? result.collections.map((c) => c.amountSatang) : result.problem);

describe("monthlyDueDate", () => {
  it("keeps the same day each month, across the year end", () => {
    expect([0, 1, 11, 12].map((n) => monthlyDueDate("2026-12-05", n))).toEqual(["2026-12-05", "2027-01-05", "2027-11-05", "2027-12-05"]);
  });

  it("moves a day the month doesn't have to its last day, then goes back to it", () => {
    expect([0, 1, 2, 3, 4].map((n) => monthlyDueDate("2027-01-31", n))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });

  it("gives 29 Feb in a leap year", () => {
    expect(monthlyDueDate("2028-01-30", 1)).toBe("2028-02-29");
  });
});

describe("monthlyCollections", () => {
  it("asks ฿500 a month until the last date, that date included", () => {
    const result = plan({ untilDate: "2027-04-05" });
    expect(dates(result)).toEqual(["2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05"]);
    expect(amounts(result)).toEqual([50_000, 50_000, 50_000, 50_000]);
  });

  it("stops the day before a month's due date when the last date falls before it", () => {
    expect(dates(plan({ untilDate: "2027-04-04" }))).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"]);
  });

  it("asks until each Member reaches the target, the last month only for what is left", () => {
    const result = plan({ targetSatang: 120_000 });
    expect(dates(result)).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"]);
    expect(amounts(result)).toEqual([50_000, 50_000, 20_000]);
  });

  it("makes exactly target ÷ amount months when the target divides evenly", () => {
    expect(amounts(plan({ targetSatang: 300_000 }))).toEqual([50_000, 50_000, 50_000, 50_000, 50_000, 50_000]);
  });

  it("makes one smaller Collection when the target is below the monthly amount", () => {
    expect(amounts(plan({ targetSatang: 30_000 }))).toEqual([30_000]);
  });

  it("ends at whichever stop comes first: the last date", () => {
    expect(amounts(plan({ untilDate: "2027-02-28", targetSatang: 300_000 }))).toEqual([50_000, 50_000]);
  });

  it("ends at whichever stop comes first: the target", () => {
    expect(amounts(plan({ untilDate: "2027-12-31", targetSatang: 100_000 }))).toEqual([50_000, 50_000]);
  });

  it("adds up to the target exactly, in whole satang", () => {
    const result = plan({ amountSatang: 33_333, targetSatang: 100_000 });
    expect(amounts(result)).toEqual([33_333, 33_333, 33_333, 1]);
  });

  it("makes one Collection when the last date is the first due date", () => {
    expect(dates(plan({ untilDate: "2027-01-05" }))).toEqual(["2027-01-05"]);
  });

  it("needs a last date, a target, or both", () => {
    expect(plan({})).toEqual({ ok: false, problem: { path: "stop", code: "required" } });
  });

  it("refuses a last date before the first due date", () => {
    expect(plan({ untilDate: "2027-01-04" })).toEqual({ ok: false, problem: { path: "untilDate", code: "before_first" } });
  });

  it(`makes up to ${MAX_MONTHLY_COLLECTIONS} and refuses a longer plan, never cutting it short`, () => {
    const longest = plan({ untilDate: monthlyDueDate("2027-01-05", MAX_MONTHLY_COLLECTIONS - 1) });
    expect(longest.ok && longest.collections.length).toBe(MAX_MONTHLY_COLLECTIONS);
    expect(plan({ untilDate: monthlyDueDate("2027-01-05", MAX_MONTHLY_COLLECTIONS) })).toEqual({ ok: false, problem: { path: "stop", code: "too_many" } });
    expect(plan({ amountSatang: 1, targetSatang: 1_000_000 })).toEqual({ ok: false, problem: { path: "stop", code: "too_many" } });
  });

  it("throws on amounts and dates the form should never send", () => {
    expect(() => plan({ amountSatang: 0, untilDate: "2027-02-05" })).toThrow(RangeError);
    expect(() => plan({ amountSatang: 1.5, untilDate: "2027-02-05" })).toThrow(TypeError);
    expect(() => plan({ targetSatang: 0 })).toThrow(RangeError);
    expect(() => plan({ firstDueDate: "2027-02-30", untilDate: "2027-03-05" })).toThrow(RangeError);
    expect(() => plan({ untilDate: "next month" })).toThrow(RangeError);
  });
});

// SUC-111: weekly plans.
describe("weeklyDueDate", () => {
  it("steps 7 days, across months and years", () => {
    expect(weeklyDueDate("2027-01-01", 0)).toBe("2027-01-01");
    expect(weeklyDueDate("2027-01-29", 1)).toBe("2027-02-05");
    expect(weeklyDueDate("2027-12-31", 1)).toBe("2028-01-07");
    expect(weeklyDueDate("2028-02-26", 1)).toBe("2028-03-04");
  });
});

describe("weekly monthlyCollections", () => {
  const weekly = (over: Partial<Parameters<typeof monthlyCollections>[0]> = {}) =>
    monthlyCollections({ cadence: "weekly", firstDueDate: "2027-01-01", amountSatang: 50_000, untilDate: null, targetSatang: null, ...over });

  it("asks every week until the last date", () => {
    const plan = weekly({ untilDate: "2027-01-29" });
    expect(plan).toEqual({
      ok: true,
      collections: ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"].map((dueDate) => ({ dueDate, amountSatang: 50_000 })),
    });
  });

  it("stops at the target, the last week asking only what's left", () => {
    const plan = weekly({ targetSatang: 120_000 });
    expect(plan).toEqual({
      ok: true,
      collections: [
        { dueDate: "2027-01-01", amountSatang: 50_000 },
        { dueDate: "2027-01-08", amountSatang: 50_000 },
        { dueDate: "2027-01-15", amountSatang: 20_000 },
      ],
    });
  });

  it("refuses more than 24 weeks", () => {
    expect(weekly({ untilDate: weeklyDueDate("2027-01-01", 23) })).toMatchObject({ ok: true, collections: { length: 24 } });
    expect(weekly({ untilDate: weeklyDueDate("2027-01-01", 24) })).toEqual({ ok: false, problem: { path: "stop", code: "too_many" } });
  });
});

describe("planCadence", () => {
  it("reads 7-day gaps as weekly and month gaps as monthly", () => {
    expect(planCadence(["2027-01-01", "2027-01-08"])).toBe("weekly");
    expect(planCadence(["2027-01-15", "2027-01-08", "2027-01-01"])).toBe("weekly");
    expect(planCadence(["2027-01-31", "2027-02-28", "2027-03-31"])).toBe("monthly");
    expect(planCadence(["2027-01-01"])).toBe("monthly");
    expect(planCadence([])).toBe("monthly");
  });
});
