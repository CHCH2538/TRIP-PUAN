// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AdvanceFormAction } from "../../advances/_components/types";
import { TakeBackSheet, type TakeBackFigures } from "./take-back-sheet";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }) }));

beforeAll(() => {
  // The sheet (vaul) asks for these; jsdom has neither.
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

afterEach(() => {
  cleanup();
  replace.mockClear();
});

const OWED: TakeBackFigures = { owedSatang: 60_000, walletSatang: 1_000_000, mostSatang: 60_000, limit: "owed" };
const SHORT: TakeBackFigures = { owedSatang: 60_000, walletSatang: 30_000, mostSatang: 30_000, limit: "wallet" };

function renderSheet(take: TakeBackFigures = OWED, action: AdvanceFormAction = vi.fn<AdvanceFormAction>(async () => ({ ok: true, data: undefined }))) {
  render(<TakeBackSheet take={take} action={action} closeHref="/trips/t1/pool-log" />);
  return action as ReturnType<typeof vi.fn<AdvanceFormAction>>;
}

const submit = async () => {
  await act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
};
const amountBox = () => screen.getByLabelText("เอาคืนเท่าไร") as HTMLInputElement;

describe("TakeBackSheet (SUC-84)", () => {
  it("opens on the most allowed, says what it is and shows the three lines", () => {
    renderSheet();
    expect(screen.getByRole("dialog", { name: "เอาเงินคืนจากกองกลาง" })).toBeTruthy();
    expect(screen.getByText(/บันทึกนี้บอกทุกคนว่าคุณเอาเงินส่วนนี้คืนแล้ว/)).toBeTruthy();
    expect(amountBox().value).toBe("600");
    expect(screen.getByText("เอาคืนได้สูงสุด ฿600")).toBeTruthy();
    for (const label of ["กองกลางติดเงินคุณ", "กองกลางมีอยู่", "กองกลางจะเหลือ"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("button", { name: "บันทึกว่าเอาคืนแล้ว ฿600" })).toBeTruthy();
    expect(screen.getByText("ทุกคนเห็นรายการนี้ในบันทึกกองกลาง เป็นเงินออก")).toBeTruthy();
  });

  it("says the Pool wallet holds it back, and what is still owed at the Settlement", () => {
    renderSheet(SHORT);
    expect(screen.getByText("เอาคืนได้สูงสุด ฿300 เท่าที่กองกลางมี")).toBeTruthy();
    expect(screen.getByText("เหลือคืนตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.queryByText("กองกลางจะเหลือ")).toBeNull();
  });

  it("sends only the amount as typed: no Member, cost, date or version the person could change", async () => {
    const action = renderSheet();
    fireEvent.change(amountBox(), { target: { value: "250.50" } });
    expect(screen.getByRole("button", { name: "บันทึกว่าเอาคืนแล้ว ฿250.50" })).toBeTruthy();
    await submit();
    const data = action.mock.calls[0]![1];
    expect([...data.keys()]).toEqual(["amount"]);
    expect(data.get("amount")).toBe("250.50");
  });

  it("says plainly when the amount is over the limit, before and after the server's answer", async () => {
    const action = renderSheet(OWED, vi.fn<AdvanceFormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "amount", code: "more_than_most" }] })));
    fireEvent.change(amountBox(), { target: { value: "600.01" } });
    expect(screen.getByText("เอาคืนได้ไม่เกิน ฿600")).toBeTruthy();
    // The button does not name an amount that can't be taken.
    expect(screen.getByRole("button", { name: "บันทึกว่าเอาคืนแล้ว" })).toBeTruthy();
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByText("เอาคืนได้ไม่เกิน ฿600")).toBeTruthy();
  });

  it("shows the changed-meanwhile notice and nothing of the person's was saved", async () => {
    renderSheet(OWED, vi.fn<AdvanceFormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] })));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ");
    expect(screen.getByRole("button", { name: "โหลดข้อมูลล่าสุด" })).toBeTruthy();
  });

  it("says the Settlement has started, with the refusal's words, and leaves only the way out", async () => {
    renderSheet(OWED, vi.fn<AdvanceFormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "settlement", code: "started" }] })));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("เริ่มเคลียร์เงินแล้ว เอาคืนจากกองกลางไม่ได้ ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว");
    expect(screen.queryByRole("button", { name: /บันทึกว่าเอาคืนแล้ว/ })).toBeNull();
    expect(screen.queryByLabelText("เอาคืนเท่าไร")).toBeNull();
  });

  it("says when the Trip closed or the role moved on", async () => {
    renderSheet(OWED, vi.fn<AdvanceFormAction>(async () => ({ ok: false, error: "closed" })));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("ทริปนี้ปิดแล้ว");
    cleanup();
    renderSheet(OWED, vi.fn<AdvanceFormAction>(async () => ({ ok: false, error: "forbidden" })));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("ทำรายการนี้ไม่ได้แล้ว");
  });

  it("cancels once: the button turns off on the first tap", () => {
    renderSheet();
    const cancel = screen.getByRole("button", { name: "ยกเลิก" });
    fireEvent.click(cancel);
    fireEvent.click(cancel);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/trips/t1/pool-log", { scroll: false });
    expect(cancel.getAttribute("aria-disabled")).toBe("true");
  });
});
