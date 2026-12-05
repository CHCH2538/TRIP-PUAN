import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { setMyPromptPay } from "../data/account-promptpay";
import type { MutationContext } from "../data/mutation";
import { acceptMoneyHolder, changeReceivingAccount, proposeMoneyHolder } from "../data/pool-wallets";
import { createTrip } from "../data/trips";
import type { Locale } from "@/strings/locale";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";
import {
  afterReceivingAccountChange,
  noticeMoneyHolderAccepted,
  noticeOwnPromptPayChanged,
  noticeReceivingAccountChange,
  type NoticeDeps,
} from "./receiving-account-notices";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const GROUP = "C00000000000000000000000000000000";
const OLD = "0812345678";
const NEW = "0898765432";
const NOW = "2026-12-06T07:30:00.000Z";

let fake = fakeTablesDb();
let pushed: { to: string; messages: LineMessage[] }[] = [];
let refuse = new Set<string>();
let locales: Record<string, Locale> = {};
const line: LineClient = {
  reply: async () => undefined,
  content: async () => new Uint8Array(),
  push: async (to, messages) => {
    if (refuse.has(to)) throw new Error("LINE API refused the call: 403");
    pushed.push({ to, messages });
  },
};
const deps = (): NoticeDeps => ({
  db: fake.db,
  line,
  links: appLinks({ liffId: undefined, origin: "https://trippuan.example" }),
  localeOf: async (userId) => locales[userId] ?? "th",
});
const as = (userId: string, name: string): MutationContext => ({ actor: { userId, name, signedInAt: new Date().toISOString() }, db: fake.db });
const ton = () => as(TON, "ต้น");
const prae = () => as(PRAE, "แพร");

async function trip({ linked = true } = {}) {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: OLD,
  });
  fake.tables("members").push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร" });
  fake.tables("members").push({ $id: "m-guy", tripId, userId: GUY, name: "กาย" });
  if (linked) fake.tables("group_links").push({ $id: "gl", tripId, groupId: GROUP });
  return tripId;
}
const someSlip = (tripId: string) => fake.tables("slips").push({ $id: "slip-1", tripId, memberId: "m-guy", status: "waiting" });

/** Every text a person reads in a message: altText and each text component. Never the button's URI. */
function textsOf(message: LineMessage): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (typeof o.altText === "string") found.push(o.altText);
    if (o.type === "text" && typeof o.text === "string") found.push(o.text);
    for (const [key, value] of Object.entries(o)) if (key !== "action") walk(value);
  };
  walk(message);
  return found;
}
const read = (to: string) => pushed.filter((p) => p.to === to).flatMap((p) => p.messages.flatMap(textsOf)).join("\n");
const uris = () => JSON.stringify(pushed).match(/"uri":"[^"]+"/g) ?? [];

