import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { url });
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
/** What `after` was given: the work that runs once the response is out. */
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (task: () => unknown) => void later.push(task) }));
const afterTransferSent = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const afterTransferReceived = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
vi.mock("@/server/line/payment-notices", () => ({
  afterTransferSent: (...args: unknown[]) => afterTransferSent(...args),
  afterTransferReceived: (...args: unknown[]) => afterTransferReceived(...args),
}));
const runAction = vi.fn();
const getDataContext = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args), getDataContext: () => getDataContext() }));
const checkLimit = vi.fn();
vi.mock("@/server/limits", () => ({ ACCOUNT_REVEALS_PER_MINUTE: 10, checkLimit: (...args: unknown[]) => checkLimit(...args) }));
const revealPayeeAccount = vi.fn();
vi.mock("@/server/data/account-promptpay", () => ({ revealPayeeAccount: (...args: unknown[]) => revealPayeeAccount(...args) }));
const getSettlementFor = vi.fn();
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => `<svg data-for="${payload}"/>` }));
const revealTripAccountInSettlement = vi.fn();
vi.mock("@/server/data/settlement", () => ({
  getSettlementFor: (...args: unknown[]) => getSettlementFor(...args),
  revealTripAccountInSettlement: (...args: unknown[]) => revealTripAccountInSettlement(...args),
  isTryAgain: (state: object | null) => state !== null && "tryAgain" in state,
  startSettlement: { name: "startSettlement" },
  markTransferSent: { name: "markTransferSent" },
  markTransferReceived: { name: "markTransferReceived" },
  undoTransferSent: { name: "undoTransferSent" },
}));

const { loadPayQrAction, markTransferSentAction, receiveTransferAction, revealPayeeAccountAction, revealPoolAccountAction, startSettlementAction, undoTransferSentAction } = await import("./actions");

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
  later.length = 0;
  afterTransferSent.mockClear();
  afterTransferReceived.mockClear();
  redirect.mockClear();
  getDataContext.mockReset();
  checkLimit.mockReset();
  revealPayeeAccount.mockReset();
  revealTripAccountInSettlement.mockReset();
  getSettlementFor.mockReset();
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

