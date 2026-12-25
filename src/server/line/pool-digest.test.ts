import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, ton } from "@/test/slip-trip";
import { getTakeBackFor, recordAdvance, recordOwnMoneyCost, takeBackFromPool } from "../data/advances";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { recordPayment } from "../data/payments";
import { createCollection } from "../data/collections";
import { rejectSlip } from "../data/slip-review";
import { deletePoolExpense, recordPoolExpense } from "../data/pool-expenses";
import { archiveTrip } from "../data/trip-lifecycle";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";
import { sendPoolDigests } from "./pool-digest";

// SUC-84, ADR 0009 section 7, tests 26 to 29: the daily Pool digest. Obviously fake LINE IDs. The Slip
// trip (src/test/slip-trip.ts): ต้น's Trip "ญี่ปุ่น", แพร is the Money holder, กาย and มิ้นท์ are Members.
const GROUP = "C00000000000000000000000000000000";
const DAY = "2026-12-10";
// 20:00 Bangkok is 13:00 UTC. A record "at 12:00" is 05:00 UTC; the job starts at 20:05.
const noon = "2026-12-10T05:00:00.000Z";
const runAt = (day: string, hhmm = "13:05") => new Date(`${day}T${hhmm}:00.000Z`);

let pushes: Array<{ to: string; messages: LineMessage[] }> = [];
let pushFails = false;
const line: LineClient = {
  reply: async () => {},
  push: async (to, messages) => {
    if (pushFails) throw new Error("LINE refused");
    pushes.push({ to, messages });
  },
  content: async () => new Uint8Array(),
};
const deps = () => ({ db: fake.db, line, links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }), countdownImageUrl: "https://trippuan.example/cards/countdown-v1.png" });
const run = (day = DAY, hhmm = "13:05") => sendPoolDigests(deps(), runAt(day, hhmm));
const altText = () => pushes.at(-1)!.messages[0]!.altText as string;

/** The Slip trip with ฿10,000 paid in, linked to GROUP (unless told not to). */
async function newTrip(options: { link?: boolean } = {}) {
  const { tripId, collectionId } = await setup();
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
  if (options.link !== false) {
    const { code } = await createGroupLinkCode.execute(ton(), { tripId });
    await linkGroup.execute(ton(), { code, groupId: GROUP });
  }
  return tripId;
}

const poolExpense = (tripId: string, patch: Record<string, unknown> = {}) =>
  recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,000", spentOn: DAY, categoryId: "food", note: "", chargedTo: "all", ...patch });
const advanceInput = (tripId: string) => ({ tripId, title: "ค่าแท็กซี่", amount: "500", spentOn: DAY, categoryId: "transport", note: "", chargedTo: "all" });
/** A pay-back of กาย's Advance by แพร, the row recordAdvanceRepayment writes: no takeBackId. */
const payBack = (tripId: string) =>
  fake.tables("advance_repayments").push({
    $id: `pb-${fake.tables("advance_repayments").length}`,
    $createdAt: new Date().toISOString(),
    tripId,
    expenseId: "advance-1",
    memberId: memberIdOf("กาย"),
    amountSatang: 10_000,
    paidOn: DAY,
    recordedByMemberId: memberIdOf("แพร"),
    method: "transfer",
  });
const digestRows = () => fake.tables("digests_sent");

