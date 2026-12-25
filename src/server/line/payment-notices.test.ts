import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as slipTrip from "@/test/slip-trip";
import * as sideTrip from "@/test/side-payment-trip";
import { groupLeaks } from "@/domain/group-disclosure";
import type { Locale } from "@/strings/locale";
import { approveAdvance, getAdvanceFor, recordAdvance, recordAdvanceRepayment } from "../data/advances";
import { recordPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { getSettlementFor, isTryAgain, markTransferReceived, markTransferSent, startSettlement, undoTransferSent } from "../data/settlement";
import { confirmSideExpensePayment, markSideExpensePaymentNotReceived, markSideExpensePaymentSent, undoSideExpensePaymentSent } from "../data/side-payments";
import { confirmSlip, rejectSlip } from "../data/slip-review";
import { receiveSlip } from "../data/slips";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";
import {
  afterSlipSent,
  ANSWER_NOTICES_PER_DECIDER_PER_DAY,
  noticeAdvanceRepaid,
  noticeSidePaymentConfirmed,
  noticeSidePaymentNotReceived,
  noticeSidePaymentSent,
  noticeSlipConfirmed,
  noticeSlipRejected,
  noticeSlipSent,
  noticeTransferReceived,
  noticeTransferSent,
  PAID_NOTICES_PER_PAYER_PER_DAY,
  type NoticeDeps,
} from "./payment-notices";

// SUC-116: the bot's 1:1 messages about a payment. Obviously fake LINE IDs, from the two test Trips.
const { GUY, PRAE } = slipTrip;
const NOBODY = { sent: false, reason: "nobody" };
const SENT = { sent: true };

let pushed: Array<{ to: string; messages: LineMessage[] }> = [];
let locales: Record<string, Locale> = {};
let refuses = false;
const line: LineClient = {
  reply: async () => {
    throw new Error("a notice never replies");
  },
  content: async () => new Uint8Array(),
  push: async (to, messages) => {
    if (refuses) throw new Error("LINE API refused the call: 403");
    pushed.push({ to, messages });
  },
};
const depsOn = (db: NoticeDeps["db"]): NoticeDeps => ({
  db,
  line,
  links: appLinks({ liffId: undefined, origin: "https://trippuan.example" }),
  localeOf: async (userId) => locales[userId] ?? "th",
});

/** Every text a person reads in the last message, its alt text first. */
function read(message: LineMessage = pushed.at(-1)!.messages[0]!): string[] {
  const found = [message.altText as string];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (o.type === "text" && Array.isArray(o.contents)) return void found.push(o.contents.map((s) => (s as { text: string }).text).join(""));
    if (typeof o.text === "string") found.push(o.text);
    if (o.type === "uri") found.push(`[${o.label as string}] ${o.uri as string}`);
    Object.values(o).forEach(walk);
  };
  walk(message.contents);
  return found;
}