describe("the LINE messages (SUC-116)", () => {
  it("tells the receiver after a transfer is marked sent, once: not when it was marked before, taken back or refused", async () => {
    runAction.mockResolvedValue({ ok: true, data: { transferId: T, sentRowId: `${T}-0` } });
    await markTransferSentAction("trip1", null, sheetForm);
    expect(afterTransferSent).not.toHaveBeenCalled();
    expect(later).toHaveLength(1);
    await later[0]!();
    expect(afterTransferSent).toHaveBeenCalledWith("trip1", `${T}-0`);

    later.length = 0;
    runAction.mockResolvedValue({ ok: true, data: { transferId: T, sentRowId: null } });
    await markTransferSentAction("trip1", null, sheetForm);
    await undoTransferSentAction("trip1", null, sheetForm).catch(() => undefined);
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await markTransferSentAction("trip1", null, sheetForm);
    await receiveTransferAction("trip1", null, sheetForm);
    expect(later).toHaveLength(0);
  });

  it("tells the payer after the receiver marks it received", async () => {
    runAction.mockResolvedValue({ ok: true, data: { transferId: `${T}-0`, settled: false } });
    await receiveTransferAction("trip1", null, sheetForm).catch(() => undefined);
    await later[0]!();
    expect(afterTransferReceived).toHaveBeenCalledWith("trip1", `${T}-0`);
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

describe("revealPayeeAccountAction (SUC-87, ADR 0008 §7.3: the show / copy action)", () => {
  const DB = { name: "db" };
  const P = "abcdef0123456789abcdef01";
  // An obviously fake number.
  const BANK = { kind: "bank", number: "0000000000", name: "ชื่อ ทดสอบ" };
  const signedIn = () => getDataContext.mockResolvedValue({ actor: { userId: "U1" }, db: DB });

  it("counts the tap per person first, then asks the gate for this Trip and Member, and hands back its answer", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealPayeeAccount.mockResolvedValue(BANK);
    expect(await revealPayeeAccountAction("trip1", P)).toEqual({ ok: true, data: BANK });
    expect(checkLimit).toHaveBeenCalledWith(DB, "account-reveal", "U1", { perMinute: 10, failClosed: true });
    expect(revealPayeeAccount).toHaveBeenCalledWith({ actor: { userId: "U1" }, db: DB }, "trip1", P);
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(revealPayeeAccount.mock.invocationCallOrder[0]!);
  });

  it("runs the gate again on every call: nothing is remembered between two taps", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealPayeeAccount.mockResolvedValueOnce(BANK).mockResolvedValueOnce(null);
    expect((await revealPayeeAccountAction("trip1", P)).ok).toBe(true);
    // Received, Closed, archived, no longer owed, a national ID: the gate's null is one plain refusal.
    expect(await revealPayeeAccountAction("trip1", P)).toEqual({ ok: false, error: "forbidden" });
    expect(revealPayeeAccount).toHaveBeenCalledTimes(2);
  });

  it("past the limit (or with the counter down, which checkLimit answers the same way): refused before anything is read", async () => {
    signedIn();
    checkLimit.mockResolvedValue(false);
    expect(await revealPayeeAccountAction("trip1", P)).toEqual({ ok: false, error: "rate_limited" });
    expect(revealPayeeAccount).not.toHaveBeenCalled();
  });

  it("signed out: refused, uncounted and unread", async () => {
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await revealPayeeAccountAction("trip1", P)).toEqual({ ok: false, error: "forbidden" });
    expect(checkLimit).not.toHaveBeenCalled();
    expect(revealPayeeAccount).not.toHaveBeenCalled();
  });

  it("an error is logged by name only and comes back as failed", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealPayeeAccount.mockRejectedValue(new Error("0000000000"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await revealPayeeAccountAction("trip1", P)).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("0000000000");
    logged.mockRestore();
  });

  it("is the only code that calls revealPayeeAccount: no page, route, bot or AI app tool reads a whole number", () => {
    const src = join(process.cwd(), "src");
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const callers = files.filter((f) => readFileSync(join(src, f), "utf8").includes("revealPayeeAccount(")).sort();
    expect(callers).toEqual(["app/(app)/trips/[tripId]/settlement/actions.ts", "server/data/account-promptpay.ts"]);
  });
});

describe("revealPoolAccountAction (SUC-86: the show / copy action for a bank Trip account, into the Pool wallet)", () => {
  const DB = { name: "db" };
  // An obviously fake number.
  const BANK = { kind: "bank", number: "0000000000", name: "ชื่อ ทดสอบ" };
  const signedIn = () => getDataContext.mockResolvedValue({ actor: { userId: "U1" }, db: DB });

  it("counts the tap per person first, on the same counter as every show / copy action, then asks the gate for this Trip", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountInSettlement.mockResolvedValue(BANK);
    expect(await revealPoolAccountAction("trip1")).toEqual({ ok: true, data: BANK });
    expect(checkLimit).toHaveBeenCalledWith(DB, "account-reveal", "U1", { perMinute: 10, failClosed: true });
    expect(revealTripAccountInSettlement).toHaveBeenCalledWith({ actor: { userId: "U1" }, db: DB }, "trip1");
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(revealTripAccountInSettlement.mock.invocationCallOrder[0]!);
  });

  it("runs the gate again on every call, and its null is one plain refusal", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountInSettlement.mockResolvedValueOnce(BANK).mockResolvedValueOnce(null);
    expect((await revealPoolAccountAction("trip1")).ok).toBe(true);
    expect(await revealPoolAccountAction("trip1")).toEqual({ ok: false, error: "forbidden" });
    expect(revealTripAccountInSettlement).toHaveBeenCalledTimes(2);
  });

  it("past the limit, or signed out: refused before anything is read", async () => {
    signedIn();
    checkLimit.mockResolvedValue(false);
    expect(await revealPoolAccountAction("trip1")).toEqual({ ok: false, error: "rate_limited" });
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await revealPoolAccountAction("trip1")).toEqual({ ok: false, error: "forbidden" });
    expect(revealTripAccountInSettlement).not.toHaveBeenCalled();
  });

  it("an error is logged by name only and comes back as failed", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    revealTripAccountInSettlement.mockRejectedValue(new Error("0000000000"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await revealPoolAccountAction("trip1")).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("0000000000");
    logged.mockRestore();
  });

  it("the Trip account's whole number is read by two actions only: no page, route, bot or AI app tool", () => {
    const src = join(process.cwd(), "src");
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const callersOf = (name: string) => files.filter((f) => readFileSync(join(src, f), "utf8").includes(`${name}(`)).sort();
    expect(callersOf("revealTripAccountInSettlement")).toEqual(["app/(app)/trips/[tripId]/settlement/actions.ts", "server/data/settlement.ts"]);
    expect(callersOf("revealTripAccountForCollection")).toEqual(["app/(app)/trips/[tripId]/collections/actions.ts", "server/data/payments.ts"]);
    // And the limit every show / copy action shares has one body: nothing else counts on that counter.
    expect(callersOf("revealAccount")).toEqual(["app/(app)/trips/[tripId]/collections/actions.ts", "app/(app)/trips/[tripId]/settlement/actions.ts"]);
    expect(files.filter((f) => readFileSync(join(src, f), "utf8").includes('"account-reveal"'))).toEqual(["server/account-reveal.ts"]);
  });
});

