import { describe, expect, it } from "vitest";
import { parsePartAmount } from "./part-pay";

// SUC-105: the baht a payer types for a part payment. One reading, used by the browser (to answer
// faster) and by the server (which decides).
describe("parsePartAmount", () => {
  it.each([
    ["500", 50_000],
    ["500.5", 50_050],
    ["500.55", 50_055],
    ["1,250", 125_000],
    ["฿1,250.00", 125_000],
    ["๕๐๐", 50_000],
    [" 0.01 ", 1],
    ["0.5", 50],
  ])("reads %s as %d satang", (text, satang) => {
    expect(parsePartAmount(text)).toEqual({ ok: true, satang });
  });

  it("an empty box is `empty`", () => {
    expect(parsePartAmount("")).toEqual({ ok: false, error: "empty" });
    expect(parsePartAmount("   ")).toEqual({ ok: false, error: "empty" });
  });

  it.each(["500.555", "abc", "5e2", "1.2.3", "12,34", "NaN", "Infinity", "500 บาท", "99999999999999999999"])("%s is `not_number`", (text) => {
    expect(parsePartAmount(text)).toEqual({ ok: false, error: "not_number" });
  });

  it.each(["0", "0.00", "0.0", "-1", "-0.5", "-500"])("%s is `too_small`: nothing above ฿0", (text) => {
    expect(parsePartAmount(text)).toEqual({ ok: false, error: "too_small" });
  });
});
