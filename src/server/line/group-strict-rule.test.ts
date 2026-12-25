import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectionShareText } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/share-text";
import { settlementShareFor } from "@/app/(app)/trips/[tripId]/settlement/view-data";
import { groupLeaks } from "@/domain/group-disclosure";
import { collectionStartedCard, tripInviteCard } from "@/domain/share-cards";
import { resolveTripColors } from "@/domain/trip-theme";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { as, at, fake, GUY, guy, memberIdOf, MINT, PRAE, prae, resetSlipTrip, setup, slipDeps, slipImage, STRANGER, TON, ton } from "@/test/slip-trip";
import { createCollection } from "../data/collections";
import { closeTrip } from "../data/close-trip";
import { createGroupLinkCode } from "../data/group-links";
import type { Actor, MutationContext } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { acceptMoneyHolder, changeReceivingAccount, proposeMoneyHolder } from "../data/pool-wallets";
import { getSettlementFor, startSettlement } from "../data/settlement";
import { rejectSlip } from "../data/slip-review";
import { receiveSlip } from "../data/slips";
import { archiveTrip } from "../data/trip-lifecycle";
import { createTrip } from "../data/trips";
import { checkLimit, SLIP_IMAGES_PER_TRIP_PER_DAY } from "../limits";
import { celebrateConfirmation, celebrationCardFor } from "./celebrations";
import type { LineClient } from "./client";
import { appLinks } from "./links";
import { sendPoolDigests } from "./pool-digest";
import { noticeMoneyHolderAccepted, noticeReceivingAccountChange } from "./receiving-account-notices";
import { sendCollectionReminders } from "./reminders";
import { handleLineEvents, type BotDeps } from "./webhook";

// SUC-91: the pages that build a share run for real on the same Trip. Only who is signed in, the
// database and the navigation calls are stand-ins.
const signedIn = vi.hoisted(() => ({ ctx: null as unknown }));
const viewer = () => signedIn.ctx as MutationContext;
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("the page said: not found");
  },
  redirect: (to: string) => {
    throw new Error(`the page redirected to ${to}`);
  },
}));
vi.mock("@/server/auth/session", async (original) => ({
  ...(await original<typeof import("@/server/auth/session")>()),
  requireActor: async () => viewer().actor,
  getActor: async () => viewer().actor,
}));
vi.mock("@/server/data", async (original) => ({
  ...(await original<typeof import("@/server/data")>()),
  getDataContext: async () => viewer(),
  getReadContext: async () => viewer(),
}));

/**
 * SUC-77, the strict rule (src/domain/group-disclosure.ts): nothing a LINE group gets carries a Member's
 * name or a ฿ figure. This walks every way a message reaches a group (the bot's replies to a group, its
 * pushes to the linked group, and the share cards and share-link texts a person sends) on one real Trip
 * with money in it, and runs each message through `groupLeaks`.
 *
 * SUC-91 added the paths the first sweep skipped: an unlinked group, the link command's refusals, an
 * archived Trip, the Slip refusals, a Slip used in another Trip, the Settling phase, and the share
 * payloads as the pages themselves build them (`sharedFrom`), share-link texts included.
 *
 * The Slip trip (src/test/slip-trip.ts): ต้น's Trip "ญี่ปุ่น", แพร is the Money holder, กาย and มิ้นท์ are
 * Members, น้อง is name-only. Collection 1 is ฿10,000 each. Obviously fake LINE IDs.
 */
