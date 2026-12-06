import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { splitEqually } from "@/domain/split";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import {
  as,
  at,
  BEFORE,
  guy,
  historyOf,
  moveOf,
  newTrip,
  payOf,
  paymentRow,
  prae,
  resetWorld,
  SETTLING,
  sideExpenseOf,
  startTheSettlement,
  tables,
  ton,
  world,
} from "@/test/side-payment-trip";
import { getPayeeAccountChangedFor, getPayeePromptPayFor, payeeReceivingMethodOf, removeMyPersonalAccount, revealPayeeAccount, setMyPersonalAccount } from "./account-promptpay";
import { balancesOf, getBalanceFor, listBalanceRows, listBalancesFor, poolWalletOf } from "./balance";
import { listMemberRows } from "./collections";
import { ForbiddenError, InvalidInputError } from "./mutation";
import { listExpenseRows } from "./pool-expenses";
import { getSettlementFor, startSettlement, type SettlementView } from "./settlement";
import { deleteSideExpense, updateSideExpense } from "./side-expenses";
import {
  cancelSideExpensePayment,
  confirmSideExpensePayment,
  createSideExpensePayment,
  markSideExpensePaymentNotReceived,
  markSideExpensePaymentSent,
  undoSideExpensePaymentSent,
} from "./side-payments";
import { finishTripDeletion } from "./trip-lifecycle";

// SUC-85, ADR 0010: the receiver's details (section 3: tests 16 to 20), the end Settlement (section 5:
// tests 21 to 24, 37) and the math (section 6: tests 25 to 29).

beforeEach(resetWorld);
afterEach(() => vi.useRealTimers());

const PRAE_NUMBER = "0898765432";
const HOUR = 60 * 60_000;
const balanceOf = async (memberId: string, tripId: string) => (await listBalancesFor(ton(), tripId))!.balances.get(memberId)!.balanceSatang;
const refusedAs = async (promise: Promise<unknown>, issue: { path: string; code: string }) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  expect((error as InvalidInputError).issues).toEqual([issue]);
};
const qrIdOf = (view: { payload: string } | null) => {
  const read = view && readPromptPayQr(view.payload);
  return read && read.ok ? read.id.value : null;
};

/** Guy owes แพร ฿50 and ฿15: two Side expenses แพร paid, shared by แพร and กาย. */
async function guyOwesPrae() {
  const w = await newTrip();
  const a = await sideExpenseOf(prae(), w.tripId, "100", [w.ids.prae, w.ids.guy]);
  const b = await sideExpenseOf(prae(), w.tripId, "30", [w.ids.prae, w.ids.guy], "ค่ากาแฟ");
  return { ...w, a, b };
}

