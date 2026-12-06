import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import {
  allCollectionsPaidCard,
  collectionPaidCard,
  type AllCollectionsPaidInput,
  type CollectionPaidInput,
} from "./celebration";

/** Every text a person can read on the card: text, span and button labels, plus altText. */
function readable(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(readable);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  const own = ["text", "label", "altText"].flatMap((k) => (typeof o[k] === "string" ? [o[k] as string] : []));
  return [...own, ...Object.values(o).flatMap(readable)];
}

/** Every node in the tree, to check properties anywhere in the JSON. */
function nodes(node: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  return [o, ...Object.values(o).flatMap(nodes)];
}

const amounts = (all: string) => [...all.matchAll(/[−+-]?฿\d[\d,]*(?:\.\d\d)?/g)].map((m) => m[0]);

const LIFF = "https://liff.line.me/1234567890-AbCdEfGh/t/t1/collections/c2";
const APNG = "https://trippuan.example/cards/all-paid-v1.png";

const a: CollectionPaidInput = {
  themeKey: "tomato",
  collectionNumber: 2,
  memberCount: 6,
  appUrl: LIFF,
};
const c: AllCollectionsPaidInput = {
  collectionCount: 3,
  memberCount: 6,
  heroImageUrl: APNG,
  appUrl: LIFF,
};

const cardA = (over: Partial<CollectionPaidInput> = {}) => collectionPaidCard({ ...a, ...over });
const cardC = (over: Partial<AllCollectionsPaidInput> = {}) => allCollectionsPaidCard({ ...c, ...over });

describe("collectionPaidCard (card A, one Collection fully paid)", () => {
  it("matches the agreed card", () => {
    expect(cardA()).toMatchSnapshot();
  });

  it("names the Collection, says everyone paid and shows only the count and the Pool total", () => {
    const text = readable(cardA().contents);
    expect(text).toEqual(
      expect.arrayContaining(["ครบแล้ว", "รอบเก็บเงินครบแล้ว", "เก็บเงินรอบที่ 2", "ทุกคนจ่ายครบแล้ว ขอบคุณทุกคน", "ครบ 6 คน"]),
    );
    expect(amounts(text.join(" "))).toEqual([]);
  });

  it("uses the custom name when the Collection has one", () => {
    expect(readable(cardA({ collectionName: "  ค่าที่พัก  " }).contents)).toContain("ค่าที่พัก");
    expect(readable(cardA({ collectionName: " " }).contents)).toContain("เก็บเงินรอบที่ 2");
    expect(cardA({ collectionName: "ค่าที่พัก" }).altText).toBe("ค่าที่พัก ครบแล้ว ทุกคนจ่ายครบ 6 คน");
  });

  it("has altText for the chat list and notifications", () => {
    expect(cardA().altText).toBe("เก็บเงินรอบที่ 2 ครบแล้ว ทุกคนจ่ายครบ 6 คน");
  });

  it("has no image at all: the hero is Flex boxes in the Trip's colours", () => {
    const all = nodes(cardA().contents);
    expect(all.some((n) => n.type === "image")).toBe(false);
    const hero = (cardA().contents as Record<string, unknown>).hero as Record<string, unknown>;
    expect(hero).toMatchObject({ type: "box", backgroundColor: "#FF5A3C" });
  });

  it("refuses a Collection of one Member and nonsense numbers", () => {
    expect(() => cardA({ memberCount: 1 })).toThrow(RangeError);
    expect(() => cardA({ memberCount: 2.5 })).toThrow(RangeError);
    expect(() => cardA({ collectionNumber: 0 })).toThrow(RangeError);
  });
});

describe("allCollectionsPaidCard (card C, every Collection paid)", () => {
  it("matches the agreed card", () => {
    expect(cardC()).toMatchSnapshot();
  });

  it("reads as complete from the Flex text alone, without the image", () => {
    const text = readable(cardC().contents);
    expect(text).toEqual(
      expect.arrayContaining(["ครบทุกรอบแล้ว", "เงินกองกลางครบแล้ว", "ทุกคนจ่ายครบทุกรอบแล้ว ขอบคุณที่ช่วยกัน", "3 รอบ · ครบ 6 คน"]),
    );
    expect(amounts(text.join(" "))).toEqual([]);
    expect(cardC().altText).toBe("เงินกองกลางครบทุกรอบแล้ว เก็บเงิน 3 รอบ ทุกคนจ่ายครบ 6 คน");
  });

  it("shows the APNG as a 1:1 animated hero on a cobalt field", () => {
    const hero = (cardC().contents as Record<string, unknown>).hero as Record<string, unknown>;
    expect(hero.backgroundColor).toBe("#1F4BFF");
    const image = nodes(hero).find((n) => n.type === "image");
    expect(image).toMatchObject({ url: APNG, aspectRatio: "1:1", animated: true });
  });

  it("takes only an absolute HTTPS image URL", () => {
    expect(() => cardC({ heroImageUrl: "http://trippuan.example/a.png" })).toThrow(TypeError);
    expect(() => cardC({ heroImageUrl: "/cards/all-paid-v1.png" })).toThrow(TypeError);
  });

  it("refuses a Trip of one Member and nonsense numbers", () => {
    expect(() => cardC({ memberCount: 1 })).toThrow(RangeError);
    expect(() => cardC({ collectionCount: 0 })).toThrow(RangeError);
  });
});

describe("both cards under the strict group rule (SUC-77)", () => {
  it("carry no Pool total and no amount, and keep the count", () => {
    for (const card of [cardA(), cardC()]) {
      const text = readable(card);
      expect(text.join(" ")).not.toMatch(/฿|บาท/);
      expect(text).not.toContain("กองกลางตอนนี้");
      expect(text).not.toContain("กองกลาง");
      expect(text.join(" ")).toContain("ครบ 6 คน");
    }
    // @ts-expect-error the Pool total is not an input
    cardA({ poolTotalSatang: 1_800_000 });
    // @ts-expect-error the Pool total is not an input
    cardC({ poolTotalSatang: 5_400_000 });
  });
});

describe("both cards", () => {
  const cards = [cardA(), cardC()];

  it("work through shareTargetPicker: the only action is one uri button, no postback", () => {
    for (const card of cards) {
      const actions = nodes(card.contents).filter((n) => n.type === "uri" || n.type === "postback" || n.type === "message");
      expect(actions).toEqual([{ type: "uri", label: "เปิดในแอป", uri: LIFF }]);
    }
  });

  it("never say the bot sent them, and carry no Trip name", () => {
    for (const card of cards) {
      const all = readable(card).join(" ");
      expect(all).not.toMatch(/บอท|ทริปป่วน/);
    }
  });

  it("keep every text at 13px or more", () => {
    for (const card of cards) {
      for (const n of nodes(card.contents).filter((n) => n.type === "text")) {
        expect(Number.parseInt(String(n.size), 10)).toBeGreaterThanOrEqual(13);
      }
    }
  });
});

describe("the celebration's language (SUC-30: groups are Thai; a per-Trip setting later passes its own)", () => {
  it("is Thai unless told otherwise", () => {
    expect(collectionPaidCard(a)).toEqual(collectionPaidCard(a, "th"));
    expect(allCollectionsPaidCard(c)).toEqual(allCollectionsPaidCard(c, "th"));
  });

  it("can be built in English", () => {
    expect(JSON.stringify(collectionPaidCard(a, "en"))).toContain(JSON.stringify(getStrings("en").botCelebration.open));
    expect(JSON.stringify(allCollectionsPaidCard(c, "en"))).toContain(JSON.stringify(getStrings("en").botCelebration.open));
  });
});