// Security's LOW 1 on #284: the Trip home's first render carries no pay QR. A card's "บันทึก QR" asks for
// the one picture on the tap, through the read that already decides who gets a QR (getSettlementFor).
describe("loadPayQrAction (SUC-87: one transfer's pay QR, on the tap of บันทึก QR)", () => {
  const DB = { name: "db" };
  const CTX = { actor: { userId: "U1" }, db: DB };
  const signedIn = () => getDataContext.mockResolvedValue(CTX);
  // The data layer puts `qr` only on a transfer the viewer pays, still to make, while the Trip is Settling.
  const view = () => ({
    started: true,
    transfers: [
      { transferId: "mine", qr: { masked: "xxx-xxx-0001", last4: "0001", payload: "PAYLOAD-MINE" } },
      { transferId: "theirs" },
    ],
  });

  it("counts the tap per person first, then reads the Settlement as the viewer and hands back that one transfer's QR, as a picture", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    getSettlementFor.mockResolvedValue(view());
    expect(await loadPayQrAction("trip1", "mine")).toEqual({ ok: true, data: { svg: '<svg data-for="PAYLOAD-MINE"/>' } });
    expect(checkLimit).toHaveBeenCalledWith(DB, "pay-qr", "U1", { perMinute: 10, failClosed: true });
    expect(getSettlementFor).toHaveBeenCalledWith(CTX, "trip1");
    expect(checkLimit.mock.invocationCallOrder[0]!).toBeLessThan(getSettlementFor.mock.invocationCallOrder[0]!);
  });

  it("reads again on every call: nothing is remembered between two taps", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    getSettlementFor.mockResolvedValueOnce(view()).mockResolvedValueOnce({ started: true, transfers: [{ transferId: "mine" }] });
    expect((await loadPayQrAction("trip1", "mine")).ok).toBe(true);
    // Received, or the Trip Closed, meanwhile: the data layer gives no QR any more.
    expect(await loadPayQrAction("trip1", "mine")).toEqual({ ok: false, error: "forbidden" });
    expect(getSettlementFor).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a transfer the viewer was given no QR for", () => view(), "theirs"],
    ["a transfer that isn't there", () => view(), "nope"],
    ["a Trip the viewer is not a Member of", () => null, "mine"],
    ["a Settlement to read again", () => ({ tryAgain: true }), "mine"],
  ])("%s: one plain refusal, and no picture", async (_name, settlement, transferId) => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    getSettlementFor.mockResolvedValue(settlement());
    expect(await loadPayQrAction("trip1", transferId)).toEqual({ ok: false, error: "forbidden" });
  });

  it("past the limit, or with the counter down: refused before anything is read", async () => {
    signedIn();
    checkLimit.mockResolvedValue(false);
    expect(await loadPayQrAction("trip1", "mine")).toEqual({ ok: false, error: "rate_limited" });
    expect(getSettlementFor).not.toHaveBeenCalled();
  });

  it("signed out: refused, uncounted and unread", async () => {
    getDataContext.mockResolvedValue({ actor: null, db: DB });
    expect(await loadPayQrAction("trip1", "mine")).toEqual({ ok: false, error: "forbidden" });
    expect(checkLimit).not.toHaveBeenCalled();
    expect(getSettlementFor).not.toHaveBeenCalled();
  });

  it("an error is logged by name only and comes back as failed", async () => {
    signedIn();
    checkLimit.mockResolvedValue(true);
    getSettlementFor.mockRejectedValue(new Error("PAYLOAD-MINE"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadPayQrAction("trip1", "mine")).toEqual({ ok: false, error: "failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("PAYLOAD");
    logged.mockRestore();
  });
});
