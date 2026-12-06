import { beforeEach, describe, expect, it } from "vitest";
import { as, guy, moveOf, newTrip, payOf, prae, resetWorld, sideExpenseOf, startTheSettlement, stranger, ton } from "@/test/side-payment-trip";
import { listItemRowsOfSideExpense } from "./side-payment-rows";
import { getSidePaymentChoicesFor, getSidePaymentFor, getSideExpensePaymentStateFor } from "./side-payment-views";
import { cancelSideExpensePayment, confirmSideExpensePayment, markSideExpensePaymentSent } from "./side-payments";

beforeEach(resetWorld);

/** Records made in the same millisecond have no order of their own: compare by ID. */
const byId = <T extends { sideExpenseId: string }>(list: T[]) => list.toSorted((x, y) => x.sideExpenseId.localeCompare(y.sideExpenseId));

/** Guy owes แพร ฿50 and ฿15 (two Side expenses she paid); แพร owes Guy ฿40 (one he paid). */
async function world() {
  const w = await newTrip();
  const a = await sideExpenseOf(prae(), w.tripId, "100", [w.ids.prae, w.ids.guy], "ค่านวด");
  const b = await sideExpenseOf(prae(), w.tripId, "30", [w.ids.prae, w.ids.guy], "ค่ากาแฟ");
  const c = await sideExpenseOf(guy(), w.tripId, "80", [w.ids.prae, w.ids.guy], "ค่าแท็กซี่");
  return { ...w, a, b, c };
}

describe("getSidePaymentChoicesFor", () => {
  it("lists what the viewer owes by payer, newest first, with what that payer owes back and no netting", async () => {
    const { tripId, ids, a, b } = await world();
    const choices = (await getSidePaymentChoicesFor(guy(), tripId))!;
    expect(choices.canPay).toBe(true);
    expect(choices.groups).toHaveLength(1);
    const group = choices.groups[0]!;
    expect(group.payee).toMatchObject({ memberId: ids.prae, displayName: "แพร" });
    expect(byId(group.bills).map((x) => [x.sideExpenseId, x.satang, x.paymentId, x.shareCount])).toEqual(
      byId([
        { sideExpenseId: b, satang: 1_500, paymentId: null, shareCount: 2 },
        { sideExpenseId: a, satang: 5_000, paymentId: null, shareCount: 2 },
      ]).map((x) => [x.sideExpenseId, x.satang, x.paymentId, x.shareCount]),
    );
    expect(group.alsoOwesMeSatang).toBe(4_000);
    expect([choices.unpaidCount, choices.unpaidSatang]).toEqual([2, 6_500]);
  });

  it("shows a bill in a live payment without a tick, and a paid one nowhere", async () => {
    const { tripId, a, b } = await world();
    const sent = await payOf(guy(), tripId, [a]);
    let group = (await getSidePaymentChoicesFor(guy(), tripId))!.groups[0]!;
    expect(byId(group.bills).map((x) => [x.sideExpenseId, x.paymentId])).toEqual(
      [...[[b, null], [a, sent]]].sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    );
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, sent));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, sent));
    const choices = (await getSidePaymentChoicesFor(guy(), tripId))!;
    group = choices.groups[0]!;
    expect(group.bills.map((x) => x.sideExpenseId)).toEqual([b]);
    expect([choices.unpaidCount, choices.unpaidSatang]).toEqual([1, 1_500]);
  });

  it("puts a cancelled payment's bills back, and the payer's own view lists nothing they owe", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    expect((await getSidePaymentChoicesFor(guy(), tripId))!.groups[0]!.bills.every((x) => x.paymentId === null)).toBe(true);
    const prae$ = (await getSidePaymentChoicesFor(prae(), tripId))!;
    expect(prae$.groups.map((g) => g.payee.displayName)).toEqual(["กาย"]);
    expect(prae$.groups[0]!.bills.map((x) => x.satang)).toEqual([4_000]);
    expect(prae$.groups[0]!.alsoOwesMeSatang).toBe(6_500);
  });

  it("cannot pay once the Settlement has started, and is null for a stranger or a signed-out visitor", async () => {
    const { tripId } = await world();
    expect(await getSidePaymentChoicesFor(stranger(), tripId)).toBeNull();
    expect(await getSidePaymentChoicesFor(as(null), tripId)).toBeNull();
    await startTheSettlement(tripId);
    const after = (await getSidePaymentChoicesFor(guy(), tripId))!;
    expect([after.canPay, after.settlementStarted]).toEqual([false, true]);
  });
});

