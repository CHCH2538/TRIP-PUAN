import { beforeEach, describe, expect, it, vi } from "vitest";

const getDataContext = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: () => getDataContext() }));
const checkLimit = vi.fn();
vi.mock("@/server/limits", () => ({ ACCOUNT_REVEALS_PER_MINUTE: 10, WRITES_PER_MINUTE: 30, checkLimit: (...args: unknown[]) => checkLimit(...args) }));
const getPartPayQrFor = vi.fn();
vi.mock("@/server/data/payments", () => ({ getPartPayQrFor: (...args: unknown[]) => getPartPayQrFor(...args), revealTripAccountForCollection: vi.fn() }));
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => `<svg data-payload="${payload}"/>` }));
// The Collection's other actions share the file; none of them runs here.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/data/collections", () => ({}));
vi.mock("@/server/line/celebrations", () => ({}));

const { makePartPayQrAction } = await import("./actions");

const DB = { name: "db" };
const C = "abcdef0123456789abcdef01";
const CTX = { actor: { userId: "U1" }, db: DB };
const signedIn = () => getDataContext.mockResolvedValue(CTX);
const amount = (text: string, extra: Record<string, string> = {}) => {
  const form = new FormData();
  form.set("amount", text);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
};
const run = (text: string, extra?: Record<string, string>) => makePartPayQrAction("trip1", C, null, amount(text, extra));

beforeEach(() => {
  getDataContext.mockReset();
  checkLimit.mockReset();
  getPartPayQrFor.mockReset();
  signedIn();
  checkLimit.mockResolvedValue(true);
  getPartPayQrFor.mockImplementation(async (_ctx, _t, _c, satang: number) => ({ ok: true, payload: `PAYLOAD-${satang}`, satang, owedSatang: 125_000 }));
});

// SUC-105: S09's "ทำ QR ใหม่". Bound to the Trip and Collection; the viewer is the signed-in person; the
// only thing the browser sends that matters is the typed baht, which is parsed here.
describe("makePartPayQrAction", () => {
  it("counts the tap per person first, then asks the data layer for this Trip and Collection and the parsed satang", async () => {
    const state = await run("500");
    expect(state).toEqual({ ok: true, text: "500", svg: '<svg data-payload="PAYLOAD-50000"/>', satang: 50_000, owedSatang: 125_000 });
    expect(checkLimit).toHaveBeenCalledWith(DB, "part-pay-qr", "U1", { perMinute: 30, failClosed: true });
    expect(getPartPayQrFor).toHaveBeenCalledWith(CTX, "trip1", C, 50_000);
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(getPartPayQrFor.mock.invocationCallOrder[0]!);
  });

  it.each([
    ["500", 50_000],
    ["500.5", 50_050],
    ["500.55", 50_055],
  ])("reads %s as %d satang", async (text, satang) => {
    expect(await run(text)).toMatchObject({ ok: true, satang });
    expect(getPartPayQrFor).toHaveBeenCalledWith(CTX, "trip1", C, satang);
  });

  it.each([
    ["500.555", "not_number"],
    ["abc", "not_number"],
    ["", "empty"],
    ["-1", "too_small"],
    ["0", "too_small"],
  ])("refuses %j as %s, hands the typed text back, and reads nothing", async (text, error) => {
    expect(await run(text)).toEqual({ ok: false, text, error });
    expect(getPartPayQrFor).not.toHaveBeenCalled();
  });

  it("a missing or non-text amount is `empty`", async () => {
    expect(await makePartPayQrAction("trip1", C, null, new FormData())).toEqual({ ok: false, text: "", error: "empty" });
    const file = new FormData();
    file.set("amount", new File(["500"], "a.txt"));
    expect(await makePartPayQrAction("trip1", C, null, file)).toEqual({ ok: false, text: "", error: "empty" });
    expect(getPartPayQrFor).not.toHaveBeenCalled();
  });

  it("takes no Member from the browser: a memberId, userId or satang field is ignored", async () => {
    await run("500", { memberId: "someone-else", userId: "U2", satang: "1" });
    expect(getPartPayQrFor).toHaveBeenCalledTimes(1);
    expect(getPartPayQrFor).toHaveBeenCalledWith(CTX, "trip1", C, 50_000);
  });

  it("more than is owed now: says so, keeps the text, and carries what is owed", async () => {
    getPartPayQrFor.mockResolvedValue({ ok: false, reason: "owed_changed", owedSatang: 75_000 });
    expect(await run("900")).toEqual({ ok: false, text: "900", error: "owed_changed", owedSatang: 75_000 });
  });

  it("anything else the gate refuses reads the same: what you owe has changed, and no QR comes back", async () => {
    for (const reason of ["refused", "invalid"]) {
      getPartPayQrFor.mockResolvedValueOnce({ ok: false, reason });
      const state = await run("500");
      expect(state).toEqual({ ok: false, text: "500", error: "owed_changed" });
      expect(JSON.stringify(state)).not.toContain("svg");
    }
  });

  it("past the limit (or with the counter down, which checkLimit answers the same way): refused before anything is read, text kept", async () => {
    checkLimit.mockResolvedValue(false);
    expect(await run("500")).toEqual({ ok: false, text: "500", error: "rate_limited" });
    expect(getPartPayQrFor).not.toHaveBeenCalled();
  });

  it("signed out: refused, uncounted and unread", async () => {
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await run("500")).toEqual({ ok: false, text: "500", error: "failed" });
    expect(checkLimit).not.toHaveBeenCalled();
    expect(getPartPayQrFor).not.toHaveBeenCalled();
  });

  it("an error is logged by name only and comes back as failed", async () => {
    getPartPayQrFor.mockRejectedValue(new Error("0000000000"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run("500")).toEqual({ ok: false, text: "500", error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("0000000000");
    logged.mockRestore();
  });
});
