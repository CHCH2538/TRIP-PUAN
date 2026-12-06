// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { AddExpenseSheet, type AddExpenseSheetProps } from "./add-expense-sheet";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));
// Match Thai text as written: the catalogue's joiners are not part of what these tests pin.
vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));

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

const ALL = { pool: true, advance: true, side: true };
const hrefs = {
  pool: "/trips/t1/pool-log?expense=new",
  advance: "/trips/t1/pool-log?advance=new",
  side: "/trips/t1/side-expenses?side=new",
};
const renderSheet = (props: Partial<AddExpenseSheetProps> = {}) =>
  render(<AddExpenseSheet options={ALL} hrefs={hrefs} holderName="แพร" closeHref="/trips/t1" openerId="add-expense" {...props} />);

describe("AddExpenseSheet", () => {
  it("is titled เพิ่มรายจ่าย and offers the three options, each linking to its own form", () => {
    renderSheet();
    expect(screen.getByRole("dialog", { name: "เพิ่มรายจ่าย" })).toBeTruthy();
    const link = (name: string) => screen.getByRole("link", { name: new RegExp(name) }).getAttribute("href");
    expect(link("จ่ายจากกองกลาง")).toBe("/trips/t1/pool-log?expense=new");
    expect(link("ฉันออกเงินให้กองกลางไปก่อน")).toBe("/trips/t1/pool-log?advance=new");
    expect(link("จ่ายแยก ไม่ผ่านกองกลาง")).toBe("/trips/t1/side-expenses?side=new");
    expect(screen.getByText("สำรองจ่าย · กองกลางคืนให้ทีหลัง")).toBeTruthy();
    expect(screen.getByText("เช่น ฉันจ่ายค่าแท็กซี่ให้ 3 คน")).toBeTruthy();
    expect(screen.queryByText(/เป็นคนเพิ่ม/)).toBeNull();
  });

  it("without the Pool option: no Pool link, and the muted line names the Money holder", () => {
    renderSheet({ options: { pool: false, advance: true, side: true } });
    expect(screen.queryByRole("link", { name: /จ่ายจากกองกลาง/ })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByText("จ่ายจากกองกลาง: แพร (คนถือเงิน) เป็นคนเพิ่ม")).toBeTruthy();
  });

  it("with no Trip account the line names the Trip creator, without the Money holder role (SUC-86)", () => {
    renderSheet({ options: { pool: false, advance: true, side: true }, holderName: "ต้น", noTripAccount: true });
    expect(screen.getByText("จ่ายจากกองกลาง: ต้น เป็นคนเพิ่ม")).toBeTruthy();
    expect(screen.queryByText(/คนถือเงิน/)).toBeNull();
  });

  it("shows only the options it is given", () => {
    renderSheet({ options: { pool: false, advance: false, side: true } });
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([hrefs.side]);
  });

  it("closing goes back to the Trip home without ?add=1", () => {
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "ปิด" }));
    expect(replace).toHaveBeenCalledWith("/trips/t1", { scroll: false });
  });

  it("returns focus to the button when it closes", () => {
    vi.useFakeTimers();
    const opener = document.createElement("a");
    opener.id = "add-expense";
    opener.href = "/trips/t1?add=1";
    document.body.append(opener);
    const { unmount } = renderSheet();
    unmount();
    vi.runAllTimers();
    expect(document.activeElement).toBe(opener);
    opener.remove();
    vi.useRealTimers();
  });

  it("speaks English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <AddExpenseSheet options={{ pool: false, advance: true, side: true }} hrefs={hrefs} holderName="Praew" closeHref="/trips/t1" openerId="add-expense" />
      </StringsProvider>,
    );
    expect(screen.getByRole("dialog", { name: "Add expense" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /I paid for the Pool wallet/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Side expense, outside the Pool wallet/ })).toBeTruthy();
    expect(screen.getByText("Paid from the Pool wallet: Praew (Money holder) adds these")).toBeTruthy();
  });
});
