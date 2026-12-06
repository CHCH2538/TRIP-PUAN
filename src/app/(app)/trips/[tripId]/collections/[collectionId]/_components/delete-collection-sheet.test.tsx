// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../_components/types";
import { DeleteCollectionSheet } from "./delete-collection-sheet";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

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

afterEach(cleanup);

function renderSheet<A extends FormAction>(action: A): A {
  render(
    <DeleteCollectionSheet
      collection={{ collectionId: "c2", collectionNumber: 2, name: null }}
      action={action}
      closeHref="/trips/t1/collections/c2"
    />,
  );
  return action;
}

const confirm = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "ลบรอบเก็บเงินนี้" }));
  });

describe("DeleteCollectionSheet", () => {
  it("asks to confirm, says what happens, and cancels back to the Collection", () => {
    renderSheet(vi.fn<FormAction>());
    expect(screen.getByRole("heading", { name: "ลบเก็บเงินรอบที่\u00a02?" })).toBeTruthy();
    expect(screen.getByText("ยังไม่มีใครจ่ายรอบนี้ ลบแล้วรอบนี้จะหายจากทริป แต่ยังอยู่ในประวัติการแก้ไข")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ยกเลิก" }).getAttribute("href")).toBe("/trips/t1/collections/c2");
  });

  it("confirms with the danger button, so it never looks like เริ่มเก็บเงิน (B-23)", () => {
    renderSheet(vi.fn<FormAction>());
    const remove = screen.getByRole("button", { name: "ลบรอบเก็บเงินนี้" });
    expect(remove.className).toContain("bg-tomato");
    expect(remove.className).not.toContain("bg-ink");
  });

  it("calls the bound action with no fields", async () => {
    const action = renderSheet(vi.fn<FormAction>(async () => ({ ok: true, data: undefined })));
    await confirm();
    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0]![1] as FormData;
    expect([...data.keys()]).toEqual([]);
  });

  it("says it can't be deleted any more when someone paid meanwhile, and only offers to close", async () => {
    renderSheet(vi.fn<FormAction>(async () => ({ ok: false, error: "forbidden" })));
    await confirm();
    expect(screen.getByRole("alert").textContent).toBe("ลบไม่ได้แล้ว เพราะมีคนจ่ายหรือส่งสลิปแล้ว");
    expect(screen.queryByText(/ยังไม่มีใครจ่ายรอบนี้/)).toBeNull();
    expect(screen.queryByRole("button", { name: "ลบรอบเก็บเงินนี้" })).toBeNull();
    const close = screen.getByRole("link", { name: "ปิด" });
    expect(close.getAttribute("href")).toBe("/trips/t1/collections/c2");
    expect(document.activeElement).toBe(close);
  });

  it("shows the generic line on failure and lets them try again", async () => {
    renderSheet(vi.fn<FormAction>(async () => ({ ok: false, error: "failed" })));
    await confirm();
    expect(screen.getByRole("alert").textContent).toBe("บันทึกไม่สำเร็จ ลองอีกครั้ง");
    expect(screen.getByRole("button", { name: "ลบรอบเก็บเงินนี้" })).toBeTruthy();
  });
});
