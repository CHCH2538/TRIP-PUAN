import { describe, expect, it } from "vitest";
import { groupLeaks } from "@/domain/group-disclosure";
import { poolDigestCard, type PoolDigestInput } from "./pool-digest";

// SUC-84, ADR 0009 section 7 and test 31: the daily Pool digest card, words by the designer (Jira 12353).

/** Every text a person can read on the card: text, button labels, and altText. */
function readable(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(readable);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  const own = ["text", "label", "altText"].flatMap((k) => (typeof o[k] === "string" ? [o[k] as string] : []));
  return [...own, ...Object.values(o).flatMap(readable)];
}

const input: PoolDigestInput = {
  tripName: "โตเกียว 5 วัน",
  themeKey: "tomato",
  outflowCount: 3,
  poolLogUrl: "https://liff.line.me/1234567890-AbCdEfGh/trips/t1/pool-log?window=2027-01-15&dir=out",
};
const card = (over: Partial<PoolDigestInput> = {}) => poolDigestCard({ ...input, ...over });

describe("poolDigestCard", () => {
  it("matches the agreed card", () => {
    expect(card()).toMatchSnapshot();
  });

  it("says one total in the designer's words, with no 'today' (the window is 20:00 to 20:00)", () => {
    const words = readable(card());
    expect(words).toEqual(
      expect.arrayContaining(["ทริปป่วน · โตเกียว 5 วัน", "เงินออกจากกองกลาง", "3 รายการ", "ใน 24 ชั่วโมงที่ผ่านมา", "ดูจำนวนเงินและใบเสร็จในแอป", "ดูในแอป"]),
    );
    expect(words.join("\n")).not.toContain("วันนี้");
    expect(card().altText).toBe("24 ชั่วโมงที่ผ่านมา มีเงินออกจากกองกลาง 3 รายการ · ดูในแอป");
  });

  it("has one button that opens the Pool log link it is given", () => {
    const uris = JSON.stringify(card()).match(/"uri":"[^"]*"/g);
    expect(uris).toEqual([`"uri":"${input.poolLogUrl}"`]);
  });

  describe("the strict group rule (SUC-77)", () => {
    it("carries no Member name and no ฿ figure, even with a Trip that has real names and amounts around it", () => {
      expect(groupLeaks(card(), ["ต้น", "แพร", "กาย", "มิ้นท์"])).toEqual([]);
      const all = readable(card()).join("\n");
      expect(all).not.toMatch(/฿|บาท|\d,\d{3}/);
    });

    it("has an input of one count: no field for a name, an amount, an expense or a category", () => {
      // @ts-expect-error a Member's name is not an input
      card({ memberName: "กาย" });
      // @ts-expect-error an amount is not an input
      card({ amountSatang: 1_000_000 });
      // @ts-expect-error counts by kind are not an input: one total only
      card({ expenseCount: 1 });
      // @ts-expect-error an expense's name is not an input
      card({ title: "ราเมน" });
      expect(Object.keys(input).toSorted()).toEqual(["outflowCount", "poolLogUrl", "themeKey", "tripName"]);
    });

    it("refuses a count that is not a whole number above 0: there is no card for a day with no outflow", () => {
      for (const bad of [0, -1, 1.5, Number.NaN]) expect(() => card({ outflowCount: bad })).toThrow(RangeError);
    });
  });
});
