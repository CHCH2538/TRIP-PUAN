// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { maskPromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import type { PayView } from "@/server/data/payments";

class NotFound extends Error {}
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ replace: vi.fn() }),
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
    expect(sheet).toContain("โอนเข้าบัญชีนี้ได้ตามปกติ จะเปลี่ยนเป็นบัญชีลงท้าย 5432 11 ม.ค. 02:30 น.");
    expect(sheet).not.toMatch(/\d{5,}/);
  });
});
