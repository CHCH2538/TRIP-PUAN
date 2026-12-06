// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { maskPromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import type { MaskedBankAccount } from "@/domain/bank-account";
import type { PayView } from "@/server/data/payments";
import { format, getStrings } from "@/strings";

class NotFound extends Error {}
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "กาย" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getPayFor = vi.fn(async (): Promise<PayView | null> => null);
vi.mock("@/server/data/payments", () => ({ getPayFor: () => getPayFor() }));
const accountChanged = vi.fn(async (): Promise<{ holderName: string; changedOn: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getAccountChangedNotice: () => accountChanged(), getWaitingReceivingAccountFor: () => waitingFor() }));
const waitingFor = vi.fn(async (): Promise<object | null> => null);
const qrSvg = vi.fn((payload: string) => `<svg xmlns="http://www.w3.org/2000/svg" data-payload-length="${payload.length}"/>`);
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => qrSvg(payload) }));
const revealTripAccountAction = vi.fn(async (tripId: string, collectionId: string) => ({ ok: false as const, error: "forbidden" as const, tripId, collectionId }));
const makePartPayQrAction = vi.fn(async (tripId: string, collectionId: string, _state: unknown, formData: FormData) => ({
  ok: false as const,
  text: String(formData.get("amount")),
  error: "failed" as const,
  tripId,
  collectionId,
}));
vi.mock("../../actions", () => ({
  revealTripAccountAction: (tripId: string, collectionId: string) => revealTripAccountAction(tripId, collectionId),
  makePartPayQrAction: (tripId: string, collectionId: string, state: unknown, formData: FormData) => makePartPayQrAction(tripId, collectionId, state, formData),
}));

const { default: PayPage } = await import("./page");

const RAW_ID = "0898765432";
const props = {
  params: Promise.resolve({ tripId: "t1", collectionId: "c1" }),
  searchParams: Promise.resolve({ amount: "1" }),
} as PageProps<"/trips/[tripId]/collections/[collectionId]/pay">;

afterEach(cleanup);