beforeEach(() => {
  resetSlipTrip();
  pushes = [];
  pushFails = false;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the counts (test 26)", () => {
  it("sends one card with the total, and stores the counts by kind (take-backs one per takeBackId)", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await poolExpense(tripId, { title: "แท็กซี่" });
    payBack(tripId);
    // A take-back writes one repayment row per cost it covered: two rows, one take-back.
    const takeBack = { tripId, expenseId: "x", memberId: "m", amountSatang: 100, paidOn: DAY, recordedByMemberId: "m", $createdAt: noon };
    fake.tables("advance_repayments").push({ $id: "tb-a", ...takeBack, takeBackId: "tb1" }, { $id: "tb-b", ...takeBack, takeBackId: "tb1" });

    expect(await run()).toEqual({ sent: 1, skipped: 0 });
    expect(pushes).toHaveLength(1);
    expect(altText()).toBe("24 ชั่วโมงที่ผ่านมา มีเงินออกจากกองกลาง 4 รายการ · ดูในแอป");
    expect(digestRows()).toEqual([
      expect.objectContaining({ tripId, date: DAY, expenseCount: 2, payBackCount: 1, takeBackCount: 1, result: "sent" }),
    ]);
  });

  it("a real take-back that wrote 2 repayment rows counts as takeBackCount 1 and payBackCount 0 (SUC-84 PR 3 column)", async () => {
    const tripId = await newTrip();
    at(noon);
    await recordOwnMoneyCost.execute(prae(), advanceInput(tripId));
    await recordOwnMoneyCost.execute(prae(), { ...advanceInput(tripId), title: "ค่ารถไฟ" });
    const figures = (await getTakeBackFor(prae(), tripId))!;
    await takeBackFromPool.execute(prae(), { tripId, amount: "1,000", version: figures.version });

    const rows = fake.tables("advance_repayments");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.takeBackId)).size).toBe(1);
    expect(rows[0]!.takeBackId).toBeTruthy();

    await run();
    expect(digestRows()).toEqual([expect.objectContaining({ tripId, date: DAY, expenseCount: 0, payBackCount: 0, takeBackCount: 1, result: "sent" })]);
    expect(altText()).toBe("24 ชั่วโมงที่ผ่านมา มีเงินออกจากกองกลาง 1 รายการ · ดูในแอป");
  });

  it("does not count an own-money cost, an Advance, a Payment in or a Side expense", async () => {
    const tripId = await newTrip();
    at(noon);
    await recordOwnMoneyCost.execute(prae(), advanceInput(tripId));
    await recordAdvance.execute(guy(), advanceInput(tripId));
    await run();
    expect(pushes).toHaveLength(0);
    expect(digestRows()).toHaveLength(0);
  });

  it("does not count a record deleted before the digest is built", async () => {
    const tripId = await newTrip();
    at(noon);
    const { expenseId } = await poolExpense(tripId);
    await poolExpense(tripId, { title: "แท็กซี่" });
    await deletePoolExpense.execute(prae(), { tripId, expenseId });
    await run();
    expect(altText()).toContain("1 รายการ");
    expect(digestRows()[0]).toEqual(expect.objectContaining({ expenseCount: 1 }));
  });

  it("links the card's button to the Pool log on the same window, and nothing else", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await run();
    const uris = JSON.stringify(pushes[0]!.messages).match(/"uri":"[^"]*"/g);
    expect(uris).toEqual([`"uri":"https://liff.line.me/1234567890-AbCdEfGh/trips/${tripId}/pool-log?window=${DAY}&dir=out"`]);
  });
});

describe("the window (test 27)", () => {
  it("a record at 19:59:59 is in today's digest, one at 20:00:00 in tomorrow's; a back-dated date spent changes nothing", async () => {
    const tripId = await newTrip();
    at("2026-12-10T12:59:59.000Z");
    await poolExpense(tripId, { spentOn: "2026-11-01" });
    at("2026-12-10T13:00:00.000Z");
    await poolExpense(tripId, { title: "แท็กซี่" });

    await run(DAY, "13:05");
    expect(digestRows()).toEqual([expect.objectContaining({ date: DAY, expenseCount: 1 })]);

    await run("2026-12-11", "13:05");
    expect(digestRows()).toContainEqual(expect.objectContaining({ date: "2026-12-11", expenseCount: 1 }));
  });

  it("a job that starts an hour late counts the same window", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await run(DAY, "13:59");
    expect(digestRows()).toEqual([expect.objectContaining({ date: DAY, expenseCount: 1 })]);
  });
});

