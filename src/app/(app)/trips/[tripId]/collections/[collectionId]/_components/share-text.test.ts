import { describe, expect, it } from "vitest";
import { collectionShareText } from "./share-text";

const base = { number: 1, dueDate: "2027-01-15", payUrl: "https://example.test/trips/t1/collections/c1/pay" };

describe("collectionShareText", () => {
  it("says the Collection, its due date and the link, and never an amount (SUC-77)", () => {
    const text = collectionShareText({ ...base, name: null, owingCount: 6 });
    expect(text).toBe("เก็บเงินรอบที่ 1\nภายใน 15 ม.ค.\nกดจ่ายได้เลย https://example.test/trips/t1/collections/c1/pay");
    expect(text).not.toContain("฿");
  });

  it("shows the typed name when two or more Members owe", () => {
    expect(collectionShareText({ ...base, name: "ค่าที่พัก", owingCount: 2 })).toMatch(/^ค่าที่พัก\n/);
  });

  it("with one Member owing, shows the default name, never the typed one (SUC-64 rule)", () => {
    const text = collectionShareText({ ...base, name: "ค่าห้องเดี่ยวของกาย", owingCount: 1 });
    expect(text).toMatch(/^เก็บเงินรอบที่ 1\n/);
    expect(text).not.toContain("ค่าห้องเดี่ยว");
  });
});
