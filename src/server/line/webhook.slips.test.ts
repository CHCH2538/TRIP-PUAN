import { beforeEach, describe, expect, it } from "vitest";
import {
  at,
  bucket,
  fake,
  GUY,
  guy,
  MINT,
  memberIdOf,
  PRAE,
  prae,
  resetSlipTrip,
  setup,
  slipDeps,
  slipImage,
  slipRow,
  STRANGER,
  TON,
  ton,
} from "@/test/slip-trip";
import { createCollection } from "../data/collections";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { joinTrip, markMemberLeft } from "../data/members";
import type { Actor } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { proposeMoneyHolder } from "../data/pool-wallets";
import { startSettlement } from "../data/settlement";
import { deleteExpiredSlipPicks } from "../data/slip-picks";
import { rejectSlip } from "../data/slip-review";
import { createTrip } from "../data/trips";
import { checkLimit, GROUP_IMAGES_WITHOUT_USER_PER_MINUTE, SLIP_IMAGES_PER_TRIP_PER_DAY } from "../limits";
import type { LineMessage } from "./client";
import { appLinks } from "./links";
import { handleLineEvents, type BotDeps } from "./webhook";

// SUC-17: Slips sent to the bot, in 1:1 and in a linked group. Obviously fake LINE IDs.
// ต้น's Trip "ญี่ปุ่น": แพร is the Money holder, กาย and มิ้นท์ Members, one ฿10,000 Collection.
const GROUP = "C00000000000000000000000000000000";
const OTHER_GROUP = "C11111111111111111111111111111111";
const OUTSIDER = "U44444444444444444444444444444444";
const LIFF = "https://liff.line.me/1234567890-AbCdEfGh";
/** SUC-26: the bot's 1:1 reply to a Left member's Slip. Names no Trip and no person. */
const NO_SLIP = "คุณออกจากทริปนี้แล้ว จึงส่งสลิปในแชตนี้ไม่ได้ ถ้ายังต้องจ่าย จ่ายให้คนถือเงินโดยตรง แล้วคนถือเงินจะบันทึกให้";
const accounts = new Map<string, Actor>([
  [TON, { userId: TON, name: "ต้น" }],
  [PRAE, { userId: PRAE, name: "แพร" }],
  [GUY, { userId: GUY, name: "กาย" }],
  [MINT, { userId: MINT, name: "มิ้นท์" }],
  [OUTSIDER, { userId: OUTSIDER, name: "นอก" }],
]);

let replies: Array<{ replyToken: string; messages: LineMessage[] }> = [];
/** What LINE holds for each image message, and which ones the bot downloaded. */
let content = new Map<string, Uint8Array | "too_big">();
let downloaded: string[] = [];
/** The Slips the Money holder would be told about (SUC-116). */
let told: Array<{ tripId: string; slipId: string }> = [];

const deps = (): BotDeps => ({
  db: fake.db,
  line: {
    reply: async (replyToken, messages) => void replies.push({ replyToken, messages }),
    content: async (messageId) => {
      downloaded.push(messageId);
      return content.get(messageId)!;
    },
  },
  findActor: async (lineUserId) => accounts.get(lineUserId) ?? null,
  localeOf: async () => "th",
  links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }),
  slips: slipDeps(),
  slipSent: (tripId, slipId) => void told.push({ tripId, slipId }),
});

/** No `userId`: LINE left the sender out (a group image from someone LINE doesn't name). */
type Source = { userId?: string; groupId?: string };
const sourceOf = (s: Source) => (s.groupId ? { type: "group", ...s } : { type: "user", ...s });
let nextMessage = 1;

/** Sends `image` (a Slip photo, or "too_big") as an image message from `source`. */
async function sendImage(image: Uint8Array | "too_big", source: Source) {
  const id = String(100000 + nextMessage++);
  content.set(id, image);
  await handleLineEvents(deps(), [
    { type: "message", replyToken: `reply-${id}`, source: sourceOf(source), message: { type: "image", id, contentProvider: { type: "line" } } },
  ]);
  return id;
}
const tap = (data: string, source: Source) =>
  handleLineEvents(deps(), [{ type: "postback", replyToken: `tap-${nextMessage++}`, source: sourceOf(source), postback: { data } }]);

