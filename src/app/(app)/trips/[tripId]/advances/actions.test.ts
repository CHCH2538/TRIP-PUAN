import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
class Redirect extends Error {
  constructor(readonly url: string) {
    super(url);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
/** What `after` was given: the work that runs once the response is out. */
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (task: () => unknown) => void later.push(task) }));
const afterAdvanceRepaid = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
vi.mock("@/server/line/payment-notices", () => ({
  afterAdvanceRepaid: (...args: unknown[]) => afterAdvanceRepaid(...args),
}));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}), runAction: (...args: unknown[]) => runAction(...args) }));
const isClosedTripFor = vi.fn(async () => false);
vi.mock("@/server/data/pool-expenses", () => ({ isClosedTripFor: () => isClosedTripFor() }));
const removeReceipt = vi.fn<(fileId: string) => Promise<undefined>>(async () => undefined);
vi.mock("@/server/data/receipt-images", () => ({ appwriteReceiptImages: () => ({ remove: (fileId: string) => removeReceipt(fileId) }) }));
vi.mock("@/server/data/advances", () => ({
  recordAdvance: { name: "recordAdvance" },
  recordOwnMoneyCost: { name: "recordOwnMoneyCost" },
  updateAdvance: { name: "updateAdvance" },
  deleteAdvance: { name: "deleteAdvance" },
  approveAdvance: { name: "approveAdvance" },
  rejectAdvance: { name: "rejectAdvance" },
  recordAdvanceRepayment: { name: "recordAdvanceRepayment" },
}));

const {
  approveAdvanceAction,
  deleteAdvanceAction,
  recordAdvanceAction,
  recordAdvanceRepaymentAction,
  recordOwnMoneyCostAction,
  rejectAdvanceAction,
  updateAdvanceAction,
} = await import("./actions");

const form = (entries: Array<[string, string]>) => {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
};

const expenseForm = form([
  ["title", "ค่าแท็กซี่"],
  ["amount", "500"],
  ["spentOn", "2027-01-01"],
  ["categoryId", "transport"],
  ["note", ""],
  ["chargedTo", "some"],
  ["member", "m1"],
  ["member", "m2"],
  // Never read: the server decides these.
  ["paidByMemberId", "m9"],
  ["advanceStatus", "approved"],
]);
const expenseInput = { title: "ค่าแท็กซี่", amount: "500", spentOn: "2027-01-01", categoryId: "transport", note: "", chargedTo: "some", member: ["m1", "m2"] };
const V = "0123456789abcdef";

/** Where a successful action sends the person. */
const redirectOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Redirect);
  return (error as Redirect).url;
};

beforeEach(() => {
  runAction.mockReset();
  later.length = 0;
  afterAdvanceRepaid.mockClear();
  revalidatePath.mockReset();
  removeReceipt.mockClear();
  isClosedTripFor.mockResolvedValue(false);
});

