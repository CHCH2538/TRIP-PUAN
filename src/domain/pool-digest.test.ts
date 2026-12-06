import { describe, expect, it } from "vitest";
import { countOutflows, digestDayOf, digestWindow, outflowTotal, takeBackCount } from "./pool-digest";

// SUC-84, ADR 0009 section 7 and tests 26 and 27: what the daily Pool digest counts, and its window.
const at = (iso: string) => ({ $createdAt: iso });
const DAY = "2027-01-15";
// 20:00 Bangkok is 13:00 UTC. The window is 20:00 on the 14th to 20:00 on the 15th.
const IN_WINDOW = "2027-01-15T05:00:00.000Z";

describe("digestWindow", () => {
  it("runs from 20:00 Bangkok the day before to 20:00 Bangkok on the day", () => {
    const { start, end } = digestWindow(DAY);
    expect(start.toISOString()).toBe("2027-01-14T13:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-15T13:00:00.000Z");
  });
});

describe("digestDayOf", () => {
  it("is the day whose 20:00 cut-off came last, however late the job started", () => {
    expect(digestDayOf(new Date("2027-01-15T13:00:00.000Z"))).toBe("2027-01-15"); // 20:00 sharp
    expect(digestDayOf(new Date("2027-01-15T13:59:59.000Z"))).toBe("2027-01-15"); // an hour late
    expect(digestDayOf(new Date("2027-01-15T17:30:00.000Z"))).toBe("2027-01-15"); // 00:30 the next day in Bangkok
    expect(digestDayOf(new Date("2027-01-15T12:59:59.000Z"))).toBe("2027-01-14"); // 19:59 is still the day before's
  });
});

describe("countOutflows: the window (test 27)", () => {
  const count = (iso: string, day = DAY) => countOutflows({ expenses: [at(iso)], repayments: [] }, day).expenseCount;

  it("counts a record made at 19:59:59, not one made at 20:00:00, which belongs to tomorrow's digest", () => {
    expect(count("2027-01-15T12:59:59.000Z")).toBe(1);
    expect(count("2027-01-15T13:00:00.000Z")).toBe(0);
    expect(count("2027-01-15T13:00:00.000Z", "2027-01-16")).toBe(1);
  });

  it("counts a record made at 20:00:00 the day before, not one a moment earlier", () => {
    expect(count("2027-01-14T13:00:00.000Z")).toBe(1);
    expect(count("2027-01-14T12:59:59.999Z")).toBe(0);
  });

  it("goes by when the record was made: a back-dated 'date spent' changes nothing", () => {
    const backDated = { ...at(IN_WINDOW), spentOn: "2026-12-01" };
    expect(countOutflows({ expenses: [backDated], repayments: [] }, DAY).expenseCount).toBe(1);
  });
});

describe("countOutflows: the kinds (test 26)", () => {
  it("counts Pool expenses, pay-backs, and one take-back per takeBackId", () => {
    const counts = countOutflows(
      {
        expenses: [at(IN_WINDOW), at(IN_WINDOW)],
        repayments: [at(IN_WINDOW), { ...at(IN_WINDOW), takeBackId: "tb1" }, { ...at(IN_WINDOW), takeBackId: "tb1" }, { ...at(IN_WINDOW), takeBackId: "tb2" }],
      },
      DAY,
    );
    expect(counts).toEqual({ expenseCount: 2, payBackCount: 1, takeBackCount: 2 });
    expect(outflowTotal(counts)).toBe(5);
  });

  it("counts nothing for a day with no records", () => {
    expect(outflowTotal(countOutflows({ expenses: [], repayments: [] }, DAY))).toBe(0);
  });
});

describe("takeBackCount", () => {
  it("is one per takeBackId, however many repayment rows the take-back wrote, and a pay-back row is none", () => {
    expect(takeBackCount([{ takeBackId: "a" }, { takeBackId: "a" }, { takeBackId: "a" }, { takeBackId: "b" }, {}, { takeBackId: null }])).toBe(2);
    expect(takeBackCount([])).toBe(0);
  });
});