const last = () => replies.at(-1)!;
const json = () => JSON.stringify(last().messages);
const altText = (i = 0) => last().messages[i]!.altText as string;
/** The postback data of the last reply's quick reply for `collectionId` (or the "send anyway" one). */
function postbackFor(match: string): string {
  const items = (last().messages.at(-1)!.quickReply as { items: Array<{ action: { type: string; data?: string } }> }).items;
  return items.find((i) => i.action.type === "postback" && i.action.data!.includes(match))!.action.data!;
}
const slips = () => fake.tables("slips");
const picks = () => fake.tables("slip_picks");

async function linkTo(tripId: string, groupId = GROUP) {
  const { code } = await createGroupLinkCode.execute(ton(), { tripId });
  await linkGroup.execute(ton(), { code, groupId });
}
/** A second open Collection: ค่าที่พัก, ฿3,000 each, due 1 Feb. */
const secondCollection = async (tripId: string) =>
  (await createCollection.execute(ton(), { tripId, name: "ค่าที่พัก", amount: "3,000", dueDate: "2027-02-01" })).collectionId;
const paidInFull = (tripId: string, collectionId: string, name: string) =>
  recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf(name), amount: "10,000", receivedDate: "2026-12-02", method: "cash" });

beforeEach(() => {
  resetSlipTrip();
  replies = [];
  content = new Map();
  downloaded = [];
  told = [];
});

describe("telling the Money holder (SUC-116)", () => {
  it("once for each Slip that reached them, from the chat, the group or a draft sent anyway; never for a draft or a used Slip", async () => {
    const { tripId, collectionId } = await setup();
    await sendImage(await slipImage("REF0900"), { userId: GUY });
    expect(told).toEqual([{ tripId, slipId: slipRow().$id }]);

    await sendImage(await slipImage("REF0900"), { userId: MINT }); // used
    await sendImage(await slipImage(null), { userId: MINT }); // unreadable: a draft
    expect(told).toHaveLength(1);

    const draft = slipRow();
    expect(draft).toMatchObject({ status: "draft", collectionId });
    await handleLineEvents(deps(), [{ type: "postback", replyToken: "r", source: { type: "user", userId: MINT }, postback: { data: `a=slip_send_unchecked&slip=${draft.$id}` } }]);
    expect(told).toEqual([expect.anything(), { tripId, slipId: draft.$id }]);
  });
});