beforeEach(() => {
  fake = fakeTablesDb();
  pushed = [];
  refuse = new Set();
  locales = {};
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

/** The content rules (security 12188): in the group no account digits at all; anywhere at most 4 in a row. */
function expectContentRules() {
  for (const { to, messages } of pushed) {
    const text = messages.flatMap(textsOf).join("\n");
    expect(text).not.toMatch(/\d{5,}/);
    expect(text).not.toMatch(/฿|บาท|QR/);
    if (to === GROUP) {
      expect(text).not.toMatch(/\d{3,}/);
      for (const last4 of ["5678", "5432", "2222"]) expect(text).not.toContain(last4);
    }
  }
  // The only link opens the app: no code, token or cancel link.
  for (const uri of uris()) expect(uri).toMatch(/^"uri":"https:\/\/trippuan\.example\/(trips\/[A-Za-z0-9]+|account\/promptpay)"$/);
}

describe("a receiving-account change that waits 12 hours", () => {
  it("tells the Money holder ('you'), the Trip creator and the group once each; last 4 digits only, none in the group", async () => {
    const tripId = await trip();
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    const sent = await noticeReceivingAccountChange(deps(), tripId);

    expect(sent.map((s) => [s.to, s.result])).toEqual([
      ["holder", { sent: true }],
      ["creator", { sent: true }],
      ["group", { sent: true }],
    ]);
    expect(pushed.map((p) => p.to)).toEqual([PRAE, TON, GROUP]);
    expect(read(PRAE)).toContain("คุณขอเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น”");
    expect(read(PRAE)).toContain("บัญชีใหม่ลงท้าย 5432 จะเริ่มใช้ 7 ธ.ค. 02:30 น. ระหว่างนี้ยังใช้บัญชีเดิมลงท้าย 5678");
    expect(read(PRAE)).toContain("ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน 7 ธ.ค. 02:30 น.");
    expect(read(TON)).toContain("แพรขอเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น”");
    expect(read(TON)).toContain("ถ้าไม่ได้ขอเปลี่ยน เปิดแอปแล้วกดยกเลิกก่อน");
    expect(read(GROUP)).toContain("คนถือเงินขอเปลี่ยนบัญชีรับเงินของทริป เริ่มใช้ 7 ธ.ค. 02:30 น. ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง");
    expect(read(GUY)).toBe("");
    expectContentRules();
  });

  it("speaks each person's own language 1:1, and Thai in the group", async () => {
    const tripId = await trip();
    someSlip(tripId);
    locales[TON] = "en";
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await noticeReceivingAccountChange(deps(), tripId);
    expect(read(TON)).toContain("You asked to change the receiving account for “ญี่ปุ่น”");
    expect(read(TON)).toContain("7 Dec, 02:30");
    expect(read(GROUP)).toContain("ขอเปลี่ยนบัญชีรับเงินของทริป");
    expectContentRules();
  });
});

describe("a receiving-account change with no wait (nothing paid yet)", () => {
  it("tells the holder who is also the Trip creator once, and the group with no digits", async () => {
    const tripId = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await noticeReceivingAccountChange(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([TON, GROUP]);
    expect(read(TON)).toContain("ต้นเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น” แล้ว");
    expect(read(TON)).toContain("ตอนนี้ใช้บัญชีลงท้าย 5432");
    expect(read(GROUP)).toContain("คนถือเงินเปลี่ยนบัญชีรับเงินของทริปแล้ว ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง");
    expect(read(GROUP)).not.toContain("ต้น");
    expectContentRules();
  });
});

describe("a new Money holder accepting: the same notice, no wait", () => {
  it("tells the new holder ('you'), the Trip creator, and the group with no digits", async () => {
    const tripId = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0822222222" });
    await noticeMoneyHolderAccepted(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([PRAE, TON, GROUP]);
    expect(read(PRAE)).toContain("คุณเป็นคนถือเงินของทริป “ญี่ปุ่น” แล้ว");
    expect(read(PRAE)).toContain("เงินของทริปจะโอนเข้าพร้อมเพย์ลงท้าย 2222");
    expect(read(TON)).toContain("แพรตอบรับเป็นคนถือเงินแล้ว");
    expect(read(GROUP)).toContain("ทริปนี้มีคนถือเงินคนใหม่แล้ว");
    expect(read(GROUP)).not.toContain("แพร");
    expectContentRules();
  });
});

describe("changing one's own PromptPay (security 12172)", () => {
  it("tells only that person, with the last 4 digits", async () => {
    await setMyPromptPay.execute(prae(), { promptPayId: OLD });
    await setMyPromptPay.execute(prae(), { promptPayId: NEW });
    await noticeOwnPromptPayChanged(deps(), PRAE);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read(PRAE)).toContain("เปลี่ยนพร้อมเพย์ของคุณแล้ว");
    expect(read(PRAE)).toContain("ตอนนี้ใช้พร้อมเพย์ลงท้าย 5432");
    expectContentRules();
  });
});

describe("a notice that can't go out is skipped quietly", () => {
  it("a blocked bot or no linked group skips that one; the others still go", async () => {
    const tripId = await trip({ linked: false });
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    refuse.add(PRAE);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent = await noticeReceivingAccountChange(deps(), tripId);
    expect(sent.map((s) => [s.to, s.result])).toEqual([
      ["holder", { sent: false, reason: "failed" }],
      ["creator", { sent: true }],
      ["group", { sent: false, reason: "no-group" }],
    ]);
    expect(pushed.map((p) => p.to)).toEqual([TON]);
    // The wait still runs.
    expect(fake.tables("pool_wallets")[0]!.pendingPromptPayId).toBe(NEW);
  });

  it("never throws from the server action's call, even with the bot not configured", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(afterReceivingAccountChange("t1")).resolves.toBeUndefined();
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/\d{5,}/);
  });
});
