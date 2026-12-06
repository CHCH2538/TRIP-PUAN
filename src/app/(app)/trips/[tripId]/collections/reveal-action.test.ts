import { beforeEach, describe, expect, it, vi } from "vitest";

const getDataContext = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: () => getDataContext() }));
const checkLimit = vi.fn();
vi.mock("@/server/limits", () => ({ ACCOUNT_REVEALS_PER_MINUTE: 10, checkLimit: (...args: unknown[]) => checkLimit(...args) }));
const revealTripAccountForCollection = vi.fn();
vi.mock("@/server/data/payments", () => ({ revealTripAccountForCollection: (...args: unknown[]) => revealTripAccountForCollection(...args) }));
// The Collection's other actions share the file; none of them runs here.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/data/collections", () => ({}));
vi.mock("@/server/line/celebrations", () => ({}));

const { revealTripAccountAction } = await import("./actions");

const DB = { name: "db" };
const C = "abcdef0123456789abcdef01";
// An obviously fake number.
const BANK = { kind: "bank", number: "0000000000", name: "ชื่อ ทดสอบ" };
const signedIn = () => getDataContext.mockResolvedValue({ actor: { userId: "U1" }, db: DB });

beforeEach(() => {
  getDataContext.mockReset();
  checkLimit.mockReset();
  revealTripAccountForCollection.mockReset();
});

// SUC-86, ADR 0008 §7.3: the Pay screen's show / copy action, the only way a bank Trip account's whole
// number and account name reach a Member who owes a Collection.
describe("revealTripAccountAction (the Pay screen's show / copy action)", () => {
  it("counts the tap per person first, then asks the gate for this Trip and Collection, and hands back its answer", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountForCollection.mockResolvedValue(BANK);
    expect(await revealTripAccountAction("trip1", C)).toEqual({ ok: true, data: BANK });
    expect(checkLimit).toHaveBeenCalledWith(DB, "account-reveal", "U1", { perMinute: 10, failClosed: true });
    expect(revealTripAccountForCollection).toHaveBeenCalledWith({ actor: { userId: "U1" }, db: DB }, "trip1", C);
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(revealTripAccountForCollection.mock.invocationCallOrder[0]!);
  });

  it("runs the gate again on every call: nothing is remembered between two taps", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountForCollection.mockResolvedValueOnce(BANK).mockResolvedValueOnce(null);
    expect((await revealTripAccountAction("trip1", C)).ok).toBe(true);
    // Paid, a Slip waiting, Closed, archived, a Left member, no Trip account, a PromptPay one: one plain refusal.
    expect(await revealTripAccountAction("trip1", C)).toEqual({ ok: false, error: "forbidden" });
    expect(revealTripAccountForCollection).toHaveBeenCalledTimes(2);
  });

  it("past the limit (or with the counter down, which checkLimit answers the same way): refused before anything is read", async () => {
    signedIn();
    checkLimit.mockResolvedValue(false);
    expect(await revealTripAccountAction("trip1", C)).toEqual({ ok: false, error: "rate_limited" });
    expect(revealTripAccountForCollection).not.toHaveBeenCalled();
  });

  it("signed out: refused, uncounted and unread", async () => {
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await revealTripAccountAction("trip1", C)).toEqual({ ok: false, error: "forbidden" });
    expect(checkLimit).not.toHaveBeenCalled();
    expect(revealTripAccountForCollection).not.toHaveBeenCalled();
  });

  it("an error is logged by name only and comes back as failed", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountForCollection.mockRejectedValue(new Error("0000000000"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await revealTripAccountAction("trip1", C)).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("0000000000");
    logged.mockRestore();
  });
});
