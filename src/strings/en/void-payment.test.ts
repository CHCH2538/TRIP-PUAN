import { describe, expect, it } from "vitest";
import { voidPayment } from "./void-payment";

describe("English cancel-payment sheet", () => {
  it("says it exactly, in glossary words: never a bare Pool", () => {
    expect(voidPayment.sheet.body).toBe(
      "Recorded twice, or the money never came in? Cancel it. It won't count in the Pool wallet or in {name}'s Balance any more, but it stays in the Pool log and the Change history.",
    );
    expect(voidPayment.sheet.body.replaceAll("Pool wallet", "").replaceAll("Pool log", "")).not.toContain("Pool");
  });
});
