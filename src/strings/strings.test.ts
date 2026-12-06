import { describe, expect, it } from "vitest";
import { format, getStrings, locales } from ".";

function leaves(node: unknown, path = ""): Array<[string, unknown]> {
  if (typeof node !== "object" || node === null) return [[path, node]];
  return Object.entries(node).flatMap(([key, value]) => leaves(value, path ? `${path}.${key}` : key));
}

describe("strings", () => {
  it("returns Thai by default", () => {
    expect(getStrings().app.name).toBe("ทริปป่วน");
  });

  it.each(Object.entries(locales))("%s: every entry is non-empty text", (_locale, strings) => {
    for (const [path, value] of leaves(strings)) {
      expect(typeof value, path).toBe("string");
      expect((value as string).trim(), path).not.toBe("");
    }
  });

  it("SUC-99: a Thai รอบที่ never breaks from its number", () => {
    expect(format(locales.th.botSlip.pick.choiceShort, { number: 2 })).toBe("รอบที่\u00a02");
    expect(format(locales.th.lineGroup.expires, { time: "10:10" })).toBe("ใช้ได้ถึง 10:10\u00a0น.");
    // collections.defaultName stays a plain space on purpose: older rows store it as text and are matched against it.
    const loose = leaves(locales.th).filter(([path, value]) => path !== "collections.defaultName" && /รอบที่ \{/.test(value as string));
    expect(loose.map(([path]) => path)).toEqual([]);
  });

  it("Thai UI text uses no polite particles (design content rule)", () => {
    for (const [path, value] of leaves(locales.th)) {
      expect(value as string, path).not.toMatch(/ครับ|ค่ะ/);
    }
  });

  it("no message asks the person to close and open again: a button reloads instead (SUC-76)", () => {
    for (const [path, value] of leaves(locales.th)) {
      expect(value as string, `th.${path}`).not.toMatch(/ปิด.*เปิด.*ใหม่/);
    }
    for (const [path, value] of leaves(locales.en)) {
      expect(value as string, `en.${path}`).not.toMatch(/close.*open.*again/i);
    }
  });

  it("S14 and S10 say ยอด only for a Member's Balance; a plain amount is จำนวน or เงิน (PM)", () => {
    for (const [path, value] of leaves({ approvals: locales.th.approvals, slip: locales.th.slip })) {
      expect((value as string).replaceAll("ยอดของ", ""), path).not.toContain("ยอด");
    }
  });

  it("format fills placeholders and leaves unknown ones", () => {
    expect(format("เหตุผลจาก{name}", { name: "แพร" })).toBe("เหตุผลจากแพร");
    expect(format("{a} {b}", { a: 1 })).toBe("1 {b}");
  });

  it("format spaces a Latin name or a number where it meets Thai, and leaves Thai names joined (SUC-63)", () => {
    expect(format("ครบตามที่ต้องจ่าย {name}จะเป็นจ่ายแล้ว", { name: "Aaaaaa" })).toBe("ครบตามที่ต้องจ่าย Aaaaaa จะเป็นจ่ายแล้ว");
    expect(format("โอนเข้าบัญชี{name}", { name: "PONGPUBATE" })).toBe("โอนเข้าบัญชี PONGPUBATE");
    expect(format("บันทึกว่า{name}จ่าย {amount}", { name: "Aaaaaa", amount: "฿150" })).toBe("บันทึกว่า Aaaaaa จ่าย ฿150");
    expect(format("{name}บันทึกเอง", { name: "PONGPUBATE" })).toBe("PONGPUBATE บันทึกเอง");
    expect(format("บันทึกว่า{name}จ่าย", { name: "นุ่น" })).toBe("บันทึกว่านุ่นจ่าย");
    expect(format("จ่าย{amount}", { amount: "฿1,000" })).toBe("จ่าย฿1,000");
    expect(format("ทริป “{name}”", { name: "Rio" })).toBe("ทริป “Rio”");
    expect(format("รอบที่{number}", { number: 2 })).toBe("รอบที่ 2");
    expect(format("Paid by {name}", { name: "นุ่น" })).toBe("Paid by นุ่น");
    expect(format("เหตุผลจาก{name}", { name: "" })).toBe("เหตุผลจาก");
  });

  it("format picks the singular or plural word by the number (SUC-30)", () => {
    const t = "{count} {count|Member|Members}";
    expect(format(t, { count: 1 })).toBe("1 Member");
    expect(format(t, { count: 0 })).toBe("0 Members");
    expect(format(t, { count: 6 })).toBe("6 Members");
    expect(format(t, { count: "1,000" })).toBe("1,000 Members");
    expect(format("{n|item|items}", {})).toBe("{n|item|items}");
  });
});
