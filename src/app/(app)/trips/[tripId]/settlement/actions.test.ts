import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { url });
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/settlement", () => ({
  startSettlement: { name: "startSettlement" },
  markTransferSent: { name: "markTransferSent" },
  markTransferReceived: { name: "markTransferReceived" },
  undoTransferSent: { name: "undoTransferSent" },
}));

const { markTransferSentAction, receiveTransferAction, startSettlementAction, undoTransferSentAction } = await import("./actions");

const T = "0123456789abcdef01234567";
const V = "0123456789abcdef";
const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};
const sheetForm = form({ transferId: T, version: V, amountSatang: "1", toMemberId: "m9" });

beforeEach(() => {
  revalidatePath.mockReset();
  runAction.mockReset();
  redirect.mockClear();
});

describe("startSettlementAction", () => {
  it("starts the Trip bound by the page (it takes no form), and renders the Trip again", async () => {
    runAction.mockResolvedValue({ ok: true, data: { alreadyStarted: false } });
    expect(await startSettlementAction("trip1")).toEqual({ ok: true, data: undefined });
    expect(runAction).toHaveBeenCalledWith({ name: "startSettlement" }, { tripId: "trip1" });
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
  });

  it("passes a refusal on, and renders nothing again", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await startSettlementAction("trip1")).toEqual({ ok: false, error: "forbidden" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("receiveTransferAction", () => {
  it("opens the received transfer's sheet with the celebration, once, for the person who tapped", async () => {
    runAction.mockResolvedValue({ ok: true, data: { transferId: `${T}-0`, settled: false } });
    await expect(receiveTransferAction("trip1", null, sheetForm)).rejects.toThrow("NEXT_REDIRECT");
    expect(runAction).toHaveBeenCalledWith({ name: "markTransferReceived" }, { tripId: "trip1", transferId: T, version: V });
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
    expect(redirect).toHaveBeenCalledWith(`/trips/trip1/settlement?transfer=${T}-0&celebrate=1`);
  });
});

describe.each([
  ["markTransferSentAction", markTransferSentAction, "markTransferSent"],
  ["receiveTransferAction", receiveTransferAction, "markTransferReceived"],
  ["undoTransferSentAction", undoTransferSentAction, "undoTransferSent"],
] as const)("%s", (_name, action, mutation) => {
  it("sends only the bound Trip and the form's transferId and version: never an amount or a Member", async () => {
    runAction.mockResolvedValue({ ok: true, data: { transferId: T } });
    await action("trip1", null, sheetForm).catch(() => undefined);
    expect(runAction).toHaveBeenCalledWith({ name: mutation }, { tripId: "trip1", transferId: T, version: V });
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
  });

  if (mutation === "markTransferSent") {
    it("stays on the sheet after the heads-up", async () => {
      runAction.mockResolvedValue({ ok: true, data: { transferId: T } });
      expect(await action("trip1", null, sheetForm)).toEqual({ ok: true, data: undefined });
      expect(redirect).not.toHaveBeenCalled();
    });
  }

  it("answers `changed` when the transfers were worked out again, and `closed` on a Trip that takes no changes", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] });
    expect(await action("trip1", null, sheetForm)).toEqual({ ok: false, error: "changed" });
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "trip", code: "closed" }] });
    expect(await action("trip1", null, sheetForm)).toEqual({ ok: false, error: "closed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("passes any other refusal on as it is: forbidden, try again", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await action("trip1", null, sheetForm)).toEqual({ ok: false, error: "forbidden" });
    const tryAgain = { ok: false, error: "invalid", issues: [{ path: "settlement", code: "try_again" }] };
    runAction.mockResolvedValue(tryAgain);
    expect(await action("trip1", null, sheetForm)).toEqual(tryAgain);
  });

  it("sends a missing field as empty, for the data layer to refuse", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "transferId", code: "invalid_format" }] });
    await action("trip1", null, form({}));
    expect(runAction).toHaveBeenCalledWith({ name: mutation }, { tripId: "trip1", transferId: "", version: "" });
  });
});

describe("undoTransferSentAction (SUC-82)", () => {
  it("opens the transfer's sheet again for the toast, once the heads-up is taken back", async () => {
    runAction.mockResolvedValue({ ok: true, data: { transferId: T } });
    await expect(undoTransferSentAction("trip1", null, sheetForm)).rejects.toThrow("NEXT_REDIRECT");
    expect(revalidatePath).toHaveBeenCalledWith("/trips/[tripId]", "layout");
    expect(redirect).toHaveBeenCalledWith(`/trips/trip1/settlement?transfer=${T}&undone=1`);
  });

  it("answers `received` when the transfer was confirmed first, and renders nothing again", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [{ path: "transfer", code: "received" }] });
    expect(await undoTransferSentAction("trip1", null, sheetForm)).toEqual({ ok: false, error: "received" });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