const GROUP = "C00000000000000000000000000000000";
/** Someone in the group who never signed in: the bot has no account for them. */
const NOBODY = "U44444444444444444444444444444444";
/** โอ๊ต has an account and Trips of their own, and is no Member of ต้น's Trip. */
const oat = () => as({ userId: STRANGER, name: "โอ๊ต" });
const MEMBER_NAMES = ["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง", "โอ๊ต"];
const links = appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" });
const accounts = new Map<string, Actor>([
  [TON, { userId: TON, name: "ต้น" }],
  [PRAE, { userId: PRAE, name: "แพร" }],
  [GUY, { userId: GUY, name: "กาย" }],
  [MINT, { userId: MINT, name: "มิ้นท์" }],
  [STRANGER, { userId: STRANGER, name: "โอ๊ต" }],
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
const botDeps = (): BotDeps => ({ db: fake.db, line, findActor: async (id) => accounts.get(id) ?? null, localeOf: async () => "th", links, slips: slipDeps(), slipSent: () => {} });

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

const SHARE_LINK = "https://line.me/R/share?text=";
const LINK = /https?:\/\/\S+/g;
/**
 * What a page hands to LINE, read from the element tree it returns: every `messages` list for the share
 * picker, and the text of every LINE share link (the fallback where the picker can't open). A link inside
 * that text is set apart as `uri`, as on a card's button: its IDs are random, and the rule reads words.
 */
function sharedBy(node: unknown, seen = new Set<unknown>()): unknown[] {
  if (typeof node === "string") {
    if (!node.startsWith(SHARE_LINK)) return [];
    const text = decodeURIComponent(node.slice(SHARE_LINK.length));
    return [{ type: "text", text: text.replace(LINK, ""), uri: text.match(LINK) ?? [] }];
  }
  if (!node || typeof node !== "object" || seen.has(node)) return [];
  seen.add(node);
  return Object.entries(node).flatMap(([key, value]) => (key === "messages" && Array.isArray(value) ? value : sharedBy(value, seen)));
}

type Page = (props: never) => Promise<unknown>;
/** Opens a page as `ctx`'s person and puts what it would share into the group. */
async function sharedFrom(from: string, ctx: MutationContext, page: { default: unknown }, params: Record<string, string>, query: Record<string, string> = {}) {
  signedIn.ctx = ctx;
  const tree = await (page.default as Page)({ params: Promise.resolve(params), searchParams: Promise.resolve(query) } as never);
  const messages = sharedBy(tree);
  shared(`page: ${from}`, ...messages);
  return messages.length;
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
  signedIn.ctx = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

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

  // SUC-91: the paths the first sweep skipped, from here to the end of the file.
  it("a group with no linked Trip, every way the link command is refused, and an archived Trip", async () => {
    const { tripId } = await setup();
    await say("กองกลาง"); // no linked Trip: the not-linked notice
    await say("ยอดของฉัน"); // the same day: nothing more
    expect(toGroup).toHaveLength(1);
    await say("ทริปป่วน"); // the help word still gets the welcome card
    await say("ผูกทริป 000000", NOBODY); // never signed in: sign in first
    await say("ผูกทริป 000000", TON); // no such code
    const { code } = await createGroupLinkCode.execute(ton(), { tripId });
    await say(`ผูกทริป ${code}`, PRAE); // a Member who isn't the Trip creator: not the creator
    const refused = toGroup.length;
    await say(`ผูกทริป ${code}`, STRANGER); // not a Member: the plain "code doesn't work"
    expect(toGroup).toHaveLength(refused + 1);
    await say(`ผูกทริป ${code}`, TON);

    // The group is taken: a Member of the linked Trip hears its name, anyone else doesn't.
    const details = { destination: "Chiang Mai", startDate: "2027-05-01", endDate: "2027-05-03" };
    const look = { code: "CNX", theme: { kind: "preset", id: "mint" }, sticker: "tokyo_tower" };
    const mine = await createTrip.execute(ton(), { details: { ...details, name: "เชียงใหม่" }, look, promptPayId: "0812345678" });
    await say(`ผูกทริป ${(await createGroupLinkCode.execute(ton(), { tripId: mine.tripId })).code}`, TON);
    const theirs = await createTrip.execute(oat(), { details: { ...details, name: "ภูเก็ต" }, look, promptPayId: "0855556666" });
    await say(`ผูกทริป ${(await createGroupLinkCode.execute(oat(), { tripId: theirs.tripId })).code}`, STRANGER);

    // In the linked group: someone who never signed in is asked to; a signed-in stranger hears nothing.
    await say("กองกลาง", NOBODY);
    const answered = toGroup.length;
    await say("กองกลาง", STRANGER);
    await say("แอป", STRANGER);
    expect(toGroup).toHaveLength(answered);

    await archiveTrip.execute(ton(), { tripId });
    await say("กองกลาง");
    await say("ทริปป่วน");
    await say("กองกลาง", STRANGER);
    expect(toGroup).toHaveLength(answered + 2);

    expect(words()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");
    expect(words()).toContain("เข้าสู่ระบบครั้งเดียว");
    expect(words()).toContain("รหัสนี้ใช้ไม่ได้");
    expect(words()).toContain("ให้คนสร้างทริป “ญี่ปุ่น” พิมพ์รหัสนี้ในกลุ่มเอง");
    expect(words()).toContain("ตอนนี้ผูกกับทริป “ญี่ปุ่น” กลุ่มหนึ่งผูกได้ทริปเดียว");
    expect(words()).toContain("ถ้าจะเปลี่ยน ให้คนสร้างทริปนั้นเลิกผูกในแอปก่อน");
    // Another person's Trip is never named to the group.
    expect(words()).not.toContain("ภูเก็ต");
    expect(words()).toContain("ทริปนี้ถูกเก็บไว้แล้ว");
    expectStrictRule(12);
  });

  it("the bot's replies to a Slip it can't take: an unknown sender, a Slip used in another Trip and the refusals", async () => {
    const { tripId, collectionId } = await linkedTrip();
    await sendSlip("REF8001", NOBODY); // a real Slip from someone who never signed in: sign in first
    const linked = toGroup.length;
    await sendSlip("REF8001", STRANGER); // signed in, not a Member: silent
    expect(toGroup).toHaveLength(linked);

    // "Send it anyway" for มิ้นท์'s own unreadable Slip, tapped from the group: the group card, no amount.
    const draft = await receiveSlip(fake.db, { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), bytes: await slipImage(null), now: new Date() }, slipDeps());
    if (draft.outcome !== "unreadable") throw new Error("expected a draft");
    await event(MINT, { type: "postback", postback: { data: `a=slip_send_unchecked&slip=${draft.slipId}` } });
    expect(toGroup).toHaveLength(linked + 1);
    expect(words()).toContain("ส่งสลิปให้คนถือเงินแล้ว");

    // กาย's Slip already went to a Trip of his own: this group hears "used", and nothing about that Trip.
    const own = await createTrip.execute(guy(), {
      details: { name: "เกาะช้าง", destination: "Koh Chang", startDate: "2027-06-01", endDate: "2027-06-03" },
      look: { code: "TDX", theme: { kind: "preset", id: "mint" }, sticker: "tokyo_tower" },
      promptPayId: "0877778888",
    });
    const ownMemberId = fake.tables("members").find((m) => m.tripId === own.tripId)!.$id;
    await receiveSlip(fake.db, { tripId: own.tripId, collectionId: null, memberId: ownMemberId, bytes: await slipImage("REF8002"), now: new Date() }, slipDeps());
    await sendSlip("REF8002", GUY);
    expect(words()).toContain("สลิปนี้ใช้ไปแล้ว");
    expect(words()).not.toContain("เกาะช้าง");

    // ต้น owes nothing: the first Slip waits with no Collection, a second is refused while it does.
    await pay(tripId, collectionId, "ต้น");
    await sendSlip("REF8003", TON);
    await sendSlip("REF8004", TON);
    expect(words()).toContain("มีสลิปรอคนถือเงินตรวจอยู่แล้ว");

    // The Trip's daily cap on Slip images is reached.
    for (let i = 0; i < SLIP_IMAGES_PER_TRIP_PER_DAY; i++) await checkLimit(fake.db, "slip-images", tripId, { perDay: SLIP_IMAGES_PER_TRIP_PER_DAY });
    await sendSlip("REF8005", MINT);
    expect(words()).toContain("วันนี้ทริปนี้ส่งสลิปครบจำนวนแล้ว");
    expectStrictRule(linked + 5);
  });

  it("the bot's replies once the Trip is over and the Settlement has started", async () => {
    const { tripId } = await linkedTrip();
    await recordPoolExpense.execute(prae(), { tripId, note: "", chargedTo: "all", spentOn: "2026-12-03", title: "ที่พัก", amount: "3,000", categoryId: "stay" });
    at("2027-04-09T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    for (const word of ["กองกลาง", "ใครจ่ายแล้ว", "ยอดของฉัน", "แอป", "ทริปป่วน"]) await say(word);
    await sendSlip("REF9001", GUY);
    expect(words()).toContain("ตอนนี้กำลังเคลียร์เงินอยู่ ไม่ต้องส่งสลิปแล้ว");
    expectStrictRule(7);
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

  // SUC-84, ADR 0009 test 31: the daily Pool digest joins the sweep, on a Trip with real names and amounts.
  it("the daily Pool digest: counts only, with real Member names, titles and amounts all around it", async () => {
    const { tripId, collectionId } = await linkedTrip();
    await pay(tripId, collectionId, "กาย");
    await recordPoolExpense.execute(prae(), { tripId, note: "", chargedTo: "all", spentOn: "2026-12-03", title: "ราเมน", amount: "300", categoryId: "food" });
    await recordPoolExpense.execute(prae(), { tripId, note: "", chargedTo: "all", spentOn: "2026-12-03", title: "แท็กซี่", amount: "450", categoryId: "transport" });
    expect(await sendPoolDigests({ db: fake.db, line, links, countdownImageUrl: "https://trippuan.example/cards/countdown-v1.png" }, new Date("2026-12-03T13:05:00.000Z"))).toEqual({ sent: 1, skipped: 0 });
    expect(words()).toContain("เงินออกจากกองกลาง");
    expect(words()).toContain("2 รายการ");
    expectStrictRule(1);
  });

  // SUC-116: the Countdown card goes out with the digest, among real names, amounts and a rejected Slip.
  it("the Countdown card: counts and the Collection's name only, and nothing says a Slip was rejected", async () => {
    const { tripId } = await linkedTrip();
    for (const [ref, userId] of [["REF9101", GUY], ["REF9102", MINT]] as const) await sendSlip(ref, userId);
    await rejectSlip.execute(prae(), { tripId, slipId: fake.tables("slips").find((s) => s.memberId === memberIdOf("กาย"))!.$id, reason: "ยอดไม่ตรง" });
    toGroup = [];
    expect(await sendPoolDigests({ db: fake.db, line, links, countdownImageUrl: "https://trippuan.example/cards/countdown-v1.png" }, new Date("2026-12-03T13:05:00.000Z"))).toEqual({ sent: 1, skipped: 0 });
    expect(words()).toContain("วันนี้ส่งสลิปเพิ่มอีก 2 คน");
    expect(words()).toContain("ส่งแล้ว 2 จาก 5 คน");
    expect(words()).not.toMatch(/ไม่ผ่าน|ยอดไม่ตรง|จ่ายแล้ว|ยืนยัน/);
    expectStrictRule(1);
  });

  it("the notices when the receiving account changes at once and when a new Money holder accepts, and a Slip sent while they are asked", async () => {
    const { tripId } = await linkedTrip();
    // SUC-91: nothing is paid yet, so the change doesn't wait.
    await changeReceivingAccount.execute(signedInJustNow(prae()), { tripId, promptPayId: "0811112222" });
    await noticeReceivingAccountChange({ db: fake.db, line, links, localeOf: async () => "th" }, tripId);
    expect(words()).toContain("คนถือเงินเปลี่ยนบัญชีรับเงินของทริปแล้ว");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await sendSlip("REF8006", MINT); // SUC-91: refused until the new Money holder answers
    expect(words()).toContain("กำลังเปลี่ยนคนถือเงิน");
    await acceptMoneyHolder.execute(signedInJustNow(guy()), { tripId, promptPayId: "0833334444" });
    await noticeMoneyHolderAccepted({ db: fake.db, line, links, localeOf: async () => "th" }, tripId);
    expect(words()).toContain("ทริปนี้มีคนถือเงินคนใหม่แล้ว");
    expectStrictRule(4);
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

  it("what the share pages build on a real Trip: the cards, and the share-link texts for where the picker can't open (SUC-91)", async () => {
    // Not linked to a group, so the bot can't push a celebration card and the page offers it to share.
    const { tripId, collectionId } = await setup();
    vi.stubEnv("LINE_CHANNEL_SECRET", "fake-channel-secret");
    vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", "fake-access-token");
    // A fixed Invite link token: a random one could spell anything.
    fake.tables("invites").find((i) => i.tripId === tripId)!.token = "FakeInviteTokenFakeInviteToken_-";
    const pushDeps = { db: fake.db, line, links, heroImageUrl: "https://trippuan.example/cards/all-paid-v1.png" };
    const invitePage = await import("@/app/(app)/trips/[tripId]/invite/page");
    const collectionPage = await import("@/app/(app)/trips/[tripId]/collections/[collectionId]/page");
    const approvalsPage = await import("@/app/(app)/trips/[tripId]/approvals/page");
    const settlementPage = await import("@/app/(app)/trips/[tripId]/settlement/page");
    const tripPage = await import("@/app/(app)/trips/[tripId]/page");

    // S04 Invite, the Trip creator: the C1 card and the invite text.
    expect(await sharedFrom("invite", ton(), invitePage, { tripId })).toBe(2);
    expect(words()).toContain("ชวนเข้าทริป “ญี่ปุ่น”");

    // S08 Collection, the Money holder: the C2 card and text, for a Collection everyone owes and one only กาย owes.
    const zero = Object.fromEntries(["ต้น", "แพร", "มิ้นท์", "น้อง"].map((name) => [memberIdOf(name), "0"]));
    const single = await createCollection.execute(ton(), { tripId, name: "ค่าห้องเดี่ยวของกาย", amount: "1,800", dueDate: "2027-02-01", amounts: zero });
    expect(await sharedFrom("Collection", prae(), collectionPage, { tripId, collectionId })).toBe(2);
    expect(await sharedFrom("Collection, one Member", prae(), collectionPage, { tripId, collectionId: single.collectionId })).toBe(2);
    expect(words()).toContain("กดจ่ายได้เลย");

    // A Collection fully paid, then every Collection: the celebration the bot couldn't push, on both result screens.
    for (const name of ["ต้น", "แพร", "กาย", "มิ้นท์"]) await pay(tripId, collectionId, name);
    const last = await pay(tripId, collectionId, "น้อง");
    expect(await celebrateConfirmation(pushDeps, { tripId, paymentId: last.paymentId })).toBe("no-group");
    const recorded = { recorded: memberIdOf("น้อง"), payment: last.paymentId };
    expect(await sharedFrom("Collection, with its celebration", prae(), collectionPage, { tripId, collectionId }, recorded)).toBe(4);
    expect(await sharedFrom("Approvals, with its celebration", prae(), approvalsPage, { tripId }, { confirmed: "1", payment: last.paymentId })).toBe(2);
    const all = await pay(tripId, single.collectionId, "กาย", "1,800");
    expect(await celebrateConfirmation(pushDeps, { tripId, paymentId: all.paymentId })).toBe("no-group");
    expect(await sharedFrom("Approvals, every Collection paid", prae(), approvalsPage, { tripId }, { confirmed: "1", payment: all.paymentId })).toBe(2);
    expect(words()).toContain("เงินกองกลางครบแล้ว");

    // Settling: the Trip home (C6, then C7a) and the Settlement screen (C7a and its text), with real transfers behind them.
    await recordPoolExpense.execute(prae(), { tripId, note: "", chargedTo: "all", spentOn: "2026-12-03", title: "ที่พัก", amount: "50,000", categoryId: "stay" });
    at("2027-04-09T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const settlement = async () => {
      const view = await getSettlementFor(ton(), tripId, { today: "2027-04-09" });
      if (!view || !("transfers" in view)) throw new Error("no Settlement to read");
      return view;
    };
    expect((await settlement()).transfers.length).toBeGreaterThan(0);
    expect(await sharedFrom("Trip home, Settling", guy(), tripPage, { tripId })).toBe(2);
    expect(await sharedFrom("Settlement", guy(), settlementPage, { tripId })).toBe(2);
    expect(words()).toContain("ได้เวลาเคลียร์เงิน");
    expect(words()).toMatch(/เคลียร์เงินแล้ว 0 จาก \d รายการ/);

    // Closed with transfers still open: the Trip home never says everyone settled.
    await closeTrip.execute(ton(), { tripId, version: (await settlement()).version, confirmUnsettled: "1" });
    expect(await sharedFrom("Trip home, Closed", guy(), tripPage, { tripId })).toBe(2);
    expectStrictRule(20);
  });
});
