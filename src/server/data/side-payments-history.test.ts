import { beforeEach, describe, expect, it } from "vitest";
import { guy, moveOf, newTrip, payOf, prae, resetWorld, sideExpenseOf, startTheSettlement, tables, ton } from "@/test/side-payment-trip";
import { getChangeHistoryFor } from "./pool-log";
import {
  cancelSideExpensePayment,
  confirmSideExpensePayment,
  markSideExpensePaymentNotReceived,
  markSideExpensePaymentSent,
  undoSideExpensePaymentSent,
} from "./side-payments";

// SUC-85: the Change history shows a Side payment's life, one row per move, by the two Members and the
// amount. Never a Side expense title, never an account (ADR 0010 section 6).

beforeEach(resetWorld);

/** แพร paid ฿100 for her and กาย: กาย owes ฿50. */
async function guyOwesPrae() {
  const w = await newTrip();
  const a = await sideExpenseOf(prae(), w.tripId, "100", [w.ids.prae, w.ids.guy]);
  return { ...w, a };
}

const sidePayments = async (tripId: string) =>
  (await getChangeHistoryFor(ton(), tripId))!.changes.filter((c) => c.subject.kind === "sidePayment");

describe("Change history: Side payments", () => {
  it("each move is one line by sender and receiver, with the amount and the number of bills", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId));
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));

    const lines = await sidePayments(tripId);
    expect(lines.map((c) => (c.subject.kind === "sidePayment" ? c.subject.event : null)).sort()).toEqual(
      ["confirmed", "created", "notReceived", "sent", "sent", "sentUndone", "sent"].sort(),
    );
    const created = lines.find((c) => c.subject.kind === "sidePayment" && c.subject.event === "created")!;
    expect(created.actor.memberId).toBe(ids.guy);
    expect(created.subject).toMatchObject({
      kind: "sidePayment",
      recordId: paymentId,
      sender: { memberId: ids.guy },
      receiver: { memberId: ids.prae },
      satang: 5000,
      count: 1,
      onBehalf: false,
      sole: false,
    });
    expect(created.fields).toEqual([]);
    const confirmed = lines.find((c) => c.subject.kind === "sidePayment" && c.subject.event === "confirmed")!;
    expect(confirmed.actor.memberId).toBe(ids.prae);
    expect(JSON.stringify(lines)).not.toContain("ค่านวด");
  });

  it("a cancel keeps who cancelled: the sender, or the receiver", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const b = await sideExpenseOf(prae(), tripId, "40", [ids.prae, ids.guy], "สอง");
    const first = await payOf(guy(), tripId, [a]);
    const second = await payOf(guy(), tripId, [b]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, first));
    await cancelSideExpensePayment.execute(prae(), moveOf(tripId, second));
    const cancelled = (await sidePayments(tripId)).filter((c) => c.subject.kind === "sidePayment" && c.subject.event === "cancelled");
    expect(cancelled.map((c) => [c.subject.recordId, c.actor.memberId]).sort()).toEqual([[first, ids.guy], [second, ids.prae]].sort());
  });

  it("a confirm on behalf of a Name-only receiver says so, and says when the sender closed it alone", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const row = tables("members").find((m) => m.$id === ids.prae)!;
    row.userId = null;
    row.leftAt = "2027-01-03T00:00:00.000Z";
    await confirmSideExpensePayment.execute(ton(), moveOf(tripId, paymentId));
    const [line] = (await sidePayments(tripId)).filter((c) => c.subject.kind === "sidePayment" && c.subject.event === "confirmed");
    expect(line!.actor.memberId).toBe(ids.ton);
    expect(line!.subject).toMatchObject({ onBehalf: true, sole: false });
  });

  it("the sender who closes it alone is recorded as sole", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const row = tables("members").find((m) => m.$id === ids.prae)!;
    row.userId = null;
    row.leftAt = "2027-01-03T00:00:00.000Z";
    tables("members").find((m) => m.$id === ids.ton)!.leftAt = "2027-01-03T00:00:00.000Z";
    await confirmSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    const [line] = (await sidePayments(tripId)).filter((c) => c.subject.kind === "sidePayment" && c.subject.event === "confirmed");
    expect(line!.actor.memberId).toBe(ids.guy);
    expect(line!.subject).toMatchObject({ onBehalf: true, sole: true });
  });

  it("the Settlement starting with an unconfirmed Side payment leaves one line with the count", async () => {
    const { tripId, a, ids } = await guyOwesPrae();
    const b = await sideExpenseOf(prae(), tripId, "40", [ids.prae, ids.guy], "สอง");
    await payOf(guy(), tripId, [a]);
    await payOf(guy(), tripId, [b]);
    await startTheSettlement(tripId);
    const view = (await getChangeHistoryFor(ton(), tripId))!;
    const line = view.changes.find((c) => c.subject.kind === "sidePaymentsCancelled");
    expect(line?.subject).toMatchObject({ kind: "sidePaymentsCancelled", recordId: tripId, count: 2 });
    expect(line?.fields).toEqual([]);
  });
});
