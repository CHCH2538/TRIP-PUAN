import { describe, expect, it } from "vitest";
import { collectionStartedCard, tripInviteCard } from "./share-cards";

/** Every text a person can read on the card: text, span and button labels, plus altText. */
function readable(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(readable);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  const own = ["text", "label", "altText"].flatMap((k) => (typeof o[k] === "string" ? [o[k] as string] : []));
  return [...own, ...Object.values(o).flatMap(readable)];
}

const uris = (node: unknown): string[] =>
  JSON.stringify(node)
    .match(/"uri":"[^"]*"/g)
    ?.map((m) => m.slice(7, -1)) ?? [];

const c2 = {
  tripName: "โตเกียว 5 วัน",
  themeKey: "tomato",
  collectionNumber: 1,
  memberCount: 6,
  dueDate: "2027-01-15",
  payUrl: "https://liff.line.me/1234567890-AbCdEfGh/trips/t1/collections/c1/pay",
};

describe("collectionStartedCard (C2)", () => {
  it("is a Flex message with altText that says which Trip, how many Members and when", () => {
    const card = collectionStartedCard(c2);
    expect(card.type).toBe("flex");
    expect(card.altText).toBe("โตเกียว 5 วัน: เริ่มเก็บเงินรอบที่\u00a01 · 6 คน · ภายใน 15 ม.ค.");
  });

  it("shows the news, the due date and how many Members it collects from", () => {
    const text = readable(collectionStartedCard(c2).contents);
    expect(text).toContain("ทริปป่วน · โตเกียว 5 วัน");
    expect(text).toContain("เริ่มเก็บเงินรอบที่\u00a01");
    expect(text).toContain("15 ม.ค.");
    expect(text).toContain("เก็บจาก");
    expect(text).toContain("6 คน");
    expect(text).toContain("กดจ่ายเลยเพื่อดูว่าคุณต้องจ่ายเท่าไร");
  });

  it("has one button, จ่ายเลย, that opens the pay link", () => {
    const card = collectionStartedCard(c2);
    expect(readable(card.contents)).toContain("จ่ายเลย");
    expect(uris(card)).toEqual([c2.payUrl]);
  });

  it("shows no ฿ figure of any kind: no amount each, no total, no Balance (SUC-77)", () => {
    const all = readable(collectionStartedCard(c2)).join("\n");
    expect(all).not.toMatch(/฿|บาท|ต่อคน|คนละ|รวม|ยอดของ|ได้คืน|ต้องโอน|ค้างจ่าย|−/);
    expect(all).not.toMatch(/\d,\d{3}/);
  });

  it("takes no amount: the input type refuses one", () => {
    // @ts-expect-error an amount each is not an input
    collectionStartedCard({ ...c2, perMemberSatang: 1_000_000 });
    // @ts-expect-error a total is not an input
    collectionStartedCard({ ...c2, totalSatang: 6_000_000 });
  });

  it("shows a custom Collection name under the news, and not the default one", () => {
    const named = readable(collectionStartedCard({ ...c2, collectionName: "ค่าที่พัก" }).contents);
    expect(named).toContain("ค่าที่พัก");
    const plain = readable(collectionStartedCard({ ...c2, collectionName: "เก็บเงินรอบที่ 1" }).contents);
    expect(plain.filter((t) => t === "เก็บเงินรอบที่ 1")).toEqual([]);
  });

  it("with one Member owing, shows the default name only, never the typed one, in the card and its alt text (SUC-64 rule)", () => {
    const card = collectionStartedCard({ ...c2, collectionName: "ค่าห้องเดี่ยวของกาย", memberCount: 1 });
    expect(JSON.stringify(card)).not.toContain("ค่าห้องเดี่ยว");
    expect(card.altText).toBe("โตเกียว 5 วัน: เริ่มเก็บเงินรอบที่\u00a01 · 1 คน · ภายใน 15 ม.ค.");
    // Two owe: the typed name may show.
    expect(readable(collectionStartedCard({ ...c2, collectionName: "ค่าห้องเดี่ยวของกาย", memberCount: 2 }).contents)).toContain("ค่าห้องเดี่ยวของกาย");
  });

  it("paints the head in the Trip's colours, and unknown keys in tomato", () => {
    const head = (key: string) => (collectionStartedCard({ ...c2, themeKey: key }).contents as { header: { backgroundColor: string } }).header;
    expect(head("cobalt").backgroundColor).toBe("#1F4BFF");
    expect(head("#123456").backgroundColor).toBe("#FF5A3C");
  });

  it("keeps altText within LINE's 400 characters", () => {
    const card = collectionStartedCard({ ...c2, tripName: "ท".repeat(500) });
    expect(card.altText.length).toBeLessThanOrEqual(400);
  });
});

const c1 = {
  tripName: "โตเกียว 5 วัน",
  themeKey: "tomato",
  destination: "โตเกียว",
  startDate: "2027-04-03",
  endDate: "2027-04-07",
  joinUrl: "https://trippuan.vercel.app/join/abcdefghijklmnopqrstuvwxyz012345",
};

describe("tripInviteCard (C1)", () => {
  it("says which Trip, where and when, in text and in altText, and never who invites (SUC-77)", () => {
    const card = tripInviteCard(c1);
    expect(card.type).toBe("flex");
    expect(card.altText).toBe("ชวนเข้าทริปโตเกียว 5 วัน");
    const text = readable(card.contents);
    expect(text).toContain("ทริปป่วน · โตเกียว 5 วัน");
    expect(text).toContain("ชวนเข้าทริป");
    // @ts-expect-error a name is not an input
    tripInviteCard({ ...c1, inviterName: "ต้น" });
    expect(text).toContain("โตเกียว");
    expect(text).toContain("3–7 เม.ย.");
  });

  it("has one button, เข้าร่วมทริป, that opens the Invite link", () => {
    const card = tripInviteCard(c1);
    expect(readable(card.contents)).toContain("เข้าร่วมทริป");
    expect(uris(card)).toEqual([c1.joinUrl]);
  });

  it("carries no money at all", () => {
    expect(readable(tripInviteCard(c1)).join("\n")).not.toMatch(/฿/);
  });
});
