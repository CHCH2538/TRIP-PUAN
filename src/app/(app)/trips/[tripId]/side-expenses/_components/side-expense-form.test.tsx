// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { redirect as realRedirect } from "next/dist/client/components/redirect";
import { SideExpenseForm, type SideExpenseFormProps } from "./side-expense-form";
import type { SideExpenseFormAction } from "./types";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }) }));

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

const members = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "มายด์" },
  { memberId: "m3", displayName: "บีม", isViewer: true },
  { memberId: "m4", displayName: "แพร" },
  { memberId: "m5", displayName: "ฟ้า" },
];
const categories = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" as const },
  { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" as const },
];

const ok: SideExpenseFormAction = async () => ({ ok: true, data: undefined });

function renderForm(props: Partial<SideExpenseFormProps> = {}) {
  const action = props.action ?? vi.fn(ok);
  render(
    <SideExpenseForm
      tripId="t1"
      members={members}
      categories={categories}
      defaultCategoryId="activities"
      today="2027-04-04"
      closeHref="/trips/t1/side-expenses"
      {...props}
      action={action}
    />,
  );
  return action as ReturnType<typeof vi.fn<SideExpenseFormAction>>;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const box = (name: string) => screen.getByRole("checkbox", { name });
const form = () => document.querySelector("form")!;

async function submit() {
  await act(async () => {
    fireEvent.submit(form());
  });
}

describe("SideExpenseForm", () => {
  it("fixes the payer to the person recording it and says the Pool wallet is not touched", () => {
    renderForm();
    expect(screen.getByRole("heading", { name: "บันทึกจ่ายแยก" })).toBeTruthy();
    expect(screen.getByText("จ่ายแยก ไม่ผ่านกองกลาง")).toBeTruthy();
    expect(screen.getByText("บีม (ฉัน) จ่ายด้วยเงินตัวเอง")).toBeTruthy();
    // Only the payer starts ticked.
    expect(box("บีม (ฉัน)").getAttribute("data-state")).toBe("checked");
    expect(box("ต้น").getAttribute("data-state")).toBe("unchecked");
  });

  it("previews the ticket's example: ฿2,000 by 5, four Members owe the payer ฿1,600", () => {
    renderForm();
    type("จำนวนเงิน", "2,000");
    expect(screen.getByText("ยังไม่มีใครต้องคืนคุณ เลือกคนที่ใช้ด้วย")).toBeTruthy();
    for (const name of ["ต้น", "มายด์", "แพร", "ฟ้า"]) fireEvent.click(box(name));
    expect(screen.getByText("หาร 5 คน · คนละ ฿400")).toBeTruthy();
    expect(screen.getByText("อีก 4 คนต้องคืนคุณ รวม ฿1,600")).toBeTruthy();
  });

  it("shows uneven satang the way S11 does, and counts the payer's own share out of what is owed back", () => {
    renderForm();
    type("จำนวนเงิน", "100");
    fireEvent.click(box("ต้น"));
    fireEvent.click(box("แพร"));
    expect(screen.getByText("หาร 3 คน · คนละ ฿33.33–฿33.34")).toBeTruthy();
    // Trip order: ต้น ฿33.34, บีม ฿33.33, แพร ฿33.33. The others owe ฿66.67.
    expect(screen.getByText("อีก 2 คนต้องคืนคุณ รวม ฿66.67")).toBeTruthy();
  });

  it("selects everyone, then clears, with one control", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "เลือกทุกคน" }));
    expect(screen.getByText("เลือกแล้ว 5 จาก 5 คน")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ล้างที่เลือก" }));
    expect(screen.getByText("เลือกแล้ว 0 จาก 5 คน")).toBeTruthy();
  });

  it("posts tripId and every chosen Member in Trip order, and no payer field", async () => {
    const action = renderForm();
    type("จำนวนเงิน", "2,000");
    type("รายการ", "ค่านวด");
    fireEvent.click(box("ฟ้า"));
    fireEvent.click(box("ต้น"));
    await submit();
    const data = action.mock.calls[0]![1];
    expect(data.get("tripId")).toBe("t1");
    expect(data.getAll("member")).toEqual(["m1", "m3", "m5"]);
    expect(data.get("amount")).toBe("2,000");
    expect(data.get("categoryId")).toBe("activities");
    expect(data.get("spentOn")).toBe("2027-04-04");
    expect(data.has("paidBy")).toBe(false);
  });

  it("shows a summary and a message under each field, and keeps what was typed", async () => {
    renderForm({
      action: async () => ({
        ok: false,
        error: "invalid",
        issues: [
          { path: "title", code: "required" },
          { path: "member", code: "only_payer" },
        ],
      }),
    });
    type("จำนวนเงิน", "350");
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("แก้ 2 ช่องก่อนบันทึก");
    expect(screen.getByText("ใส่ชื่อรายการ")).toBeTruthy();
    expect(screen.getByText("เลือกคนอื่นด้วยอย่างน้อย 1 คน")).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("350");
  });

  it("says when the Trip was Closed, or the viewer may not change it", async () => {
    renderForm({ action: async () => ({ ok: false, error: "closed" }) });
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("ทริปนี้ปิดแล้ว");
    cleanup();
    renderForm({ action: async () => ({ ok: false, error: "forbidden" }) });
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("เฉพาะคนที่บันทึกเท่านั้น");
  });

  it("opens an edit with the stored split, and a Left member stays until taken out", () => {
    renderForm({
      members: members.map((m) => (m.memberId === "m2" ? { ...m, isLeft: true } : m)),
      initial: { title: "ค่าเรือ", satang: 120_000, spentOn: "2027-04-03", categoryId: "activities", memberIds: ["m2", "m3"] },
    });
    expect(screen.getByRole("heading", { name: "แก้ไขจ่ายแยก" })).toBeTruthy();
    expect(screen.getByText("หาร 2 คน · คนละ ฿600")).toBeTruthy();
    expect(screen.getByText("ออกจากทริปแล้ว")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /มายด์/ }));
    expect(screen.queryByRole("checkbox", { name: /มายด์/ })).toBeNull();
  });
});

