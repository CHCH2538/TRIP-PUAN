import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysIn, monthOf, monthsBetween, monthWeeks, pickDay } from "./date-range";

describe("pickDay (the range picker's taps, SUC-88)", () => {
  const none = { start: "", end: "" };

  it("the first tap sets the start", () => {
    expect(pickDay(none, "2026-12-28")).toEqual({ start: "2026-12-28", end: "" });
  });

  it("a tap after the start sets the end", () => {
    expect(pickDay({ start: "2026-12-28", end: "" }, "2027-01-02")).toEqual({ start: "2026-12-28", end: "2027-01-02" });
  });

  it("the same day twice makes a one-day range", () => {
    expect(pickDay({ start: "2026-12-31", end: "" }, "2026-12-31")).toEqual({ start: "2026-12-31", end: "2026-12-31" });
  });

  it("a tap before the start moves the start there, and the end stays empty", () => {
    expect(pickDay({ start: "2026-12-28", end: "" }, "2026-12-20")).toEqual({ start: "2026-12-20", end: "" });
  });

  it("once both are set, any tap starts a new range", () => {
    const range = { start: "2026-12-28", end: "2027-01-02" };
    expect(pickDay(range, "2026-12-30")).toEqual({ start: "2026-12-30", end: "" });
    expect(pickDay(range, "2026-12-01")).toEqual({ start: "2026-12-01", end: "" });
    expect(pickDay(range, "2026-12-28")).toEqual({ start: "2026-12-28", end: "" });
  });
});

describe("daysIn", () => {
  it("counts both ends", () => {
    expect(daysIn("2026-12-28", "2027-01-02")).toBe(6);
    expect(daysIn("2026-12-31", "2026-12-31")).toBe(1);
    expect(daysIn("2027-04-03", "2027-04-07")).toBe(5);
  });
});

describe("addDays and addMonths", () => {
  it("cross months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 7)).toBe("2028-03-06");
  });

  it("a month move keeps the day, or stops at the month's last day", () => {
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonths("2027-01-10", -1)).toBe("2026-12-10");
  });
});

describe("months", () => {
  it("monthOf is the date's YYYY-MM", () => {
    expect(monthOf("2026-12-28")).toBe("2026-12");
  });

  it("monthsBetween lists every month from the first to the last", () => {
    expect(monthsBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthsBetween("2027-03", "2027-03")).toEqual(["2027-03"]);
  });

  it("monthWeeks lays a month out in weeks that start on Sunday", () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const weeks = monthWeeks("2026-12");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks[4]).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null]);
    // February 2026 starts on a Sunday: exactly four weeks.
    expect(monthWeeks("2026-02")).toHaveLength(4);
    expect(monthWeeks("2026-02")[0]![0]).toBe("2026-02-01");
    // A leap February.
    expect(monthWeeks("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });
});
