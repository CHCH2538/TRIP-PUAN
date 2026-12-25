import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createCollection } from "../data/collections";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { addNameOnlyMember, joinTrip } from "../data/members";
import type { Actor, MutationContext } from "../data/mutation";
import { recordPayment, voidPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { getSettlementFor, markTransferReceived, markTransferSent, startSettlement, type SettlementView } from "../data/settlement";
import { createTrip } from "../data/trips";
import type { LineMessage } from "./client";
import { appLinks } from "./links";
import { handleLineEvents, type BotDeps } from "./webhook";

// SUC-18: the "status", "balance" and "pool" replies. Obviously fake LINE IDs.
const TON: Actor = { userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" }; // Trip creator and Money holder
const MINT: Actor = { userId: "Ufedcba9876543210fedcba9876543210", name: "มิ้นท์" };
const GUY: Actor = { userId: "U11111111111111111111111111111111", name: "กาย" };
/** Signed in, but not a Member of the Trip. */
const OUTSIDER: Actor = { userId: "U22222222222222222222222222222222", name: "นอก" };
const STRANGER_ID = "U99999999999999999999999999999999";
const GROUP = "C00000000000000000000000000000000";
const OTHER_GROUP = "C11111111111111111111111111111111";
const LIFF = "https://liff.line.me/1234567890-AbCdEfGh";

let fake = fakeTablesDb();
let replies: Array<{ replyToken: string; messages: LineMessage[] }> = [];
const accounts = new Map([TON, MINT, GUY, OUTSIDER].map((a) => [a.userId, a]));

const deps = (): BotDeps => ({
  db: fake.db,
  line: { reply: async (replyToken, messages) => void replies.push({ replyToken, messages }), content: async () => "too_big" },
  findActor: async (lineUserId) => accounts.get(lineUserId) ?? null,
  localeOf: async () => "th",
  links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }),
  slips: { images: fakeSlipImages().images, check: async () => ({ qr: "unreadable" }) },
  slipSent: () => {},
});
const as = (actor: Actor): MutationContext => ({ actor, db: fake.db });
const at = (iso: string) => vi.setSystemTime(new Date(iso));

const say = (value: string, source: { userId?: string; groupId?: string }) =>
  handleLineEvents(deps(), [
    {
      type: "message",
      replyToken: `reply-${replies.length + 1}`,
      source: source.groupId ? { type: "group", ...source } : { type: "user", ...source },
      message: { type: "text", id: "1", text: value },
    },
  ]);

const last = () => replies.at(-1)!;
const json = () => JSON.stringify(last().messages);
const altText = (i = 0) => last().messages[i]!.altText as string;
const memberIdOf = (tripId: string, name: string) => fake.tables("members").find((m) => m.tripId === tripId && m.name === name)!.$id;

/**
 * ต้น's Trip (3–7 Apr 2027) with มิ้นท์ and กาย. ต้น created it, so he is the Money holder.
 * Collection 1 is due 15 Jan: ฿1,000 each, but กาย owes ฿2,345.
 */
async function newTrip(name = "โตเกียว 5 วัน", dates = { startDate: "2027-04-03", endDate: "2027-04-07" }) {
  const { tripId } = await createTrip.execute(as(TON), {
    details: { name, destination: "Tokyo", ...dates },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites").find((row) => row.tripId === tripId)!.token as string;
  await joinTrip.execute(as(MINT), { token });
  await joinTrip.execute(as(GUY), { token });
  const { collectionId } = await createCollection.execute(as(TON), {
    tripId,
    name: "",
    amount: "1,000",
    dueDate: "2027-01-15",
    amounts: { [memberIdOf(tripId, "กาย")]: "2,345" },
  });
  return { tripId, collectionId };
}

async function linkTo(tripId: string, groupId = GROUP) {
  const { code } = await createGroupLinkCode.execute(as(TON), { tripId });
  await linkGroup.execute(as(TON), { code, groupId });
}

const pay = (tripId: string, collectionId: string, member: string, amount: string) =>
  recordPayment.execute(as(TON), {
    tripId,
    collectionId,
    memberId: memberIdOf(tripId, member),
    amount,
    receivedDate: "2027-01-10",
    method: "cash",
  });

/** A Slip sent and waiting for the Money holder (the Slip flow, SUC-12, isn't built yet). */
const slipWaiting = (tripId: string, collectionId: string, member: string) =>
  fake.tables("payments").push({
    $id: `waiting-${member}`,
    $createdAt: new Date().toISOString(),
    tripId,
    collectionId,
    memberId: memberIdOf(tripId, member),
    amountSatang: 100_000,
    status: "waiting",
    via: "slip",
    method: null,
    recordedByMemberId: null,
    confirmedAt: null,
  });

beforeEach(() => {
  fake = fakeTablesDb();
  replies = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-10T03:00:00.000Z");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("keywords", () => {
  it("match the whole message after trimming, in any case, never a part of it", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    for (const word of ["ใครจ่ายแล้ว", "สถานะ", " STATUS ", "ใครยังไม่จ่าย"]) {
      await say(word, { userId: MINT.userId, groupId: GROUP });
      expect(altText()).toContain("ใครจ่ายแล้ว");
    }
    for (const word of ["กองกลาง", "Pool"]) {
      await say(word, { userId: MINT.userId, groupId: GROUP });
      expect(altText()).toContain("กองกลางทริป “โตเกียว 5 วัน”");
    }
    for (const word of ["ยอดของฉัน", "balance", "เช็คยอด"]) {
      await say(word, { userId: MINT.userId, groupId: GROUP });
      expect(altText()).toContain("ยอดของแต่ละคนไม่แสดงในกลุ่ม");
    }
    const before = replies.length;
    await say("สถานะเป็นไงบ้าง", { userId: MINT.userId, groupId: GROUP });
    await say("pool party", { userId: MINT.userId, groupId: GROUP });
    await say("เช็คยอดหน่อย", { userId: MINT.userId, groupId: GROUP });
    expect(replies).toHaveLength(before);
  });

  it("compares the text in NFC, so a decomposed spelling still matches", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    // "ยอดของฉัน" is unchanged by NFD; a Latin keyword with a combining accent is not one of ours.
    await say("ยอดของฉัน".normalize("NFD"), { userId: MINT.userId, groupId: GROUP });
    expect(replies).toHaveLength(1);
  });
});

