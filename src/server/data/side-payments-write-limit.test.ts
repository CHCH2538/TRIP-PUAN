import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";

// ADR 0010 test 33: the six Side payment mutations are writes. Past WRITES_PER_MINUTE a call through runAction
// gets rate_limited before anything is read or written.
const actor = vi.hoisted(() => ({ current: null as { userId: string; name: string } | null }));
const fake = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import("@/test/fake-tables-db").fakeTablesDb> }));
vi.mock("../auth/session", () => ({ getActor: async () => actor.current }));
vi.mock("./db", () => ({ tablesDb: () => fake.current.db }));

const { fakeTablesDb } = await import("@/test/fake-tables-db");
const { WRITES_PER_MINUTE } = await import("../limits");
const { defineMutation, runAction } = await import("./index");
const sidePayments = await import("./side-payments");

beforeEach(() => {
  actor.current = { userId: "U33333333333333333333333333333333", name: "กาย" };
  fake.current = fakeTablesDb();
});

describe("the write limit on Side payments", () => {
  it("test 33: each of the six mutations is refused as rate_limited past WRITES_PER_MINUTE, and writes nothing", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-10T03:00:10.000Z"), toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const filler = defineMutation({ name: "filler", input: z.object({}), authorize: () => true, run: async () => undefined });
    for (let i = 0; i < WRITES_PER_MINUTE; i++) expect((await runAction(filler, {})).ok).toBe(true);
    const move = { tripId: "t1", paymentId: "p1", step: 0 };
    const results = [
      await runAction(sidePayments.createSideExpensePayment, { tripId: "t1", sideExpenseIds: ["s1"] }),
      await runAction(sidePayments.markSideExpensePaymentSent, move),
      await runAction(sidePayments.undoSideExpensePaymentSent, move),
      await runAction(sidePayments.markSideExpensePaymentNotReceived, move),
      await runAction(sidePayments.confirmSideExpensePayment, move),
      await runAction(sidePayments.cancelSideExpensePayment, move),
    ];
    for (const result of results) expect(result).toEqual({ ok: false, error: "rate_limited" });
    expect(fake.current.tables("side_expense_payments")).toHaveLength(0);
    expect(fake.current.tables("side_expense_payment_items")).toHaveLength(0);
  });
});