describe("getSidePaymentFor", () => {
  it("is for the sender and the receiver only, with the stored total and the bills", async () => {
    const { tripId, ids, a, b } = await world();
    const paymentId = await payOf(guy(), tripId, [a, b]);
    const asSender = (await getSidePaymentFor(guy(), tripId, paymentId))!;
    expect(asSender).toMatchObject({ viewerRole: "sender", status: "to_pay", amountSatang: 6_500, step: 0, canAct: true, mayConfirm: false, solo: false });
    expect(asSender.sender.memberId).toBe(ids.guy);
    expect(asSender.items.map((i) => [i.title, i.satang]).sort()).toEqual([["ค่ากาแฟ", 1_500], ["ค่านวด", 5_000]].sort());
    expect(await getSidePaymentFor(prae(), tripId, paymentId)).toMatchObject({ viewerRole: "receiver", mayConfirm: true });
    expect(await getSidePaymentFor(ton(), tripId, paymentId)).toBeNull();
    expect(await getSidePaymentFor(stranger(), tripId, paymentId)).toBeNull();
    expect(await getSidePaymentFor(guy(), "nope", paymentId)).toBeNull();
  });

  it("names whoever confirms for a Name-only receiver", async () => {
    const { tripId, ids } = await newTrip();
    const owed = await sideExpenseOf(ton(), tripId, "60", [ids.ton, ids.guy], "ของต้น");
    // A Name-only Member paid: น้อง, recorded by ต้น? A Side expense is paid by who records it, so seed น้อง as payer.
    const { tables } = await import("@/test/side-payment-trip");
    const expense = tables("side_expenses").find((e) => e.$id === owed)!;
    expense.paidByMemberId = ids.nong;
    const paymentId = await payOf(guy(), tripId, [owed]);
    const asCreator = (await getSidePaymentFor(ton(), tripId, paymentId))!;
    expect(asCreator).toMatchObject({ viewerRole: "on_behalf", mayConfirm: true, receiverIsNameOnly: true });
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ viewerRole: "sender", mayConfirm: false, solo: false });
    expect(await getSidePaymentFor(prae(), tripId, paymentId)).toBeNull();
  });

  it("solo: the sender may confirm their own only when nobody else can for the Name-only receiver, and the confirmed view says so", async () => {
    const { tripId, ids } = await newTrip();
    const owed = await sideExpenseOf(ton(), tripId, "60", [ids.ton, ids.guy], "ของต้น");
    const { tables } = await import("@/test/side-payment-trip");
    tables("side_expenses").find((e) => e.$id === owed)!.paidByMemberId = ids.nong;
    const paymentId = await payOf(guy(), tripId, [owed]);
    // The creator (ต้น) can confirm for น้อง, so กาย is not the sole confirmer.
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ solo: false, confirmedAt: null, confirmedSole: false });
    for (const name of ["ต้น", "แพร"]) tables("members").find((m) => m.name === name)!.leftAt = "2027-01-03T00:00:00.000Z";
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ viewerRole: "sender", solo: true, receiverIsNameOnly: true });
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ status: "confirmed", confirmedAt: expect.any(String), confirmedSole: true });
  });

  it("an ordinary confirm is not a solo one", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ status: "confirmed", confirmedSole: false });
  });

  it("reads an unconfirmed payment as cancelled once the Settlement has started, and stops the moves", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await startTheSettlement(tripId);
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ status: "cancelled", canAct: false, cancelledBySettlement: true });
    expect(await getSidePaymentFor(prae(), tripId, paymentId)).toMatchObject({ cancelledBySettlement: true });
  });

  it("a payment the sender cancelled themselves is not 'cancelled by the Settlement', even after it starts", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    await startTheSettlement(tripId);
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ status: "cancelled", cancelledBySettlement: false });
  });

  it("a confirmed payment is final: the Settlement never cancels it", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    await startTheSettlement(tripId);
    expect(await getSidePaymentFor(guy(), tripId, paymentId)).toMatchObject({ status: "confirmed", cancelledBySettlement: false });
  });
});

describe("listItemRowsOfSideExpense", () => {
  it("returns only this Trip's rows: the same Side expense ID asked under another Trip finds nothing", async () => {
    const { tripId, a } = await world();
    await payOf(guy(), tripId, [a]);
    const { db } = guy();
    expect((await listItemRowsOfSideExpense(db, tripId, a)).map((r) => r.sideExpenseId)).toEqual([a]);
    expect(await listItemRowsOfSideExpense(db, "another-trip", a)).toEqual([]);
  });
});

