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
const revealAction = vi.fn(async (tripId: string, payeeMemberId: string) => ({ ok: false as const, error: "forbidden" as const, tripId, payeeMemberId }));
vi.mock("./actions", () => ({ revealPayeeAccountAction: (tripId: string, payeeMemberId: string) => revealAction(tripId, payeeMemberId) }));
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => `<svg data-for="${payload}"/>` }));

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
const QR = { masked: "xxx-xxx-0001" as MaskedPromptPayId, payload: "PAYLOAD" };
const bank = { payee: { memberId: "m2", displayName: "m2" }, method: { kind: "bank", account: { bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } }, payload: null } as NonNullable<PayeeMethod>;
const promptPay = (idKind: "phone" | "national-id") =>
  ({ payee: { memberId: "m2", displayName: "m2" }, method: { kind: "promptpay", idKind, masked: "xxx-xxx-0001", last4: "0001" }, payload: "PAYLOAD" }) as NonNullable<PayeeMethod>;

beforeEach(() => {
  payeeMethod.mockReset();
  payeeMethod.mockResolvedValue(null);
  revealAction.mockClear();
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
    expect(details?.qrSvg).toBeUndefined();
    // Bound, not called: the page's first render asks for no whole number.
    expect(revealAction).not.toHaveBeenCalled();
    await details!.revealAction!();
    expect(revealAction).toHaveBeenCalledExactlyOnceWith("t1", "m2");
  });

  it("a PromptPay: the last 4 digits, the QR as a picture (never the payload), and the action", async () => {
    payeeMethod.mockResolvedValue(promptPay("phone"));
    const details = await payDetailsOf(CTX, "t1", transfer({ qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details?.account).toEqual({ kind: "promptpay", last4: "0001" });
    expect(details?.qrSvg).toBe('<svg data-for="PAYLOAD"/>');
    expect(details?.revealAction).toBeTypeOf("function");
    expect(Object.keys(details!).sort()).toEqual(["account", "qrSvg", "revealAction"]);
  });

  it("§7.5: a PromptPay that is a national ID number gets no action; the QR stays, and nothing says which kind it is", async () => {
    payeeMethod.mockResolvedValue(promptPay("national-id"));
    const details = await payDetailsOf(CTX, "t1", transfer({ qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details).toEqual({ account: { kind: "promptpay", last4: "0001" }, qrSvg: '<svg data-for="PAYLOAD"/>' });
  });

  it("the Money holder paying out of the Pool wallet reads the receiver the same way", async () => {
    payeeMethod.mockResolvedValue(bank);
    const details = await payDetailsOf(CTX, "t1", transfer({ from: pool(true) }), TODAY);
    expect(details?.account?.kind).toBe("bank");
  });

  it("§7.2: into the Pool wallet, the Trip account by QR only: no Member's account is read and no action is bound", async () => {
    const details = await payDetailsOf(CTX, "t1", transfer({ to: pool(false), qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details).toEqual({ account: { kind: "promptpay", last4: "0001" }, qrSvg: '<svg data-for="PAYLOAD"/>' });
    expect(payeeMethod).not.toHaveBeenCalled();
    // While a new Money holder is asked the data layer gives no QR: then nothing at all.
    expect(await payDetailsOf(CTX, "t1", transfer({ to: pool(false), receiverHasPromptPay: true }), TODAY)).toBeUndefined();
  });

  it("the gate's refusal, or nothing on file: an empty account, never a guess", async () => {
    expect(await payDetailsOf(CTX, "t1", transfer({}), TODAY)).toEqual({ account: null });
  });

  it("a QR for a method that is a bank account by now (it changed between the two reads) is dropped", async () => {
    payeeMethod.mockResolvedValue(bank);
    const details = await payDetailsOf(CTX, "t1", transfer({ qr: QR, receiverHasPromptPay: true }), TODAY);
    expect(details?.qrSvg).toBeUndefined();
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