describe("SideExpenseForm keeps what was typed across a deploy (SUC-78)", () => {
  const key = () => `tp-draft:side-expense:${window.location.pathname}`;
  const notice = "แอปเพิ่งอัปเดต ใส่ที่พิมพ์ไว้ให้แล้ว ตรวจดูแล้วกดปุ่มด้านล่างอีกครั้ง";
  afterEach(() => window.sessionStorage.clear());

  it("writes a draft with only the allowed fields before the call, even when the call throws", async () => {
    const action = vi.fn<SideExpenseFormAction>(async () => {
      throw new Error("Failed to find Server Action");
    });
    renderForm({ action });
    type("จำนวนเงิน", "2,000");
    type("รายการ", "ค่านวด");
    fireEvent.click(box("ฟ้า"));
    try {
      await submit();
    } catch {
      // Expected: React rethrows what the action threw.
    }
    expect(action).toHaveBeenCalledTimes(1);
    const draft = JSON.parse(window.sessionStorage.getItem(key())!);
    expect(Object.keys(draft.values).sort()).toEqual(["amount", "categoryId", "member", "note", "spentOn", "title"]);
    expect(draft.values).toMatchObject({ amount: "2,000", title: "ค่านวด", member: ["m3", "m5"] });
  });

  it("clears the draft once the server has answered", async () => {
    renderForm();
    type("จำนวนเงิน", "100");
    await submit();
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("clears the draft when the action ends in a real redirect()", async () => {
    const action = vi.fn<SideExpenseFormAction>(async () => realRedirect("/trips/t1/side-payments"));
    renderForm({ action });
    type("จำนวนเงิน", "100");
    type("รายการ", "ค่านวด");
    try {
      await submit();
    } catch {
      // Expected: React rethrows the redirect, as the app's router would take it.
    }
    expect(action).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("restores a fresh draft once, with the notice, and drops it", async () => {
    window.sessionStorage.setItem(
      key(),
      JSON.stringify({ savedAt: Date.now(), values: { amount: "2,000", title: "ค่านวด", categoryId: "food", member: ["m1", "m3"], spentOn: "2027-04-02", note: "สปา" } }),
    );
    renderForm();
    expect(await screen.findByText(notice)).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("2,000");
    expect((screen.getByLabelText("รายการ") as HTMLInputElement).value).toBe("ค่านวด");
    expect(box("ต้น").getAttribute("data-state")).toBe("checked");
    expect(box("ฟ้า").getAttribute("data-state")).toBe("unchecked");
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("does not restore a draft older than 10 minutes", () => {
    window.sessionStorage.setItem(key(), JSON.stringify({ savedAt: Date.now() - 10 * 60 * 1000, values: { amount: "2,000" } }));
    renderForm();
    expect(screen.queryByText(notice)).toBeNull();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("");
  });
});
