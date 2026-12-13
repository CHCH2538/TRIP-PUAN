import { describe, expect, it } from "vitest";
import { resolveTripColors } from "@/domain/trip-theme";
import { settlementShareFor } from "./view-data";

const base = {
  tripName: "เชียงใหม่",
  colors: resolveTripColors("tomato"),
  urls: { settlement: "https://trippuan.example/trips/t1/settlement", trip: "https://trippuan.example/trips/t1" },
};
const alt = (share: ReturnType<typeof settlementShareFor>) => (share.messages[0] as { altText: string }).altText;

describe("settlementShareFor (which card the Trip home shares, from the counts the page already read)", () => {
  it("Settling, nothing received yet: C6 with the number of transfers", () => {
    const share = settlementShareFor({ ...base, phase: "settling", statuses: ["todo", "sent", "todo"] });
    expect(alt(share)).toBe("เชียงใหม่: ทริปจบแล้ว ได้เวลาเคลียร์เงิน · 3 รายการโอน");
  });

  it("Settling, some received: C7a with the counts", () => {
    const share = settlementShareFor({ ...base, phase: "settling", statuses: ["received", "sent", "todo"] });
    expect(alt(share)).toBe("เชียงใหม่: เคลียร์แล้ว 1 จาก 3 รายการ");
  });

  it("with no transfers at all: C7b, everyone is already square", () => {
    expect(alt(settlementShareFor({ ...base, phase: "settling", statuses: [] }))).toBe("เชียงใหม่: เคลียร์ครบ ปิดทริป");
  });

  it("Closed with every transfer received: C7b", () => {
    const share = settlementShareFor({ ...base, phase: "closed", statuses: ["received", "received"] });
    expect(alt(share)).toBe("เชียงใหม่: เคลียร์ครบ ปิดทริป");
  });

  it("Closed with transfers still open: never says everyone settled, so C7a", () => {
    const share = settlementShareFor({ ...base, phase: "closed", statuses: ["received", "sent"] });
    expect(alt(share)).toBe("เชียงใหม่: เคลียร์แล้ว 1 จาก 2 รายการ");
  });

  it("no share card or share link carries the total spent, whatever the Trip's size (SUC-77)", () => {
    for (const share of [
      settlementShareFor({ ...base, phase: "settling", statuses: ["todo"] }),
      settlementShareFor({ ...base, phase: "settling", statuses: ["received", "todo"] }),
      settlementShareFor({ ...base, phase: "closed", statuses: ["received"] }),
    ]) {
      expect(JSON.stringify(share.messages) + decodeURIComponent(share.fallbackUrl)).not.toMatch(/฿|บาท/);
    }
  });

  it("C7b opens the Trip home; C6 and C7a open the Settlement", () => {
    const uris = (share: ReturnType<typeof settlementShareFor>) => JSON.stringify(share.messages).match(/"uri":"[^"]*"/g);
    expect(uris(settlementShareFor({ ...base, phase: "closed", statuses: ["received"] }))).toEqual(['"uri":"https://trippuan.example/trips/t1"']);
    expect(uris(settlementShareFor({ ...base, phase: "settling", statuses: ["todo"] }))).toEqual(['"uri":"https://trippuan.example/trips/t1/settlement"']);
  });

  it("gives LINE's share link for where the picker can't open: the card's own words and the link", () => {
    const share = settlementShareFor({ ...base, phase: "settling", statuses: ["received", "todo"] });
    expect(share.fallbackUrl).toBe(`https://line.me/R/share?text=${encodeURIComponent(`เชียงใหม่: เคลียร์แล้ว 1 จาก 2 รายการ\n${base.urls.settlement}`)}`);
  });

  it("C7b carries the landing page link when the page passes one; C6 and C7a never do (launch plan, Dec 2026)", () => {
    const nextTrip = "https://trippuan.example/welcome?from=closed";
    const withNext = { ...base, urls: { ...base.urls, nextTrip } };
    const uris = (share: ReturnType<typeof settlementShareFor>) => JSON.stringify(share.messages).match(/"uri":"[^"]*"/g);
    expect(uris(settlementShareFor({ ...withNext, phase: "closed", statuses: ["received"] }))).toEqual([
      '"uri":"https://trippuan.example/trips/t1"',
      `"uri":"${nextTrip}"`,
    ]);
    expect(uris(settlementShareFor({ ...withNext, phase: "settling", statuses: ["todo"] }))).toEqual(['"uri":"https://trippuan.example/trips/t1/settlement"']);
  });
});
