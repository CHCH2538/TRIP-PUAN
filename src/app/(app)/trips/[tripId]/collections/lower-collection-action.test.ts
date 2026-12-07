import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, InvalidInputError } from "@/server/data/mutation";

const getDataContext = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: () => getDataContext() }));
const checkLimit = vi.fn();
vi.mock("@/server/limits", () => ({ ACCOUNT_REVEALS_PER_MINUTE: 10, WRITES_PER_MINUTE: 30, checkLimit: (...args: unknown[]) => checkLimit(...args) }));
const execute = vi.fn();
const settlementStartedForMember = vi.fn();
vi.mock("@/server/data/collections", () => ({
  lowerCollectionAmount: { name: "lowerCollectionAmount", execute: (...args: unknown[]) => execute(...args) },
  settlementStartedForMember: (...args: unknown[]) => settlementStartedForMember(...args),
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
// The Collection's other actions share the file; none of them runs here.
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/data/payments", () => ({}));
vi.mock("@/server/qr-svg", () => ({}));
vi.mock("@/server/line/celebrations", () => ({}));

const { lowerCollectionAmountAction } = await import("./actions");

const DB = { name: "db" };
const C = "abcdef0123456789abcdef01";
const M = "0123456789abcdef01234567";
const CTX = { actor: { userId: "U1" }, db: DB };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
/** ฿10,000 expected, as the screen showed it, in satang. */
const run = (fields: Record<string, string>) => lowerCollectionAmountAction("trip1", C, null, form({ expected: "1000000", ...fields }));

beforeEach(() => {
  getDataContext.mockReset();
  checkLimit.mockReset();
  execute.mockReset();
  settlementStartedForMember.mockReset();
  settlementStartedForMember.mockResolvedValue(false);
  revalidatePath.mockReset();
  getDataContext.mockResolvedValue(CTX);
  checkLimit.mockResolvedValue(true);
  execute.mockResolvedValue(undefined);
});

const refusedWith = (...issues: Array<{ path: string; code: string }>) => execute.mockRejectedValue(new InvalidInputError("lowerCollectionAmount", issues));

// SUC-106 (ADR 0011): bound to the Trip and Collection; the browser sends the typed baht, the amount the
// screen showed, and (for one Member) who. The server parses and checks every one of them.
describe("lowerCollectionAmountAction", () => {
  it("counts the tap per person first (failing closed), then lowers for everyone: the bound Trip and Collection, the parsed satang, no Member", async () => {
    expect(await run({ amount: "5,000" })).toEqual({ ok: true });
    expect(checkLimit).toHaveBeenCalledWith(DB, "lower-collection", "U1", { perMinute: 30, failClosed: true });
    expect(execute).toHaveBeenCalledWith(CTX, { tripId: "trip1", collectionId: C, expectedSatang: 1_000_000, newSatang: 500_000 });
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(execute.mock.invocationCallOrder[0]!);
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
  });

  it("lowers for one Member when the form names one; the server checks the Member belongs to the Trip (C1)", async () => {
    expect(await run({ amount: "0", memberId: M })).toEqual({ ok: true });
    expect(execute).toHaveBeenCalledWith(CTX, { tripId: "trip1", collectionId: C, memberId: M, expectedSatang: 1_000_000, newSatang: 0 });
  });

  it("a Member from another Trip, or one that is not there, comes back from the server as forbidden, and nothing is revalidated", async () => {
    execute.mockRejectedValue(new ForbiddenError("lowerCollectionAmount"));
    expect(await run({ amount: "100", memberId: "0000000000000000aaaaaaaa" })).toEqual({ ok: false, error: "forbidden" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("an empty memberId is the form for everyone, and the Trip and Collection are the bound ones, never form fields", async () => {
    await run({ amount: "5,000", memberId: "", tripId: "other-trip", collectionId: "other", userId: "U2" });
    expect(execute).toHaveBeenCalledWith(CTX, { tripId: "trip1", collectionId: C, expectedSatang: 1_000_000, newSatang: 500_000 });
  });

  it.each([
    ["5000", 500_000],
    ["4,999.5", 499_950],
    ["฿1.25", 125],
    ["๕๐๐๐", 500_000],
  ])("reads %s baht as %d satang", async (text, satang) => {
    expect(await run({ amount: text })).toEqual({ ok: true });
    expect(execute).toHaveBeenCalledWith(CTX, expect.objectContaining({ newSatang: satang }));
  });

  it.each([
    ["500.555", "not_number"],
    ["abc", "not_number"],
    ["", "empty"],
    ["-1", "too_small"],
    ["0", "too_small"],
  ])("for everyone, refuses %j as %s and writes nothing", async (amount, error) => {
    expect(await run({ amount })).toEqual({ ok: false, error });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ["500.555", "not_number"],
    ["", "empty"],
    ["-1", "too_small"],
  ])("for one Member, refuses %j as %s (but 0 is allowed there)", async (amount, error) => {
    expect(await run({ amount, memberId: M })).toEqual({ ok: false, error });
    expect(execute).not.toHaveBeenCalled();
  });

  it("a missing or non-text amount is `empty`", async () => {
    expect(await lowerCollectionAmountAction("trip1", C, null, form({ expected: "1000000" }))).toEqual({ ok: false, error: "empty" });
    const file = form({ expected: "1000000" });
    file.set("amount", new File(["500"], "a.txt"));
    expect(await lowerCollectionAmountAction("trip1", C, null, file)).toEqual({ ok: false, error: "empty" });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(["", "abc", "-1", "1.5", "1e6", "10 0", "9007199254740993", "NaN"])("an `expected` of %j is invalid, and nothing is written", async (expected) => {
    expect(await lowerCollectionAmountAction("trip1", C, null, form({ amount: "5,000", expected }))).toEqual({ ok: false, error: "invalid" });
    expect(await lowerCollectionAmountAction("trip1", C, null, form({ amount: "5,000" }))).toEqual({ ok: false, error: "invalid" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("a stale screen, a raise and an equal amount are told apart, so the screen can reload or explain", async () => {
    refusedWith({ path: "expectedSatang", code: "amount_changed" });
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "amount_changed" });
    refusedWith({ path: "newSatang", code: "not_lower" });
    expect(await run({ amount: "12,000" })).toEqual({ ok: false, error: "not_lower" });
    refusedWith({ path: "newSatang", code: "too_small" });
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "too_small" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("any other input refusal is invalid, and a refused caller is forbidden", async () => {
    refusedWith({ path: "memberId", code: "invalid" });
    expect(await run({ amount: "5,000", memberId: "not a row id!" })).toEqual({ ok: false, error: "invalid" });
    execute.mockRejectedValue(new ForbiddenError("lowerCollectionAmount"));
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "forbidden" });
  });

  it("a refusal after the Settlement started says so, but only to an active Member of the Trip", async () => {
    execute.mockRejectedValue(new ForbiddenError("lowerCollectionAmount"));
    settlementStartedForMember.mockResolvedValue(true);
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "settlement_started" });
    expect(settlementStartedForMember).toHaveBeenCalledWith(CTX, "trip1");
    // Not started, or not a Member (the check answers false for both): the plain refusal.
    settlementStartedForMember.mockResolvedValue(false);
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "forbidden" });
    // A failing check never turns a refusal into a crash.
    settlementStartedForMember.mockRejectedValue(new Error("down"));
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "forbidden" });
  });

  it("past the limit (or with the counter down, which checkLimit answers the same way): refused before anything is parsed or read", async () => {
    checkLimit.mockResolvedValue(false);
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "rate_limited" });
    expect(await run({ amount: "abc" })).toEqual({ ok: false, error: "rate_limited" });
    expect(execute).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("signed out: refused, uncounted and unread", async () => {
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "forbidden" });
    expect(checkLimit).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("an unexpected error is logged by name only and comes back as failed", async () => {
    execute.mockRejectedValue(new Error("0000000000"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run({ amount: "5,000" })).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("0000000000");
    logged.mockRestore();
  });
});