describe("in a 1:1 chat", () => {
  it("sends a Slip for the one open Collection the sender owes, as the sender the signature names", async () => {
    const { tripId, collectionId } = await setup();
    await sendImage(await slipImage("REF1001"), { userId: GUY });

    expect(last().messages).toHaveLength(1);
    expect(altText()).toContain("ส่งสลิปให้แพรแล้ว");
    expect(altText()).toContain("฿10,000");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}/slip`);
    expect(slips()).toEqual([expect.objectContaining({ status: "waiting", collectionId, memberId: memberIdOf("กาย") })]);
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 1_000_000, status: "waiting" })]);
  });

  it("with several open Collections, asks which one and keeps the image until the sender taps", async () => {
    const { tripId } = await setup();
    const second = await secondCollection(tripId);
    await sendImage(await slipImage("REF1002"), { userId: GUY });

    expect(altText()).toContain("สลิปนี้จ่ายรอบไหน");
    expect(json()).toContain("฿3,000");
    expect(slips()).toHaveLength(0);
    expect(picks()).toEqual([expect.objectContaining({ tripId, memberId: memberIdOf("กาย") })]);
    // The button carries only the pick's own ID and the Collection: never the image, never who sent it.
    const data = postbackFor(second);
    expect(data).toBe(`a=slip_collection&slip=${picks()[0]!.$id}&c=${second}`);

    await tap(data, { userId: GUY });
    expect(altText()).toContain("ส่งสลิปให้แพรแล้ว");
    expect(altText()).toContain("ค่าที่พัก");
    expect(slips()).toEqual([expect.objectContaining({ status: "waiting", collectionId: second, memberId: memberIdOf("กาย") })]);
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ collectionId: second, amountSatang: 300_000 })]);
    expect(picks()).toHaveLength(0);
    expect([...bucket.files.keys()]).toEqual([slips()[0]!.$id]);

    // A second tap on the same card does nothing.
    const before = replies.length;
    await tap(data, { userId: GUY });
    expect(replies).toHaveLength(before + 1);
    expect(slips()).toHaveLength(1);
  });

  it("re-asks when the sender sends again while a pick waits, and makes no second Slip", async () => {
    const { tripId } = await setup();
    await secondCollection(tripId);
    await sendImage(await slipImage("REF1003"), { userId: GUY });
    const pickId = picks()[0]!.$id;
    const id = await sendImage(await slipImage("REF1004"), { userId: GUY });

    expect(altText()).toContain("สลิปนี้จ่ายรอบไหน");
    expect(json()).toContain(`slip=${pickId}`);
    expect(picks()).toHaveLength(1);
    expect(slips()).toHaveLength(0);
    expect(downloaded).not.toContain(id);
  });

  it("a pick lives 24 hours: a later tap is turned away, a new image asks afresh, the daily cleanup deletes it", async () => {
    const { tripId } = await setup();
    const second = await secondCollection(tripId);
    await sendImage(await slipImage("REF1014"), { userId: GUY });
    const data = postbackFor(second);
    at("2026-12-04T03:00:00.001Z");
    await tap(data, { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "รูปนี้หมดเวลาแล้ว เลือกรูปสลิปใหม่อีกครั้ง" }]);
    expect(slips()).toHaveLength(0);

    await sendImage(await slipImage("REF1015"), { userId: GUY });
    expect(picks()).toHaveLength(1);
    expect(postbackFor(second)).not.toBe(data);
    expect(bucket.files.size).toBe(1);

    expect(await deleteExpiredSlipPicks(fake.db, bucket.images, new Date("2026-12-05T03:00:00.002Z"))).toBe(1);
    expect(picks()).toHaveLength(0);
    expect(bucket.files.size).toBe(0);
  });

  it("with no open Collection owed, still sends it to the Money holder with no Collection", async () => {
    const { tripId, collectionId } = await setup();
    await paidInFull(tripId, collectionId, "กาย");
    await sendImage(await slipImage("REF1005"), { userId: GUY });

    expect(altText()).toContain("ตอนนี้ไม่มีรอบที่ต้องจ่าย ส่งให้แพรดูแล้ว");
    expect(json()).toContain(`${LIFF}/trips/${tripId}"`);
    expect(slips()).toEqual([expect.objectContaining({ status: "waiting", collectionId: null, memberId: memberIdOf("กาย") })]);
  });

  it("an unreadable QR offers 'send anyway', which only the sender's tap does", async () => {
    const { collectionId } = await setup();
    await sendImage(await slipImage(null), { userId: GUY });
    expect(altText()).toContain("อ่าน QR ในสลิปไม่ได้");
    expect(slips()).toEqual([expect.objectContaining({ status: "draft", collectionId })]);
    const data = postbackFor("slip_send_unchecked");
    expect(data).toBe(`a=slip_send_unchecked&slip=${slips()[0]!.$id}`);

    await tap(data, { userId: MINT });
    expect(slips()[0]!.status).toBe("draft");

    await tap(data, { userId: GUY });
    expect(altText()).toContain("ส่งสลิปให้แพรแล้ว");
    expect(json()).toContain("ยังเช็กไม่ได้ว่าเคยใช้หรือยัง");
    expect(slips()[0]).toMatchObject({ status: "waiting", qrStatus: "unreadable" });
  });

  it("a Slip used before says when and for what", async () => {
    const { tripId } = await setup();
    const image = await slipImage("REF1006");
    await sendImage(image, { userId: GUY });
    await sendImage(image, { userId: MINT });
    expect(altText()).toBe("สลิปนี้ใช้ไปแล้วเมื่อ 3 ธ.ค. (เก็บเงินรอบที่ 1) ใช้ซ้ำไม่ได้");
    expect(json()).not.toContain(tripId);
    expect(slips()).toHaveLength(1);
  });

  it("refusals say why: too big, not a picture, one already waiting, the Money holder changing", async () => {
    const { tripId } = await setup();
    await sendImage("too_big", { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "รูปใหญ่เกินไป ลองแคปหน้าจอสลิปแทน" }]);
    await sendImage(new TextEncoder().encode("not a picture"), { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "เปิดไฟล์นี้เป็นรูปไม่ได้ ส่งรูปสลิปมาใหม่อีกครั้ง" }]);

    await sendImage(await slipImage("REF1007"), { userId: GUY });
    // Collection 1 now waits, so the next Slip goes with no Collection, and a third one has to wait.
    await sendImage(await slipImage("REF1008"), { userId: GUY });
    await sendImage(await slipImage("REF1009"), { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "มีสลิปรอคนถือเงินตรวจอยู่แล้ว" }]);

    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    await sendImage(await slipImage("REF1010"), { userId: MINT });
    expect(last().messages).toEqual([{ type: "text", text: "กำลังเปลี่ยนคนถือเงิน รอคนถือเงินคนใหม่ตอบรับก่อน แล้วค่อยส่งสลิปมาอีกครั้ง" }]);
    expect(slips()).toHaveLength(2);
  });

  it("once the Settlement has started, a Slip is refused and the sender pointed to its transfers (SUC-56 M4)", async () => {
    const { tripId } = await setup();
    at("2027-04-08T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    await sendImage(await slipImage("REF1013"), { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "ตอนนี้กำลังเคลียร์เงินอยู่ ไม่ต้องส่งสลิปแล้ว โอนตามรายการในหน้าเคลียร์เงินในแอปได้เลย" }]);
    expect(slips()).toHaveLength(0);
  });

  it("someone never signed in is asked to sign in, and someone in no Trip told so; nothing is downloaded", async () => {
    await setup();
    await sendImage(await slipImage("REF1011"), { userId: STRANGER });
    expect(altText()).toContain("เข้าสู่ระบบครั้งเดียว");
    await sendImage(await slipImage("REF1012"), { userId: OUTSIDER });
    expect(altText()).toContain("ยังไม่ได้อยู่ในทริปไหน");
    expect(downloaded).toHaveLength(0);
    expect(slips()).toHaveLength(0);
  });

  it("tells a Left member the Trip is view-only for them (SUC-26): nothing is downloaded or kept", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await sendImage(await slipImage("REF1020"), { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: NO_SLIP }]);
    expect(downloaded).toHaveLength(0);
    expect(slips()).toHaveLength(0);
    expect(picks()).toHaveLength(0);
  });

  it("gives a Left member the same reply for a Collection pick or 'send anyway' from before they left, and sends nothing", async () => {
    const { tripId, collectionId } = await setup();
    const second = await secondCollection(tripId);
    await sendImage(await slipImage("REF1021"), { userId: GUY });
    const pick = postbackFor(second);
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });

    await tap(pick, { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: NO_SLIP }]);
    expect(slips()).toHaveLength(0);
  });

  it("refuses 'send anyway' on an unreadable Slip once its sender has left", async () => {
    const { tripId, collectionId } = await setup();
    await sendImage(await slipImage(null), { userId: GUY });
    const sendAnyway = postbackFor("slip_send_unchecked");
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });

    await tap(sendAnyway, { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: NO_SLIP }]);
    expect(slips()[0]!.status).toBe("draft");
  });

  it("with several open Trips, sends to the one nearest today and says which", async () => {
    await setup();
    const { tripId: later } = await createTrip.execute(ton(), {
      details: { name: "เขาใหญ่", destination: "Khao Yai", startDate: "2027-06-01", endDate: "2027-06-02" },
      look: { code: "KYI", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites").find((row) => row.tripId === later)!.token as string;
    await joinTrip.execute(guy(), { token });
    await sendImage(await slipImage("REF1013"), { userId: GUY });
    expect(last().messages).toHaveLength(2);
    expect(last().messages[0]).toEqual({ type: "text", text: expect.stringContaining("ญี่ปุ่น") });
    expect(altText(1)).toContain("ส่งสลิปให้แพรแล้ว");
  });
});

describe("in a linked group", () => {
  it("sends a Member's Slip and says so with no amount", async () => {
    const { tripId, collectionId } = await setup();
    await linkTo(tripId);
    await sendImage(await slipImage("REF2001"), { userId: GUY, groupId: GROUP });

    expect(altText()).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(json()).not.toMatch(/กาย|แพร/);
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
    expect(slips()).toEqual([expect.objectContaining({ status: "waiting", collectionId, memberId: memberIdOf("กาย") })]);
  });

  it("asks which Collection with no amounts, and acts only on the sender's own tap", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    const second = await secondCollection(tripId);
    await sendImage(await slipImage("REF2002"), { userId: GUY, groupId: GROUP });

    expect(altText()).toContain("ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน");
    expect(json()).not.toMatch(/กาย|แพร/);
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
    const data = postbackFor(second);

    // Anyone in the group sees the buttons; another Member's tap is ignored, and so is a stranger's.
    const before = replies.length;
    await tap(data, { userId: MINT, groupId: GROUP });
    await tap(data, { userId: STRANGER, groupId: GROUP });
    await tap(data, { userId: MINT });
    expect(replies).toHaveLength(before);
    expect(picks()).toHaveLength(1);
    expect(slips()).toHaveLength(0);

    await tap(data, { userId: GUY, groupId: GROUP });
    expect(altText()).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(json()).not.toMatch(/กาย|แพร/);
    expect(json()).toContain("ค่าที่พัก");
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
    expect(slips()).toEqual([expect.objectContaining({ collectionId: second, memberId: memberIdOf("กาย") })]);
  });

  it("re-asks in the group when the sender sends again while a pick waits", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    await secondCollection(tripId);
    await sendImage(await slipImage("REF2003"), { userId: GUY, groupId: GROUP });
    await sendImage(await slipImage("REF2004"), { userId: GUY, groupId: GROUP });
    expect(altText()).toContain("ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน");
    expect(json()).not.toMatch(/กาย|แพร/);
    expect(picks()).toHaveLength(1);
    expect(slips()).toHaveLength(0);
  });

  it("with nothing owed, the Slip still goes to the Money holder, with no amount and no sender in the group (M6)", async () => {
    const { tripId, collectionId } = await setup();
    await linkTo(tripId);
    await paidInFull(tripId, collectionId, "กาย");
    await sendImage(await slipImage("REF2005"), { userId: GUY, groupId: GROUP });
    expect(altText()).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(altText()).toContain("ตอนนี้ไม่มีรอบที่ต้องจ่าย");
    expect(json()).not.toContain("แพร");
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
    expect(json()).not.toContain("กาย");
  });

  it("ignores photos with no Slip QR: no reply, nothing kept", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    await sendImage(await slipImage(null), { userId: GUY, groupId: GROUP });
    await sendImage("too_big", { userId: GUY, groupId: GROUP });
    expect(replies).toHaveLength(0);
    expect(slips()).toHaveLength(0);
    expect(bucket.files.size).toBe(0);
  });

  it("a used Slip says it was sent already, with no sender name and no amount", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    const image = await slipImage("REF2006");
    await sendImage(image, { userId: GUY });
    await sendImage(image, { userId: MINT, groupId: GROUP });
    expect(altText()).toBe("สลิปนี้ส่งไปแล้วเมื่อ 3 ธ.ค. (เก็บเงินรอบที่ 1) ไม่ต้องส่งซ้ำ");
    expect(json()).not.toContain("กาย");
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
  });

  describe("a Collection only one Member owes keeps its typed name out of the group (SUC-64, H1)", () => {
    /** "ค่าห้องเดี่ยวของกาย": only กาย owes it; his ฿10,000 one is paid, so it is the one his Slip is for. */
    const soloForGuy = async (tripId: string, firstCollectionId: string) => {
      await paidInFull(tripId, firstCollectionId, "กาย");
      const zero = Object.fromEntries(["ต้น", "แพร", "มิ้นท์", "น้อง"].map((name) => [memberIdOf(name), "0"]));
      await createCollection.execute(ton(), { tripId, name: "ค่าห้องเดี่ยวของกาย", amount: "1,800", dueDate: "2027-02-01", amounts: zero });
    };

    it("the received reply shows the default name", async () => {
      const { tripId, collectionId } = await setup();
      await linkTo(tripId);
      await soloForGuy(tripId, collectionId);
      await sendImage(await slipImage("REF2101"), { userId: GUY, groupId: GROUP });

      expect(altText()).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(json()).not.toMatch(/กาย|แพร/);
      expect(json()).toContain("เก็บเงินรอบที่ 2");
      expect(json()).not.toContain("ค่าห้องเดี่ยว");
    });

    it("the group Collection picker shows the default name for it", async () => {
      const { tripId } = await setup();
      await linkTo(tripId);
      const zero = Object.fromEntries(["ต้น", "แพร", "มิ้นท์", "น้อง"].map((name) => [memberIdOf(name), "0"]));
      await createCollection.execute(ton(), { tripId, name: "ค่าห้องเดี่ยวของกาย", amount: "1,800", dueDate: "2027-02-01", amounts: zero });
      await sendImage(await slipImage("REF2103"), { userId: GUY, groupId: GROUP });

      // The default name shows as its short label, as for any unnamed Collection.
      expect(altText()).toBe("ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน: รอบที่\u00a01, รอบที่\u00a02");
      expect(json()).not.toContain("ค่าห้องเดี่ยว");
    });

    it("the used reply shows the default name too", async () => {
      const { tripId, collectionId } = await setup();
      await linkTo(tripId);
      await soloForGuy(tripId, collectionId);
      const image = await slipImage("REF2102");
      await sendImage(image, { userId: GUY });
      await sendImage(image, { userId: MINT, groupId: GROUP });

      expect(json()).toContain("เก็บเงินรอบที่ 2");
      expect(json()).not.toContain("ค่าห้องเดี่ยว");
    });
  });

  it("stays silent to a Left member (SUC-26), without downloading the image", async () => {
    const { tripId, collectionId } = await setup();
    await linkTo(tripId);
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await sendImage(await slipImage("REF2020"), { userId: GUY, groupId: GROUP });
    expect(replies).toHaveLength(0);
    expect(downloaded).toHaveLength(0);
    expect(slips()).toHaveLength(0);
  });

  it("stays silent to a signed-in person who isn't a Member, without downloading the image", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    await sendImage(await slipImage("REF2007"), { userId: OUTSIDER, groupId: GROUP });
    expect(replies).toHaveLength(0);
    expect(downloaded).toHaveLength(0);
    expect(slips()).toHaveLength(0);
  });

  it("asks someone never signed in to sign in, naming no Trip, only for a real Slip", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    await sendImage(await slipImage(null), { userId: STRANGER, groupId: GROUP });
    expect(replies).toHaveLength(0);
    await sendImage(await slipImage("REF2008"), { userId: STRANGER, groupId: GROUP });
    expect(altText()).toContain("เข้าสู่ระบบ");
    expect(json()).not.toContain("ญี่ปุ่น");
    expect(json()).not.toContain(tripId);
    expect(slips()).toHaveLength(0);
    expect(bucket.files.size).toBe(0);
  });
});