describe("the receiver's details (ADR 0010 section 3)", () => {
  it("test 16: the sender gets the masked account, the QR for the stored total and the show / copy action while to_pay or sent; no other Member, nobody after confirmed, cancelled or the Settlement start", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    const paymentId = await payOf(guy(), tripId, [a, b]);
    const total = paymentRow(paymentId).amountSatang as number;
    expect(total).toBe(6_500);

    const seen = await payeeReceivingMethodOf(guy(), tripId, ids.prae, "2027-01-01", total);
    expect(seen).toMatchObject({ payee: { memberId: ids.prae, displayName: "แพร" }, method: { kind: "promptpay", last4: "5432" } });
    expect(JSON.stringify(seen!.method)).not.toContain(PRAE_NUMBER);
    expect(qrIdOf(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", total))).toBe(PRAE_NUMBER);
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toEqual({ kind: "promptpay", number: PRAE_NUMBER });
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toEqual({ kind: "promptpay", number: PRAE_NUMBER });

    // Nobody else: not ต้น, not the receiver herself, not a stranger, not another Trip's Member.
    for (const other of [ton(), prae(), as({ userId: "U33333333333333333333333333333333", name: "คนนอก" }), as(null)]) {
      expect(await getPayeePromptPayFor(other, tripId, ids.prae, "2027-01-01", total)).toBeNull();
      expect(await revealPayeeAccount(other, tripId, ids.prae, "2027-01-01")).toBeNull();
    }
    // Not for another Member than the receiver.
    expect(await getPayeePromptPayFor(guy(), tripId, ids.ton, "2027-01-01", total)).toBeNull();

    // After confirmed.
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", total)).toBeNull();
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
  });

  it("test 16: nothing after cancelled, and nothing for a Trip that takes no changes", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    const paymentId = await payOf(guy(), tripId, [a]);
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).not.toBeNull();
    tables("trips").find((t) => t.$id === tripId)!.archivedAt = "2027-01-02T00:00:00.000Z";
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    tables("trips").find((t) => t.$id === tripId)!.archivedAt = null;
    tables("trips").find((t) => t.$id === tripId)!.closedAt = "2027-01-02T00:00:00.000Z";
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
    tables("trips").find((t) => t.$id === tripId)!.closedAt = null;
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
  });

  it("test 16: a Member who left while a Side payment is still to_pay cannot see or reveal the receiver's account", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    await payOf(guy(), tripId, [a]);
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).not.toBeNull();
    tables("members").find((m) => m.$id === ids.guy)!.leftAt = "2027-01-02T00:00:00.000Z";
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await payeeReceivingMethodOf(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
  });

  it("test 17: the receiver's number and full name are in no stored row, Change history row, balance or settlement payload", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    await setMyPersonalAccount.execute(prae(), { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" });
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    const everything = JSON.stringify([
      tables("side_expense_payments"),
      tables("side_expense_payment_items"),
      tables("change_history"),
      await getBalanceFor(guy(), tripId, ids.guy),
      await getBalanceFor(guy(), tripId, ids.prae),
      await listBalancesFor(guy(), tripId),
      await getSettlementFor(guy(), tripId),
    ]);
    expect(everything).not.toMatch(/1234567890|123-4-56789-0|สมใจ|บุญมา/);
    expect(everything).not.toContain(PRAE_NUMBER);
  });

  it("test 18: with no Personal account (none, removed, or a Name-only receiver) there is no QR and no copy, and the sender can still press โอนแล้ว", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    // None set.
    const first = await payOf(guy(), tripId, [a]);
    expect(await payeeReceivingMethodOf(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    expect(paymentRow(first).status).toBe("sent");
    // Removed.
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, first));
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    await removeMyPersonalAccount.execute(prae(), {});
    const second = await payOf(guy(), tripId, [a]);
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, second));
    // A Name-only receiver can't have one.
    tables("members").find((m) => m.$id === ids.prae)!.userId = null;
    expect(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000)).toBeNull();
    expect(await revealPayeeAccount(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
    // The receiver's confirm is the proof: for a Name-only receiver, ต้น confirms for them.
    await confirmSideExpensePayment.execute(ton(), moveOf(tripId, second));
    expect(paymentRow(second).status).toBe("confirmed");
    expect(b).toBeTruthy();
  });

  it("test 19: a Money holder as receiver is shown their Personal account, never the Trip account", async () => {
    const { tripId, ids } = await newTrip();
    // ต้น created the Trip with the Trip account 0812345678 and is the Money holder; his Personal account differs.
    await setMyPersonalAccount.execute(ton(), { promptPayId: "0811111111" });
    const c = await sideExpenseOf(ton(), tripId, "60", [ids.ton, ids.guy]);
    await payOf(guy(), tripId, [c]);
    expect(qrIdOf(await getPayeePromptPayFor(guy(), tripId, ids.ton, "2027-01-01", 3_000))).toBe("0811111111");
    expect(JSON.stringify(await payeeReceivingMethodOf(guy(), tripId, ids.ton, "2027-01-01", 3_000))).not.toContain("0812345678");
  });

  it("test 20: during the receiver's 1-hour wait the sender keeps the old account, and the 'account changed' notice shows for 7 days", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    await payOf(guy(), tripId, [a]);
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: "0811111111" })).toBe("waiting");
    expect(qrIdOf(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000))).toBe(PRAE_NUMBER);
    expect(await getPayeeAccountChangedFor(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
    at("2027-01-01T04:00:01Z");
    expect(qrIdOf(await getPayeePromptPayFor(guy(), tripId, ids.prae, "2027-01-01", 5_000))).toBe("0811111111");
    expect(await getPayeeAccountChangedFor(guy(), tripId, ids.prae, "2027-01-01")).toEqual({ holderName: "แพร", changedOn: "2027-01-01" });
    at("2027-01-09T04:00:01Z");
    expect(await getPayeeAccountChangedFor(guy(), tripId, ids.prae, "2027-01-01")).toBeNull();
    expect(HOUR).toBe(3_600_000);
  });
});

