import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { COUNT_BAR_MAX_SEGMENTS } from "./money";
import { collectionReminderCard, type CollectionReminderInput } from "./reminder";

/** Every text a person can read on the card: text, span and button labels, plus altText. NBSP read as a space. */
function readable(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(readable);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  const own = ["text", "label", "altText"].flatMap((k) => (typeof o[k] === "string" ? [(o[k] as string).replaceAll(" ", " ")] : []));
  return [...own, ...Object.values(o).flatMap(readable)];
}

/** Every node in the tree, to check properties anywhere in the JSON. */
function nodes(node: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  return [o, ...Object.values(o).flatMap(nodes)];
}

const uris = (node: unknown): string[] =>
  JSON.stringify(node)
    .match(/"uri":"[^"]*"/g)
    ?.map((m) => m.slice(7, -1)) ?? [];

/** Amounts written with commas or a ฿: a group card carries none (SUC-77). */
const amounts = (all: string) => [...all.matchAll(/[−+-]?฿\d[\d,]*(?:\.\d\d)?|\d{1,3}(?:,\d{3})+(?:\.\d\d)?/g)].map((m) => m[0]);

const c3: CollectionReminderInput = {
  tripName: "โตเกียว 5 วัน",
  themeKey: "tomato",
  collectionNumber: 1,
  daysLeft: 3,
  dueDate: "2027-01-15",
  paidCount: 4,
  memberCount: 6,
  payUrl: "https://liff.line.me/1234567890-AbCdEfGh/t/t1/pay/c1",
};

const card = (over: Partial<CollectionReminderInput> = {}) => collectionReminderCard({ ...c3, ...over });
const contents = (over: Partial<CollectionReminderInput> = {}) => card(over).contents as Record<string, unknown>;

