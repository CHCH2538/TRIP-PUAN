import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
/** What `after` was given: the work that runs once the response is out. */
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (task: () => unknown) => void later.push(task) }));
const afterSidePaymentSent = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const afterSidePaymentConfirmed = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const afterSidePaymentNotReceived = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
vi.mock("@/server/line/payment-notices", () => ({
  afterSidePaymentSent: (...args: unknown[]) => afterSidePaymentSent(...args),
  afterSidePaymentConfirmed: (...args: unknown[]) => afterSidePaymentConfirmed(...args),
  afterSidePaymentNotReceived: (...args: unknown[]) => afterSidePaymentNotReceived(...args),
}));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/side-payments", () => ({
  createSideExpensePayment: { name: "create" },
  markSideExpensePaymentSent: { name: "sent" },
  undoSideExpensePaymentSent: { name: "undo" },
  markSideExpensePaymentNotReceived: { name: "notReceived" },
  confirmSideExpensePayment: { name: "confirm" },
  cancelSideExpensePayment: { name: "cancel" },
}));

const { cancelSidePaymentAction, confirmSidePaymentAction, createSidePaymentAction, markSentAction, notReceivedAction, soloConfirmAction, undoSentAction } = await import("./actions");

const form = (entries: Array<[string, string]>) => {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
};
const refusedWith = (path: string, code: string) => ({ ok: false, error: "invalid", issues: [{ path, code }] });

beforeEach(() => {
  runAction.mockReset();
  later.length = 0;
  for (const notice of [afterSidePaymentSent, afterSidePaymentConfirmed, afterSidePaymentNotReceived]) notice.mockClear();
  redirect.mockClear();
});

describe("createSidePaymentAction", () => {
  it("sends only the Trip and the ticked Side expense IDs, whatever else the form carries", async () => {
    runAction.mockResolvedValue({ ok: true, data: { paymentId: "p1" } });
    await expect(
      createSidePaymentAction("t1", null, form([["sideExpenseId", "s1"], ["sideExpenseId", "s2"], ["amount", "1"], ["toMemberId", "m9"], ["status", "confirmed"]])),
    ).rejects.toThrow("redirect /trips/t1/side-payments/p1");
    expect(runAction).toHaveBeenCalledWith({ name: "create" }, { tripId: "t1", sideExpenseIds: ["s1", "s2"] });
  });

  it.each([
    [refusedWith("settlement", "settlement_started"), "settlement_started"],
    [refusedWith("total", "too_big"), "too_big"],
    [refusedWith("sideExpenseIds", "in_payment"), "in_payment"],
    [refusedWith("sideExpenseIds", "too_big"), "too_big"],
  ])("answers %j as %s", async (result, error) => {
    runAction.mockResolvedValue(result);
    await expect(createSidePaymentAction("t1", null, form([["sideExpenseId", "s1"]]))).resolves.toEqual({ ok: false, error });
  });

  it("passes forbidden and rate_limited through", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(createSidePaymentAction("t1", null, form([]))).resolves.toEqual({ ok: false, error: "forbidden" });
    runAction.mockResolvedValue({ ok: false, error: "rate_limited" });
    await expect(createSidePaymentAction("t1", null, form([]))).resolves.toEqual({ ok: false, error: "rate_limited" });
  });
});

describe("soloConfirmAction (the sender confirms their own, SUC-82 solo)", () => {
  const solo = (from: string) => form([["paymentId", "p1"], ["step", "2"], ["from", from], ["amount", "9"], ["status", "confirmed"]]);

  it("sends 'sent' at the step the screen showed, then confirms at the next step, and opens the payment with confirmed=1", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await expect(soloConfirmAction("t1", null, solo("to_pay"))).rejects.toThrow("redirect /trips/t1/side-payments/p1?confirmed=1");
    expect(runAction.mock.calls).toEqual([
      [{ name: "sent" }, { tripId: "t1", paymentId: "p1", step: 2 }],
      [{ name: "confirm" }, { tripId: "t1", paymentId: "p1", step: 3 }],
    ]);
  });

  it("a payment already sent only confirms, at the step shown", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await expect(soloConfirmAction("t1", null, solo("sent"))).rejects.toThrow("confirmed=1");
    expect(runAction.mock.calls).toEqual([[{ name: "confirm" }, { tripId: "t1", paymentId: "p1", step: 2 }]]);
  });

  it("stops at a refused 'sent': it never confirms", async () => {
    runAction.mockResolvedValue(refusedWith("step", "changed"));
    await expect(soloConfirmAction("t1", null, solo("to_pay"))).resolves.toEqual({ ok: false, error: "changed" });
    expect(runAction).toHaveBeenCalledTimes(1);
  });

  it("a refused confirm is answered as it is (the server's rule: only the sender, only when nobody else can)", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: undefined }).mockResolvedValueOnce({ ok: false, error: "forbidden" });
    await expect(soloConfirmAction("t1", null, solo("to_pay"))).resolves.toEqual({ ok: false, error: "forbidden" });
  });
});