describe("Pay page (S09)", () => {
  it("is not found for anyone who isn't a Member", async () => {
    await expect(PayPage(props)).rejects.toBeInstanceOf(NotFound);
  });

  it("sends a Member who owes nothing back to the Collection", async () => {
    getPayFor.mockResolvedValueOnce({ state: "nothing" });
    await expect(PayPage(props)).rejects.toThrow("/trips/t1/collections/c1");
  });

  it("sends a Left member (SUC-26) back to the Collection: no QR, the Money holder records it", async () => {
    getPayFor.mockResolvedValueOnce({ state: "view_only" });
    await expect(PayPage(props)).rejects.toThrow(/^\/trips\/t1\/collections\/c1$/);
  });

  it("sends anyone back to the Collection on a Closed or archived Trip: no QR (SUC-56)", async () => {
    getPayFor.mockResolvedValueOnce({ state: "trip_ended" });
    await expect(PayPage(props)).rejects.toThrow(/^\/trips\/t1\/collections\/c1$/);
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("never asks for a second payment while a Slip waits: it shows the Slip instead", async () => {
    getPayFor.mockResolvedValueOnce({ state: "slip_waiting" });
    await expect(PayPage(props)).rejects.toThrow("/trips/t1/collections/c1/slip");
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("shows no QR while the Money holder is changing", async () => {
    getPayFor.mockResolvedValueOnce({ state: "holder_changing" });
    render(await PayPage(props));
    expect(screen.getByText("กำลังเปลี่ยนคนถือเงิน")).toBeTruthy();
    expect(qrSvg).not.toHaveBeenCalled();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("a Trip with no Trip account (SUC-86, an old link): says who holds the money for now, with no QR and no number", async () => {
    const n = getStrings().noTripAccount;
    getPayFor.mockResolvedValueOnce({ state: "no_account", isCreator: false, creatorName: "ต้น" });
    const { container } = render(await PayPage(props));
    expect(screen.getByText(format(n.holdsForNow.member, { creator: "ต้น" }))).toBeTruthy();
    expect(screen.getByText(n.payBody)).toBeTruthy();
    expect(qrSvg).not.toHaveBeenCalled();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("link", { name: getStrings().pay.sendSlip })).toBeNull();
    expect(container.textContent).not.toMatch(/\d{4}|xxx|···/);
    cleanup();

    getPayFor.mockResolvedValueOnce({ state: "no_account", isCreator: true, creatorName: "ต้น" });
    render(await PayPage(props));
    expect(screen.getByText(n.holdsForNow.creator)).toBeTruthy();
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("a Trip account that is a bank account (SUC-86): the masked details and the amount, no QR, and the copy action bound to this Collection", async () => {
    getPayFor.mockResolvedValueOnce({
      state: "owes_bank",
      satang: 750000,
      // Example values only.
      holder: { displayName: "แพร", account: { bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } as MaskedBankAccount },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    render(await PayPage(props));
    const sheet = screen.getByRole("dialog");
    expect(sheet.textContent).toContain("7,500");
    expect(sheet.textContent).toContain(getStrings().banks["004"]);
    expect(sheet.textContent).toContain("···· 0000");
    expect(sheet.textContent).toContain("ชื่อ ท.");
    expect(sheet.textContent).toContain(format(getStrings().slip.holder, { name: "แพร" }));
    expect(qrSvg).not.toHaveBeenCalled();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("button", { name: getStrings().pay.saveQr })).toBeNull();
    // SUC-105: a bank account has no QR to make for a part amount.
    expect(screen.queryByRole("button", { name: getStrings().pay.changeAmount })).toBeNull();
    expect(screen.getByRole("link", { name: getStrings().pay.sendSlip }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip?new=1");

    // The whole number is asked of the server on the tap, for this Trip and this Collection only.
    expect(revealTripAccountAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: format(getStrings().receiverDetails.copyWhat, { what: getStrings().receiverDetails.label.number }) }));
    await waitFor(() => expect(revealTripAccountAction).toHaveBeenCalledExactlyOnceWith("t1", "c1"));
  });

  it("shows the server's amount and QR, and only the masked PromptPay ID", async () => {
    const id = { kind: "phone", value: RAW_ID } as const;
    getPayFor.mockResolvedValueOnce({
      state: "owes",
      satang: 750000,
      payload: promptPayPayload(id, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: maskPromptPayId(id) },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    render(await PayPage(props));
    expect(qrSvg).toHaveBeenCalledWith(promptPayPayload(id, 750000));
    const sheet = screen.getByRole("dialog");
    expect(sheet.textContent).toContain("฿7,500");
    expect(sheet.textContent).toContain("xxx-xxx-5432");
    expect(document.body.innerHTML).not.toContain(RAW_ID);
    expect(screen.getByRole("link", { name: "โอนแล้ว ส่งสลิป" }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip?new=1");
  });

  it("SUC-105: 'เปลี่ยนจำนวน' makes its QR through an action bound to this Trip and Collection, and the amount stays off the URL", async () => {
    const id = { kind: "phone", value: RAW_ID } as const;
    getPayFor.mockResolvedValueOnce({
      state: "owes",
      satang: 750000,
      payload: promptPayPayload(id, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: maskPromptPayId(id) },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    render(await PayPage(props));
    fireEvent.click(screen.getByRole("button", { name: getStrings().pay.changeAmount }));
    fireEvent.change(screen.getByRole("textbox", { name: getStrings().pay.amountLabel }), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: getStrings().pay.makeQr }));
    await waitFor(() => expect(makePartPayQrAction).toHaveBeenCalledTimes(1));
    expect(makePartPayQrAction.mock.calls[0]!.slice(0, 2)).toEqual(["t1", "c1"]);
    expect((makePartPayQrAction.mock.calls[0]![3] as FormData).get("amount")).toBe("500");
    // The page asked for the full amount only, once, and made one QR: the part QR is the action's.
    expect(getPayFor).toHaveBeenCalledTimes(1);
    expect(qrSvg).toHaveBeenCalledTimes(1);
  });

  it("says the Money holder changed the account lately, with no ID (SUC-48)", async () => {
    const id = { kind: "phone", value: RAW_ID } as const;
    getPayFor.mockResolvedValueOnce({
      state: "owes",
      satang: 750000,
      payload: promptPayPayload(id, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: maskPromptPayId(id) },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    accountChanged.mockResolvedValueOnce({ holderName: "แพร", changedOn: "2027-01-10" });
    render(await PayPage(props));
    expect(screen.getByRole("dialog").textContent).toContain("แพรเปลี่ยนบัญชีรับเงินเมื่อ");
    expect(document.body.innerHTML).not.toContain(RAW_ID);
  });

  it("while a new account waits (SUC-62 §4c): the old account's QR as today, and one line saying when it changes", async () => {
    const id = { kind: "phone", value: "0812345678" } as const;
    getPayFor.mockResolvedValueOnce({
      state: "owes",
      satang: 750000,
      payload: promptPayPayload(id, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: maskPromptPayId(id) },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    waitingFor.mockResolvedValueOnce({
      last4: "5432",
      oldLast4: "5678",
      effectiveAt: "2027-01-10T19:30:00.000Z",
      requestedAt: "2027-01-10T07:30:00.000Z",
      requestedByName: "แพร",
      holderName: "แพร",
      creatorName: "ต้น",
      holderIsCreator: false,
      canCancel: true,
    });
    render(await PayPage(props));
    const sheet = screen.getByRole("dialog").textContent ?? "";
    expect(qrSvg).toHaveBeenCalledWith(promptPayPayload(id, 750000));
    expect(sheet).toContain("xxx-xxx-5678");
    expect(sheet).toContain("โอนเข้าบัญชีนี้ได้ตามปกติ จะเปลี่ยนเป็นบัญชีลงท้าย 5432 11 ม.ค. 02:30\u00a0น.");
    expect(sheet).not.toMatch(/\d{5,}/);
  });
});

describe("Pay page: opened from the pay screen (SUC-102, ?from=pay)", () => {
  const withFrom = (from: string | string[]) =>
    ({ params: Promise.resolve({ tripId: "t1", collectionId: "c1" }), searchParams: Promise.resolve({ from }) }) as PageProps<"/trips/[tripId]/collections/[collectionId]/pay">;
  const owes = () => {
    const id = { kind: "phone", value: RAW_ID } as const;
    return {
      state: "owes" as const,
      satang: 750000,
      payload: promptPayPayload(id, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: maskPromptPayId(id) },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    };
  };
  // Every anchor, not the accessible links: an open sheet hides the page behind it from the tree.
  const hrefs = () => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));

  it("goes back to the pay screen, and the sheet closes onto it", async () => {
    getPayFor.mockResolvedValueOnce(owes());
    render(await PayPage(withFrom("pay")));
    expect(hrefs()).toContain("/trips/t1/pay");
    expect(hrefs()).not.toContain("/trips/t1/collections/c1");
  });

  it("goes back to the Collection without it", async () => {
    getPayFor.mockResolvedValueOnce(owes());
    render(await PayPage(props));
    expect(hrefs()).toContain("/trips/t1/collections/c1");
    expect(hrefs()).not.toContain("/trips/t1/pay");
  });

  it("takes only the word 'pay': a link or a list is never followed", async () => {
    for (const from of ["https://evil.example", "//evil.example", "/trips/t1/pay", ["pay", "x"]]) {
      cleanup();
      getPayFor.mockResolvedValueOnce({ state: "holder_changing" });
      render(await PayPage(withFrom(from)));
      expect(hrefs()).toEqual(["/trips/t1/collections/c1"]);
    }
  });

  it("the pages that show a notice go back there too", async () => {
    getPayFor.mockResolvedValueOnce({ state: "holder_changing" });
    render(await PayPage(withFrom("pay")));
    expect(hrefs()).toEqual(["/trips/t1/pay"]);
  });
});