describe("the end Settlement (ADR 0010 section 5)", () => {
  it("test 21: a to_pay or sent Side payment counts in no Balance", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const before = [await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)];
    expect(before).toEqual([-6_500, 6_500]);
    const paymentId = await payOf(guy(), tripId, [a, b]);
    expect([await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)]).toEqual(before);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect([await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)]).toEqual(before);
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId));
    expect([await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)]).toEqual(before);
  });

  it("test 22: at the Settlement start an unconfirmed Side payment reads as cancelled, its Side expenses are editable again, and one row carries the count; with none, no row", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const c = await sideExpenseOf(prae(), tripId, "40", [ids.prae, ids.guy], "สาม");
    const toPay = await payOf(guy(), tripId, [a]);
    const sent = await payOf(guy(), tripId, [b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, sent));
    const confirmed = await payOf(guy(), tripId, [c]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, confirmed));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, confirmed));
    const form = (sideExpenseId: string) => ({ tripId, sideExpenseId, title: "แก้", amount: "77", spentOn: "2027-01-01", categoryId: "food", note: "", chargedTo: "some", member: [ids.prae, ids.guy] });
    await expect(updateSideExpense.execute(prae(), form(a))).rejects.toBeInstanceOf(InvalidInputError);

    await startTheSettlement(tripId);
    // Stored as they were: worked out as cancelled, nothing written for each.
    expect([paymentRow(toPay).status, paymentRow(sent).status, paymentRow(confirmed).status]).toEqual(["to_pay", "sent", "confirmed"]);
    expect(historyOf("side_payments_cancelled")).toEqual([expect.objectContaining({ targetId: tripId, memberId: ids.ton })]);
    expect(JSON.parse(historyOf("side_payments_cancelled")[0]!.fields as string)).toEqual([{ field: "count", after: 2 }]);
    expect(historyOf("side_payment_cancelled")).toHaveLength(0);
    // The ones that were unconfirmed are editable and deletable again; the confirmed one stays locked for good.
    await updateSideExpense.execute(prae(), form(a));
    await deleteSideExpense.execute(prae(), { tripId, sideExpenseId: b });
    await expect(updateSideExpense.execute(prae(), form(c))).rejects.toBeInstanceOf(InvalidInputError);
    await expect(deleteSideExpense.execute(prae(), { tripId, sideExpenseId: c })).rejects.toBeInstanceOf(InvalidInputError);
  });

  it("test 22: a Settlement that starts with no unconfirmed Side payment writes no row", async () => {
    const { tripId, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    await startTheSettlement(tripId);
    expect(historyOf("side_payments_cancelled")).toHaveLength(0);
    expect(historyOf("settlement_started")).toHaveLength(1);
  });

  it("test 23: after the start, create, send, undo, confirm, 'not received' and cancel are each refused as settlement_started", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const c = await sideExpenseOf(prae(), tripId, "40", [ids.prae, ids.guy], "สาม");
    const toPay = await payOf(guy(), tripId, [a]);
    const sent = await payOf(guy(), tripId, [b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, sent));
    await startTheSettlement(tripId);
    const gone = { path: "settlement", code: "settlement_started" };
    await refusedAs(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [c] }), gone);
    await refusedAs(markSideExpensePaymentSent.execute(guy(), moveOf(tripId, toPay)), gone);
    await refusedAs(undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, sent)), gone);
    await refusedAs(markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, sent)), gone);
    await refusedAs(confirmSideExpensePayment.execute(prae(), moveOf(tripId, sent)), gone);
    await refusedAs(cancelSideExpensePayment.execute(guy(), moveOf(tripId, toPay)), gone);
    expect(paymentRow(toPay)).toMatchObject({ status: "to_pay", step: 0 });
    expect(paymentRow(sent)).toMatchObject({ status: "sent", step: 1 });
    expect(tables("side_expense_payments")).toHaveLength(2);
  });

  it("test 23: a Settlement that starts between authorize and run refuses a confirm as settlement_started, and nothing moves", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const reads: number[] = [];
    const db = world.fake.db as unknown as Record<"getRow" | "listRows", (params: unknown) => Promise<unknown>>;
    let count = 0;
    let flipAt = Number.POSITIVE_INFINITY;
    for (const method of ["getRow", "listRows"] as const) {
      const original = db[method].bind(db);
      vi.spyOn(db, method).mockImplementation(async (params) => {
        count += 1;
        if (count === flipAt) tables("settlements").push({ $id: tripId, tripId, startedAt: "2027-01-01T03:00:00.000Z", startedByMemberId: ids.ton, settledAt: null });
        return original(params);
      });
    }
    // authorize's reads: a stale confirm is refused at its end.
    await confirmSideExpensePayment.execute(prae(), { tripId, paymentId, step: 99 }).catch(() => undefined);
    reads.push(count);
    count = 0;
    flipAt = reads[0]! + 1;
    await refusedAs(confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId)), { path: "settlement", code: "settlement_started" });
    expect(paymentRow(paymentId)).toMatchObject({ status: "sent", step: 1 });
  });

  it("test 24: a confirmed Side payment stays in the Balances after the start, and the Settlement is worked out around it", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    // Guy owed ฿65 (a and b), paid ฿50 of it; another ฿15 Side expense is still to settle: ฿30 in all.
    await sideExpenseOf(prae(), tripId, "30", [ids.prae, ids.guy], "ยังค้าง");
    await startTheSettlement(tripId);
    expect([await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)]).toEqual([-3_000, 3_000]);
    const view = (await getSettlementFor(guy(), tripId)) as SettlementView;
    expect(view.transfers.map((t) => [t.from.kind === "member" && t.from.displayName, t.to.kind === "member" && t.to.displayName, t.satang])).toEqual([["กาย", "แพร", 3_000]]);
  });

  it("test 37: the lock, the gate and the Balances answer the same for the same Side payment, through effectiveStatusOf", async () => {
    const { tripId, ids, a } = await newTrip().then(async (w) => ({ ...w, a: await sideExpenseOf(prae(), w.tripId, "100", [w.ids.prae, w.ids.guy]) }));
    // Guy paid ฿100 for them both too, so the Settlement has nothing between กาย and แพร to pay.
    await sideExpenseOf(guy(), tripId, "100", [ids.prae, ids.guy], "กายจ่าย");
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NUMBER });
    const form = { tripId, sideExpenseId: a, title: "นวด", amount: "120", spentOn: "2027-01-01", categoryId: "food", note: "", chargedTo: "some", member: [ids.prae, ids.guy] };
    const answers = async () => ({
      locked: await updateSideExpense.execute(prae(), form).then(
        async () => {
          await updateSideExpense.execute(prae(), { ...form, amount: "100" }); // put it back: the probe must not change the figures
          return false;
        },
        (e: unknown) => e instanceof InvalidInputError,
      ),
      gate: (await getPayeePromptPayFor(guy(), tripId, ids.prae, SETTLING.slice(0, 10), 5_000)) !== null,
      counted: (await balanceOf(ids.guy, tripId))!,
    });
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const sentBefore = await answers();
    expect(sentBefore).toEqual({ locked: true, gate: true, counted: 0 });
    // The Settlement starts: the sent payment reads as cancelled everywhere at once.
    await startTheSettlement(tripId);
    expect(await answers()).toEqual({ locked: false, gate: false, counted: 0 });
    // A confirmed one: still locked and counted, but the gate is closed.
    resetWorld();
    const w2 = await newTrip();
    const a2 = await sideExpenseOf(prae(), w2.tripId, "100", [w2.ids.prae, w2.ids.guy]);
    await sideExpenseOf(guy(), w2.tripId, "60", [w2.ids.prae, w2.ids.guy], "กายจ่าย");
    const p2 = await payOf(guy(), w2.tripId, [a2]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(w2.tripId, p2));
    await confirmSideExpensePayment.execute(prae(), moveOf(w2.tripId, p2));
    await startTheSettlement(w2.tripId);
    const locked = await updateSideExpense.execute(prae(), { ...form, tripId: w2.tripId, sideExpenseId: a2, member: [w2.ids.prae, w2.ids.guy] }).then(() => false, (e: unknown) => e instanceof InvalidInputError);
    expect(locked).toBe(true);
    // กาย owes ฿50, is owed ฿30 for what he paid, and sent ฿50: +฿30. The gate is shut, the payment stands.
    expect(await balanceOf(w2.ids.guy, w2.tripId)).toBe(3_000);
    expect(await getPayeePromptPayFor(guy(), w2.tripId, w2.ids.prae, SETTLING.slice(0, 10), 5_000)).toBeNull();
  });

  it("test 34: the Trip delete clears both new tables", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    expect(tables("side_expense_payments")).toHaveLength(1);
    expect(tables("side_expense_payment_items")).toHaveLength(1);
    tables("trips").find((t) => t.$id === tripId)!.deletingAt = new Date(Date.now() - 60 * 60_000).toISOString();
    const images = { slips: { remove: async () => undefined }, receipts: { remove: async () => undefined } };
    await finishTripDeletion(world.fake.db, images as never, tripId);
    expect(tables("side_expense_payments")).toHaveLength(0);
    expect(tables("side_expense_payment_items")).toHaveLength(0);
    expect(paymentId).toBeTruthy();
    expect(ids.guy).toBeTruthy();
  });
});

