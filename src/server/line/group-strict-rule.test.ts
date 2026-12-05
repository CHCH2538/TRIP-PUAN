import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectionShareText } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/share-text";
import { settlementShareFor } from "@/app/(app)/trips/[tripId]/settlement/view-data";
import { groupLeaks } from "@/domain/group-disclosure";
import { collectionStartedCard, tripInviteCard } from "@/domain/share-cards";
import { resolveTripColors } from "@/domain/trip-theme";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { at, fake, GUY, guy, memberIdOf, MINT, PRAE, prae, resetSlipTrip, setup, slipDeps, slipImage, TON, ton } from "@/test/slip-trip";
import { createCollection } from "../data/collections";
import { createGroupLinkCode } from "../data/group-links";
import type { Actor } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { acceptMoneyHolder, changeReceivingAccount, proposeMoneyHolder } from "../data/pool-wallets";
import { celebrateConfirmation, celebrationCardFor } from "./celebrations";
import type { LineClient } from "./client";
import { appLinks } from "./links";
import { noticeMoneyHolderAccepted, noticeReceivingAccountChange } from "./receiving-account-notices";
import { sendCollectionReminders } from "./reminders";
import { handleLineEvents, type BotDeps } from "./webhook";

/**
 * SUC-77, the strict rule (src/domain/group-disclosure.ts): nothing a LINE group gets carries a Member's
 * name or a ฿ figure. This walks every way a message reaches a group (the bot's replies to a group, its
 * pushes to the linked group, and the share cards and share-link texts a person sends) on one real Trip
 * with money in it, and runs each message through `groupLeaks`.
 *
 * The Slip trip (src/test/slip-trip.ts): ต้น's Trip "ญี่ปุ่น", แพร is the Money holder, กาย and มิ้นท์ are
 * Members, น้อง is name-only. Collection 1 is ฿10,000 each. Obviously fake LINE IDs.
 */
const GROUP = "C00000000000000000000000000000000";
const MEMBER_NAMES = ["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"];
const links = appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" });
const accounts = new Map<string, Actor>([
  [TON, { userId: TON, name: "ต้น" }],
  [PRAE, { userId: PRAE, name: "แพร" }],
  [GUY, { userId: GUY, name: "กาย" }],
  [MINT, { userId: MINT, name: "มิ้นท์" }],
]);

/** Every message that reached the group, with what sent it. */
let toGroup: Array<{ from: string; message: unknown }> = [];
let content = new Map<string, Uint8Array>();
let nextId = 1;

const line: LineClient = {
  // Every event below comes from the group, so every reply lands in it.
  reply: async (replyToken, messages) => void toGroup.push(...messages.map((message) => ({ from: replyToken, message }))),
  // A push to a person's own 1:1 chat is not the group's.
  push: async (to, messages) => void (to === GROUP && toGroup.push(...messages.map((message) => ({ from: "push", message })))),
  content: async (messageId) => content.get(messageId)!,
};
const botDeps = (): BotDeps => ({ db: fake.db, line, findActor: async (id) => accounts.get(id) ?? null, localeOf: async () => "th", links, slips: slipDeps() });

const event = (userId: string, rest: object) => handleLineEvents(botDeps(), [{ replyToken: `reply-${nextId++}`, source: { type: "group", groupId: GROUP, userId }, ...rest }]);
const say = (text: string, userId = GUY) => event(userId, { type: "message", message: { type: "text", id: "1", text } });
async function sendSlip(ref: string, userId: string) {
  const id = String(100000 + nextId++);
  content.set(id, await slipImage(ref));
  await event(userId, { type: "message", message: { type: "image", id, contentProvider: { type: "line" } } });
}
const shared = (from: string, ...messages: unknown[]) => toGroup.push(...messages.map((message) => ({ from, message })));

const pay = (tripId: string, collectionId: string, name: string, amount = "10,000") =>
  recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf(name), amount, receivedDate: "2026-12-03", method: "cash" });

/** Every text a person reads in the group's messages so far. */
const words = () => JSON.stringify(toGroup.map((m) => m.message));

/**
 * Every amount this file records, as a person would read it, with or without its comma. `groupLeaks`
 * can't know a bare "300" is money; here the fixture's own figures are known, so none may show.
 */
const FIXTURE_AMOUNTS = /(?<![\d,])(?:10,?000|2,?500|7,?500|1,?800|3,?000|50,?000|300|450)(?![\d,])/;
/** The strings a person reads in a message: its texts, alt text and button labels (not links, sizes or colours). */
function readableWords(value: unknown, key = "message"): string[] {
  if (typeof value === "string") return ["text", "altText", "label"].includes(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => readableWords(item, key));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => readableWords(v, k));
  return [];
}

