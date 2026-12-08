// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TripTile } from "@/components/tp/trip-tile";
import type { Satang } from "@/domain/money";
import { CloseTripSection, type CloseTripAction, type CloseTripOpenTransfer } from "./close-trip";
import { CloseTripSheet } from "./close-trip-sheet";
import { homeProps } from "./home-fixtures";
import { TripHome } from "./trip-home";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));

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
afterEach(() => {
  cleanup();
  replace.mockClear();
});

// Example people only.
const OPEN: CloseTripOpenTransfer[] = [
  { transferId: "x1", from: "นุ่น", to: "ต้น", satang: 77_000 as Satang, status: "todo" },
  { transferId: "x2", from: "กาย", to: "ต้น", satang: 31_000 as Satang, status: "sent" },
];
const ok = () => vi.fn<CloseTripAction>(async () => ({ ok: true, data: undefined }));

describe("CloseTripSection", () => {
  it("Trip creator, every transfer received: ปิดทริป opens the sheet", () => {
    render(<CloseTripSection canClose received={4} total={4} creatorName="ต้น" sheetHref="?close=1" />);
    expect(screen.getByText(/ได้รับครบทุกรายการแล้ว ยอดของทุกคนเป็น ฿0/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "ปิดทริป" }).getAttribute("href")).toBe("?close=1");
  });

  it("Trip creator, some still open: says how many", () => {
    render(<CloseTripSection canClose received={2} total={4} creatorName="ต้น" sheetHref="?close=1" />);
    expect(screen.getByText("ยังได้รับไม่ครบ 2 รายการ ถ้าตกลงกันในกลุ่มแล้วก็ปิดได้")).toBeTruthy();
  });

  it("everyone else: a line once every transfer is received, nothing before", () => {
    const { rerender, container } = render(<CloseTripSection canClose={false} received={2} total={4} creatorName="ต้น" />);
    expect(container.textContent).toBe("");
    rerender(<CloseTripSection canClose={false} received={4} total={4} creatorName="ต้น" />);
    expect(screen.getByText("ได้รับครบทุกรายการแล้ว รอต้นปิดทริป")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("CloseTripSheet", () => {
  it("every transfer received: one press, says it can't be undone", async () => {
    const action = ok();
    render(<CloseTripSheet tripId="t1" version="v3" open={[]} total={4} action={action} closeHref="#s" />);
    expect(screen.getByRole("heading", { name: "ปิดทริปนี้?" })).toBeTruthy();
    expect(screen.getByText("ปิดแล้วเปิดกลับไม่ได้")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ปิดทริป" }));
    });
    const data = action.mock.calls[0]![1];
    expect(data.get("tripId")).toBe("t1");
    expect(data.get("version")).toBe("v3");
    expect(data.get("confirmUnsettled")).toBeNull();
  });

  it("transfers still open: lists them, and the button waits for the tick", async () => {
    const action = ok();
    render(<CloseTripSheet tripId="t1" open={OPEN} total={4} action={action} closeHref="#s" />);
    expect(screen.getByRole("heading", { name: "ยังได้รับไม่ครบ ปิดทริปเลยไหม?" })).toBeTruthy();
    expect(screen.getByText("ยังไม่มีใครกดยืนยันว่าได้รับ 2 จาก 4 รายการนี้:")).toBeTruthy();
    expect(screen.getByText("นุ่น → ต้น")).toBeTruthy();
    expect(screen.getByText("แจ้งว่าโอนแล้ว")).toBeTruthy();
    expect(screen.getByText("ประวัติการแก้ไขจะบันทึกว่าคุณปิดทริปตอนยังไม่ครบ")).toBeTruthy();

    const confirm = screen.getByRole("button", { name: "ปิดทริปทั้งที่ยังไม่ครบ" });
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("ติ๊กช่องด้านบนก่อน ปุ่มปิดทริปจึงจะกดได้")).toBeTruthy();
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(action).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: /ตกลงกันในกลุ่มแล้วว่าปิดได้/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ปิดทริปทั้งที่ยังไม่ครบ" }));
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0]![1].get("confirmUnsettled")).toBe("1");
  });

  it("changed meanwhile: nothing closed, the only way on is the latest", async () => {
    const action: CloseTripAction = async () => ({ ok: false, error: "changed" });
    render(<CloseTripSheet tripId="t1" open={[]} total={4} action={action} closeHref="#s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ปิดทริป" }));
    });
    expect(screen.getByText("รายการโอนเปลี่ยนก่อนคุณปิดทริป")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ปิดทริป" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "โหลดรายการโอนล่าสุด" }));
    expect(replace).toHaveBeenCalledWith("#s", { scroll: false });
  });

  it("not the Trip creator", async () => {
    const action: CloseTripAction = async () => ({ ok: false, error: "forbidden" });
    render(<CloseTripSheet tripId="t1" open={[]} total={4} action={action} closeHref="#s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ปิดทริป" }));
    });
    expect(screen.getByText("เฉพาะคนสร้างทริปปิดทริปได้")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ปิดทริป" })).toBeNull();
  });
});

describe("Closed Trip home", () => {
  const closed = { phaseInfo: { phase: "closed" as const, closedOn: "2027-04-12" } };

  // SUC-102: the Pool figures left the hero; the Settlement row says how the Trip closed.
  it("every transfer received: the row into every transfer says so", () => {
    render(<TripHome {...homeProps({ ...closed, closedSettlement: { href: "/trips/t1/settlement", received: 4, total: 4 } })} />);
    expect(screen.getByRole("link", { name: /รายการเคลียร์เงิน/ }).getAttribute("href")).toBe("/trips/t1/settlement");
    expect(screen.getByText("ได้รับครบ 4 รายการ")).toBeTruthy();
  });

  it("closed with transfers open: the Settlement row says so, never ฿0 for everyone", () => {
    render(<TripHome {...homeProps({ ...closed, closedSettlement: { href: "/trips/t1/settlement", received: 2, total: 4 } })} />);
    expect(screen.queryByText("ทุกคนเหลือ ฿0")).toBeNull();
    expect(screen.getByText("ปิดตอนได้รับ 2 จาก 4 รายการ")).toBeTruthy();
  });
});

describe("TripTile: Closed is not Archived", () => {
  const tile = { href: "#", theme: "mint" as const, code: "KBV", sticker: "luggage" as const, name: "กระบี่", meta: "3–7 เม.ย. · 4 คน" };
  const cover = (container: HTMLElement) => container.querySelector("a > span")!;

  it("Closed keeps its colours, with the lock seal", () => {
    const { container } = render(<TripTile {...tile} closed />);
    expect(cover(container).className).not.toContain("grayscale");
    expect(cover(container).querySelector("svg.lucide-lock")).toBeTruthy();
  });

  it("Archived goes grey, with no seal", () => {
    const { container } = render(<TripTile {...tile} archived />);
    expect(cover(container).className).toContain("grayscale");
    expect(cover(container).querySelector("svg.lucide-lock")).toBeNull();
  });
});
