import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
/** What `after` was given: the work that runs once the response is out. */
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (task: () => unknown) => void later.push(task) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/slip-review", () => ({ confirmSlip: { name: "confirmSlip" }, rejectSlip: { name: "rejectSlip" } }));
vi.mock("@/server/line/celebrations", () => ({ celebrateAfterConfirm: async () => undefined }));
const told = vi.fn<(...args: string[]) => Promise<void>>(async () => undefined);
vi.mock("@/server/line/payment-notices", () => ({
  afterSlipConfirmed: (...args: string[]) => told("confirmed", ...args),
  afterSlipRejected: (...args: string[]) => told("rejected", ...args),
}));

const { confirmSlipAction, rejectSlipAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  told.mockClear();
  later.length = 0;
});

// SUC-116: the payer hears that their Slip was confirmed or rejected, after the response.
describe("the LINE message to the payer", () => {
  it("goes out after a confirm, and the queue opens again", async () => {
    runAction.mockResolvedValue({ ok: true, data: { paymentId: "p1", memberId: "m1", amountSatang: 100 } });
    await expect(confirmSlipAction("t1", "s1", null, form({ amount: "1", checkedBank: "true" }))).rejects.toThrow("redirect /trips/t1/approvals?confirmed=s1&payment=p1");
    expect(told).not.toHaveBeenCalled();
    for (const task of later) await task();
    expect(told.mock.calls).toEqual([["confirmed", "t1", "s1"]]);
  });

  it("goes out after a reject, without the reason: the message reads it from the record", async () => {
    runAction.mockResolvedValue({ ok: true, data: { memberId: "m1" } });
    await expect(rejectSlipAction("t1", "s1", null, form({ reason: "ยอดไม่ตรง" }))).rejects.toThrow("redirect /trips/t1/approvals?rejected=s1");
    for (const task of later) await task();
    expect(told.mock.calls).toEqual([["rejected", "t1", "s1"]]);
  });

  it("doesn't go out when either is refused", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await confirmSlipAction("t1", "s1", null, form({ amount: "1" }));
    await rejectSlipAction("t1", "s1", null, form({ reason: "x" }));
    expect(later).toHaveLength(0);
  });
});