beforeEach(() => {
  slipTrip.resetSlipTrip();
  sideTrip.resetWorld();
  pushed = [];
  locales = {};
  refuses = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a Slip", () => {
  const t = slipTrip;
  const deps = () => depsOn(slipTrip.fake.db);
  /** กาย sends a Slip for Collection 1 (฿10,000). */
  async function guySends(ref = "REF1000") {
    const trip = await t.setup();
    await t.send(t.guy(), { ...trip, image: await t.slipImage(ref) });
    return { ...trip, slipId: t.slipRow().$id };
  }
  const money = () => slipTrip.fake.tables("push_log");

  it("tells the Money holder it was sent to, with what they owed and never as money that arrived", async () => {
    const { tripId, slipId } = await guySends();
    expect(await noticeSlipSent(deps(), tripId, slipId)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read()).toEqual([
      "กายส่งสลิปให้คุณตรวจ · เก็บเงินรอบที่ 1 เช็กในแอปธนาคารก่อน แล้วกดยืนยัน",
      "ทริปป่วน · ญี่ปุ่น",
      "กายส่งสลิปให้คุณตรวจ",
      "สำหรับ",
      "เก็บเงินรอบที่ 1",
      "ต้องจ่าย",
      "฿10,000",
      "ดูสลิปและเช็กในแอปธนาคารก่อน ถ้าเงินเข้าแล้ว ค่อยกดยืนยัน",
      `[ดูสลิป] https://trippuan.example/trips/${tripId}/approvals`,
    ]);
    expect(money()).toEqual([expect.objectContaining({ recipientCount: 1, messageType: "slip-confirmed" })]);
  });

  it("speaks the receiver's language", async () => {
    const { tripId, slipId } = await guySends();
    locales[PRAE] = "en";
    await noticeSlipSent(deps(), tripId, slipId);
    expect(read()).toEqual(expect.arrayContaining(["Trip Puan · ญี่ปุ่น", "กาย sent you a Slip", "For", "Collection 1", "To pay", "Check the Slip and your bank app. Confirm once the money is in."]));
  });

  it("is told once, however often it is asked for", async () => {
    const { tripId, slipId } = await guySends();
    await noticeSlipSent(deps(), tripId, slipId);
    expect(await noticeSlipSent(deps(), tripId, slipId)).toEqual({ sent: false, reason: "duplicate" });
    expect(pushed).toHaveLength(1);
    expect(money()).toHaveLength(1);
  });

  it("says nothing once it is decided, for another Trip's ID, or for no such Slip", async () => {
    const { tripId, slipId } = await guySends();
    expect(await noticeSlipSent(deps(), "other-trip", slipId)).toEqual(NOBODY);
    expect(await noticeSlipSent(deps(), tripId, "nope")).toEqual(NOBODY);
    await rejectSlip.execute(t.prae(), { tripId, slipId, reason: "ยอดไม่ตรง" });
    expect(await noticeSlipSent(deps(), tripId, slipId)).toEqual(NOBODY);
    expect(pushed).toHaveLength(0);
  });

  it("with no Collection, says so and names no amount", async () => {
    const { tripId, collectionId } = await t.setup();
    await recordPayment.execute(t.prae(), { tripId, collectionId, memberId: t.memberIdOf("กาย"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    await receiveSlip(slipTrip.fake.db, { tripId, collectionId: null, memberId: t.memberIdOf("กาย"), bytes: await t.slipImage("REF1001"), now: new Date() }, t.slipDeps());
    await noticeSlipSent(deps(), tripId, t.slipRow().$id);
    expect(read()).toContain("กองกลาง ไม่ได้ระบุรอบ");
    expect(read().join()).not.toContain("฿");
  });

  it("the Money holder's own Slip tells nobody", async () => {
    const trip = await t.setup();
    await t.send(t.prae(), { ...trip, image: await t.slipImage("REF1002") });
    expect(await noticeSlipSent(deps(), trip.tripId, t.slipRow().$id)).toEqual(NOBODY);
  });

  it("confirmed: tells the sender who confirmed, how much, and that they are done", async () => {
    const { tripId, collectionId, slipId } = await guySends();
    await confirmSlip.execute(t.prae(), { tripId, slipId, amount: "10,000", checkedBank: true });
    expect(await noticeSlipConfirmed(deps(), tripId, slipId)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([GUY]);
    expect(read()).toEqual([
      "แพรยืนยันแล้ว ฿10,000 · เก็บเงินรอบที่ 1",
      "ทริปป่วน · ญี่ปุ่น",
      "แพรยืนยันแล้ว",
      "฿10,000",
      "สำหรับ",
      "เก็บเงินรอบที่ 1",
      "นับว่าจ่ายแล้ว ไม่ต้องทำอะไรต่อ",
      `[ดูในแอป] https://trippuan.example/trips/${tripId}/collections/${collectionId}/slip`,
    ]);
  });

  it("confirmed for less: says what is left, never that they are done", async () => {
    const { tripId, slipId } = await guySends();
    await confirmSlip.execute(t.prae(), { tripId, slipId, amount: "4,000", checkedBank: true });
    await noticeSlipConfirmed(deps(), tripId, slipId);
    expect(read()[0]).toBe("แพรยืนยันแล้ว ฿4,000 · เก็บเงินรอบที่ 1 ยังเหลือ ฿6,000");
    expect(read()).toEqual(expect.arrayContaining(["฿4,000", "ยังเหลือ", "฿6,000", "จ่ายแล้วบางส่วน"]));
    expect(read().join()).not.toContain("ไม่ต้องทำอะไรต่อ");
  });

  it("rejected: tells its sender only, with the reason and who gave it, and that it isn't counted", async () => {
    const { tripId, collectionId, slipId } = await guySends();
    await rejectSlip.execute(t.prae(), { tripId, slipId, reason: "ยอดไม่ตรง" });
    expect(await noticeSlipRejected(deps(), tripId, slipId)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([GUY]);
    expect(read()).toEqual([
      "สลิปไม่ผ่าน เหตุผลจากแพร: ยอดไม่ตรง เปิดดูในแอปแล้วส่งสลิปใหม่",
      "ทริปป่วน · ญี่ปุ่น",
      "สลิปไม่ผ่าน",
      "สำหรับ",
      "เก็บเงินรอบที่ 1",
      "เหตุผลจากแพร",
      "ยอดไม่ตรง",
      "ยังไม่นับว่าจ่ายรอบนี้",
      `[ดูในแอป] https://trippuan.example/trips/${tripId}/collections/${collectionId}/slip`,
    ]);
    // Neither the log nor the console holds the reason.
    expect(JSON.stringify([money(), vi.mocked(console.warn).mock.calls, vi.mocked(console.error).mock.calls])).not.toContain("ยอดไม่ตรง");
  });

  it("rejected with the longest reason: whole on the card, and the alt text within LINE's 400", async () => {
    const { tripId, slipId } = await guySends();
    const reason = "ก".repeat(200);
    await rejectSlip.execute(t.prae(), { tripId, slipId, reason });
    await noticeSlipRejected(deps(), tripId, slipId);
    expect(read()).toContain(reason);
    expect(read()[0]!.length).toBeLessThanOrEqual(400);
  });

  it("rejected when no new Slip can be sent (a Left member, the Settlement started): doesn't ask for one", async () => {
    const { tripId, slipId } = await guySends();
    await rejectSlip.execute(t.prae(), { tripId, slipId, reason: "ยอดไม่ตรง" });
    // Marked as left only once the Trip started: set straight in the test data.
    slipTrip.fake.tables("members").find((m) => m.userId === GUY)!.leftAt = new Date().toISOString();
    await noticeSlipRejected(deps(), tripId, slipId);
    expect(read()[0]).toBe("สลิปไม่ผ่าน เหตุผลจากแพร: ยอดไม่ตรง");
  });

  it("a confirmed Slip gets no reject message and a rejected one no confirm", async () => {
    const { tripId, slipId } = await guySends();
    expect(await noticeSlipConfirmed(deps(), tripId, slipId)).toEqual(NOBODY);
    expect(await noticeSlipRejected(deps(), tripId, slipId)).toEqual(NOBODY);
    await confirmSlip.execute(t.prae(), { tripId, slipId, amount: "10,000", checkedBank: true });
    expect(await noticeSlipRejected(deps(), tripId, slipId)).toEqual(NOBODY);
    expect(pushed).toHaveLength(0);
  });

  it("someone whose account is gone is told nothing", async () => {
    const { tripId, slipId } = await guySends();
    slipTrip.fake.tables("members").find((m) => m.userId === PRAE)!.userId = null;
    expect(await noticeSlipSent(deps(), tripId, slipId)).toEqual(NOBODY);
    expect(money()).toHaveLength(0);
  });

  it("a push LINE refuses is logged by its status, without a name, an amount or an ID", async () => {
    const { tripId, slipId } = await guySends();
    refuses = true;
    expect(await noticeSlipSent(deps(), tripId, slipId)).toEqual({ sent: false, reason: "failed" });
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("payment-sent");
    expect(logged).not.toMatch(/กาย|แพร|10,000|U[0-9a-f]{32}/);
  });

  it("the Advance paid back from the Pool: tells the Member, with nothing to confirm", async () => {
    const { tripId, collectionId } = await t.setup();
    await recordPayment.execute(t.prae(), { tripId, collectionId, memberId: t.memberIdOf("มิ้นท์"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    const { expenseId } = await recordAdvance.execute(t.guy(), { tripId, title: "ค่าแท็กซี่สนามบิน", amount: "800", spentOn: "2026-12-03", categoryId: "transport", note: "", chargedTo: "all" });
    // An Advance needs a Receipt to be approved: set straight in the test data.
    slipTrip.fake.tables("pool_expenses").find((e) => e.$id === expenseId)!.receiptFileId = "receipt-1";
    const versionOf = async () => (await getAdvanceFor(t.prae(), tripId, expenseId))!.version;
    await approveAdvance.execute(t.prae(), { tripId, expenseId, version: await versionOf() });
    const { repaymentId } = await recordAdvanceRepayment.execute(t.prae(), { tripId, expenseId, version: await versionOf(), amount: "800", paidOn: "2026-12-03", method: "transfer" });
    expect(await noticeAdvanceRepaid(deps(), tripId, repaymentId)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([GUY]);
    expect(read()).toEqual([
      "แพรบันทึกว่าคืนเงินให้คุณ ฿800 · ค่าแท็กซี่สนามบิน",
      "ทริปป่วน · ญี่ปุ่น",
      "แพรบันทึกว่าคืนเงินให้คุณ",
      "฿800",
      "สำหรับ",
      "ค่าแท็กซี่สนามบิน",
      "ถ้ายังไม่ได้เงิน บอกแพรได้เลย",
      `[ดูในแอป] https://trippuan.example/trips/${tripId}/advances/${expenseId}`,
    ]);
    // A take-back is the Money holder paying themselves.
    slipTrip.fake.tables("advance_repayments")[0]!.takeBackId = "tb1";
    expect(await noticeAdvanceRepaid(deps(), tripId, repaymentId)).toEqual(NOBODY);
  });

  describe("a Settlement transfer", () => {
    /** แพร paid ฿1,000 from the Pool that nobody filled: each of the 5 owes, so กาย pays the Pool's holder back. */
    async function settling() {
      const { tripId } = await t.setup();
      await recordPoolExpense.execute(t.prae(), { tripId, title: "ที่พัก", amount: "1,000", spentOn: "2026-12-03", categoryId: "stay", note: "", chargedTo: "all" });
      t.at("2027-04-10T03:00:00.000Z");
      await startSettlement.execute(t.ton(), { tripId });
      const view = await getSettlementFor(t.guy(), tripId);
      if (!view || isTryAgain(view)) throw new Error("no Settlement");
      const mine = view.transfers.find((x) => x.from.kind === "member" && x.from.isMe)!;
      return { tripId, input: { tripId, transferId: mine.transferId, version: view.version } };
    }

    it("marked sent: tells the receiver; again only when it is a new event", async () => {
      const { tripId, input } = await settling();
      const { sentRowId } = await markTransferSent.execute(t.guy(), input);
      expect(await noticeTransferSent(deps(), tripId, sentRowId!)).toEqual(SENT);
      expect(pushed.map((p) => p.to)).toEqual([PRAE]);
      expect(read()).toEqual([
        "กายแจ้งว่าโอนให้คุณ ฿200 แล้ว เช็กในแอปธนาคารก่อน แล้วกดยืนยัน",
        "ทริปป่วน · ญี่ปุ่น",
        "กายแจ้งว่าโอนให้คุณแล้ว",
        "฿200",
        "สำหรับ",
        "เคลียร์เงิน",
        "เช็กในแอปธนาคารก่อน ถ้าเงินเข้าแล้ว ค่อยกดยืนยัน",
        `[เช็กและยืนยัน] https://trippuan.example/trips/${tripId}/settlement?transfer=${input.transferId}`,
      ]);

      // A second tap is no new event; taken back and sent again is one they were told about.
      expect((await markTransferSent.execute(t.guy(), input)).sentRowId).toBeNull();
      await undoTransferSent.execute(t.guy(), input);
      expect(await noticeTransferSent(deps(), tripId, sentRowId!)).toEqual(NOBODY);
      await markTransferSent.execute(t.guy(), input);
      expect(await noticeTransferSent(deps(), tripId, sentRowId!)).toEqual({ sent: false, reason: "duplicate" });
      expect(pushed).toHaveLength(1);
    });

    it("received: tells the payer, and a late 'sent' message says nothing", async () => {
      const { tripId, input } = await settling();
      const { sentRowId } = await markTransferSent.execute(t.guy(), input);
      const { transferId } = await markTransferReceived.execute(t.prae(), input);
      expect(await noticeTransferSent(deps(), tripId, sentRowId!)).toEqual(NOBODY);
      expect(await noticeTransferReceived(deps(), tripId, transferId)).toEqual(SENT);
      expect(pushed.map((p) => p.to)).toEqual([GUY]);
      expect(read()).toEqual(expect.arrayContaining(["แพรยืนยันแล้ว ฿200 · เคลียร์เงิน", "นับว่าจ่ายแล้ว ไม่ต้องทำอะไรต่อ", `[ดูในแอป] https://trippuan.example/trips/${tripId}/settlement?transfer=${transferId}`]));
    });
  });
});

describe("a Side payment", () => {
  const { sideExpenseOf, payOf, moveOf, newTrip, guy, prae, ton } = sideTrip;
  const deps = () => depsOn(sideTrip.world.fake.db);
  /** กาย owes แพร ฿50 for a Side expense, and has made the Side payment. */
  async function guyPaysPrae() {
    const { tripId, ids } = await newTrip();
    const a = await sideExpenseOf(prae(), tripId, "100", [ids.prae, ids.guy], "ของขวัญวันเกิดกาย");
    return { tripId, ids, paymentId: await payOf(guy(), tripId, [a]) };
  }
  const mark = async (tripId: string, paymentId: string) => (await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId))).round;

  it("sent: tells the receiver how much and for how many, never a bill's title", async () => {
    const { tripId, paymentId } = await guyPaysPrae();
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, await mark(tripId, paymentId))).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([sideTrip.PRAE]);
    expect(read()).toEqual([
      "กายแจ้งว่าโอนให้คุณ ฿50 แล้ว เช็กในแอปธนาคารก่อน แล้วกดยืนยัน",
      "ทริปป่วน · ญี่ปุ่น",
      "กายแจ้งว่าโอนให้คุณแล้ว",
      "฿50",
      "สำหรับ",
      "จ่ายแยก 1 รายการ",
      "เช็กในแอปธนาคารก่อน ถ้าเงินเข้าแล้ว ค่อยกดยืนยัน",
      `[เช็กและยืนยัน] https://trippuan.example/trips/${tripId}/side-payments/${paymentId}`,
    ]);
    expect(JSON.stringify(pushed)).not.toContain("ของขวัญ");
  });

  it("undone and sent again is quiet; sent again after 'not received' is told again, once", async () => {
    const { tripId, paymentId } = await guyPaysPrae();
    await noticeSidePaymentSent(deps(), tripId, paymentId, await mark(tripId, paymentId));
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, "first")).toEqual(NOBODY);
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, await mark(tripId, paymentId))).toEqual({ sent: false, reason: "duplicate" });

    sideTrip.at("2027-01-01T04:00:00Z");
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId));
    expect(await noticeSidePaymentNotReceived(deps(), tripId, paymentId)).toEqual(SENT);
    const round = await mark(tripId, paymentId);
    expect(round).not.toBe("first");
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, round)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([sideTrip.PRAE, sideTrip.GUY, sideTrip.PRAE]);
  });

  it("not received: tells the sender to check their bank app, and never says they didn't pay", async () => {
    const { tripId, paymentId } = await guyPaysPrae();
    await mark(tripId, paymentId);
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId));
    await noticeSidePaymentNotReceived(deps(), tripId, paymentId);
    expect(read()).toEqual([
      "แพรแจ้งว่าเงิน ฿50 ยังไม่เข้า เช็กในแอปธนาคาร แล้วแจ้งอีกครั้ง",
      "ทริปป่วน · ญี่ปุ่น",
      "แพรแจ้งว่าเงินยังไม่เข้า",
      "฿50",
      "สำหรับ",
      "จ่ายแยก 1 รายการ",
      "เช็กในแอปธนาคารก่อน ถ้าโอนไปแล้วจริง กดโอนแล้วใหม่",
      `[ดูในแอป] https://trippuan.example/trips/${tripId}/side-payments/${paymentId}`,
    ]);
  });

  it("confirmed: tells the sender", async () => {
    const { tripId, paymentId } = await guyPaysPrae();
    await mark(tripId, paymentId);
    expect(await noticeSidePaymentConfirmed(deps(), tripId, paymentId)).toEqual(NOBODY);
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(await noticeSidePaymentConfirmed(deps(), tripId, paymentId)).toEqual(SENT);
    expect(pushed.map((p) => p.to)).toEqual([sideTrip.GUY]);
    expect(read()).toEqual(expect.arrayContaining(["แพรยืนยันแล้ว ฿50 · จ่ายแยก 1 รายการ", "นับว่าจ่ายแล้ว ไม่ต้องทำอะไรต่อ"]));
  });

  describe("to a Name-only Member (SUC-82)", () => {
    /** แพร records น้อง's bill as paid by น้อง: กาย (or ต้น) owes น้อง. The payer is set straight in the test data. */
    async function owesNong(sender: ReturnType<typeof guy>, senderId: "guy" | "ton") {
      const { tripId, ids } = await newTrip();
      const a = await sideExpenseOf(prae(), tripId, "100", [ids.nong, ids[senderId]]);
      sideTrip.tables("side_expenses").find((e) => e.$id === a)!.paidByMemberId = ids.nong;
      return { tripId, paymentId: await payOf(sender, tripId, [a]) };
    }

    it("tells the Trip creator who confirms for them, and says whose money it is", async () => {
      const { tripId, paymentId } = await owesNong(guy(), "guy");
      await noticeSidePaymentSent(deps(), tripId, paymentId, await mark(tripId, paymentId));
      expect(pushed.map((p) => p.to)).toEqual([sideTrip.TON]);
      expect(read()).toEqual(
        expect.arrayContaining(["กายแจ้งว่าโอนให้น้อง ฿50 แล้ว คุณเป็นคนยืนยันแทน", "กายแจ้งว่าโอนให้น้องแล้ว", "คุณเป็นคนยืนยันแทนน้อง ถามก่อนว่าเงินเข้าแล้ว ค่อยกดยืนยัน"]),
      );
      await markSideExpensePaymentNotReceived.execute(ton(), moveOf(tripId, paymentId));
      await noticeSidePaymentNotReceived(deps(), tripId, paymentId);
      expect(pushed.at(-1)!.to).toBe(sideTrip.GUY);
      expect(read()[2]).toBe("ต้นแจ้งว่าน้องยังไม่ได้เงิน");
    });

    it("tells nobody when any Member may confirm: the creator is the one who paid", async () => {
      const { tripId, paymentId } = await owesNong(ton(), "ton");
      await markSideExpensePaymentSent.execute(ton(), moveOf(tripId, paymentId));
      expect(await noticeSidePaymentSent(deps(), tripId, paymentId, "first")).toEqual(NOBODY);
      expect(pushed).toHaveLength(0);
    });
  });

  it("one payer can cause 10 messages a day, one receiver's answers 40: past it the payment stands and nobody is told", async () => {
    expect([PAID_NOTICES_PER_PAYER_PER_DAY, ANSWER_NOTICES_PER_DECIDER_PER_DAY]).toEqual([10, 40]);
    const { tripId, paymentId } = await guyPaysPrae();
    await mark(tripId, paymentId);
    for (let i = 0; i < 10; i++) expect(await noticeSidePaymentSent(deps(), tripId, paymentId, `round ${i}`)).toEqual(SENT);
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, "round 10")).toEqual({ sent: false, reason: "limit" });
    expect(sideTrip.paymentRow(paymentId).status).toBe("sent");
    // The next Bangkok day starts again.
    sideTrip.at("2027-01-02T03:00:00Z");
    expect(await noticeSidePaymentSent(deps(), tripId, paymentId, "round 11")).toEqual(SENT);
  });

  it("every card is 1:1 material: the strict group rule would refuse it, and so does sendPush by its type", async () => {
    const { tripId, paymentId } = await guyPaysPrae();
    await noticeSidePaymentSent(deps(), tripId, paymentId, await mark(tripId, paymentId));
    expect(groupLeaks(pushed[0]!.messages, ["กาย"])).not.toEqual([]);
    expect(pushed.every((p) => /^U[0-9a-f]{32}$/.test(p.to))).toBe(true);
  });
});

describe("from the app", () => {
  it("never throws, even when the bot isn't configured, and logs no detail", async () => {
    vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", "");
    vi.stubEnv("LINE_CHANNEL_SECRET", "");
    await expect(afterSlipSent("trip-1", "slip-1")).resolves.toBeUndefined();
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("Payment notice failed (slip)");
    expect(logged).not.toMatch(/trip-1|slip-1/);
  });
});

