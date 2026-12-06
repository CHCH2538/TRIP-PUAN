import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { SettlementTransferView } from "@/server/data/settlement";

vi.mock("server-only", () => ({}));
type PayeeMethod = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").payeeReceivingMethodOf>>;
const payeeMethod = vi.fn<(ctx: unknown, tripId: string, payeeMemberId: string, today: string) => Promise<PayeeMethod>>(async () => null);
vi.mock("@/server/data/account-promptpay", () => ({
  payeeReceivingMethodOf: (ctx: unknown, tripId: string, payeeMemberId: string, today: string) => payeeMethod(ctx, tripId, payeeMemberId, today),
}));
type PoolBank = Awaited<ReturnType<typeof import("@/server/data/settlement").tripBankAccountInSettlementOf>>;
const poolBank = vi.fn<(ctx: unknown, tripId: string, today: string) => Promise<PoolBank>>(async () => null);
vi.mock("@/server/data/settlement", () => ({ tripBankAccountInSettlementOf: (ctx: unknown, tripId: string, today: string) => poolBank(ctx, tripId, today) }));
const revealPool = vi.fn(async (tripId: string) => ({ ok: false as const, error: "forbidden" as const, tripId }));
const revealAction = vi.fn(async (tripId: string, payeeMemberId: string) => ({ ok: false as const, error: "forbidden" as const, tripId, payeeMemberId }));
const loadQr = vi.fn(async (tripId: string, transferId: string) => ({ ok: false as const, error: "forbidden" as const, tripId, transferId }));
vi.mock("./actions", () => ({
  revealPayeeAccountAction: (tripId: string, payeeMemberId: string) => revealAction(tripId, payeeMemberId),
  loadPayQrAction: (tripId: string, transferId: string) => loadQr(tripId, transferId),
  revealPoolAccountAction: (tripId: string) => revealPool(tripId),
}));
// Were a QR made for a page's first render, it would hold the payload: nothing here may make one.
const qrSvg = vi.fn((payload: string) => `<svg data-for="${payload}"/>`);
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => qrSvg(payload) }));

const { payDetailsFor, payDetailsOf } = await import("./pay-details");

const CTX = { actor: null, db: {} as never };
const TODAY = "2027-04-10";
const member = (memberId: string, isMe = false) => ({ kind: "member" as const, memberId, displayName: memberId, isMe });
const pool = (holderIsMe: boolean) => ({ kind: "pool" as const, holderName: "แพร", holderIsMe });
const transfer = (overrides: Partial<SettlementTransferView>): SettlementTransferView => ({
  transferId: "t-1",
  from: member("me", true),
  to: member("m2"),
  satang: 125_000 as Satang,
  status: "todo",
  receiverHasPromptPay: false,
  ...overrides,
});
// Example values only.
const QR = { masked: "xxx-xxx-0001" as MaskedPromptPayId, last4: "0001", payload: "PAYLOAD" };
/** What of a card's details reaches the browser as data (a bound action goes as a reference). */
const dataOf = (details: unknown) => JSON.stringify(details);
const bank = { payee: { memberId: "m2", displayName: "m2" }, method: { kind: "bank", account: { bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } }, payload: null } as NonNullable<PayeeMethod>;
const promptPay = (idKind: "phone" | "national-id") =>
  ({ payee: { memberId: "m2", displayName: "m2" }, method: { kind: "promptpay", idKind, masked: "xxx-xxx-0001", last4: "0001" }, payload: "PAYLOAD" }) as NonNullable<PayeeMethod>;

beforeEach(() => {
  payeeMethod.mockReset();
  payeeMethod.mockResolvedValue(null);
  revealAction.mockClear();
  revealPool.mockClear();
  poolBank.mockReset();
  poolBank.mockResolvedValue(null);
  loadQr.mockClear();
  qrSvg.mockClear();
});