describe("who gets one (test 28)", () => {
  it("nobody on a day with no outflow, and nothing is stored", async () => {
    await newTrip();
    expect(await run()).toEqual({ sent: 0, skipped: 0 });
    expect(pushes).toHaveLength(0);
    expect(digestRows()).toHaveLength(0);
  });

  it("not a Trip with no linked group", async () => {
    const tripId = await newTrip({ link: false });
    at(noon);
    await poolExpense(tripId);
    await run();
    expect(pushes).toHaveLength(0);
    expect(digestRows()).toHaveLength(0);
  });

  it("not an Archived Trip", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await archiveTrip.execute(ton(), { tripId });
    await run();
    expect(pushes).toHaveLength(0);
    expect(digestRows()).toHaveLength(0);
  });

  it("a Closed Trip with its group still linked gets the digest of its last day", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    fake.tables("trips").find((trip) => trip.$id === tripId)!.closedAt = noon;
    expect(await run()).toEqual({ sent: 1, skipped: 0 });
    expect(pushes).toHaveLength(1);
  });

  it("a Trip being deleted gets nothing", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    fake.tables("trips").find((trip) => trip.$id === tripId)!.deletingAt = noon;
    await run();
    expect(pushes).toHaveLength(0);
  });
});

describe("sent once (test 29)", () => {
  it("a second run on the same day sends nothing", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await run();
    expect(await run(DAY, "13:30")).toEqual({ sent: 0, skipped: 0 });
    expect(pushes).toHaveLength(1);
    expect(digestRows()).toHaveLength(1);
  });

  it("two runs at once send one message", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await Promise.all([run(), run()]);
    expect(pushes).toHaveLength(1);
    expect(digestRows()).toHaveLength(1);
  });

  it("a push LINE refuses keeps its row and is not tried again that day", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    pushFails = true;
    expect(await run()).toEqual({ sent: 0, skipped: 1 });
    expect(digestRows()).toEqual([expect.objectContaining({ result: "failed" })]);
    pushFails = false;
    await run(DAY, "13:30");
    expect(pushes).toHaveLength(0);
  });

  it("a push the month's 240 stops keeps its row with the result quota and is not tried again that day", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    fake.tables("push_log").push({ $id: "used", month: "2026-12", recipientCount: 240, messageType: "reminder" });
    expect(await run()).toEqual({ sent: 0, skipped: 1 });
    expect(digestRows()).toEqual([expect.objectContaining({ result: "quota" })]);
    fake.tables("push_log").length = 0;
    await run(DAY, "13:30");
    expect(pushes).toHaveLength(0);
  });

  it("the next day is a new day: a new outflow gets its own card", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await run();
    at("2026-12-11T05:00:00.000Z");
    await poolExpense(tripId, { title: "แท็กซี่" });
    await run("2026-12-11");
    expect(pushes).toHaveLength(2);
    expect(digestRows().map((row) => row.date)).toEqual([DAY, "2026-12-11"]);
  });
});

