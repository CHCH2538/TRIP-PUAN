import { describe, expect, it } from "vitest";
import { effectiveStatusOf, isAwaitingMoneyStatus, isLiveStatus, SIDE_PAYMENT_STATUSES } from "./side-payments";

// ADR 0010 test 37: the one function that says whether a Side payment is live.
describe("effectiveStatusOf", () => {
  it("before the Settlement row exists, every status is what is stored", () => {
    for (const status of SIDE_PAYMENT_STATUSES) expect(effectiveStatusOf(status, false)).toBe(status);
  });

  it("once the Settlement row exists, to_pay and sent are cancelled and confirmed stays", () => {
    expect(effectiveStatusOf("to_pay", true)).toBe("cancelled");
    expect(effectiveStatusOf("sent", true)).toBe("cancelled");
    expect(effectiveStatusOf("confirmed", true)).toBe("confirmed");
    expect(effectiveStatusOf("cancelled", true)).toBe("cancelled");
  });

  it("is live unless cancelled, and awaits money only while to_pay or sent", () => {
    expect(SIDE_PAYMENT_STATUSES.map((s) => [s, isLiveStatus(s), isAwaitingMoneyStatus(s)])).toEqual([
      ["to_pay", true, true],
      ["sent", true, true],
      ["confirmed", true, false],
      ["cancelled", false, false],
    ]);
  });
});
