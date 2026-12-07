// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_ANNOUNCE_DELAY } from "@/components/tp/toast";
import { SavedToast } from "./saved-toast";

let replaceState: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  window.history.pushState(null, "", "/trips/t1/collections/c1?recorded=m2&view=all#top");
  replaceState = vi.spyOn(window.history, "replaceState");
});
afterEach(() => {
  cleanup();
  replaceState.mockRestore();
  vi.useRealTimers();
});

describe("SavedToast", () => {
  it("clears the URL straight away with null state, and keeps showing the message", () => {
    render(<SavedToast message="ลบเก็บเงินรอบที่ 2 แล้ว" clearHref="/trips/t1" />);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/trips/t1");
    expect(window.location.pathname + window.location.search).toBe("/trips/t1");
    act(() => vi.advanceTimersByTime(TOAST_ANNOUNCE_DELAY));
    expect(screen.getByRole("status").textContent).toBe("ลบเก็บเงินรอบที่ 2 แล้ว");

    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("without clearHref, drops only the toast query, keeping the rest and the hash", () => {
    render(<SavedToast message="บันทึกแล้ว กายจ่าย ฿5,000" />);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/trips/t1/collections/c1?view=all#top");
  });

  it("drops ?lowered= too (SUC-106)", () => {
    window.history.pushState(null, "", "/trips/t1/collections/c1?lowered=all&view=all");
    render(<SavedToast message="ลดเป็น ฿3,000 ต่อคนแล้ว" />);
    expect(window.location.pathname + window.location.search).toBe("/trips/t1/collections/c1?view=all");
  });

  it("drops ?deleted= on the Trip home too", () => {
    window.history.pushState(null, "", "/trips/t1?deleted=2");
    render(<SavedToast message="ลบเก็บเงินรอบที่ 2 แล้ว" />);
    expect(window.location.pathname + window.location.search).toBe("/trips/t1");
  });

  it("arrives with the page in an empty polite region, then the words go in, so it is announced (C-6)", () => {
    render(<SavedToast message="ลบเก็บเงินรอบที่ 2 แล้ว" />);
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");
    act(() => vi.advanceTimersByTime(TOAST_ANNOUNCE_DELAY));
    expect(region.textContent).toBe("ลบเก็บเงินรอบที่ 2 แล้ว");
  });

  it("sits clear of the safe area on a screen with no tab bar", () => {
    render(<SavedToast message="บันทึกแล้ว" />);
    expect(screen.getByRole("status").className).toContain("bottom-[calc(24px+env(safe-area-inset-bottom))]");
  });

  it("shows again for a new message", () => {
    const { rerender } = render(<SavedToast message="บันทึกแล้ว กายจ่าย ฿5,000" />);
    act(() => vi.advanceTimersByTime(TOAST_ANNOUNCE_DELAY + 3000));
    rerender(<SavedToast message="บันทึกแล้ว นุ่นจ่าย ฿10,000" />);
    expect(screen.getByRole("status").textContent).toBe("บันทึกแล้ว นุ่นจ่าย ฿10,000");
  });
});
