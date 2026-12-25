import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { BOT_EVENTS_PER_MINUTE } from "../limits";
import type { LineMessage } from "./client";
import { appLinks } from "./links";
import { handleLineEvents, type BotDeps } from "./webhook";

// Obviously fake LINE IDs.
const ANN = "U0123456789abcdef0123456789abcdef";
const BEN = "Ufedcba9876543210fedcba9876543210";
const GROUP = "C00000000000000000000000000000000";

let fake = fakeTablesDb();
let replies: LineMessage[][] = [];

const deps = (): BotDeps => ({
  db: fake.db,
  line: { reply: async (_token, messages) => void replies.push(messages), content: async () => "too_big" },
  findActor: async () => null,
  localeOf: async () => "th",
  links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }),
  slips: { images: fakeSlipImages().images, check: async () => ({ qr: "unreadable" }) },
  slipSent: () => {},
});

const dm = (userId: string, text: string) => ({ type: "message", replyToken: "r", source: { type: "user", userId }, message: { type: "text", id: "1", text } });
const inGroup = (userId: string, text: string) => ({
  type: "message",
  replyToken: "r",
  source: { type: "group", groupId: GROUP, userId },
  message: { type: "text", id: "1", text },
});

beforeEach(() => {
  fake = fakeTablesDb();
  replies = [];
  vi.useFakeTimers({ now: new Date("2027-01-10T03:00:10.000Z"), toFake: ["Date"] }); // all in one minute
});

afterEach(() => {
  vi.useRealTimers();
});

describe("handleLineEvents: per-user limit (SUC-52)", () => {
  it("answers up to BOT_EVENTS_PER_MINUTE events from one LINE user, then skips the rest without a reply", async () => {
    const burst = Array.from({ length: BOT_EVENTS_PER_MINUTE + 5 }, () => dm(ANN, "hello"));
    await handleLineEvents(deps(), burst);
    expect(replies).toHaveLength(BOT_EVENTS_PER_MINUTE);
  });

  it("still answers someone else while one person is over the limit", async () => {
    await handleLineEvents(deps(), Array.from({ length: BOT_EVENTS_PER_MINUTE + 1 }, () => dm(ANN, "hello")));
    replies = [];
    await handleLineEvents(deps(), [dm(BEN, "hello")]);
    expect(replies).toHaveLength(1);
  });

  it("doesn't count group chatter the bot ignores anyway", async () => {
    await handleLineEvents(deps(), Array.from({ length: 50 }, () => inGroup(ANN, "ไปกินข้าวกัน")));
    expect(fake.tables("rate_limits")).toHaveLength(0);
    await handleLineEvents(deps(), [dm(ANN, "hello")]);
    expect(replies).toHaveLength(1);
  });
});