describe("Advance actions", () => {
  it("record: sends the form as text, never who paid or the status, then opens the new Advance", async () => {
    runAction.mockResolvedValue({ ok: true, data: { expenseId: "x1" } });
    expect(await redirectOf(recordAdvanceAction("t1", null, expenseForm))).toBe("/trips/t1/advances/x1?sent=1");
    expect(runAction).toHaveBeenCalledWith({ name: "recordAdvance" }, { tripId: "t1", ...expenseInput });
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
  });

  it("own-money cost (SUC-84): the same text fields, never who paid or the status, through runAction (the per-person write limit), then the Advance, already counted", async () => {
    runAction.mockResolvedValue({ ok: true, data: { expenseId: "x2" } });
    expect(await redirectOf(recordOwnMoneyCostAction("t1", null, expenseForm))).toBe("/trips/t1/advances/x2?approved=1");
    expect(runAction).toHaveBeenCalledWith({ name: "recordOwnMoneyCost" }, { tripId: "t1", ...expenseInput });
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
  });

  it("own-money cost: a refusal comes back as it is: the write limit, someone who no longer holds the money, a closed Trip", async () => {
    runAction.mockResolvedValue({ ok: false, error: "rate_limited" });
    expect(await recordOwnMoneyCostAction("t1", null, expenseForm)).toEqual({ ok: false, error: "rate_limited" });
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await recordOwnMoneyCostAction("t1", null, expenseForm)).toEqual({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValue(true);
    expect(await recordOwnMoneyCostAction("t1", null, expenseForm)).toEqual({ ok: false, error: "closed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("update: the bound tripId, expenseId and version, and the form; back to the Advance, saying if it went back to wait", async () => {
    runAction.mockResolvedValue({ ok: true, data: { resubmitted: false } });
    expect(await redirectOf(updateAdvanceAction("t1", "x1", V, null, expenseForm))).toBe("/trips/t1/advances/x1?edited=1");
    expect(runAction).toHaveBeenLastCalledWith({ name: "updateAdvance" }, { tripId: "t1", expenseId: "x1", version: V, ...expenseInput });
    runAction.mockResolvedValue({ ok: true, data: { resubmitted: true } });
    expect(await redirectOf(updateAdvanceAction("t1", "x1", V, null, expenseForm))).toBe("/trips/t1/advances/x1?resent=1");
  });

  it("delete: the bound version; removes the Receipt photo once deleted, then the Trip home", async () => {
    runAction.mockResolvedValue({ ok: true, data: { receiptFileId: "f1" } });
    expect(await redirectOf(deleteAdvanceAction("t1", "x1", V))).toBe("/trips/t1?deletedAdvance=1");
    expect(runAction).toHaveBeenLastCalledWith({ name: "deleteAdvance" }, { tripId: "t1", expenseId: "x1", version: V });
    expect(removeReceipt).toHaveBeenCalledWith("f1");
    runAction.mockResolvedValue({ ok: true, data: { receiptFileId: null } });
    await redirectOf(deleteAdvanceAction("t1", "x1", V));
    expect(removeReceipt).toHaveBeenCalledTimes(1);
  });

  it("approve and reject: the bound version; S14 goes back to the queue, the detail stays on the Advance", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    expect(await redirectOf(approveAdvanceAction("t1", "x1", V, "queue"))).toBe("/trips/t1/approvals?approvedAdvance=x1");
    expect(runAction).toHaveBeenLastCalledWith({ name: "approveAdvance" }, { tripId: "t1", expenseId: "x1", version: V });
    expect(await redirectOf(approveAdvanceAction("t1", "x1", V, "detail"))).toBe("/trips/t1/advances/x1?approved=1");
    // Anything else bound is the detail.
    expect(await redirectOf(approveAdvanceAction("t1", "x1", V, "https://evil.example"))).toBe("/trips/t1/advances/x1?approved=1");
    expect(await redirectOf(rejectAdvanceAction("t1", "x1", V, "queue", null, form([["reason", "ยอดผิด"]])))).toBe(
      "/trips/t1/approvals?rejectedAdvance=x1",
    );
    expect(runAction).toHaveBeenLastCalledWith({ name: "rejectAdvance" }, { tripId: "t1", expenseId: "x1", version: V, reason: "ยอดผิด" });
    expect(await redirectOf(rejectAdvanceAction("t1", "x1", V, "detail", null, form([["reason", "ยอดผิด"]])))).toBe("/trips/t1/advances/x1?rejected=1");
  });

  it("repay: the amount and the day, never more than owed (the sheet's too_big), then the Advance with its toast", async () => {
    runAction.mockResolvedValue({ ok: true, data: { repaymentId: "r1", owedSatang: 30_000 } });
    expect(await redirectOf(recordAdvanceRepaymentAction("t1", "x1", V, null, form([["amount", "200"], ["paidOn", "2027-01-02"], ["method", "cash"], ["note", "ล็อบบี้"]])))).toBe(
      "/trips/t1/advances/x1?paidBack=r1",
    );
    expect(runAction).toHaveBeenLastCalledWith({ name: "recordAdvanceRepayment" }, { tripId: "t1", expenseId: "x1", version: V, amount: "200", paidOn: "2027-01-02", method: "cash", note: "ล็อบบี้" });
    // SUC-116: the Member paid back hears it, after the response; a refused one tells nobody.
    expect(later).toHaveLength(1);
    await later[0]!();
    expect(afterAdvanceRepaid).toHaveBeenCalledWith("t1", "r1");
    later.length = 0;
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "amount", code: "more_than_owed" }] });
    expect(await recordAdvanceRepaymentAction("t1", "x1", V, null, form([["amount", "900"]]))).toEqual({
      ok: false,
      error: "invalid",
      issues: [{ path: "amount", code: "too_big" }],
    });
  });

  it("passes refusals through as they are (a changed version included), and says the Trip is Closed when that is why", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "receipt", code: "receipt-required" }] });
    expect(await approveAdvanceAction("t1", "x1", V, "queue")).toEqual({ ok: false, error: "invalid", issues: [{ path: "receipt", code: "receipt-required" }] });
    expect(revalidatePath).not.toHaveBeenCalled();
    const changed = { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
    runAction.mockResolvedValue(changed);
    expect(await approveAdvanceAction("t1", "x1", V, "detail")).toEqual(changed);
    expect(await updateAdvanceAction("t1", "x1", V, null, expenseForm)).toEqual(changed);
    expect(await recordAdvanceRepaymentAction("t1", "x1", V, null, form([]))).toEqual(changed);
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await deleteAdvanceAction("t1", "x1", V)).toEqual({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValue(true);
    expect(await deleteAdvanceAction("t1", "x1", V)).toEqual({ ok: false, error: "closed" });
  });
});
