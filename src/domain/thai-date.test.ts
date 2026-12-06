import { describe, expect, it } from "vitest";
import { bangkokDay, formatThaiDate, formatThaiDateRange, formatThaiTime, thaiDateLabel } from "./thai-date";

describe("formatThaiDate", () => {
  it("writes day and short month", () => {
    expect(formatThaiDate("2027-04-03")).toBe("3 เม.ย.");
    expect(formatThaiDate("2027-12-31")).toBe("31 ธ.ค.");
  });
});

describe("formatThaiDateRange", () => {
  it("shares the month when both ends are in it", () => {
    expect(formatThaiDateRange("2027-04-03", "2027-04-07")).toBe("3–7 เม.ย.");
  });

  it("names both months across a month end", () => {
    expect(formatThaiDateRange("2027-03-28", "2027-04-02")).toBe("28 มี.ค. – 2 เม.ย.");
  });

  it("adds Buddhist-era years across a year end", () => {
    expect(formatThaiDateRange("2027-12-30", "2028-01-02")).toBe("30 ธ.ค. 2570 – 2 ม.ค. 2571");
  });

  it("shows one day once", () => {
    expect(formatThaiDateRange("2027-04-03", "2027-04-03")).toBe("3 เม.ย.");
  });
});

describe("bangkokDay", () => {
  it("is the day in Bangkok, a day ahead of UTC late in the UTC evening", () => {
    expect(bangkokDay("2027-01-03T16:59:59Z")).toBe("2027-01-03");
    expect(bangkokDay("2027-01-03T17:00:00Z")).toBe("2027-01-04");
    expect(bangkokDay("2027-12-31T18:30:00.000Z")).toBe("2028-01-01");
    expect(bangkokDay("2027-01-04T01:00:00+07:00")).toBe("2027-01-04");
  });
});

describe("formatThaiTime", () => {
  it("gives only the time for a moment today in Bangkok", () => {
    expect(formatThaiTime("2027-01-03T07:32:00Z", "2027-01-03")).toBe("14:32\u00a0น.");
  });

  it("SUC-99: keeps น. with the time on one line", () => {
    expect(formatThaiTime("2027-01-03T07:32:00Z", "2027-01-03")).toContain("\u00a0น.");
  });

  it("adds the day otherwise, using the Bangkok day for a late UTC evening", () => {
    expect(formatThaiTime("2027-01-02T07:05:00Z", "2027-01-03")).toBe("2 ม.ค. 14:05\u00a0น.");
    // 18:30 UTC on 2 Jan is 01:30 on 3 Jan in Bangkok: today.
    expect(formatThaiTime("2027-01-02T18:30:00Z", "2027-01-03")).toBe("01:30\u00a0น.");
    expect(formatThaiTime("2027-01-02T18:30:00Z", "2027-01-02")).toBe("3 ม.ค. 01:30\u00a0น.");
  });
});

describe("thaiDateLabel", () => {
  it("writes a date as Thai day, short month and Buddhist-era year", () => {
    expect(thaiDateLabel("2027-04-03")).toBe("3 เม.ย. 2570");
    expect(thaiDateLabel("2027-01-15")).toBe("15 ม.ค. 2570");
  });

  it("gives nothing for an empty or unreadable value", () => {
    expect(thaiDateLabel("")).toBeUndefined();
    expect(thaiDateLabel("2027-02-30")).toBeUndefined();
  });
});
