import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { billForm, fake, guy, newNoPoolTrip, ownBill, prae, resetNoPoolTrip, SECRET, ton } from "@/test/no-pool-trip";
import { getStrings } from "@/strings";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { recordSideExpense } from "../data/side-expenses";
import type { LineMessage } from "./client";
import { appLinks } from "./links";
import { handleLineEvents, type BotDeps } from "./webhook";

/** SUC-113: a LINE group learns nothing new from a no-pool Trip: no name and no amount. */

const GROUP = "C00000000000000000000000000000000";
let replies: LineMessage[][] = [];

const deps = (): BotDeps => ({
  db: fake.db,
  line: { reply: async (_token, messages) => void replies.push(messages), content: async () => "too_big" },
  findActor: async (lineUserId) => [ton(), prae(), guy()].find((c) => c.actor!.userId === lineUserId)?.actor ?? null,
  localeOf: async () => "th",
  links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }),
  slips: { images: fakeSlipImages().images, check: async () => ({ qr: "unreadable" }) },
  slipSent: () => {},
});
const sayInGroup = async (text: string) => {
  replies = [];
  await handleLineEvents(deps(), [
    { type: "message", replyToken: "r", source: { type: "group", groupId: GROUP, userId: prae().actor!.userId }, message: { type: "text", id: "1", text } },
  ]);
  return JSON.stringify(replies);
};

beforeEach(() => {
  resetNoPoolTrip();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("the bot in a no-pool Trip's group", () => {
  it("answers every money word with a way to the app, and no Member's name or amount", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "split", amount: "20,000" } });
    await recordSideExpense.execute(ton(), billForm(tripId) as Parameters<typeof recordSideExpense.execute>[1]);
    await ownBill(guy, tripId, { hide: "owner" });
    const { code } = await createGroupLinkCode.execute(ton(), { tripId });
    await linkGroup.execute(ton(), { code, groupId: GROUP });

    for (const word of ["ใครจ่ายแล้ว", "กองกลาง", "ยอดของฉัน"]) {
      const said = await sayInGroup(word);
      expect(replies, word).toHaveLength(1);
      for (const secret of ["ต้น", "แพร", "กาย", "น้อง", "฿", "400", "777", "20,000", "ข้าวเย็น", SECRET.title]) expect(said, `${word}: ${secret}`).not.toContain(secret);
    }
    expect(await sayInGroup("กองกลาง")).toContain("side-expenses");
    expect(JSON.stringify(replies)).toContain(getStrings().noPool.bot.title);
  });
});