describe("getSideExpensePaymentStateFor (the Side expense detail)", () => {
  it("is empty and unlocked for a bill nobody has chosen to pay", async () => {
    const { tripId, a } = await world();
    expect(await getSideExpensePaymentStateFor(prae(), tripId, a)).toEqual({ lock: null, shares: [], cancels: [] });
  });

  it("chosen but not sent: locked as waiting, no pill, and only the receiver may cancel it", async () => {
    const { tripId, ids, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    const forReceiver = (await getSideExpensePaymentStateFor(prae(), tripId, a))!;
    expect(forReceiver).toMatchObject({ lock: "pending", shares: [{ memberId: ids.guy, state: "to_pay" }] });
    expect(forReceiver.cancels).toEqual([{ paymentId, step: 0, senderName: "กาย" }]);
    expect((await getSideExpensePaymentStateFor(guy(), tripId, a))!.cancels).toEqual([]);
    expect((await getSideExpensePaymentStateFor(ton(), tripId, a))!.cancels).toEqual([]);
  });

  it("sent: a sent pill and still locked as waiting, with nothing to cancel", async () => {
    const { tripId, ids, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(await getSideExpensePaymentStateFor(prae(), tripId, a)).toEqual({ lock: "pending", shares: [{ memberId: ids.guy, state: "sent" }], cancels: [] });
  });

  it("confirmed: a paid pill and the paid lock; cancelled and Settlement-cancelled ones leave no trace", async () => {
    const { tripId, ids, a, b } = await world();
    const paid = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paid));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paid));
    expect(await getSideExpensePaymentStateFor(guy(), tripId, a)).toEqual({ lock: "paid", shares: [{ memberId: ids.guy, state: "confirmed" }], cancels: [] });
    const cancelled = await payOf(guy(), tripId, [b]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, cancelled));
    expect(await getSideExpensePaymentStateFor(guy(), tripId, b)).toEqual({ lock: null, shares: [], cancels: [] });
    const late = await payOf(guy(), tripId, [b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, late));
    await startTheSettlement(tripId);
    expect(await getSideExpensePaymentStateFor(guy(), tripId, b)).toEqual({ lock: null, shares: [], cancels: [] });
  });

  it("is null for someone who is not a Member", async () => {
    const { tripId, a } = await world();
    expect(await getSideExpensePaymentStateFor(stranger(), tripId, a)).toBeNull();
  });
});

describe("getSidePaymentChoicesFor: awaitingMe (the Trip home section)", () => {
  it("lists the sent payments the viewer confirms, and nothing for the sender or before it is sent", async () => {
    const { tripId, ids, a, b } = await world();
    const first = await payOf(guy(), tripId, [a]);
    await payOf(guy(), tripId, [b]);
    expect((await getSidePaymentChoicesFor(prae(), tripId))!.awaitingMe).toEqual([]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    const awaiting = (await getSidePaymentChoicesFor(prae(), tripId))!.awaitingMe;
    expect(awaiting).toEqual([
      expect.objectContaining({ paymentId: first, itemCount: 1, satang: 5_000, forNameOnly: false, sender: expect.objectContaining({ memberId: ids.guy }) }),
    ]);
    expect((await getSidePaymentChoicesFor(guy(), tripId))!.awaitingMe).toEqual([]);
    expect((await getSidePaymentChoicesFor(ton(), tripId))!.awaitingMe).toEqual([]);
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, first));
    expect((await getSidePaymentChoicesFor(prae(), tripId))!.awaitingMe).toEqual([]);
  });

  it("names whoever confirms for a Name-only receiver, as the payment does", async () => {
    const { tripId, ids } = await newTrip();
    const owed = await sideExpenseOf(ton(), tripId, "60", [ids.ton, ids.guy], "ของต้น");
    const { tables } = await import("@/test/side-payment-trip");
    tables("side_expenses").find((e) => e.$id === owed)!.paidByMemberId = ids.nong;
    const paymentId = await payOf(guy(), tripId, [owed]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect((await getSidePaymentChoicesFor(ton(), tripId))!.awaitingMe).toEqual([
      expect.objectContaining({ paymentId, forNameOnly: true, receiver: expect.objectContaining({ memberId: ids.nong }) }),
    ]);
    expect((await getSidePaymentChoicesFor(prae(), tripId))!.awaitingMe).toEqual([]);
  });

  it("is empty once the Settlement has started: an unconfirmed payment is already cancelled", async () => {
    const { tripId, a } = await world();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await startTheSettlement(tripId);
    expect((await getSidePaymentChoicesFor(prae(), tripId))!.awaitingMe).toEqual([]);
  });
});