/** The rule itself: no message so far carries a Member's name, a ฿ figure, or one of the fixture's amounts bare. */
function expectStrictRule(atLeast: number) {
  expect(toGroup.length).toBeGreaterThanOrEqual(atLeast);
  expect(toGroup.flatMap(({ from, message }) => groupLeaks(message, MEMBER_NAMES).map((leak) => `${from}: ${leak}`))).toEqual([]);
  expect(toGroup.flatMap(({ from, message }) => readableWords(message).filter((w) => FIXTURE_AMOUNTS.test(w)).map((w) => `${from}: ${w}`))).toEqual([]);
}

/** The Slip trip, linked to the group by ต้น's link command there. */
async function linkedTrip() {
  const trip = await setup();
  const { code } = await createGroupLinkCode.execute(ton(), { tripId: trip.tripId });
  await say(`ผูกทริป ${code}`, TON);
  return trip;
}

beforeEach(() => {
  resetSlipTrip();
  toGroup = [];
  content = new Map();
  nextId = 1;
});
afterEach(() => vi.useRealTimers());

describe("the strict rule: no Member name and no ฿ figure in anything a LINE group gets (SUC-77)", () => {
  it("the bot's replies to keywords, with money collected, spent and waiting", async () => {
    await event(TON, { type: "join" });
    const { tripId, collectionId } = await linkedTrip();
    // Money of every kind: paid in full, paid in part, a Collection one Member owes, spending in 2 categories.
    await pay(tripId, collectionId, "กาย");
    await pay(tripId, collectionId, "มิ้นท์", "2,500");
    const zero = Object.fromEntries(["ต้น", "แพร", "กาย", "มิ้นท์"].map((name) => [memberIdOf(name), "0"]));
    await createCollection.execute(ton(), { tripId, name: "ค่าห้องเดี่ยว", amount: "1,800", dueDate: "2027-02-01", amounts: zero });
    const expense = { tripId, note: "", chargedTo: "all", spentOn: "2026-12-03" };
    await recordPoolExpense.execute(prae(), { ...expense, title: "ราเมน", amount: "300", categoryId: "food" });
    await recordPoolExpense.execute(prae(), { ...expense, title: "แท็กซี่", amount: "450", categoryId: "transport" });

    for (const word of ["ทริปป่วน", "แอป", "ใครจ่ายแล้ว", "กองกลาง", "ยอดของฉัน"]) await say(word);
    expect(words()).toContain("จ่ายแล้ว 1 จาก 5 คน");
    expect(words()).toMatch(/จ่ายรอบที่.1 · 2 คน/);
    expect(words()).toContain('"text":"รายจ่าย"');
    // The category block is gone from group cards (owner, SUC-77).
    expect(words()).not.toMatch(/อาหาร|เดินทาง|ราเมน|แท็กซี่/);
    expectStrictRule(7);

    // A Shortfall (the Money holder's own money out) is said in words, never by how much.
    await recordPoolExpense.execute(prae(), { ...expense, title: "ที่พัก", amount: "50,000", categoryId: "stay" });
    await say("กองกลาง");
    // Every Collection paid: the group still gets counts, not the total.
    for (const name of ["ต้น", "แพร", "น้อง"]) await pay(tripId, collectionId, name);
    await pay(tripId, collectionId, "มิ้นท์", "7,500");
    await pay(tripId, fake.tables("collections")[1]!.$id, "น้อง", "1,800");
    for (const word of ["กองกลาง", "ใครจ่ายแล้ว"]) await say(word);
    expect(words()).toContain("เงินกองกลางไม่พอ");
    expect(words()).toContain("จ่ายครบ 1 จาก 1 คน");
    expectStrictRule(10);
  });

  it("the bot's replies to a Slip sent in the group", async () => {
    const { tripId, collectionId } = await linkedTrip();
    await sendSlip("REF7001", GUY); // one Collection owed: received
    await sendSlip("REF7001", MINT); // the same Slip again: used
    const second = await createCollection.execute(ton(), { tripId, name: "ค่าที่พัก", amount: "3,000", dueDate: "2027-02-01" });
    await sendSlip("REF7002", MINT); // two owed: which Collection?
    const pick = toGroup.at(-1)!.message as { quickReply: { items: Array<{ action: { data: string } }> } };
    await event(MINT, { type: "postback", postback: { data: pick.quickReply.items.find((i) => i.action.data.includes(second.collectionId))!.action.data } });
    await pay(tripId, collectionId, "ต้น");
    await pay(tripId, second.collectionId, "ต้น", "3,000");
    await sendSlip("REF7003", TON); // nothing owed: no open Collection
    expect(words()).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(words()).toContain("เลือกว่าจ่ายรอบไหน");
    expect(words()).toContain("สลิปนี้ส่งไปแล้ว");
    expect(words()).toContain("ตอนนี้ไม่มีรอบที่ต้องจ่าย");
    expectStrictRule(6);
  });

  it("the bot's pushes: the reminder, both celebration cards and the receiving-account notices", async () => {
    const { tripId, collectionId } = await linkedTrip();
    const pushDeps = { db: fake.db, line, links, heroImageUrl: "https://trippuan.example/cards/all-paid-v1.png", localeOf: async () => "th" as const };

    await pay(tripId, collectionId, "กาย");
    at("2027-01-12T02:00:00.000Z");
    expect(await sendCollectionReminders(pushDeps)).toEqual({ sent: 1, skipped: 0 });
    at("2026-12-03T03:00:00.000Z");

    // A change of receiving account that waits (money is already in), then a new Money holder.
    await changeReceivingAccount.execute(signedInJustNow(prae()), { tripId, promptPayId: "0811112222" });
    await noticeReceivingAccountChange(pushDeps, tripId);

    const second = await createCollection.execute(ton(), { tripId, name: "ค่าที่พัก", amount: "3,000", dueDate: "2027-02-01" });
    for (const name of ["ต้น", "แพร", "มิ้นท์"]) await pay(tripId, collectionId, name);
    const one = await pay(tripId, collectionId, "น้อง");
    expect(await celebrateConfirmation(pushDeps, { tripId, paymentId: one.paymentId })).toBe("sent");
    // The same card as the person who confirmed shares it, when the bot couldn't push it.
    shared("share: celebration", await celebrationCardFor(pushDeps, tripId, { kind: "collection", collectionId }));
    for (const name of ["ต้น", "แพร", "กาย", "มิ้นท์"]) await pay(tripId, second.collectionId, name, "3,000");
    const all = await pay(tripId, second.collectionId, "น้อง", "3,000");
    expect(await celebrateConfirmation(pushDeps, { tripId, paymentId: all.paymentId })).toBe("sent");
    shared("share: celebration", await celebrationCardFor(pushDeps, tripId, { kind: "all" }));

    expect(words()).toContain("อีก 3 วันครบกำหนด");
    expect(words()).toContain("ขอเปลี่ยนบัญชีรับเงินของทริป");
    expect(words()).toContain("ครบแล้ว");
    expect(words()).toContain("เงินกองกลางครบแล้ว");
    expectStrictRule(7);
  });

  it("the notice when a new Money holder accepts", async () => {
    const { tripId } = await linkedTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await acceptMoneyHolder.execute(signedInJustNow(guy()), { tripId, promptPayId: "0833334444" });
    await noticeMoneyHolderAccepted({ db: fake.db, line, links, localeOf: async () => "th" }, tripId);
    expect(words()).toContain("คนถือเงิน");
    expectStrictRule(2);
  });

  it("the share cards and share-link texts a person sends with LINE's share picker", () => {
    const trip = { tripName: "ญี่ปุ่น", themeKey: "tomato" };
    const url = "https://liff.line.me/1234567890-AbCdEfGh/t/abc";
    shared("share: invite", tripInviteCard({ ...trip, destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07", joinUrl: url }));
    shared("share: Collection started", collectionStartedCard({ ...trip, collectionNumber: 1, collectionName: "ค่าที่พัก", memberCount: 5, dueDate: "2027-01-15", payUrl: url }));
    shared("share: Collection text", { type: "text", text: collectionShareText({ name: "ค่าที่พัก", number: 1, owingCount: 5, dueDate: "2027-01-15", payUrl: url }) });
    // One Member owes: the typed name would tell the group who, so the card, its alt and the text show the default name.
    const single = { collectionNumber: 2, dueDate: "2027-02-01", payUrl: url };
    shared("share: Collection started, one Member", collectionStartedCard({ ...trip, ...single, collectionName: "ค่าห้องเดี่ยว", memberCount: 1 }));
    shared("share: Collection text, one Member", { type: "text", text: collectionShareText({ name: "ค่าห้องเดี่ยว", number: 2, owingCount: 1, dueDate: single.dueDate, payUrl: url }) });
    expect(words()).not.toContain("ค่าห้องเดี่ยว");
    expect(words()).toContain("เก็บเงินรอบที่ 2");
    const settlement = { tripName: "ญี่ปุ่น", colors: resolveTripColors("tomato"), urls: { settlement: url, trip: url } };
    for (const share of [
      settlementShareFor({ ...settlement, phase: "settling", statuses: ["todo", "todo", "todo"] }),
      settlementShareFor({ ...settlement, phase: "settling", statuses: ["received", "sent", "todo"] }),
      settlementShareFor({ ...settlement, phase: "closed", statuses: ["received", "received"] }),
      settlementShareFor({ ...settlement, phase: "settling", statuses: [] }),
    ]) {
      shared("share: Settlement", ...share.messages, { type: "text", text: decodeURIComponent(share.fallbackUrl) });
    }
    expect(words()).toContain("ชวนเข้าทริป");
    expect(words()).toContain("ได้เวลาเคลียร์เงิน");
    expectStrictRule(11);
  });
});
