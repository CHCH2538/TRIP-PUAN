// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";
import type { FormAction } from "../../collections/_components/types";
import { BudgetSheet } from "./budget-sheet";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }) }));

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
  vi.clearAllMocks();
});

const t = getStrings().tripMoney.budget;
const members = ["ต้น", "แพร"].map((displayName, i) => ({ memberId: `m${i}`, displayName, satang: 500_000 }));
const show = (action: FormAction) =>
  render(<BudgetSheet budget={{ type: "split", satang: 1_000_000 }} members={members} action={action} closeHref="/s" />);
const save = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: t.save })));

describe("BudgetSheet on a split budget (SUC-113)", () => {
  it("says what is left to share, and does not save until the parts add up", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    show(action);
    fireEvent.change(screen.getByLabelText("แพร"), { target: { value: "4,000" } });
    expect(document.body.textContent).toContain("฿1,000");
    await save();
    expect(action).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("ต้น"), { target: { value: "6,000" } });
    expect(screen.getByText(t.even)).toBeTruthy();
    await save();
    const sent = action.mock.calls[0]!.at(-1) as FormData;
    expect([sent.get("type"), sent.get("part.m0"), sent.get("part.m1")]).toEqual(["split", "6,000", "4,000"]);
  });

  it("when the Members changed meanwhile, a button loads the latest", async () => {
    show(async () => ({ ok: false, error: "invalid", issues: [{ path: "parts", code: "members_changed" }] }));
    await save();
    expect(screen.getByText(t.errors.membersChanged)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.errors.membersChangedAction }));
    expect(replace).toHaveBeenCalledWith("/s", { scroll: false });
  });
});