describe("the moves", () => {
  const move = form([["paymentId", "p1"], ["step", "2"], ["amount", "9"]]);

  it("send the Trip, the payment and its step as a number, and nothing else", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await markSentAction("t1", null, move);
    expect(runAction).toHaveBeenLastCalledWith({ name: "sent" }, { tripId: "t1", paymentId: "p1", step: 2 });
    await undoSentAction("t1", null, move);
    expect(runAction).toHaveBeenLastCalledWith({ name: "undo" }, { tripId: "t1", paymentId: "p1", step: 2 });
    await notReceivedAction("t1", null, move);
    expect(runAction).toHaveBeenLastCalledWith({ name: "notReceived" }, { tripId: "t1", paymentId: "p1", step: 2 });
  });

  it("tell the other side 1:1 after sent, not received and confirm (SUC-116), and only then", async () => {
    runAction.mockResolvedValue({ ok: true, data: { round: "first" } });
    await markSentAction("t1", null, move);
    await notReceivedAction("t1", null, move);
    await confirmSidePaymentAction("t1", null, move).catch(() => undefined);
    expect(afterSidePaymentSent).not.toHaveBeenCalled();
    expect(later).toHaveLength(3);
    for (const task of later) await task();
    expect(afterSidePaymentSent.mock.calls).toEqual([["t1", "p1", "first"]]);
    expect(afterSidePaymentNotReceived.mock.calls).toEqual([["t1", "p1"]]);
    expect(afterSidePaymentConfirmed.mock.calls).toEqual([["t1", "p1"]]);

    later.length = 0;
    await undoSentAction("t1", null, move);
    await cancelSidePaymentAction("t1", null, move).catch(() => undefined);
    await soloConfirmAction("t1", null, move).catch(() => undefined);
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await markSentAction("t1", null, move);
    await notReceivedAction("t1", null, move);
    await confirmSidePaymentAction("t1", null, move);
    expect(later).toHaveLength(0);
  });

  it("confirm opens the payment with confirmed=1, cancel with cancelled=1", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await expect(confirmSidePaymentAction("t1", null, move)).rejects.toThrow("redirect /trips/t1/side-payments/p1?confirmed=1");
    await expect(cancelSidePaymentAction("t1", null, move)).rejects.toThrow("redirect /trips/t1/side-payments/p1?cancelled=1");
  });

  describe("cancel: where it lands (SUC-85, designer's call on PR #304)", () => {
    const cancelFrom = (extra: Array<[string, string]>) => form([["paymentId", "p1"], ["step", "2"], ...extra]);
    beforeEach(() => runAction.mockResolvedValue({ ok: true, data: undefined }));

    it("started on the payment page: back on the payment page", async () => {
      await expect(cancelSidePaymentAction("t1", null, cancelFrom([]))).rejects.toThrow("redirect /trips/t1/side-payments/p1?cancelled=1");
    });

    it("started on the Side expense detail: back on that Side expense", async () => {
      await expect(cancelSidePaymentAction("t1", null, cancelFrom([["origin", "side-expense"], ["sideExpenseId", "s9"]]))).rejects.toThrow(
        "redirect /trips/t1/side-expenses/s9?cancelled=1",
      );
    });

    it.each([
      [[["origin", "https://evil.example/x"], ["sideExpenseId", "s9"]]],
      [[["origin", "side-expense"], ["sideExpenseId", "//evil.example"]]],
      [[["origin", "side-expense"], ["sideExpenseId", "../../account"]]],
      [[["origin", "side-expense"]]],
      [[["sideExpenseId", "s9"]]],
    ] as Array<[Array<[string, string]>]>)("anything else is the payment page, never a free URL: %j", async (extra) => {
      await expect(cancelSidePaymentAction("t1", null, cancelFrom(extra))).rejects.toThrow("redirect /trips/t1/side-payments/p1?cancelled=1");
    });

    it("the move itself is the same wherever it started", async () => {
      await expect(cancelSidePaymentAction("t1", null, cancelFrom([["origin", "side-expense"], ["sideExpenseId", "s9"]]))).rejects.toThrow();
      expect(runAction).toHaveBeenLastCalledWith({ name: "cancel" }, { tripId: "t1", paymentId: "p1", step: 2 });
    });
  });

  it.each([
    [refusedWith("step", "changed"), "changed"],
    [refusedWith("settlement", "settlement_started"), "settlement_started"],
    [refusedWith("payment", "sent"), "sent"],
    [refusedWith("payment", "confirmed"), "confirmed"],
  ])("answers %j as %s", async (result, error) => {
    runAction.mockResolvedValue(result);
    await expect(cancelSidePaymentAction("t1", null, move)).resolves.toEqual({ ok: false, error });
  });

  it("a step that is not a number never reaches the data layer as one", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [] });
    await markSentAction("t1", null, form([["paymentId", "p1"], ["step", "abc"]]));
    expect(runAction).toHaveBeenLastCalledWith({ name: "sent" }, { tripId: "t1", paymentId: "p1", step: Number.NaN });
  });
});