describe("payDetailsOf (SUC-87: what a page may carry about a receiver, ADR 0008 §7)", () => {
  it("§10.2: nothing for a transfer the viewer doesn't pay, and the gate is not even asked", async () => {
    expect(await payDetailsOf(CTX, "t1", transfer({ from: member("m3"), to: member("me", true) }), TODAY)).toBeUndefined();
    expect(await payDetailsOf(CTX, "t1", transfer({ from: member("m3"), to: member("m4") }), TODAY)).toBeUndefined();
    expect(await payDetailsOf(CTX, "t1", transfer({ from: pool(false) }), TODAY)).toBeUndefined();
    expect(payeeMethod).not.toHaveBeenCalled();
  });

  it("nothing once the transfer is received", async () => {
    expect(await payDetailsOf(CTX, "t1", transfer({ status: "received", receivedAt: "2027-04-10T02:30:00Z" }), TODAY)).toBeUndefined();
    expect(payeeMethod).not.toHaveBeenCalled();
  });

  it("a bank account: the bank, the last 4 digits and the short name, no QR, and the action bound to that Member of that Trip", async () => {
    payeeMethod.mockResolvedValue(bank);
    const details = await payDetailsOf(CTX, "t1", transfer({}), TODAY);
    expect(payeeMethod).toHaveBeenCalledExactlyOnceWith(CTX, "t1", "m2", TODAY);
    expect(details?.account).toEqual({ kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ท." });
    expect(details?.qrAction).toBeUndefined();
    // Bound, not called: the page's first render asks for no whole number.
    expect(revealAction).not.toHaveBeenCalled();
    await details!.revealAction!();
    expect(revealAction).toHaveBeenCalledExactlyOnceWith("t1", "m2");
  });

  it("a PromptPay: the last 4 digits, and two actions bound, the number's and the QR's; no QR is made for the page", async () => {
    payeeMethod.mockResolvedValue(promptPay("phone"));
    const details = await payDetailsOf(CTX, "t1", transfer({ transferId: "t-9", qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details?.account).toEqual({ kind: "promptpay", last4: "0001" });
    expect(details?.revealAction).toBeTypeOf("function");
    expect(Object.keys(details!).sort()).toEqual(["account", "qrAction", "revealAction"]);
    // Security's LOW 1 on #284: the first render carries no QR. It is fetched on the tap of "บันทึก QR",
    // for this transfer of this Trip.
    expect(qrSvg).not.toHaveBeenCalled();
    expect(dataOf(details)).toBe('{"account":{"kind":"promptpay","last4":"0001"}}');
    expect(loadQr).not.toHaveBeenCalled();
    await details!.qrAction!();
    expect(loadQr).toHaveBeenCalledExactlyOnceWith("t1", "t-9");
  });

  it("§7.5: a PromptPay that is a national ID number gets no number action; the QR's stays, and nothing says which kind it is", async () => {
    payeeMethod.mockResolvedValue(promptPay("national-id"));
    const details = await payDetailsOf(CTX, "t1", transfer({ qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(Object.keys(details!).sort()).toEqual(["account", "qrAction"]);
    expect(dataOf(details)).toBe('{"account":{"kind":"promptpay","last4":"0001"}}');
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("the Money holder paying out of the Pool wallet reads the receiver the same way", async () => {
    payeeMethod.mockResolvedValue(bank);
    const details = await payDetailsOf(CTX, "t1", transfer({ from: pool(true) }), TODAY);
    expect(details?.account?.kind).toBe("bank");
  });

  it("§7.2: into the Pool wallet, the Trip account by QR only: no Member's account is read and no number action is bound", async () => {
    const details = await payDetailsOf(CTX, "t1", transfer({ to: pool(false), qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(Object.keys(details!).sort()).toEqual(["account", "qrAction"]);
    expect(dataOf(details)).toBe('{"account":{"kind":"promptpay","last4":"0001"}}');
    expect(payeeMethod).not.toHaveBeenCalled();
    expect(qrSvg).not.toHaveBeenCalled();
    // While a new Money holder is asked the data layer gives no QR: then nothing at all.
    expect(await payDetailsOf(CTX, "t1", transfer({ to: pool(false), receiverHasPromptPay: true }), TODAY)).toBeUndefined();
  });

  // Security's LOW 2 on #284: cut from the mask ("x-xxxx-xxxx0-70-8"), the card showed "70-8", and
  // its shape said what kind of number it is (§7.5).
  it("a Trip account that is a national ID number: the last 4 digits as the data layer gives them, never cut from the mask", async () => {
    const qr = { masked: "x-xxxx-xxxx0-70-8" as MaskedPromptPayId, last4: "0708", payload: "PAYLOAD" };
    const details = await payDetailsOf(CTX, "t1", transfer({ to: pool(false), qr, receiverHasPromptPay: true }), TODAY);
    expect(details?.account).toEqual({ kind: "promptpay", last4: "0708" });
    expect(dataOf(details)).not.toContain("-");
  });

  it("the gate's refusal, or nothing on file: an empty account, never a guess", async () => {
    expect(await payDetailsOf(CTX, "t1", transfer({}), TODAY)).toEqual({ account: null });
  });

  it("a QR for a method that is a bank account by now (it changed between the two reads) is dropped", async () => {
    payeeMethod.mockResolvedValue(bank);
    const details = await payDetailsOf(CTX, "t1", transfer({ qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details?.qrAction).toBeUndefined();
  });
});

describe("payDetailsFor", () => {
  it("keys the viewer's own open transfers by ID and leaves every other transfer out", async () => {
    payeeMethod.mockResolvedValue(bank);
    const all = await payDetailsFor(
      CTX,
      "t1",
      [
        transfer({ transferId: "mine" }),
        transfer({ transferId: "theirs", from: member("m3"), to: member("m4") }),
        transfer({ transferId: "done", status: "received", receivedAt: "2027-04-10T02:30:00Z" }),
      ],
      TODAY,
    );
    expect(Object.keys(all)).toEqual(["mine"]);
    expect(payeeMethod).toHaveBeenCalledTimes(1);
  });
});

describe("payDetailsOf into the Pool wallet when the Trip account is a bank account (SUC-86)", () => {
  const POOL_BANK = { bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } as NonNullable<PoolBank>;

  it("the masked details read through the payer's own gate, no QR, and the show / copy action bound to this Trip", async () => {
    poolBank.mockResolvedValue(POOL_BANK);
    const details = await payDetailsOf(CTX, "t1", transfer({ to: pool(false) }), TODAY);
    expect(poolBank).toHaveBeenCalledExactlyOnceWith(CTX, "t1", TODAY);
    expect(details?.account).toEqual({ kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ท." });
    expect(details?.qrAction).toBeUndefined();
    expect(dataOf(details)).toBe(JSON.stringify({ account: { kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } }));
    expect(revealPool).not.toHaveBeenCalled();
    await details?.revealAction?.();
    expect(revealPool).toHaveBeenCalledExactlyOnceWith("t1");
    expect(payeeMethod).not.toHaveBeenCalled();
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("nothing when the gate gives nothing (no Trip account, or not this payer's to see)", async () => {
    expect(await payDetailsOf(CTX, "t1", transfer({ to: pool(false) }), TODAY)).toBeUndefined();
    expect(poolBank).toHaveBeenCalledExactlyOnceWith(CTX, "t1", TODAY);
  });

  it("a PromptPay Trip account keeps its QR only: the bank read is not even asked", async () => {
    poolBank.mockResolvedValue(POOL_BANK);
    const details = await payDetailsOf(CTX, "t1", transfer({ to: pool(false), qr: QR }), TODAY);
    expect(details?.account).toEqual({ kind: "promptpay", last4: "0001" });
    expect(details?.revealAction).toBeUndefined();
    expect(poolBank).not.toHaveBeenCalled();
  });

  it("never for a transfer the viewer doesn't pay, or one already received", async () => {
    poolBank.mockResolvedValue(POOL_BANK);
    expect(await payDetailsOf(CTX, "t1", transfer({ from: member("m3"), to: pool(true) }), TODAY)).toBeUndefined();
    expect(await payDetailsOf(CTX, "t1", transfer({ to: pool(false), status: "received", receivedAt: "2027-04-10T02:30:00Z" }), TODAY)).toBeUndefined();
    expect(poolBank).not.toHaveBeenCalled();
  });
});