// SUC-116: the Countdown card rides in the same push. กาย, แพร, ต้น and น้อง still owe ฿10,000; มิ้นท์ has paid.
describe("the Countdown card (SUC-116)", () => {
  const collectionId = () => fake.tables("collections")[0]!.$id;
  const slipFrom = async (ctx: ReturnType<typeof guy>, tripId: string, ref: string) => {
    await send(ctx, { tripId, collectionId: collectionId(), image: await slipImage(ref) });
    return slipRow().$id;
  };
  const texts = () => JSON.stringify(pushes.at(-1)!.messages);

  it("goes out alone on a day with no money out, says who sent only as counts, and leaves a row with no counts", async () => {
    const tripId = await newTrip();
    at(noon);
    await slipFrom(guy(), tripId, "REF0001");
    expect(await run()).toEqual({ sent: 1, skipped: 0 });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.to).toBe(GROUP);
    // มิ้นท์'s payment by hand counts as sent; กาย is the one new today.
    expect(altText()).toBe("วันนี้ส่งสลิปเพิ่มอีก 1 คน เหลืออีก 3 คน · เก็บเงินรอบที่ 1");
    expect(texts()).toContain("ส่งแล้ว 2 จาก 5 คน");
    expect(digestRows()).toEqual([expect.objectContaining({ tripId, date: DAY, expenseCount: 0, payBackCount: 0, takeBackCount: 0, result: "sent" })]);
  });

  it("with money out too, is one push with the digest first: it costs nothing more of the month", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await slipFrom(guy(), tripId, "REF0001");
    await run();
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.messages.map((m) => m.altText)).toEqual([expect.stringContaining("เงินออกจากกองกลาง"), expect.stringContaining("เหลืออีก 3 คน")]);
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ recipientCount: 5, messageType: "pool-digest" })]);
  });

  it("a rejected Slip still counts, and the second one is nobody new: the group can't tell", async () => {
    const tripId = await newTrip();
    at(noon);
    const slipId = await slipFrom(guy(), tripId, "REF0001");
    await rejectSlip.execute(prae(), { tripId, slipId, reason: "ยอดไม่ตรง" });
    await run();
    expect(altText()).toContain("วันนี้ส่งสลิปเพิ่มอีก 1 คน เหลืออีก 3 คน");

    at("2026-12-11T05:00:00.000Z");
    await slipFrom(guy(), tripId, "REF0002");
    expect(await run("2026-12-11")).toEqual({ sent: 0, skipped: 0 });
    expect(pushes).toHaveLength(1);
  });

  it("one card for each Collection someone sent for, the soonest due first", async () => {
    const tripId = await newTrip();
    const second = await createCollection.execute(ton(), { tripId, name: "ค่าที่พัก", amount: "3,000", dueDate: "2027-01-02" });
    at(noon);
    await slipFrom(guy(), tripId, "REF0001");
    await send(mint(), { tripId, collectionId: second.collectionId, image: await slipImage("REF0002") });
    await run();
    expect(pushes[0]!.messages.map((m) => m.altText)).toEqual([expect.stringContaining("ค่าที่พัก"), expect.stringContaining("เก็บเงินรอบที่ 1")]);
  });

  it("stops at 150 of the month alone, while the digest still goes", async () => {
    const tripId = await newTrip();
    at(noon);
    await slipFrom(guy(), tripId, "REF0001");
    fake.tables("push_log").push({ $id: "used", month: "2026-12", recipientCount: 146, messageType: "reminder" });
    expect(await run()).toEqual({ sent: 0, skipped: 1 });
    expect(digestRows()).toEqual([expect.objectContaining({ result: "quota" })]);

    at("2026-12-11T05:00:00.000Z");
    await poolExpense(tripId);
    await slipFrom(mint(), tripId, "REF0002").catch(() => undefined);
    expect(await run("2026-12-11")).toEqual({ sent: 1, skipped: 0 });
  });

  it("nothing on a Closed Trip, once the Settlement started, for a Slip with no Collection, or one sent after 20:00", async () => {
    const tripId = await newTrip();
    at(noon);
    await slipFrom(guy(), tripId, "REF0001");
    const trip = fake.tables("trips").find((t) => t.$id === tripId)!;
    trip.closedAt = noon;
    await run();
    trip.closedAt = null;
    fake.tables("settlements").push({ $id: tripId, tripId, startedAt: noon });
    await run();
    fake.tables("settlements").length = 0;
    const slip = slipRow();
    await run("2026-12-09");
    await run("2026-12-11");
    slip.collectionId = null;
    await run();
    expect(pushes).toHaveLength(0);
    expect(digestRows()).toHaveLength(0);
  });

  it("a Countdown that fails never costs the group its digest", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId);
    await slipFrom(guy(), tripId, "REF0001");
    expect(await sendPoolDigests({ ...deps(), countdownImageUrl: "http://localhost:3000/cards/countdown-v1.png" }, runAt(DAY))).toEqual({ sent: 1, skipped: 0 });
    expect(pushes[0]!.messages).toHaveLength(1);
    expect(altText()).toContain("เงินออกจากกองกลาง");
  });
});

describe("what the job keeps and says", () => {
  it("stores counts only and logs counts only: no group ID, name, amount or title", async () => {
    const tripId = await newTrip();
    at(noon);
    await poolExpense(tripId, { title: "ข้าวมันไก่ของแพร", amount: "1,234" });
    await run();
    const stored = JSON.stringify(digestRows());
    const logged = JSON.stringify(vi.mocked(console.info).mock.calls) + JSON.stringify(vi.mocked(console.warn).mock.calls) + JSON.stringify(vi.mocked(console.error).mock.calls);
    for (const text of [stored, logged]) {
      expect(text).not.toContain(GROUP);
      expect(text).not.toMatch(/ข้าวมันไก่|แพร|ต้น|1,234|123400/);
    }
    expect(Object.keys(digestRows()[0]!).filter((key) => !key.startsWith("$")).toSorted()).toEqual(["date", "expenseCount", "payBackCount", "result", "takeBackCount", "tripId"]);
  });
});
