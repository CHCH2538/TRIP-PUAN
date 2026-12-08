// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { getStrings } from "@/strings";

const cancelAction = vi.fn<(tripId: string) => Promise<ActionResult>>();
vi.mock("../[tripId]/promptpay/cancel-action", () => ({ cancelReceivingAccountChangeAction: (tripId: string) => cancelAction(tripId) }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
// The real Sheet in place of the lazy one, so a tap opens it at once here (lazy-sheet.test.tsx covers the loading).
const preloadSheet = vi.fn();
vi.mock("@/components/tp/lazy-sheet", async () => ({ LazySheet: (await import("@/components/tp/sheet")).Sheet, preloadSheet: () => preloadSheet() }));

const { ReceivingAccountStatus } = await import("./receiving-account-status");

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  cancelAction.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

const t = getStrings().receivingAccount.pending;
// 19:30 and 07:30 UTC: 02:30 on 7 Dec and 14:30 on 6 Dec in Bangkok.
const waiting = (canCancel: boolean) => ({
  last4: "5432",
  oldLast4: "5678",
  effectiveAt: "2026-12-06T19:30:00.000Z",
  requestedAt: "2026-12-06T07:30:00.000Z",
  requestedByName: "แพร",
  holderName: "แพร",
  creatorName: "ต้น",
  holderIsCreator: false,
  canCancel,
});
const text = () => document.body.textContent ?? "";

describe("ReceivingAccountStatus (SUC-62 §4)", () => {
  it("§4a: the Money holder or Trip creator sees what waits, who asked and when, and can cancel", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    expect(screen.getByText(t.title)).toBeTruthy();
    expect(text()).toContain("บัญชีใหม่ลงท้าย 5432 จะเริ่มใช้ 7 ธ.ค. 02:30\u00a0น. ระหว่างนี้ทุกคนยังโอนเข้าบัญชีเดิมลงท้าย 5678");
    expect(text()).toContain("แพรขอเปลี่ยนเมื่อ 6 ธ.ค. 14:30\u00a0น.");
    expect(text()).toContain(t.why);
    expect(screen.getByRole("button", { name: t.cancel })).toBeTruthy();
  });

  it("§4b: every other Member is told to keep paying the old account, and who can cancel; no button", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(false)} />);
    expect(screen.getByText(t.member.title)).toBeTruthy();
    expect(text()).toContain("โอนเข้าบัญชีเดิมลงท้าย 5678 ได้ตามปกติ บัญชีใหม่ลงท้าย 5432 เริ่มใช้ 7 ธ.ค. 02:30\u00a0น.");
    expect(text()).toContain("บอกแพรหรือต้นให้กดยกเลิก");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("SUC-107: loads the cancel sheet's code only where the cancel button shows", () => {
    preloadSheet.mockClear();
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(false)} />);
    expect(preloadSheet).not.toHaveBeenCalled();
    cleanup();
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    expect(preloadSheet).toHaveBeenCalledTimes(1);
  });

  it("never shows more than the last 4 digits of either account", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    expect(text()).not.toMatch(/\d{5,}/);
  });

  it("cancelling asks first, then says the old account stays", async () => {
    cancelAction.mockResolvedValueOnce({ ok: true, data: undefined });
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    fireEvent.click(screen.getByRole("button", { name: t.cancel }));
    expect(screen.getByText(t.sheet.title)).toBeTruthy();
    expect(screen.getByText("บัญชีเดิมลงท้าย 5678 ใช้ต่อ สมาชิกทุกคนจะเห็นว่ายกเลิกแล้ว")).toBeTruthy();
    expect(cancelAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.sheet.confirm })));
    expect(cancelAction).toHaveBeenCalledWith("t1");
    expect(await screen.findByText(t.cancelled)).toBeTruthy();
  });

  it("'ไม่ยกเลิก' closes the sheet and changes nothing", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    fireEvent.click(screen.getByRole("button", { name: t.cancel }));
    fireEvent.click(screen.getByRole("button", { name: t.sheet.keep }));
    expect(cancelAction).not.toHaveBeenCalled();
  });

  it("says nothing is left to cancel when it took effect or the other one cancelled it, and refreshes", async () => {
    cancelAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    fireEvent.click(screen.getByRole("button", { name: t.cancel }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.sheet.confirm })));
    expect(await screen.findByText(t.cancelGone)).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it.each([
    ["a failed write", () => cancelAction.mockResolvedValueOnce({ ok: false, error: "failed" })],
    ["no network", () => cancelAction.mockRejectedValueOnce(new Error("network"))],
  ])("asks to try again after %s, and refreshes", async (_, fail) => {
    fail();
    render(<ReceivingAccountStatus tripId="t1" waiting={waiting(true)} />);
    fireEvent.click(screen.getByRole("button", { name: t.cancel }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.sheet.confirm })));
    expect(await screen.findByText(t.cancelFailed)).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("§4b: names the Money holder, not whoever asked, when the Trip creator asked", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={{ ...waiting(false), requestedByName: "ต้น" }} />);
    expect(text()).toContain("บอกแพรหรือต้นให้กดยกเลิก");
  });

  it("§4b: only the Trip creator's name when the Money holder's name is missing", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={{ ...waiting(false), holderName: "" }} />);
    expect(text()).toContain("ถ้าดูไม่ถูก บอกต้นให้กดยกเลิก");
    expect(text()).not.toContain("หรือ");
  });

  it("§4b: one name when the Money holder is also the Trip creator", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={{ ...waiting(false), requestedByName: "ต้น", holderName: "ต้น", holderIsCreator: true }} />);
    expect(text()).toContain("ถ้าดูไม่ถูก บอกต้นให้กดยกเลิก");
    expect(text()).not.toContain("หรือ");
  });

  it("§4g: a change in the last 24 hours, for every Member", () => {
    render(<ReceivingAccountStatus tripId="t1" waiting={null} recent={{ name: "แพร", last4: "5432", changedAt: "2026-12-06T07:30:00.000Z" }} />);
    expect(text()).toContain("แพรเปลี่ยนบัญชีรับเงินเป็นบัญชีลงท้าย 5432 เมื่อ 6 ธ.ค. 14:30\u00a0น.");
  });

  it("shows nothing, and no extra status region, when nothing waits or changed lately", () => {
    const { container } = render(<ReceivingAccountStatus tripId="t1" waiting={null} recent={null} />);
    expect(container.innerHTML).toBe("");
  });
});
