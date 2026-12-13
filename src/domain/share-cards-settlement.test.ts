import { describe, expect, it } from "vitest";
import { en } from "@/strings/en";
import { th } from "@/strings/th";
import { settlementClosedCard, settlementProgressCard, settlementStartedCard } from "./share-cards";
import { resolveTripColors } from "./trip-theme";

/** Every text a person can read on the card: text, span and button labels, plus altText. */
function readable(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(readable);
  if (typeof node !== "object" || node === null) return [];
  const o = node as Record<string, unknown>;
  const own = ["text", "label", "altText"].flatMap((k) => (typeof o[k] === "string" ? [o[k] as string] : []));
  return [...own, ...Object.values(o).flatMap(readable)];
}
const uris = (node: unknown): string[] => JSON.stringify(node).match(/"uri":"[^"]*"/g)?.map((m) => m.slice(7, -1)) ?? [];
/** Every size the card declares, in px. */
const sizes = (node: unknown): number[] => [...JSON.stringify(node).matchAll(/"size":"(\d+)px"/g)].map((m) => Number(m[1]));

const colors = resolveTripColors("tomato");
const url = "https://liff.line.me/1234567890-AbCdEfGh/trips/t1/settlement";
const started = { tripName: "โตเกียว 5 วัน", colors, transferCount: 5, url };
const progress = { tripName: "โตเกียว 5 วัน", colors, doneCount: 2, totalCount: 5, url };
const closed = { tripName: "โตเกียว 5 วัน", colors, url };

describe("settlementStartedCard (C6)", () => {
  it("says the Trip is over and how many transfers, with one button to the link", () => {
    const card = settlementStartedCard(started);
    const text = readable(card.contents);
    expect(card.altText).toBe("โตเกียว 5 วัน: ทริปจบแล้ว ได้เวลาเคลียร์เงิน · 5 รายการโอน");
    expect(text).toContain("ทริปป่วน · โตเกียว 5 วัน");
    expect(text).toContain("ทริปจบแล้ว ได้เวลาเคลียร์เงิน");
    expect(text).toContain("รายการโอน");
    expect(text).toContain("5 รายการ");
    expect(text).toContain("ดูว่าต้องโอนให้ใคร");
    expect(uris(card)).toEqual([url]);
  });

  it("drops เฉลี่ยต่อคน (the average per person)", () => {
    expect(readable(settlementStartedCard(started)).join("\n")).not.toContain("เฉลี่ย");
  });

  it("with no transfers is the closed card instead: there is nothing to settle", () => {
    const card = settlementStartedCard({ ...started, transferCount: 0 });
    expect(card).toEqual(settlementClosedCard({ tripName: started.tripName, colors, url }));
  });

  it("matches its snapshot", () => {
    expect(settlementStartedCard(started)).toMatchSnapshot();
  });
});

describe("settlementProgressCard (C7a)", () => {
  it("counts what is settled and what is left, with a bar and one button", () => {
    const card = settlementProgressCard(progress);
    const text = readable(card.contents);
    expect(card.altText).toBe("โตเกียว 5 วัน: เคลียร์แล้ว 2 จาก 5 รายการ");
    expect(text).toContain("เคลียร์แล้ว 2 จาก 5 รายการ");
    expect(text).toContain("เหลือ");
    expect(text).toContain("3 รายการ");
    expect(text).toContain("ดูความคืบหน้า");
    expect(uris(card)).toEqual([url]);
    expect(JSON.stringify(card)).toContain('"width":"40%"');
  });

  it("draws the bar fill in the Trip colour, or navy when that colour is too light on white", () => {
    const fill = (bg: string) =>
      JSON.stringify(settlementProgressCard({ ...progress, colors: { ...colors, bg } }).contents).match(
        /"width":"40%","height":"8px","backgroundColor":"(#[0-9A-Fa-f]{6})"/,
      )?.[1];
    expect(fill("#6A3FD8")).toBe("#6A3FD8");
    expect(fill("#FFD84D")).toBe("#0A0F2C");
  });

  it("with nothing done has an empty bar; with all done, a full one and nothing left", () => {
    expect(JSON.stringify(settlementProgressCard({ ...progress, doneCount: 0 }).contents)).not.toMatch(/"width":"\d+%"/);
    const all = settlementProgressCard({ ...progress, doneCount: 5 });
    expect(JSON.stringify(all.contents)).toContain('"width":"100%"');
    expect(readable(all.contents)).toContain("0 รายการ");
  });

  it("names nobody and shows no amount", () => {
    expect(readable(settlementProgressCard(progress)).join("\n")).not.toMatch(/฿|ล่าสุด|→/);
  });

  it("matches its snapshot", () => {
    expect(settlementProgressCard(progress)).toMatchSnapshot();
  });
});

