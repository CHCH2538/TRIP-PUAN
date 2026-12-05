import { describe, expect, it } from "vitest";
import { collectionShareText } from "./share-text";

describe("collectionShareText", () => {
  it("says the Collection, its due date and the link, and never an amount (SUC-77)", () => {
    const text = collectionShareText({ name: "เก็บเงินรอบที่ 1", dueDate: "2027-01-15", payUrl: "https://example.test/trips/t1/collections/c1/pay" });
    expect(text).toBe("เก็บเงินรอบที่ 1\nภายใน 15 ม.ค.\nกดจ่ายได้เลย https://example.test/trips/t1/collections/c1/pay");
    expect(text).not.toContain("฿");
  });
});
