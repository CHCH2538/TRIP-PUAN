import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args), getDataContext: async () => ({ db: "db" }) }));
vi.mock("@/server/data/payments", () => ({ voidPayment: { name: "voidPayment" } }));
vi.mock("@/server/data/advances", () => ({ takeBackFromPool: { name: "takeBackFromPool" } }));
const isClosedTripFor = vi.fn();
vi.mock("@/server/data/pool-expenses", () => ({ isClosedTripFor: (...args: unknown[]) => isClosedTripFor(...args) }));

const { takeBackFromPoolAction, voidPaymentAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => vi.clearAllMocks());

describe("voidPaymentAction (SUC-56 M5)", () => {
  it("voids with the bound Trip and payment and the typed reason, then back to the Pool log with the toast", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { paymentId: "p1" } });
    await expect(voidPaymentAction("t1", "p1", null, form({ reason: "ซ้ำ" }))).rejects.toThrow("redirect /trips/t1/pool-log?voided=1");
    expect(runAction).toHaveBeenCalledWith({ name: "voidPayment" }, { tripId: "t1", paymentId: "p1", reason: "ซ้ำ" });
  });

  it("returns a refusal as it is", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    expect(await voidPaymentAction("t1", "p1", null, form({}))).toEqual({ ok: false, error: "forbidden" });
    expect(runAction).toHaveBeenCalledWith({ name: "voidPayment" }, { tripId: "t1", paymentId: "p1", reason: "" });
    expect(redirect).not.toHaveBeenCalled();
  });
});

// Test 38 (SUC-84): the take-back's Server Action sends the amount and the version, and nothing else.
describe("takeBackFromPoolAction (SUC-84)", () => {
  it("sends only the Trip, the amount as typed and the version the page bound, then back to the Pool log with the toast", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { takeBackId: "m-t0", takenSatang: 60_000 } });
    // Anything else the browser puts in the form is never read: not a Member, a cost, a date or a payer.
    const data = form({ amount: "600", memberId: "m2", expenseId: "e1", paidOn: "2027-01-01", paidByMemberId: "m2", takeBackId: "x", version: "forged" });
    await expect(takeBackFromPoolAction("t1", "v1", null, data)).rejects.toThrow("redirect /trips/t1/pool-log?takenBack=1");
    expect(runAction).toHaveBeenCalledWith({ name: "takeBackFromPool" }, { tripId: "t1", amount: "600", version: "v1" });
  });

  it("sends an empty amount when the form has none, and returns a refusal as it is", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "amount", code: "more_than_most" }] });
    expect(await takeBackFromPoolAction("t1", "v1", null, form({}))).toEqual({ ok: false, error: "invalid", issues: [{ path: "amount", code: "more_than_most" }] });
    expect(runAction).toHaveBeenCalledWith({ name: "takeBackFromPool" }, { tripId: "t1", amount: "", version: "v1" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("answers `closed` when the Trip was closed meanwhile, and forbidden otherwise", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValueOnce(true);
    expect(await takeBackFromPoolAction("t1", "v1", null, form({ amount: "1" }))).toEqual({ ok: false, error: "closed" });
    isClosedTripFor.mockResolvedValueOnce(false);
    expect(await takeBackFromPoolAction("t1", "v1", null, form({ amount: "1" }))).toEqual({ ok: false, error: "forbidden" });
  });
});
