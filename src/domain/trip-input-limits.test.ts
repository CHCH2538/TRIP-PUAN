import { describe, expect, it } from "vitest";
import { TRIP_MAX_DAYS, TRIP_YEARS_AHEAD, TRIP_YEARS_BACK, tripDateIssue, tripRangeIssue, tripTextIssue } from "./trip-input-limits";

describe("tripDateIssue (a Trip date's year stays near today's, SUC-93)", () => {
  const TODAY = "2026-12-06";

  it("the window is last year to 3 years ahead", () => {
    expect([TRIP_YEARS_BACK, TRIP_YEARS_AHEAD]).toEqual([1, 3]);
  });

  it.each(["2025-01-01", "2025-12-31", "2026-12-06", "2027-04-03", "2029-12-31"])("passes %s", (date) => {
    expect(tripDateIssue(date, TODAY)).toBeNull();
  });

  it.each(["2024-12-31", "2030-01-01", "0001-01-01", "1999-06-15", "9999-12-31"])("refuses %s as too far", (date) => {
    expect(tripDateIssue(date, TODAY)).toBe("too_far");
  });

  it("goes by the calendar year of today, so the window moves on 1 January", () => {
    expect(tripDateIssue("2025-06-01", "2026-12-31")).toBeNull();
    expect(tripDateIssue("2025-06-01", "2027-01-01")).toBe("too_far");
    expect(tripDateIssue("2030-06-01", "2026-12-31")).toBe("too_far");
    expect(tripDateIssue("2030-06-01", "2027-01-01")).toBeNull();
  });
});

describe("tripRangeIssue (a Trip runs at most 366 days, both ends counted, SUC-93)", () => {
  it("the limit is 366 days", () => {
    expect(TRIP_MAX_DAYS).toBe(366);
  });

  it("passes one day, a week, and exactly 366 days", () => {
    expect(tripRangeIssue("2027-04-03", "2027-04-03")).toBeNull();
    expect(tripRangeIssue("2027-04-03", "2027-04-09")).toBeNull();
    // 2027 has 365 days: 1 Jan 2027 to 1 Jan 2028 is 366 days, both ends counted.
    expect(tripRangeIssue("2027-01-01", "2028-01-01")).toBeNull();
    // 2028 is a leap year: the whole of it is 366 days.
    expect(tripRangeIssue("2028-01-01", "2028-12-31")).toBeNull();
  });

  it("refuses 367 days and more", () => {
    expect(tripRangeIssue("2027-01-01", "2028-01-02")).toBe("too_long");
    expect(tripRangeIssue("2028-01-01", "2029-01-01")).toBe("too_long");
    expect(tripRangeIssue("2026-01-01", "2029-12-31")).toBe("too_long");
  });
});

// Every special character below is written as an escape: none sits in this file as itself.
describe("tripTextIssue (no control or text-direction characters in a Trip's name and destination, SUC-93)", () => {
  it.each([
    ["Thai with tone marks", "เที่ยวญี่ปุ่น ครั้งที่ ๒ ก๊วนเพื่อนซี้"],
    ["a ZWJ emoji (family) and a flag", "ทริปครอบครัว \u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u{1F1EF}\u{1F1F5}"],
    ["an emoji with a variation selector and a skin tone", "ทะเล \u2600\uFE0F \u{1F44B}\u{1F3FD}"],
    ["a zero-width non-joiner", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645"],
    ["ordinary punctuation", "Tokyo & Osaka (5 วัน) - รอบ 2! “ไปกัน” 50% #1 @home, ok?"],
    ["a no-break space", "โตเกียว\u00A05\u00A0วัน"],
    ["Latin with accents, Japanese and Chinese", "Đà Nẵng · 東京 · 北京 · café"],
  ])("passes %s", (_what, text) => {
    expect(tripTextIssue(text)).toBeNull();
  });

  it.each([
    ["a null character", "\u0000"],
    ["a tab", "\u0009"],
    ["a line feed", "\u000A"],
    ["a carriage return", "\u000D"],
    ["an escape", "\u001B"],
    ["a delete", "\u007F"],
    ["a C1 control (next line)", "\u0085"],
    ["a C1 control (the last one)", "\u009F"],
    ["the Arabic letter mark", "\u061C"],
    ["a left-to-right mark", "\u200E"],
    ["a right-to-left mark", "\u200F"],
    ["a left-to-right embedding", "\u202A"],
    ["a right-to-left embedding", "\u202B"],
    ["a pop directional formatting", "\u202C"],
    ["a left-to-right override", "\u202D"],
    ["a right-to-left override", "\u202E"],
    ["a left-to-right isolate", "\u2066"],
    ["a right-to-left isolate", "\u2067"],
    ["a first-strong isolate", "\u2068"],
    ["a pop directional isolate", "\u2069"],
    ["a line separator", "\u2028"],
    ["a paragraph separator", "\u2029"],
    ["a byte order mark (zero-width no-break space)", "\uFEFF"],
    ["a soft hyphen", "\u00AD"],
  ])("refuses %s, wherever it sits", (_what, character) => {
    expect(tripTextIssue(`ญี่ปุ่น${character}5 วัน`)).toBe("bad_character");
    expect(tripTextIssue(`${character}ญี่ปุ่น`)).toBe("bad_character");
    expect(tripTextIssue(`ญี่ปุ่น${character}`)).toBe("bad_character");
  });
});
