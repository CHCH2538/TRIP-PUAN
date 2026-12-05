import { describe, expect, it } from "vitest";
import { assertSatang, bahtParts, formatBaht, isSatang, parseBaht, splitSatang } from "./money";

describe("formatBaht", () => {
  it("formats integer satang", () => {
    expect(formatBaht(1000050)).toBe("฿10,000.50");
    expect(formatBaht(1000000)).toBe("฿10,000"); // whole baht: no decimals
    expect(formatBaht(-77000)).toBe("−฿770");
    expect(formatBaht(120000, { plus: true })).toBe("+฿1,200");
    expect(formatBaht(5)).toBe("฿0.05");
    expect(formatBaht(0)).toBe("฿0");
    expect(formatBaht(0, { plus: true })).toBe("฿0");
    expect(formatBaht(-5)).toBe("−฿0.05");
  });

  it("rejects anything that is not whole satang", () => {
    expect(() => formatBaht(10.5)).toThrow(TypeError);
    expect(() => formatBaht(Number.NaN)).toThrow(TypeError);
    expect(() => formatBaht(Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => formatBaht(2 ** 53)).toThrow(TypeError);
  });
});

describe("satang checks", () => {
  it("accepts safe integers only", () => {
    expect(isSatang(100)).toBe(true);
    expect(isSatang(-1)).toBe(true);
    expect(isSatang(0.1)).toBe(false);
    expect(() => assertSatang(1.5)).toThrow(TypeError);
  });

  it("splits sign and digits for the display layout", () => {
    expect(bahtParts(-123456)).toEqual({ sign: "−", digits: "1,234.56" });
  });
});

describe("parseBaht", () => {
  it("turns typed baht into integer satang", () => {
    expect(parseBaht("1250")).toBe(125000);
    expect(parseBaht("1,250.5")).toBe(125050);
    expect(parseBaht(" ฿ 1,000,000.05 ")).toBe(100000005);
    expect(parseBaht("0.1")).toBe(10);
    expect(parseBaht("0")).toBe(0);
    expect(parseBaht("๑,๒๕๐")).toBe(125000);
  });

  it("avoids float drift", () => {
    expect(parseBaht("0.29")).toBe(29); // 0.29 * 100 is 28.999… as a float
    expect(parseBaht("1.15")).toBe(115);
  });

  it("returns null for anything that is not a plain baht amount", () => {
    for (const text of ["", " ", "฿", "-5", "−5", "+5", "1.234", "1,23", "12,34,567", "1,2345", ".5", "5.", "1e3", "abc", "5 baht", "0x10", "Infinity"]) {
      expect(parseBaht(text), text).toBeNull();
    }
  });

  it("refuses amounts beyond safe integer satang", () => {
    expect(parseBaht("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseBaht("90071992547409.92")).toBeNull();
  });
});

describe("splitSatang", () => {
  const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0);

  it("splits evenly when it can", () => {
    expect(splitSatang(30000, [1, 1, 1])).toEqual([10000, 10000, 10000]);
  });

  it("gives leftover satang to earlier shares on ties", () => {
    expect(splitSatang(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitSatang(2, [1, 1, 1])).toEqual([1, 1, 0]);
  });

  it("gives leftover satang to the largest remainders first", () => {
    // 1000 by 1:2:4 is 142.86, 285.71, 571.43: the first share has the largest remainder.
    expect(splitSatang(1000, [1, 2, 4])).toEqual([143, 286, 571]);
    expect(sum(splitSatang(1000, [1, 2, 4]))).toBe(1000);
  });

  it("handles zero total, zero weights and negatives", () => {
    expect(splitSatang(0, [1, 1])).toEqual([0, 0]);
    expect(splitSatang(500, [0, 1, 0])).toEqual([0, 500, 0]);
    expect(splitSatang(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(splitSatang(-100, [0, 1])).toEqual([0, -100]);
    expect(Object.is(splitSatang(-100, [0, 1])[0], -0)).toBe(false);
  });

  it("always adds up to the total", () => {
    for (const total of [1, 7, 99, 100, 12345, 999999, -12345]) {
      for (const weights of [[1], [1, 1], [1, 1, 1, 1, 1, 1, 1], [3, 5, 7], [1, 0, 2]]) {
        expect(sum(splitSatang(total, weights))).toBe(total);
      }
    }
  });

  it("stays exact for large totals", () => {
    const parts = splitSatang(Number.MAX_SAFE_INTEGER, [3, 7]);
    expect(parts.every(Number.isSafeInteger)).toBe(true);
    expect(parts.reduce((a, b) => a + BigInt(b), 0n)).toBe(BigInt(Number.MAX_SAFE_INTEGER));
  });

  it("refuses bad input", () => {
    expect(() => splitSatang(100, [])).toThrow(RangeError);
    expect(() => splitSatang(100, [0, 0])).toThrow(RangeError);
    expect(() => splitSatang(100, [1, -1])).toThrow(RangeError);
    expect(() => splitSatang(100, [1.5])).toThrow(RangeError);
    expect(() => splitSatang(1.5, [1])).toThrow(TypeError);
  });
});

describe("bahtForPaste (SUC-87)", () => {
  it("writes an amount as a bank app's amount field takes it: digits and two decimals, nothing else", async () => {
    const { bahtForPaste } = await import("./money");
    expect(bahtForPaste(125_000)).toBe("1250.00");
    expect(bahtForPaste(125_050)).toBe("1250.50");
    expect(bahtForPaste(5)).toBe("0.05");
    expect(bahtForPaste(1_234_567_89)).toBe("1234567.89");
    expect(bahtForPaste(0)).toBe("0.00");
  });

  it("takes whole satang only", async () => {
    const { bahtForPaste } = await import("./money");
    expect(() => bahtForPaste(10.5)).toThrow(TypeError);
  });
});