describe("a Closed Trip (SUC-28): the bot takes no Slip", () => {
  /** Closed as closeTrip leaves it (its own tests cover who may close and when). */
  const close = (tripId: string) => void (fake.tables("trips").find((t) => t.$id === tripId)!.closedAt = "2027-04-09T03:00:00.000Z");

  it("in its linked group: silent, and the image is never downloaded", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    close(tripId);
    const before = replies.length;
    await sendImage(await slipImage("REF9001"), { userId: GUY, groupId: GROUP });
    expect(replies).toHaveLength(before);
    expect(downloaded).toEqual([]);
    expect(slips()).toEqual([]);
    expect(picks()).toEqual([]);
  });

  it("in 1:1: no Slip, no pick and no payment for the Closed Trip", async () => {
    const { tripId } = await setup();
    close(tripId);
    await sendImage(await slipImage("REF9002"), { userId: GUY });
    expect(slips()).toEqual([]);
    expect(picks()).toEqual([]);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("a Collection pick or 'send anyway' from before the Close sends nothing after it", async () => {
    const { tripId } = await setup();
    await sendImage(await slipImage(null), { userId: MINT });
    const anyway = postbackFor("slip_send_unchecked");
    await secondCollection(tripId);
    await sendImage(await slipImage("REF9003"), { userId: GUY });
    const pick = postbackFor("slip_collection");
    close(tripId);

    await tap(pick, { userId: GUY });
    await tap(anyway, { userId: MINT });
    expect(slips().filter((x) => x.status !== "draft")).toEqual([]);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("a stale Collection pick tap is refused before anything is touched: the pick and its image stay for the daily cleanup (SUC-57 I3)", async () => {
    const { tripId } = await setup();
    await secondCollection(tripId);
    await sendImage(await slipImage("REF9004"), { userId: GUY });
    const pick = postbackFor("slip_collection");
    close(tripId);
    const before = replies.length;

    await tap(pick, { userId: GUY });
    expect(replies).toHaveLength(before);
    expect(picks()).toHaveLength(1);
    expect([...bucket.files.keys()]).toEqual([picks()[0]!.$id]);
    expect(slips()).toEqual([]);
  });
});

describe("in a group with no linked Trip", () => {
  it("stays silent and never downloads a photo, even a Slip (anyone can add the bot to a group)", async () => {
    await setup();
    await sendImage(await slipImage("REF3001"), { userId: GUY, groupId: OTHER_GROUP });
    await sendImage(await slipImage("REF3002"), { userId: STRANGER, groupId: OTHER_GROUP });
    expect(replies).toHaveLength(0);
    expect(downloaded).toHaveLength(0);
    expect(slips()).toHaveLength(0);
    expect(bucket.files.size).toBe(0);
  });
});

describe("abuse limits on images (SUC-60)", () => {
  it("counts images in a group from no named sender per group, before any download: past the limit nothing is fetched", async () => {
    const { tripId } = await setup();
    await linkTo(tripId);
    const image = await slipImage("REF9101");
    for (let i = 0; i < GROUP_IMAGES_WITHOUT_USER_PER_MINUTE + 3; i++) await sendImage(image, { groupId: GROUP });
    expect(downloaded).toHaveLength(GROUP_IMAGES_WITHOUT_USER_PER_MINUTE);
    // A named Member in the same group is counted on their own, and still heard.
    await sendImage(await slipImage("REF9102"), { userId: GUY, groupId: GROUP });
    expect(downloaded).toHaveLength(GROUP_IMAGES_WITHOUT_USER_PER_MINUTE + 1);
    expect(slips()).toEqual([expect.objectContaining({ memberId: memberIdOf("กาย") })]);
  });

  it("says so in plain words once the Trip has stored its Slip images for the day, and keeps nothing", async () => {
    const { tripId } = await setup();
    for (let i = 0; i < SLIP_IMAGES_PER_TRIP_PER_DAY; i++) await checkLimit(fake.db, "slip-images", tripId, { perDay: SLIP_IMAGES_PER_TRIP_PER_DAY });
    await sendImage(await slipImage("REF9103"), { userId: GUY });
    expect(last().messages).toEqual([{ type: "text", text: "วันนี้ทริปนี้ส่งสลิปครบจำนวนแล้ว ส่งอีกทีพรุ่งนี้ ไม่ต้องโอนซ้ำ" }]);
    expect(slips()).toEqual([]);
    expect(bucket.files.size).toBe(0);
  });
});

describe("a rejected Slip in the money replies (SUC-13 follow-up)", () => {
  async function rejectedForGuy() {
    const { tripId, collectionId } = await setup();
    await linkTo(tripId);
    await sendImage(await slipImage("REF4001"), { userId: GUY });
    await rejectSlip.execute(prae(), { tripId, slipId: slips()[0]!.$id, reason: "ยอดไม่เข้าบัญชี" });
    return { tripId, collectionId };
  }
  const say = (text: string, source: Source) =>
    handleLineEvents(deps(), [{ type: "message", replyToken: `say-${nextMessage++}`, source: sourceOf(source), message: { type: "text", id: "1", text } }]);

  it("shows the asker their own rejected Slip in 1:1, with a link to it", async () => {
    const { tripId, collectionId } = await rejectedForGuy();
    await say("ยอดของฉัน", { userId: GUY });
    expect(altText()).toContain("สลิปไม่ผ่าน ส่งใหม่ได้");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}/slip`);
    await say("สถานะ", { userId: GUY });
    expect(json()).toContain("สลิปไม่ผ่าน ส่งใหม่ได้");
  });

  it("shows nobody else's rejection, and a group sees the count only", async () => {
    await rejectedForGuy();
    await say("สถานะ", { userId: MINT });
    expect(json()).not.toContain("สลิปไม่ผ่าน");
    await say("สถานะ", { userId: GUY, groupId: GROUP });
    expect(json()).not.toContain("สลิปไม่ผ่าน");
    // The group gets the count alone (SUC-77): กาย is simply not among the paid.
    expect(altText()).toContain("จ่ายแล้ว 0 จาก");
    expect(json()).not.toContain("กาย");
  });
});

it("never logs an image, a QR or an amount (errors by name only)", async () => {
  await setup();
  const logged: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(...args);
  try {
    await handleLineEvents({ ...deps(), line: { ...deps().line, content: async () => Promise.reject(new Error("REF9999 ฿10,000")) } }, [
      { type: "message", replyToken: "r", source: { type: "user", userId: GUY }, message: { type: "image", id: "100", contentProvider: { type: "line" } } },
    ]);
  } finally {
    console.error = original;
  }
  expect(JSON.stringify(logged)).not.toMatch(/REF9999|฿/);
});

// SUC-86 rule 6: a Trip with no Trip account yet has nowhere to pay, so the bot takes no Slip and shows
// no number. One line, the same in 1:1 and in the group: it names no person and no account (SUC-77).
describe("a Trip with no Trip account yet (SUC-86)", () => {
  const NO_ACCOUNT = "ทริปนี้ยังไม่มีคนถือเงิน ยังจ่ายไม่ได้";

  async function laterTrip() {
    at("2026-12-01T03:00:00.000Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      tripAccount: "later",
    });
    await joinTrip.execute(guy(), { token: fake.tables("invites")[0]!.token as string });
    return tripId;
  }

  it("in 1:1: says so in one line, and the image is never downloaded or kept", async () => {
    await laterTrip();
    for (const userId of [GUY, TON]) {
      await sendImage(await slipImage("REF8601"), { userId });
      expect(last().messages).toEqual([{ type: "text", text: NO_ACCOUNT }]);
    }
    expect(downloaded).toHaveLength(0);
    expect(slips()).toEqual([]);
    expect(picks()).toEqual([]);
    expect(fake.tables("payments")).toEqual([]);
    expect(bucket.files.size).toBe(0);
  });

  it("in the linked group: the same line to a Member's Slip, naming nobody; a photo that is no Slip still gets silence", async () => {
    const tripId = await laterTrip();
    await linkTo(tripId);
    await sendImage(await slipImage("REF8602"), { userId: GUY, groupId: GROUP });
    expect(last().messages).toEqual([{ type: "text", text: NO_ACCOUNT }]);
    expect(json()).not.toMatch(/ต้น|กาย/);
    expect(slips()).toEqual([]);
    expect(bucket.files.size).toBe(0);

    const before = replies.length;
    await sendImage(new TextEncoder().encode("not a picture"), { userId: GUY, groupId: GROUP });
    expect(replies).toHaveLength(before);
  });

  it("the data layer's own refusal is answered with the same line, were the home read ever out of date", async () => {
    await setup();
    // The bot read the Trip while it still had an account; by the write it has none. Only the data
    // layer's gate (sendSlip's `no_account`) sees that, and the bot must answer it, not crash on it.
    const wallet = fake.tables("pool_wallets")[0]!;
    const stale = deps();
    const download = stale.line.content;
    stale.line.content = async (messageId, max) => {
      wallet.promptPayId = "not-set";
      return download(messageId, max);
    };
    const id = String(100000 + nextMessage++);
    content.set(id, await slipImage("REF8603"));
    await handleLineEvents(stale, [
      { type: "message", replyToken: `reply-${id}`, source: sourceOf({ userId: GUY }), message: { type: "image", id, contentProvider: { type: "line" } } },
    ]);
    expect(downloaded).toEqual([id]);
    expect(last().messages).toEqual([{ type: "text", text: NO_ACCOUNT }]);
    expect(slips()).toEqual([]);
    expect(bucket.files.size).toBe(0);
  });
});
