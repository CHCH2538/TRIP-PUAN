// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { getStrings } from "@/strings";

const addNameOnlyMemberAction = vi.fn(async (): Promise<ActionResult> => ({ ok: false, error: "failed" }));
vi.mock("../actions", () => ({ addNameOnlyMemberAction: () => addNameOnlyMemberAction() }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
const { AddMemberSheet } = await import("./add-member-sheet");

const t = getStrings().members;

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

async function openAndSubmit(name: string) {
  fireEvent.click(screen.getByRole("button", { name: t.list.addName }));
  fireEvent.change(screen.getByLabelText(t.add.name), { target: { value: name } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: t.add.submit })));
}

describe("AddMemberSheet", () => {
  it("shows a failed save at the top of the sheet, not as a problem with the name", async () => {
    render(<AddMemberSheet tripId="t1" />);
    await openAndSubmit("จูน");
    expect(screen.getByRole("alert").textContent).toContain(t.errors.failed);
    expect(screen.getByLabelText(t.add.name).getAttribute("aria-invalid")).toBeNull();
  });

  it("not allowed any more: says nothing was saved, and the button loads the latest in place (SUC-76)", async () => {
    addNameOnlyMemberAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    render(<AddMemberSheet tripId="t1" />);
    await openAndSubmit("จูน");
    expect(screen.getByRole("alert").textContent).toBe(t.errors.forbidden.title + t.errors.forbidden.body);
    const reload = screen.getByRole("button", { name: t.errors.forbidden.action });
    expect(document.activeElement).toBe(reload);
    fireEvent.click(reload);
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a wrong name under the field, and clears it when the sheet is closed", async () => {
    addNameOnlyMemberAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [] });
    render(<AddMemberSheet tripId="t1" />);
    await openAndSubmit(" ");
    expect(screen.getByLabelText(t.add.name).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(t.add.nameError)).toBeTruthy();
    // Focus leaves the footer's submit button for the field with the error (C-22).
    expect(document.activeElement).toBe(screen.getByLabelText(t.add.name));

    await act(async () => fireEvent.click(screen.getByRole("button", { name: getStrings().tp.close })));
    // jsdom never finishes the slide-out, so the trigger is still under the (hidden) sheet.
    fireEvent.click(screen.getAllByRole("button", { hidden: true }).find((b) => b.textContent === t.list.addName)!);
    expect(screen.queryByText(t.add.nameError)).toBeNull();
  });
});
