// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { format, getStrings } from "@/strings";
import { PaymentView, type PaymentData } from "./payment-view";

// SUC-85 solo confirm: the sender of a payment to a Name-only receiver confirms their own, as nobody else can
// (SUC-82). Words: the designer's, on PR #299.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);
const t = getStrings().sidePayments;

const data = (over: Partial<PaymentData> = {}): PaymentData => ({
  paymentId: "p1",
  step: 3,
  status: "to_pay",
  role: "sender",
  mayConfirm: false,
  senderName: "กาย",
  receiverName: "น้อง",
  amountSatang: 6_500,
  items: [{ sideExpenseId: "s1", title: "ค่านวด", satang: 5_000 }, { sideExpenseId: "s2", title: "ค่ากาแฟ", satang: 1_500 }],
  notReceived: false,
  canAct: true,
  solo: true,
  confirmedSole: false,
  confirmedWhen: null,
  cancelledBySettlement: false,
  ...over,
});
const act = () => vi.fn(async () => ({ ok: true as const, data: undefined }));
const none = { account: null };

describe("PaymentView: solo confirm", () => {
  it("replaces the wait line and the 'I paid' button with the solo note and button, and asks once more before it is final", async () => {
    const solo = vi.fn(async (_state: unknown, _form: FormData) => ({ ok: true as const, data: undefined }));
    render(<PaymentView data={data()} details={none} actions={{ markSent: act(), cancel: act(), soloConfirm: solo }} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(format(t.solo.note, { name: "น้อง", n: 2 }))).toBeTruthy();
    expect(screen.queryByRole("button", { name: format(t.pay.sent, { name: "น้อง" }) })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.solo.button }));
    expect(await screen.findByText(t.solo.confirmTitle)).toBeTruthy();
    expect(screen.getByText(format(t.solo.confirmBody, { amount: "฿65", name: "น้อง", n: 2 }))).toBeTruthy();
    // "ยังก่อน": the Settlement's own word for backing out.
    expect(screen.getByRole("button", { name: getStrings().settlement.onBehalf.notYet })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.solo.confirm }));
    await waitFor(() => expect(solo).toHaveBeenCalled());
    const form = solo.mock.calls[0]![1];
    expect([form.get("paymentId"), form.get("step"), form.get("from")]).toEqual(["p1", "3", "to_pay"]);
    expect([...form.keys()].sort()).toEqual(["from", "paymentId", "step"]);
  });

  it("'ยังก่อน' closes the step and nothing is sent", async () => {
    const solo = vi.fn(async () => ({ ok: true as const, data: undefined }));
    render(<PaymentView data={data()} details={none} actions={{ soloConfirm: solo }} chooseHref="/c" homeHref="/h" />);
    fireEvent.click(screen.getByRole("button", { name: t.solo.button }));
    fireEvent.click(await screen.findByRole("button", { name: getStrings().settlement.onBehalf.notYet }));
    await waitFor(() => expect(screen.queryByText(t.solo.confirmTitle)).toBeNull());
    expect(solo).not.toHaveBeenCalled();
  });

  it("is not offered when the server did not make the sender the sole confirmer", () => {
    render(<PaymentView data={data({ solo: false })} details={none} actions={{ markSent: act(), soloConfirm: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.queryByRole("button", { name: t.solo.button })).toBeNull();
    expect(screen.getByRole("button", { name: format(t.pay.sent, { name: "น้อง" }) })).toBeTruthy();
  });

  it("is never offered to the receiver or to someone confirming for them", () => {
    render(<PaymentView data={data({ role: "on_behalf", mayConfirm: true })} actions={{ soloConfirm: act() }} chooseHref="/c" homeHref="/h" />);
    expect(screen.queryByRole("button", { name: t.solo.button })).toBeNull();
  });

  it("after it: the Paid pill with the time and 'nobody else could confirm' under it", () => {
    render(<PaymentView data={data({ status: "confirmed", confirmedSole: true, confirmedWhen: "10:30 น." })} details={none} actions={{}} chooseHref="/c" homeHref="/h" />);
    expect(screen.getByText(t.pay.confirmedPill)).toBeTruthy();
    expect(screen.getByText(format(t.solo.confirmedSub, { when: "10:30 น." }))).toBeTruthy();
  });

  it("the Settlement's notice shows to the sender and to the receiver, and only when it cancelled the payment", () => {
    for (const role of ["sender", "receiver"] as const) {
      const { unmount } = render(<PaymentView data={data({ role, status: "cancelled", cancelledBySettlement: true, canAct: false, solo: false })} actions={{}} chooseHref="/c" homeHref="/h" />);
      expect(screen.getByText(t.settlementNotice)).toBeTruthy();
      unmount();
    }
    render(<PaymentView data={data({ status: "cancelled", canAct: false, solo: false })} actions={{}} chooseHref="/c" homeHref="/h" />);
    expect(screen.queryByText(t.settlementNotice)).toBeNull();
  });

  it("an ordinary confirm has no such line", () => {
    render(<PaymentView data={data({ status: "confirmed", solo: false })} details={none} actions={{}} chooseHref="/c" homeHref="/h" />);
    expect(screen.queryByText(/ไม่มีใครยืนยันแทนได้/)).toBeNull();
  });
});