describe("settlementClosedCard (C7b)", () => {
  it("says everyone is settled, in words and with no Balance", () => {
    const card = settlementClosedCard(closed);
    const text = readable(card.contents);
    expect(card.altText).toBe("โตเกียว 5 วัน: เคลียร์ครบ ปิดทริป");
    expect(text).toContain("เคลียร์ครบ ปิดทริป");
    expect(text).toContain("ทุกคนเคลียร์ครบแล้ว");
    expect(text).toContain("ดูสรุปทริป");
    expect(text.join("\n")).not.toContain("เหลือ");
    expect(text.join("\n")).not.toContain("฿0");
    expect(uris(card)).toEqual([url]);
  });

  it("matches its snapshot", () => {
    expect(settlementClosedCard(closed)).toMatchSnapshot();
  });

  it("with nextTripUrl: a quiet second button to the landing page, under the summary button (launch plan, Dec 2026)", () => {
    const next = "https://trippuan.example/welcome?from=closed";
    const card = settlementClosedCard({ ...closed, nextTripUrl: next });
    expect(uris(card)).toEqual([url, next]);
    expect(readable(card.contents)).toContain("ใช้ทริปป่วนกับทริปหน้า");
    const footer = JSON.stringify((card.contents as { footer: unknown }).footer);
    expect(footer).toContain('"style":"primary"');
    expect(footer).toContain('"style":"link"');
    expect(Math.min(...sizes(card))).toBeGreaterThanOrEqual(13);
  });
});

describe("the head (C1, C2, C6, C7)", () => {
  it("keeps the kicker and the title clear of the corner disc: each sits in a box with 56px padding at the end", () => {
    const longTrip = { ...started, tripName: "ทริปเที่ยวญี่ปุ่นยาวมากๆ โตเกียว โอซาก้า เกียวโต ฮอกไกโด 15 วัน" };
    for (const card of [settlementStartedCard(longTrip), settlementProgressCard(progress), settlementClosedCard(closed)]) {
      const header = (card.contents as { header: { contents: Array<Record<string, unknown>> } }).header;
      const [, kickerBox, titleBox] = header.contents as [unknown, Record<string, unknown>, Record<string, unknown>];
      expect(kickerBox).toMatchObject({ type: "box", paddingEnd: "56px" });
      const [kicker] = kickerBox.contents as Array<Record<string, unknown>>;
      expect(kicker).toMatchObject({ type: "text", wrap: false });
      expect(readable(kickerBox)).toHaveLength(1);
      expect(titleBox).toMatchObject({ type: "box", paddingEnd: "56px", margin: "2px" });
      expect(readable(titleBox)).toHaveLength(1);
    }
  });
});

describe("English", () => {
  it("has the same strings as Thai, with plurals where a count shows", () => {
    expect(Object.keys(en.share.settlementStarted)).toEqual(Object.keys(th.share.settlementStarted));
    expect(Object.keys(en.share.settlementProgress)).toEqual(Object.keys(th.share.settlementProgress));
    expect(Object.keys(en.share.settlementClosed)).toEqual(Object.keys(th.share.settlementClosed));
    expect(en.share.settlementProgress.title).toBe("{done} of {total} {total|transfer|transfers} settled");
  });
});

describe("every settlement share card (SUC-42 owner rule)", () => {
  const cards = [settlementStartedCard(started), settlementProgressCard(progress), settlementClosedCard(closed)];

  it("shows no ฿ figure at all: no Balance, no amount, no total spent (SUC-77)", () => {
    for (const card of cards) {
      const all = readable(card).join("\n");
      expect(all).not.toMatch(/฿|บาท|ใช้ไปทั้งหมด|ยอดของ|ได้คืน|ต้องจ่าย|ค้างจ่าย|เฉลี่ย|ต่อคน|−/);
    }
  });

  it("keeps every text 13px or larger", () => {
    for (const card of cards) expect(Math.min(...sizes(card))).toBeGreaterThanOrEqual(13);
  });

  it("takes no Balance and no transfer amount: the input types refuse them", () => {
    // @ts-expect-error a Balance is not an input
    settlementStartedCard({ ...started, balanceSatang: -1_000 });
    // @ts-expect-error a transfer amount is not an input
    settlementProgressCard({ ...progress, transferSatang: 1_000 });
    // @ts-expect-error the total spent is not an input (SUC-77)
    settlementStartedCard({ ...started, totalSpentSatang: 4_250_000 });
    // @ts-expect-error a per-person amount is not an input
    settlementClosedCard({ ...closed, perPersonSatang: 1_000 });
    // @ts-expect-error names are not an input
    settlementProgressCard({ ...progress, lastFrom: "นุ่น" });
  });
});