describe("collectionReminderCard (C3)", () => {
  it("matches the ui-v1 C3 example", () => {
    expect(card()).toMatchSnapshot();
  });

  it("says how many days are left, as อีก 3 วัน or พรุ่งนี้", () => {
    expect(readable(contents())).toContain("อีก 3 วันครบกำหนด");
    expect(readable(contents({ daysLeft: 1 }))).toContain("พรุ่งนี้ครบกำหนด");
    expect(readable(contents({ daysLeft: 0 }))).toContain("วันนี้ครบกำหนด");
    expect(() => card({ daysLeft: -1 })).toThrow(RangeError);
    expect(() => card({ daysLeft: 1.5 })).toThrow(RangeError);
  });

  it("has altText that leads with the Trip and the days left, then the counts", () => {
    expect(card().altText).toBe("โตเกียว 5 วัน: อีก 3 วันครบกำหนด · เก็บเงินรอบที่ 1 ภายใน 15 ม.ค. · จ่ายแล้ว 4 จาก 6 คน");
  });

  it("shows the Collection, the due date, and the paid count in words, never how many are unpaid (SUC-116)", () => {
    const text = readable(contents());
    expect(text).toContain("ทริปป่วน · โตเกียว 5 วัน");
    expect(text).toContain("เก็บเงินรอบที่ 1 · ภายใน 15 ม.ค.");
    expect(text).toContain("จ่ายแล้ว 4 จาก 6 คน");
    // Next to the Countdown card's "left", that number would tell the group a Slip was rejected.
    expect(JSON.stringify(card())).not.toMatch(/ยังไม่จ่าย/);
    expect(JSON.stringify(collectionReminderCard(c3, "en"))).not.toMatch(/not paid/i);
    expect(text).toContain("กดจ่ายเลยเพื่อดูว่าคุณต้องจ่ายเท่าไร");
  });

  describe("the count bar", () => {
    const segments = (over: Partial<CollectionReminderInput>) =>
      nodes(contents(over)).filter((n) => n.height === "10px" && n.flex === 1).map((n) => (n.backgroundColor === "#0A0F2C" ? "paid" : "unpaid"));
    const fill = (over: Partial<CollectionReminderInput>) => nodes(contents(over)).find((n) => n.backgroundColor === "#0A0F2C" && n.height === "10px")?.width;

    it("draws one segment per Member, the paid ones filled, with the count also in words", () => {
      expect(segments({})).toEqual(["paid", "paid", "paid", "paid", "unpaid", "unpaid"]);
      expect(segments({ paidCount: 0 })).toEqual(Array(6).fill("unpaid"));
      expect(segments({ memberCount: COUNT_BAR_MAX_SEGMENTS, paidCount: 1 })).toHaveLength(12);
    });

    it("from 13 Members is one continuous bar, filled by the paid share", () => {
      expect(segments({ memberCount: 13, paidCount: 6 })).toEqual([]);
      expect(fill({ memberCount: 13, paidCount: 6 })).toBe("46%");
      expect(fill({ memberCount: 20, paidCount: 0 })).toBeUndefined();
      expect(fill({ memberCount: 20, paidCount: 20 })).toBe("100%");
    });
  });

  it("has one button, จ่ายเลย, that opens the pay link", () => {
    expect(readable(contents())).toContain("จ่ายเลย");
    expect(uris(card())).toEqual([c3.payUrl]);
  });

  describe("the strict group rule (SUC-77)", () => {
    it("carries no ฿ figure and no Balance, whatever the Collection", () => {
      const all = readable(card()).join("\n");
      expect(amounts(all)).toEqual([]);
      expect(all).not.toMatch(/฿|บาท|คนละ|ยอดของ|ได้คืน|ต้องโอน|ค้างจ่าย|−/);
    });

    it("names nobody: no mention, no user ID, and the input has no field for a name or an amount", () => {
      const json = JSON.stringify(card());
      expect(json).not.toMatch(/mention|userId|"U[0-9a-f]{32}"|textV2|substitution/);
      expect(json).not.toContain("@");
      // @ts-expect-error unpaid names are not an input
      card({ unpaid: [{ displayName: "กาย" }] });
      // @ts-expect-error an amount is not an input
      card({ perMemberSatang: 1_000_000 });
    });

    it("keeps tomato, the app's colour for unpaid, to the head (the Trip's own colour)", () => {
      const tomato = nodes(contents()).filter((n) => Object.values(n).includes("#FF5A3C"));
      expect(tomato).toEqual([(contents() as { header: unknown }).header]);
    });
  });

  it("shows a custom Collection name above the lead, and not the default one twice", () => {
    expect(readable(contents({ collectionName: "ค่าที่พัก" }))[2]).toBe("ค่าที่พัก");
    const plain = readable(contents({ collectionName: "เก็บเงินรอบที่ 1" }));
    expect(plain.filter((t) => t.startsWith("เก็บเงินรอบที่ 1"))).toEqual(["เก็บเงินรอบที่ 1 · ภายใน 15 ม.ค."]);
  });

  it("paints the head in the Trip's colours, and unknown keys in tomato", () => {
    const head = (key: string) => (contents({ themeKey: key }) as { header: { backgroundColor: string } }).header;
    expect(head("cobalt").backgroundColor).toBe("#1F4BFF");
    expect(head("#123456").backgroundColor).toBe("#FF5A3C");
  });

  it("keeps altText within LINE's 400 characters", () => {
    expect(String(card({ tripName: "ท".repeat(500) }).altText).length).toBeLessThanOrEqual(400);
  });

  it("uses no text smaller than 13px, in px only", () => {
    const sizes = nodes(card({ collectionName: "ค่าที่พัก" }))
      .filter((n) => (n.type === "text" || n.type === "span") && "size" in n)
      .map((n) => n.size as string);
    expect(sizes.length).toBeGreaterThan(5);
    for (const size of sizes) {
      expect(size).toMatch(/^\d+px$/);
      expect(Number.parseInt(size, 10)).toBeGreaterThanOrEqual(13);
    }
  });
});

describe("the reminder's language (SUC-30: groups are Thai; a per-Trip setting later passes its own)", () => {
  it("is Thai unless told otherwise", () => {
    expect(collectionReminderCard(c3)).toEqual(collectionReminderCard(c3, "th"));
    expect(readable(collectionReminderCard(c3)).join(" ")).toContain("15 ม.ค.");
  });

  it("can be built in English, dates included", () => {
    const all = readable(collectionReminderCard(c3, "en")).join(" ");
    expect(all).toContain("15 Jan");
    expect(all).not.toContain("ม.ค.");
    expect(all).toContain(getStrings("en").botReminder.pay);
  });
});