describe("the math (ADR 0010 section 6)", () => {
  /** A ฿300 Side expense A paid for A, B, C; B paid a ฿200 one for A and B. The worked example, in satang. */
  async function workedExample() {
    const w = await newTrip();
    const { ids } = w; // A = ต้น, B = แพร, C = กาย
    const bySideExpenseOfA = await sideExpenseOf(ton(), w.tripId, "300", [ids.ton, ids.prae, ids.guy], "ของ A");
    const bySideExpenseOfB = await sideExpenseOf(prae(), w.tripId, "200", [ids.ton, ids.prae], "ของ B");
    return { ...w, bySideExpenseOfA, bySideExpenseOfB };
  }
  const figures = async (tripId: string, ids: { ton: string; prae: string; guy: string }) => [await balanceOf(ids.ton, tripId), await balanceOf(ids.prae, tripId), await balanceOf(ids.guy, tripId)];
  const transfers = async (tripId: string) => {
    const view = (await getSettlementFor(ton(), tripId)) as SettlementView;
    return view.transfers.map((t) => [t.from.kind === "member" && t.from.displayName, t.to.kind === "member" && t.to.displayName, t.satang]);
  };

  it("test 25: the worked example, with its literal figures, before and after, and the Settlement's single transfer in each case", async () => {
    const { tripId, ids, bySideExpenseOfA } = await workedExample();
    // A +฿100, B 0, C −฿100. With no mid-Trip payment, the Settlement is one transfer: C pays A ฿100.
    expect(await figures(tripId, ids)).toEqual([10_000, 0, -10_000]);
    expect(await transfers(tripId)).toEqual([["กาย", "ต้น", 10_000]]);
    // B ticks A's Side expense and pays A ฿100. A confirms.
    const paymentId = await payOf(prae(), tripId, [bySideExpenseOfA]);
    expect(paymentRow(paymentId)).toMatchObject({ fromMemberId: ids.prae, toMemberId: ids.ton, amountSatang: 10_000 });
    await markSideExpensePaymentSent.execute(prae(), moveOf(tripId, paymentId));
    expect(await figures(tripId, ids)).toEqual([10_000, 0, -10_000]);
    await confirmSideExpensePayment.execute(ton(), moveOf(tripId, paymentId));
    // A 0, B +฿100, C −฿100. The Settlement is one transfer: C pays B ฿100, not netted against what B just paid.
    expect(await figures(tripId, ids)).toEqual([0, 10_000, -10_000]);
    expect(await transfers(tripId)).toEqual([["กาย", "แพร", 10_000]]);
  });

  it("test 26: the Balances plus the Pool wallet position add up to 0 after every step of random sequences of Side expenses, Side payments, edits and Settlement starts", async () => {
    for (const seed of [11, 23, 47]) {
      resetWorld();
      let state = seed;
      const random = (n: number) => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
        return Math.floor((state / 2_147_483_648) * n);
      };
      const w = await newTrip();
      const { tripId, ids } = w;
      const everyone = [ids.ton, ids.prae, ids.guy, ids.nong];
      const contexts = { [ids.ton]: ton(), [ids.prae]: prae(), [ids.guy]: guy() } as Record<string, ReturnType<typeof ton>>;
      const lineMembers = [ids.ton, ids.prae, ids.guy];
      const sumIsZero = async () => {
        const rows = await listBalanceRows(world.fake.db, tripId);
        const balances = balancesOf((await listMemberRows(world.fake.db, tripId)).map((m) => m.$id), rows);
        const pool = poolWalletOf(rows, await listExpenseRows(world.fake.db, tripId));
        let total = pool.walletSatang - pool.shortfallSatang;
        for (const b of balances.values()) total += b.balanceSatang;
        expect(total).toBe(0);
      };
      const attempt = async (promise: Promise<unknown>) => {
        await promise.catch((error: unknown) => {
          if (!(error instanceof ForbiddenError) && !(error instanceof InvalidInputError)) throw error;
        });
      };
      for (let step = 0; step < 28; step += 1) {
        const payments = tables("side_expense_payments");
        const pick = <T>(list: T[]) => list[random(list.length)];
        const action = random(8);
        if (action <= 1) {
          const payer = pick(lineMembers)!;
          const among = everyone.filter(() => random(2) === 0);
          if (among.length > 0 && !(among.length === 1 && among[0] === payer)) {
            const satang = 1 + random(90_000);
            await attempt(sideExpenseOf(contexts[payer]!, tripId, (satang / 100).toFixed(2), among, `ของ ${step}`));
          }
        } else if (action === 2) {
          const sender = pick(lineMembers)!;
          const mine = tables("side_expense_shares").filter((s) => s.memberId === sender && (s.amountSatang as number) > 0);
          const first = pick(mine);
          const same = mine.filter((s) => tables("side_expenses").find((e) => e.$id === s.sideExpenseId)?.paidByMemberId === tables("side_expenses").find((e) => e.$id === first?.sideExpenseId)?.paidByMemberId);
          await attempt(createSideExpensePayment.execute(contexts[sender]!, { tripId, sideExpenseIds: same.filter(() => random(2) === 0).map((s) => s.sideExpenseId as string) }));
        } else if (action <= 5 && payments.length > 0) {
          const p = pick(payments)!;
          const move = pick([
            [markSideExpensePaymentSent, p.fromMemberId],
            [confirmSideExpensePayment, p.toMemberId],
            [markSideExpensePaymentNotReceived, p.toMemberId],
            [undoSideExpensePaymentSent, p.fromMemberId],
            [cancelSideExpensePayment, random(2) ? p.fromMemberId : p.toMemberId],
          ] as const)!;
          const ctx = contexts[move[1] as string];
          if (ctx) await attempt(move[0].execute(ctx, moveOf(tripId, p.$id))); // eslint-disable-line @typescript-eslint/no-explicit-any
        } else if (action === 6) {
          const expense = pick(tables("side_expenses"));
          if (expense) {
            const split = tables("side_expense_shares").filter((s) => s.sideExpenseId === expense.$id).map((s) => s.memberId as string);
            await attempt(
              updateSideExpense.execute(contexts[expense.paidByMemberId as string]!, {
                tripId,
                sideExpenseId: expense.$id,
                title: "แก้",
                amount: ((1 + random(90_000)) / 100).toFixed(2),
                spentOn: "2027-01-01",
                categoryId: "food",
                note: "",
                chargedTo: "some",
                member: split,
              }),
            );
          }
        } else if (action === 7 && step > 20) {
          at(SETTLING);
          await attempt(startSettlement.execute(ton(), { tripId }));
          at(BEFORE);
        }
        await sumIsZero();
      }
      expect(tables("side_expense_payments").length).toBeGreaterThan(0);
      expect(splitEqually(100, ["a", "b", "c"]).map((s) => s.satang)).toEqual([34, 33, 33]);
    }
  });

  it("test 27: a confirmed Side payment moves exactly +X and −X, and the Balance breakdown shows it as one line", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a, b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const before = [await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)];
    expect(before).toEqual([-6_500, 6_500]);
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect([await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)]).toEqual([0, 0]);
    const sender = (await getBalanceFor(ton(), tripId, ids.guy))!;
    const receiver = (await getBalanceFor(ton(), tripId, ids.prae))!;
    expect(sender.totals.sidePaymentsSatang).toBe(6_500);
    expect(receiver.totals.sidePaymentsSatang).toBe(-6_500);
    expect(sender.items.filter((i) => i.kind === "sidePayment")).toEqual([
      { kind: "sidePayment", itemId: paymentId, at: expect.any(String), satang: 6_500, sidePayment: { direction: "sent", otherName: "แพร", itemCount: 2 } },
    ]);
    expect(receiver.items.filter((i) => i.kind === "sidePayment")).toEqual([
      expect.objectContaining({ satang: 6_500, sidePayment: { direction: "received", otherName: "กาย", itemCount: 2 } }),
    ]);
    // The breakdown still adds up: what is listed and the totals make the Balance.
    const t = sender.totals;
    expect(t.paidInSatang + t.advancesSatang + t.sideExpensesPaidSatang - t.repaidSatang - t.sharesSatang + t.sidePaymentsSatang).toBe(sender.balanceSatang);
  });

  it("test 28: a share lowered below a confirmed item, and a deleted Side expense with a confirmed item, still leave every Balance summing to 0", async () => {
    const { tripId, ids } = await newTrip();
    const a = await sideExpenseOf(prae(), tripId, "100", [ids.prae, ids.guy]);
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    const sum = async () => (await figures()).reduce<number>((x, y) => x + (y ?? 0), 0);
    const figures = async () => [await balanceOf(ids.guy, tripId), await balanceOf(ids.prae, tripId)];
    expect(await figures()).toEqual([0, 0]);
    // Written straight into the data (the lock should make it impossible): the amount ฿80, กาย's share ฿30.
    tables("side_expenses").find((e) => e.$id === a)!.amountSatang = 8_000;
    tables("side_expense_shares").find((s) => s.sideExpenseId === a && s.memberId === ids.guy)!.amountSatang = 3_000;
    expect(await figures()).toEqual([2_000, -2_000]);
    expect(await sum()).toBe(0);
    // The Side expense gone: the sender is +X and the receiver −X. Nobody loses, and nothing is floored.
    tables("side_expenses").splice(tables("side_expenses").findIndex((e) => e.$id === a), 1);
    for (let i = tables("side_expense_shares").length - 1; i >= 0; i -= 1) if (tables("side_expense_shares")[i]!.sideExpenseId === a) tables("side_expense_shares").splice(i, 1);
    expect(await figures()).toEqual([5_000, -5_000]);
    expect(await sum()).toBe(0);
  });

  it("test 29: no netting: when the receiver also owes the sender, the sender's total is only the ticked Side expenses", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    // แพร owes กาย ฿40 from a Side expense กาย paid.
    await sideExpenseOf(guy(), tripId, "80", [ids.prae, ids.guy], "กายจ่าย");
    expect(await balanceOf(ids.guy, tripId)).toBe(-6_500 + 4_000); // a (฿50) and b (฿15) owed, ฿40 owed to him
    const paymentId = await payOf(guy(), tripId, [a]);
    expect(paymentRow(paymentId).amountSatang).toBe(5_000);
  });
});