describe("in a linked group", () => {
  it("status shows the open Collection by count and the Slips waiting: nobody named, no amount (SUC-77)", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    slipWaiting(tripId, collectionId, "กาย");

    await say("ใครจ่ายแล้ว", { userId: GUY.userId, groupId: GROUP });
    expect(last().replyToken).toBe("reply-1");
    expect(altText()).toContain("เก็บเงินรอบที่ 1 (ภายใน 15 ม.ค.): จ่ายแล้ว 1 จาก 3 คน");
    expect(altText()).toContain("รอคนถือเงินตรวจ 1 สลิป");
    expect(json()).not.toMatch(/฿|มิ้นท์|กาย|ล่าสุด|ยืนยันของ|\d,\d{3}/);
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}`);
  });

  it("status with 2 open Collections keeps a typed name and shows no amount, even when every Member owes the same", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    await createCollection.execute(as(TON), { tripId, name: "ค่าที่พัก", amount: "3,000", dueDate: "2027-02-01" });
    await say("สถานะ", { userId: MINT.userId, groupId: GROUP });
    expect(altText()).toContain("ใครจ่ายแล้ว 2 รอบที่เปิดอยู่");
    expect(altText()).toContain("ค่าที่พัก (ภายใน 1 ก.พ.): จ่ายแล้ว 0 จาก 3 คน");
    expect(json()).not.toMatch(/฿|คนละ|3,000/);
  });

  describe("a Collection only one Member owes (SUC-55)", () => {
    /** Collection 2, a top-up for กาย alone (ต้น and มิ้นท์ at ฿0), named after him. */
    const topUp = (tripId: string) =>
      createCollection.execute(as(TON), {
        tripId,
        name: "ค่าห้องเดี่ยวของกาย",
        amount: "1,800",
        dueDate: "2027-02-01",
        amounts: { [memberIdOf(tripId, "ต้น")]: "0", [memberIdOf(tripId, "มิ้นท์")]: "0" },
      });

    it("status shows it in a group by count only (SUC-63): no amount, and not กาย as unpaid", async () => {
      const { tripId } = await newTrip();
      await linkTo(tripId);
      await topUp(tripId);
      await say("สถานะ", { userId: MINT.userId, groupId: GROUP });
      expect(json()).not.toMatch(/฿|1,800/);
      // Both say only their count, with no names.
      expect(altText()).toContain("ใครจ่ายแล้ว 2 รอบที่เปิดอยู่");
      expect(altText()).toContain("เก็บเงินรอบที่ 1 (ภายใน 15 ม.ค.): จ่ายแล้ว 0 จาก 3 คน");
      expect(json()).not.toMatch(/มิ้นท์|กาย/);
      // SUC-64: by its default name; the typed one would tell the group กาย owes.
      expect(altText()).toContain("เก็บเงินรอบที่ 2 (ภายใน 1 ก.พ.): จ่ายแล้ว 0 จาก 1 คน");
      expect(json()).not.toContain("ค่าห้องเดี่ยว");
      expect(altText().split("เก็บเงินรอบที่ 2")[1]).not.toMatch(/ต้น|มิ้นท์|กาย/);
    });

    it("status with only it open says it is open, by count only like the Pool card: never none open, nor กาย (SUC-63)", async () => {
      const { tripId, collectionId } = await newTrip();
      await linkTo(tripId);
      await pay(tripId, collectionId, "ต้น", "1,000");
      await pay(tripId, collectionId, "มิ้นท์", "1,000");
      await pay(tripId, collectionId, "กาย", "2,345");
      await topUp(tripId);
      await say("สถานะ", { userId: MINT.userId, groupId: GROUP });
      expect(json()).not.toContain("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่");
      expect(altText()).toContain("เก็บเงินรอบที่ 2");
      expect(altText()).toContain("จ่ายแล้ว 0 จาก 1 คน");
      expect(json()).not.toContain("กาย");
      expect(json()).not.toMatch(/฿|1,800/);
    });

    it("pool in a group shows its progress by count only, never ฿0 of ฿1,800", async () => {
      const { tripId, collectionId } = await newTrip();
      await linkTo(tripId);
      await pay(tripId, collectionId, "ต้น", "1,000");
      await pay(tripId, collectionId, "มิ้นท์", "1,000");
      await pay(tripId, collectionId, "กาย", "2,345");
      await topUp(tripId);
      await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
      // SUC-64: by its default name, in the card and its alt text.
      expect(altText()).toContain("เก็บเงินรอบที่ 2 จ่ายแล้ว 0 จาก 1 คน");
      expect(json()).not.toContain("ค่าห้องเดี่ยว");
      expect(json()).not.toContain("1,800");
    });

    it("in 1:1 a Member's status is unchanged: the typed name, the amount and who owes it", async () => {
      const { tripId } = await newTrip();
      await topUp(tripId);
      await say("สถานะ", { userId: MINT.userId });
      expect(altText()).toContain("ค่าห้องเดี่ยวของกาย (คนละ ฿1,800");
      expect(altText()).toContain("ยังไม่จ่าย กาย");
    });
  });

  it("status never shows the Money holder's approvals count, even when the Money holder asks", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    slipWaiting(tripId, collectionId, "กาย");
    await say("status", { userId: TON.userId, groupId: GROUP });
    expect(json()).not.toContain("รออนุมัติ");
    expect(json()).not.toContain("/approvals");
  });

  it("balance never shows an amount and points to the app and the 1:1 chat", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await say("ยอดของฉัน", { userId: MINT.userId, groupId: GROUP });
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
    expect(json()).toContain(`${LIFF}/trips/${tripId}"`);
  });

  it("pool in a group, Collection open: who paid by count, no Pool total and no one's amount (SUC-51)", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "234");

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    // The total before and after a Payment would give that Payment by difference. กาย paid part only.
    expect(json()).toContain("จ่ายแล้ว 1 จาก 3 คน");
    expect(json()).not.toContain("1,234");
    // The Pool log row counts who paid that day, part payments too; nobody is named.
    expect(json()).toMatch(/จ่ายรอบที่.1 · 2 คน/);
    expect(json()).not.toMatch(/฿|มิ้นท์|กาย/);
    expect(json()).toContain(`${LIFF}/trips/${tripId}/pool-log`);
  });

  it("pool in a group never shows a payment the Money holder voided as paid (SUC-56 M5)", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "234");
    const paymentId = fake.tables("payments").find((p) => p.amountSatang === 23_400)!.$id;
    await voidPayment.execute(as(TON), { tripId, paymentId, reason: "" });

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toMatch(/จ่ายรอบที่.1 · 1 คน/);
    expect(json()).not.toMatch(/· 2 คน/);
  });

  it("pool with one payer shows the count only: no Pool total, Shortfall or collected amount, whoever asks", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toContain("จ่ายแล้ว 0 จาก 3 คน");

    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    // Two payments from the same Member are still one payer.
    const { collectionId: second } = await createCollection.execute(as(TON), { tripId, name: "ค่ารถ", amount: "500", dueDate: "2027-01-20" });
    await pay(tripId, second, "มิ้นท์", "500");
    for (const asker of [MINT, TON]) {
      await say("กองกลาง", { userId: asker.userId, groupId: GROUP });
      expect(json()).toMatch(/จ่ายแล้ว 1 จาก 3 คน/);
      expect(json()).not.toMatch(/฿1,500|฿1,000|฿500/);
      expect(altText()).not.toContain("฿");
    }

    // A second payer, with a Collection still open: still no total (SUC-51).
    await pay(tripId, collectionId, "กาย", "234");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).not.toContain("1,734");
    expect(altText()).not.toContain("฿");
  });

  it("pool with one payer and the Pool short: short in words only, and no figure that is or gives away the payment (SUC-50, SUC-77)", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    // กาย alone has paid: ฿1,000. ฿1,750 spent from the Pool, so it is ฿750 short.
    await pay(tripId, collectionId, "กาย", "1,000");
    const expense = { tripId, note: "", chargedTo: "all", spentOn: "2027-01-02" };
    await recordPoolExpense.execute(as(TON), { ...expense, title: "ราเมน", amount: "300", categoryId: "food" });
    await recordPoolExpense.execute(as(TON), { ...expense, title: "ที่พัก", amount: "1,450", categoryId: "stay" });

    for (const asker of [MINT, TON, GUY]) {
      await say("กองกลาง", { userId: asker.userId, groupId: GROUP });
      const card = `${json()} ${altText()}`;
      // กาย paid part of ฿2,345: nobody is paid in full yet.
      expect(card).toContain("จ่ายแล้ว 0 จาก 3 คน");
      expect(card).not.toContain("เงินกองกลางขาด");
      expect(card).toContain("เงินกองกลางไม่พอ");
      // No amount at all: never the payment, the Pool, its Shortfall (฿750) or the spending, not even ฿0.
      expect(card).not.toContain("฿");
      expect(card).not.toMatch(/(?<![\d,])(1,000|750)(?!\d)|-฿|−฿/);
    }

    // A second payer, the Collection still open: still no Pool amount and no Shortfall (SUC-51).
    await pay(tripId, collectionId, "มิ้นท์", "500");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toContain("จ่ายแล้ว 0 จาก 3 คน");
    expect(`${json()} ${altText()}`).not.toContain("เงินกองกลางขาด");
    expect(altText()).not.toMatch(/กองกลาง(เหลือ|ขาด) ฿/);
  });

  it("pool in 1:1 is unchanged with one payer: the Member sees the total and the amounts", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "กาย", "2,345");
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("฿2,345");
    expect(json()).not.toContain("จ่ายแล้ว 1 คน");
  });

  it("pool shows the open Collection's progress by count only when Members owe different amounts", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "กาย", "2,345");

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(altText()).toContain("จ่ายแล้ว 1 จาก 3 คน");
    // No "collected of target" and no Pool total: with one payer, either is กาย's own amount.
    expect(json()).not.toContain("จาก ฿");
    expect(json()).not.toContain("฿4,345");
    expect(json()).not.toContain("2,345");
    // The row counts who paid, and names nobody.
    expect(json()).toMatch(/จ่ายรอบที่.1 · 1 คน/);
    expect(json()).not.toContain("กาย");

    // In 1:1 the asker sees the amounts.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("฿2,345");
    expect(json()).toContain("จาก ฿4,345");
  });

  it("pool in a group shows no collected amount while the Collection is open, even when every Member owes the same (SUC-51)", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    const { collectionId } = await createCollection.execute(as(TON), {
      tripId,
      name: "ค่าที่พัก",
      amount: "3,000",
      dueDate: "2027-01-12",
    });
    await pay(tripId, collectionId, "มิ้นท์", "3,500");
    await pay(tripId, collectionId, "กาย", "3,000");

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toContain("จ่ายแล้ว 2 จาก 3 คน");
    expect(json()).not.toMatch(/฿6,000|จาก ฿9,000|3,500/);

    // In 1:1 the asker sees them.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("จาก ฿9,000");
  });

  it("stays silent to a signed-in person who isn't a Member of the linked Trip", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    for (const word of ["สถานะ", "กองกลาง", "ยอดของฉัน"]) await say(word, { userId: OUTSIDER.userId, groupId: GROUP });
    expect(replies).toHaveLength(0);
  });

  it("asks someone who never signed in to sign in, naming no Trip and no one", async () => {
    const { tripId } = await newTrip();
    await linkTo(tripId);
    await say("กองกลาง", { userId: STRANGER_ID, groupId: GROUP });
    expect(altText()).toContain("เข้าสู่ระบบ");
    expect(json()).not.toContain("โตเกียว");
    expect(json()).not.toContain("มิ้นท์");
    expect(json()).not.toContain(tripId);
  });
});

