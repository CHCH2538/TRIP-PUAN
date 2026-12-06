import { describe, expect, it } from "vitest";
import { dateLabel, formatDate, formatDateRange, formatDayTime, formatTime } from "./dates";

describe("formatDate", () => {
  it("Thai: day and short Thai month, as today", () => {
    expect(formatDate("2027-04-03", "th")).toBe("3 เม.ย.");
  });

  it("English: day and short month", () => {
    expect(formatDate("2027-04-03", "en")).toBe("3 Apr");
    expect(formatDate("2027-09-30", "en")).toBe("30 Sep");
  });
});

describe("formatDateRange", () => {
  it.each([
    ["2027-04-03", "2027-04-03", "3 เม.ย.", "3 Apr"],
    ["2027-04-03", "2027-04-07", "3–7 เม.ย.", "3–7 Apr"],
    ["2027-03-28", "2027-04-02", "28 มี.ค. – 2 เม.ย.", "28 Mar – 2 Apr"],
    ["2026-12-30", "2027-01-02", "30 ธ.ค. 2569 – 2 ม.ค. 2570", "30 Dec 2026 – 2 Jan 2027"],
  ])("%s to %s: Thai %s, English %s", (start, end, thai, english) => {
    expect(formatDateRange(start, end, "th")).toBe(thai);
    expect(formatDateRange(start, end, "en")).toBe(english);
  });
});

describe("dateLabel", () => {
  it("Thai keeps the Buddhist-era year; English has the Gregorian year", () => {
    expect(dateLabel("2027-04-03", "th")).toBe("3 เม.ย. 2570");
    expect(dateLabel("2027-04-03", "en")).toBe("3 Apr 2027");
  });

  it.each(["", "2027-04", "2027-02-30"])("nothing for %j", (value) => {
    expect(dateLabel(value, "en")).toBeUndefined();
    expect(dateLabel(value, "th")).toBeUndefined();
  });
});

describe("formatTime", () => {
  // 07:32 UTC is 14:32 in Bangkok; 18:30 UTC is already the next day there.
  it("today: the Bangkok time only", () => {
    expect(formatTime("2027-01-03T07:32:00Z", "2027-01-03", "th")).toBe("14:32\u00a0น.");
    expect(formatTime("2027-01-03T07:32:00Z", "2027-01-03", "en")).toBe("14:32");
  });

  it("another day: the Bangkok day, then the time", () => {
    expect(formatTime("2027-01-03T18:30:00Z", "2027-01-10", "th")).toBe("4 ม.ค. 01:30\u00a0น.");
    expect(formatTime("2027-01-03T18:30:00Z", "2027-01-10", "en")).toBe("4 Jan, 01:30");
  });
});

describe("formatDayTime (SUC-62)", () => {
  it("always writes the day, in Bangkok time", () => {
    expect(formatDayTime("2026-12-06T07:30:00Z", "th")).toBe("6 ธ.ค. 14:30\u00a0น.");
    expect(formatDayTime("2026-12-06T07:30:00Z", "en")).toBe("6 Dec, 14:30");
    expect(formatDayTime(new Date().toISOString(), "en")).toMatch(/^\d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/);
  });
});