describe("who paid in a group (SUC-63)", () => {
  /** The phone test: ต้น's Trip with one Name-only Member; only บีม owes the ฿30,000. */
  async function phoneTrip() {
    const { tripId } = await createTrip.execute(as(TON), {
      details: { name: "ทริปทดสอบ", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    await addNameOnlyMember.execute(as(TON), { tripId, name: "บีม" });
    await linkTo(tripId);
    return tripId;
  }
  const openCollection = (tripId: string) =>
    createCollection.execute(as(TON), { tripId, name: "", amount: "30,000", dueDate: "2027-01-15", amounts: { [memberIdOf(tripId, "ต้น")]: "0" } });

  it("with a Collection open, says it is open and how many paid, and points to it in the app, as the Pool card does", async () => {
    const tripId = await phoneTrip();
    const { collectionId } = await openCollection(tripId);

    await say("กองกลาง", { userId: TON.userId, groupId: GROUP });
    const poolAlt = altText();
    await say("ใครจ่ายแล้ว", { userId: TON.userId, groupId: GROUP });
    expect(json()).not.toContain("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่");
    expect(poolAlt).toContain("เก็บเงินรอบที่ 1 จ่ายแล้ว 0 จาก 1 คน");
    expect(altText()).toBe("ใครจ่ายแล้ว · เก็บเงินรอบที่ 1 (ภายใน 15 ม.ค.): จ่ายแล้ว 0 จาก 1 คน");
    expect(json()).toContain("ดูว่าใครจ่ายแล้วในแอป");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}`);
  });

  it("names no one and shows no amount, in the card or its alt text", async () => {
    const tripId = await phoneTrip();
    await openCollection(tripId);
    await say("ใครจ่ายแล้ว", { userId: TON.userId, groupId: GROUP });
    for (const shown of [json(), altText()]) {
      expect(shown).not.toContain("บีม");
      expect(shown).not.toContain("ต้น");
      expect(shown).not.toMatch(/฿|บาท|30,000|\d,\d{3}/);
    }
  });

  it("with no Collection open, says none is open", async () => {
    const tripId = await phoneTrip();
    await say("ใครจ่ายแล้ว", { userId: TON.userId, groupId: GROUP });
    expect(altText()).toBe("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่");

    const { collectionId } = await openCollection(tripId);
    await pay(tripId, collectionId, "บีม", "30,000");
    await say("ใครจ่ายแล้ว", { userId: TON.userId, groupId: GROUP });
    // The last Collection by count and default name only (SUC-77): no name, no amount.
    expect(altText()).toBe("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่ · รอบล่าสุด เก็บเงินรอบที่ 1 จ่ายครบ 1 จาก 1 คน");
    expect(json()).not.toContain("บีม");
    expect(json()).not.toMatch(/฿|30,000/);
  });

  it("a last Collection only one Member owed shows its default name, never the typed one (SUC-64 rule)", async () => {
    const tripId = await phoneTrip();
    const { collectionId } = await createCollection.execute(as(TON), {
      tripId,
      name: "ค่าตั๋วของบีม",
      amount: "30,000",
      dueDate: "2027-01-15",
      amounts: { [memberIdOf(tripId, "ต้น")]: "0" },
    });
    await pay(tripId, collectionId, "บีม", "30,000");
    await say("ใครจ่ายแล้ว", { userId: TON.userId, groupId: GROUP });
    expect(altText()).toBe("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่ · รอบล่าสุด เก็บเงินรอบที่ 1 จ่ายครบ 1 จาก 1 คน");
    for (const shown of [json(), altText()]) {
      expect(shown).not.toContain("ค่าตั๋ว");
      expect(shown).not.toContain("บีม");
    }
  });
});

describe("in a linked group, during the Settlement (SUC-27)", () => {
  it("status and pool say nothing of the Settlement: the same replies before it starts and after transfers are sent and received", async () => {
    // Ended 8 Jan, so on 10 Jan the Trip is Settling. Two payers: the Pool pays them back.
    const { tripId, collectionId } = await newTrip("เชียงใหม่", { startDate: "2027-01-05", endDate: "2027-01-08" });
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "2,345");
    const groupReplies = async () => {
      const out: string[] = [];
      for (const word of ["สถานะ", "กองกลาง"]) {
        await say(word, { userId: MINT.userId, groupId: GROUP });
        out.push(json());
      }
      return out;
    };
    const before = await groupReplies();

    await startSettlement.execute(as(TON), { tripId });
    const view = (await getSettlementFor(as(TON), tripId)) as SettlementView;
    expect(view.transfers).toHaveLength(2);
    const [first, second] = view.transfers;
    const input = (transferId: string) => ({ tripId, transferId, version: view.version });
    await markTransferSent.execute(as(TON), input(first!.transferId));
    await markTransferSent.execute(as(TON), input(second!.transferId));
    const receiver = first!.to.kind === "member" && first!.to.displayName === "กาย" ? GUY : MINT;
    await markTransferReceived.execute(as(receiver), input(first!.transferId));

    const after = await groupReplies();
    expect(after).toEqual(before);
    for (const reply of after) {
      expect(reply).not.toMatch(/เคลียร์|โอนคืน|โอนแล้ว|ได้รับแล้ว/);
      // No transfer's amount: each one gives away a single Member's figure.
      for (const t of view.transfers) expect(reply).not.toContain(`฿${(t.satang / 100).toLocaleString("en-US")}`);
    }
  });
});

describe("in a group with no linked Trip", () => {
  it("explains how to link it once, then stays silent for 24 hours", async () => {
    await newTrip();
    await say("สถานะ", { userId: MINT.userId, groupId: GROUP });
    expect(altText()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");
    expect(json()).not.toContain("โตเกียว");

    at("2027-01-11T02:59:00.000Z");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    await say("แอป", { userId: STRANGER_ID, groupId: GROUP });
    expect(replies).toHaveLength(1);

    // Another group has its own 24 hours.
    await say("pool", { userId: MINT.userId, groupId: OTHER_GROUP });
    expect(replies).toHaveLength(2);

    at("2027-01-11T03:00:01.000Z");
    await say("ยอดของฉัน", { userId: MINT.userId, groupId: GROUP });
    expect(replies).toHaveLength(3);
    expect(altText()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");
  });

  it("still answers the link command every time", async () => {
    const { tripId } = await newTrip();
    await say("สถานะ", { userId: TON.userId, groupId: GROUP });
    await say("ผูกทริป 000000", { userId: TON.userId, groupId: GROUP });
    expect(altText()).toContain("รหัสนี้ใช้ไม่ได้");
    const { code } = await createGroupLinkCode.execute(as(TON), { tripId });
    await say(`ผูกทริป ${code}`, { userId: TON.userId, groupId: GROUP });
    expect(altText()).toContain("ผูกกลุ่มนี้กับทริป “โตเกียว 5 วัน” แล้ว");
  });

  it("stores the group ID only in the bot's own table, never as a link", async () => {
    await say("สถานะ", { userId: MINT.userId, groupId: GROUP });
    expect(fake.tables("group_links")).toHaveLength(0);
    expect(fake.tables("unlinked_notices")).toEqual([expect.objectContaining({ groupId: GROUP })]);
  });
});

describe("in a 1:1 chat", () => {
  it("status to the Money holder adds the Slips waiting for approval", async () => {
    const { tripId, collectionId } = await newTrip();
    slipWaiting(tripId, collectionId, "กาย");
    await say("สถานะ", { userId: TON.userId });
    expect(altText()).toContain("1 รายการรออนุมัติ");
    expect(json()).toContain("สลิปของกาย");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/approvals`);
  });

  it("status to any other Member has no approvals count", async () => {
    const { tripId, collectionId } = await newTrip();
    slipWaiting(tripId, collectionId, "กาย");
    await say("สถานะ", { userId: MINT.userId });
    expect(json()).not.toContain("รออนุมัติ");
    expect(altText()).toContain("รอต้นตรวจ กาย");
  });

  it("balance shows a Collection with a Slip waiting as waiting, with no Pay button for it", async () => {
    const { tripId, collectionId } = await newTrip();
    slipWaiting(tripId, collectionId, "กาย");
    await say("ยอดของฉัน", { userId: GUY.userId });
    expect(altText()).toContain("ส่งสลิปแล้ว รอตรวจ");
    expect(json()).not.toContain(`/collections/${collectionId}/pay`);
  });

  it("balance shows what the sender paid in and still owes, with a Pay button", async () => {
    const { tripId, collectionId } = await newTrip();
    await pay(tripId, collectionId, "กาย", "345");
    await say("ยอดของฉัน", { userId: GUY.userId });
    expect(altText()).toContain("ยอดของกาย ทริป “โตเกียว 5 วัน”: จ่ายเข้ากองกลางแล้ว ฿345");
    expect(altText()).toContain("ต้องจ่าย ฿2,000");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}/pay`);
  });

  it("pool fills its spending bars from the Pool expenses, biggest category first (SUC-25)", async () => {
    const { tripId, collectionId } = await newTrip();
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "1,000");
    const expense = { tripId, note: "", chargedTo: "all", spentOn: "2027-01-02" };
    await recordPoolExpense.execute(as(TON), { ...expense, title: "ราเมน", amount: "300", categoryId: "food" });
    await recordPoolExpense.execute(as(TON), { ...expense, title: "แท็กซี่", amount: "450", categoryId: "transport" });
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("อาหาร");
    expect(json()).toContain("฿450");
    expect(json().indexOf("฿450")).toBeLessThan(json().indexOf("฿300"));
  });

  it("pool shows a Shortfall when more was spent than collected in 1:1; a group sees none while a Collection is open", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "1,000");
    const expense = { tripId, note: "", chargedTo: "all", spentOn: "2027-01-02" };
    await recordPoolExpense.execute(as(TON), { ...expense, title: "ที่พัก", amount: "2,500", categoryId: "stay" });

    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("เงินกองกลางขาด ฿500");
    expect(altText()).toContain("เงินกองกลางขาด ฿500");
    expect(json()).not.toContain("เหลือ ฿0");

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(`${json()} ${altText()}`).not.toContain("เงินกองกลางขาด");
    expect(json()).not.toContain("฿500");
  });

  it("pool shows each Pool log row's amount", async () => {
    const { tripId, collectionId } = await newTrip();
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "234");
    await say("pool", { userId: MINT.userId });
    expect(json()).toContain("+฿1,000");
    expect(json()).toContain("+฿234");
  });

  it("pool leaves out a payment the Money holder voided (SUC-56 M5)", async () => {
    const { tripId, collectionId } = await newTrip();
    await pay(tripId, collectionId, "กาย", "234");
    await pay(tripId, collectionId, "กาย", "567");
    const paymentId = fake.tables("payments").find((p) => p.amountSatang === 56_700)!.$id;
    await voidPayment.execute(as(TON), { tripId, paymentId, reason: "" });
    await say("pool", { userId: MINT.userId });
    expect(json()).toContain("+฿234");
    expect(json()).not.toContain("฿567");
  });

  it("with several open Trips, answers for the one nearest today and says which", async () => {
    await newTrip("เขาใหญ่ 2 วัน", { startDate: "2027-06-01", endDate: "2027-06-02" });
    await newTrip("โตเกียว 5 วัน", { startDate: "2027-04-03", endDate: "2027-04-07" });
    await say("กองกลาง", { userId: MINT.userId });
    expect(last().messages).toHaveLength(2);
    expect(last().messages[0]).toEqual({ type: "text", text: expect.stringContaining("โตเกียว 5 วัน") });
    expect(altText(1)).toContain("กองกลางทริป “โตเกียว 5 วัน”");
  });

  it("with one open Trip, sends only the card", async () => {
    await newTrip();
    await say("ใครจ่ายแล้ว", { userId: MINT.userId });
    expect(last().messages).toHaveLength(1);
  });

  it("someone with no Trip gets their (empty) Trip list, and someone never signed in the sign-in link", async () => {
    await say("ยอดของฉัน", { userId: OUTSIDER.userId });
    expect(altText()).toContain("ทริปของฉัน: ยังไม่มีทริป");
    await say("ยอดของฉัน", { userId: STRANGER_ID });
    expect(altText()).toContain("เข้าสู่ระบบ");
  });
});

describe("the Pool card a group sees once every Collection is paid (SUC-77): never an amount", () => {
  /** A confirmed payment with no Collection, as a Slip sent when none is open ends up. */
  const paidWithoutCollection = (tripId: string, member: string, amountSatang: number) =>
    fake.tables("payments").push({
      $id: `no-collection-${member}`,
      $createdAt: new Date().toISOString(),
      tripId,
      collectionId: null,
      memberId: memberIdOf(tripId, member),
      amountSatang,
      status: "confirmed",
      via: "slip",
      method: null,
      recordedByMemberId: null,
      confirmedAt: new Date().toISOString(),
    });

  it("shows the count and no Pool amount, whatever came in; 1:1 shows the Pool wallet", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    await pay(tripId, collectionId, "ต้น", "1,000");
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "2,500"); // owes ฿2,345: ฿155 over
    const expense = { tripId, note: "", chargedTo: "all", spentOn: "2027-01-02" };
    await recordPoolExpense.execute(as(TON), { ...expense, title: "ราเมน", amount: "300", categoryId: "food" });
    paidWithoutCollection(tripId, "มิ้นท์", 70_000);

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    const card = `${json()} ${altText()}`;
    expect(card).toContain("จ่ายครบ 3 จาก 3 คน");
    expect(card).toContain("รายจ่าย 1 รายการ");
    expect(card).not.toMatch(/฿|บาท|\d,\d{3}|ราเมน|อาหาร/);

    // 1:1 is unchanged: what is really in the Pool wallet.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("฿4,900");
  });

  it("a Collection only one Member owes: its row counts 1 คน and names nobody (SUC-55 H1)", async () => {
    const { tripId, collectionId } = await newTrip();
    await linkTo(tripId);
    // A ฿800 top-up for กาย alone: everyone else at ฿0.
    const { collectionId: topUp } = await createCollection.execute(as(TON), {
      tripId,
      name: "",
      amount: "800",
      dueDate: "2027-01-20",
      amounts: { [memberIdOf(tripId, "ต้น")]: "0", [memberIdOf(tripId, "มิ้นท์")]: "0" },
    });
    await pay(tripId, collectionId, "ต้น", "1,000");
    await pay(tripId, collectionId, "มิ้นท์", "1,000");
    await pay(tripId, collectionId, "กาย", "2,345");
    await pay(tripId, topUp, "กาย", "800");

    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    const card = `${json()} ${altText()}`;
    expect(card).not.toMatch(/฿|4,345|5,145|(?<![\d,])800(?!\d)|มิ้นท์|กาย/);
    expect(card).toMatch(/จ่ายรอบที่.2 · 1 คน/);
    expect(card).toMatch(/จ่ายรอบที่.1 · 3 คน/);

    // 1:1 is unchanged.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("฿5,145");
    expect(json()).toContain("กาย จ่ายรอบที่\u00a02");
  });
});

describe("the group Pool card (SUC-67, SUC-77)", () => {
  /** A Trip of 2 (ต้น, มิ้นท์) or 3 (and กาย): Collection 1 asks ฿1,000 each, and everyone has paid it. */
  async function paidTrip(size: 2 | 3) {
    const { tripId } = await createTrip.execute(as(TON), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites").find((row) => row.tripId === tripId)!.token as string;
    const names = size === 2 ? ["ต้น", "มิ้นท์"] : ["ต้น", "มิ้นท์", "กาย"];
    await joinTrip.execute(as(MINT), { token });
    if (size === 3) await joinTrip.execute(as(GUY), { token });
    const { collectionId } = await createCollection.execute(as(TON), { tripId, name: "", amount: "1,000", dueDate: "2027-01-15" });
    for (const name of names) await pay(tripId, collectionId, name, "1,000");
    await linkTo(tripId);
    return { tripId, names };
  }
  const spend = (tripId: string, amount: string) =>
    recordPoolExpense.execute(as(TON), { tripId, note: "", chargedTo: "all", spentOn: "2027-01-02", title: "ข้าวซอย", amount, categoryId: "food" });

  it.each([2, 3] as const)("%i Members: the row counts who paid, and the spending is how many expenses, with no figure", async (size) => {
    const { tripId } = await paidTrip(size);
    await spend(tripId, "150");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toMatch(new RegExp(`จ่ายรอบที่.1 · ${size} คน`));
    expect(json()).not.toMatch(/฿|มิ้นท์|กาย|ข้าวซอย|อาหาร|"text":"[^"]*\d+%/);
    expect(altText()).toContain("รายจ่าย 1 รายการ");
  });

  it("leaves a take-back out of the group's card: the Money holder's own money coming back, no row, no figure (SUC-84)", async () => {
    const { tripId } = await paidTrip(3);
    await spend(tripId, "150");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    const before = json();
    // The Money holder took ฿200 back (written straight in: the sheet is in the app, never in the chat).
    await fake.db.createRow({
      databaseId: "tp",
      tableId: "advance_repayments",
      rowId: "t-0",
      data: { tripId, expenseId: "own-cost", memberId: memberIdOf(tripId, "ต้น"), amountSatang: 20_000, paidOn: "2027-01-10", recordedByMemberId: memberIdOf(tripId, "ต้น"), takeBackId: "t-0" },
    });
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toBe(before);
    expect(json()).not.toMatch(/฿|คืนเงิน|เอาเงินคืน/);
  });

  it.each([2, 3] as const)("%i Members, Pool short: said in words, no ฿ anywhere in the card or its alt text", async (size) => {
    const { tripId } = await paidTrip(size);
    await spend(tripId, "4,000");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).not.toContain("฿");
    // No percent in any text (a bar's layout width is not text).
    expect(json()).not.toMatch(/"text":"[^"]*\d+%/);
    expect(altText()).not.toMatch(/฿|\d+%/);
    expect(json()).toContain("เงินกองกลางไม่พอ");
    expect(altText()).toContain("เงินกองกลางไม่พอ");
    expect(json()).not.toMatch(/อาหาร|ข้าวซอย|4,000/);

    // 1:1 keeps every figure.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("เงินกองกลางขาด");
    expect(json()).toContain("฿4,000");
    expect(altText()).toContain("ใช้ไป ฿4,000");
  });

  it("a top-up one Member owes, with a typed name: its row names nobody and uses the default name, in the card and alt text (1b)", async () => {
    const { tripId } = await paidTrip(3);
    const { collectionId: topUp } = await createCollection.execute(as(TON), {
      tripId,
      name: "ค่าห้องเดี่ยวของกาย",
      amount: "800",
      dueDate: "2027-01-20",
      amounts: { [memberIdOf(tripId, "ต้น")]: "0", [memberIdOf(tripId, "มิ้นท์")]: "0" },
    });
    await pay(tripId, topUp, "กาย", "800");
    await say("กองกลาง", { userId: MINT.userId, groupId: GROUP });
    expect(json()).toMatch(/จ่ายรอบที่.2 · 1 คน/);
    expect(json()).not.toContain("ค่าห้องเดี่ยว");
    expect(json()).not.toContain("กาย");

    // 1:1 is unchanged: the name and the amount.
    await say("กองกลาง", { userId: MINT.userId });
    expect(json()).toContain("กาย จ่ายรอบที่\u00a02");
    expect(json()).toContain("+฿800");
  });
});
