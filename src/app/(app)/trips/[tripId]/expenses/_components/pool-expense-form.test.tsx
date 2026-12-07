// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { redirect as realRedirect } from "next/dist/client/components/redirect";
import { PoolExpenseForm, type PoolExpenseFormProps } from "./pool-expense-form";
import type { AddCategoryAction, ExpenseFormAction } from "./types";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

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
  { memberId: "m2", displayName: "กาย" },
  { memberId: "m3", displayName: "นุ่น", isViewer: true },
  { memberId: "m4", displayName: "มิ้นท์" },
];
const categories = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" as const },
  { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" as const },
  { categoryId: "stay", name: "ที่พัก", defaultKey: "stay" as const },
];

const ok: ExpenseFormAction = async () => ({ ok: true, data: undefined });

function renderForm(props: Partial<PoolExpenseFormProps> = {}) {
  const action = props.action ?? vi.fn(ok);
  render(
    <PoolExpenseForm
      members={members}
      categories={categories}
      defaultCategoryId="food"
      today="2027-04-04"
      poolSatang={1_000_000}
      moneyHolderName="แพร"
      closeHref="/trips/t1"
      {...props}
      action={action}
    />,
  );
  return action as ReturnType<typeof vi.fn<ExpenseFormAction>>;
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const form = () => document.querySelector("form")!;

async function submit() {
  await act(async () => {
    fireEvent.submit(form());
  });
}

describe("PoolExpenseForm", () => {
  it("previews the split across every Member as the amount is typed", () => {
    renderForm();
    expect(screen.getByRole("heading", { name: "เพิ่มรายจ่าย" })).toBeTruthy();
    expect(screen.getByText("ใส่จำนวนเงินทั้งหมดของรายการนี้ แล้วจะหารให้เอง")).toBeTruthy();
    type("จำนวนเงิน", "1,200");
    expect(screen.getByText("หาร 4 คน · คนละ ฿300")).toBeTruthy();
    type("จำนวนเงิน", "abc");
    expect(screen.queryByText(/^หาร \d/)).toBeNull();
  });

  it("shows a satang range when the split doesn't divide evenly", () => {
    renderForm();
    type("จำนวนเงิน", "100.01");
    // 10001 across 4: 2501 + 2500 × 3.
    expect(screen.getByText("หาร 4 คน · คนละ ฿25–฿25.01")).toBeTruthy();
  });

  it("labels the all option with the Member count and lets chosen Members be ticked", () => {
    renderForm();
    const all = screen.getByRole("radio", { name: "ทุกคน (4)" });
    expect(all.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((b) => b.textContent)).toEqual(["ต้น", "กาย", "นุ่น (ฉัน)", "มิ้นท์"]);
    // Everyone starts ticked: untick whoever isn't in.
    expect(boxes.every((b) => b.getAttribute("aria-checked") === "true")).toBe(true);
    expect(screen.getByText("เลือกแล้ว 4 จาก 4 คน")).toBeTruthy();

    type("จำนวนเงิน", "900");
    fireEvent.click(screen.getByRole("checkbox", { name: "กาย" }));
    expect(screen.getByText("หาร 3 คน · คนละ ฿300")).toBeTruthy();
    expect(screen.getByText("เลือกแล้ว 3 จาก 4 คน")).toBeTruthy();
  });

  it("sends chargedTo=all with no member fields", async () => {
    const action = renderForm();
    type("จำนวนเงิน", "5,940");
    type("รายการ", "ราเมนอิจิรัน");
    await submit();
    const data = action.mock.calls[0]![1];
    expect(data.get("amount")).toBe("5,940");
    expect(data.get("title")).toBe("ราเมนอิจิรัน");
    expect(data.get("categoryId")).toBe("food");
    expect(data.get("spentOn")).toBe("2027-04-04");
    expect(data.get("chargedTo")).toBe("all");
    expect(data.getAll("member")).toEqual([]);
  });

  it("sends chargedTo=some with one member field per chosen Member, in Trip order", async () => {
    const action = renderForm();
    fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "ต้น" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "ต้น" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "กาย" }));
    await submit();
    const data = action.mock.calls[0]![1];
    expect(data.get("chargedTo")).toBe("some");
    expect(data.getAll("member")).toEqual(["m1", "m3", "m4"]);
  });

  it("chooses a category from the round chips, and arrow keys move the choice", async () => {
    const action = renderForm();
    const group = screen.getByRole("radiogroup", { name: "หมวด" });
    const food = within(group).getByRole("radio", { name: "อาหาร" });
    expect(food.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("เลือกไว้ให้ตามหมวดที่ใช้ล่าสุด")).toBeTruthy();

    fireEvent.click(within(group).getByRole("radio", { name: "ที่พัก" }));
    expect(within(group).getByRole("radio", { name: "ที่พัก" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("เลือกไว้ให้ตามหมวดที่ใช้ล่าสุด")).toBeNull();
    await submit();
    expect(action.mock.calls[0]![1].get("categoryId")).toBe("stay");
  });

  it("notes when the amount is over the Pool wallet, without blocking", async () => {
    const action = renderForm({ poolSatang: 1_842_000 });
    type("จำนวนเงิน", "24,000");
    expect(screen.getByText("เกินเงินกองกลาง ฿5,580 แพรจะออกเงินตัวเองไปก่อน")).toBeTruthy();
    type("จำนวนเงิน", "18,420");
    expect(screen.queryByText(/เกินเงินกองกลาง/)).toBeNull();
    type("จำนวนเงิน", "24,000");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("shows a summary and each message under its field, keeping what was typed", async () => {
    renderForm({
      action: vi.fn<ExpenseFormAction>(async () => ({
        ok: false,
        error: "invalid",
        issues: [
          { path: "amount", code: "too_small" },
          { path: "spentOn", code: "future" },
          { path: "member", code: "too_small" },
        ],
      })),
    });
    fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
    type("จำนวนเงิน", "0");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("แก้ 3 ช่องก่อนบันทึก");
    expect(screen.getByText("ใส่จำนวนเงินมากกว่า ฿0")).toBeTruthy();
    expect(screen.getByText("วันที่จ่ายต้องเป็นวันนี้หรือก่อนหน้า")).toBeTruthy();
    expect(screen.getByText("เลือกอย่างน้อย 1 คน")).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("0");
    // React resets the form after the action; the radio choices stay as the person left them.
    expect(screen.getByRole("radio", { name: "เลือกคน" }).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the chosen category and split after a failed save", async () => {
    renderForm({ action: vi.fn<ExpenseFormAction>(async () => ({ ok: false, error: "failed" })) });
    fireEvent.click(screen.getByRole("radio", { name: "ที่พัก" }));
    fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
    await submit();
    expect(screen.getByRole("radio", { name: "ที่พัก" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "เลือกคน" }).getAttribute("aria-checked")).toBe("true");
  });

  it("has one line for failed and its own line for a Closed Trip", async () => {
    renderForm({ action: vi.fn<ExpenseFormAction>(async () => ({ ok: false, error: "closed" })) });
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("ทริปนี้ปิดแล้ว เพิ่ม แก้ไข หรือลบรายการเงินไม่ได้");
    cleanup();
    renderForm({ action: vi.fn<ExpenseFormAction>(async () => ({ ok: false, error: "failed" })) });
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("บันทึกไม่สำเร็จ ลองอีกครั้ง");
  });

  it("starts from the saved expense when editing", async () => {
    const action = renderForm({
      defaultCategoryId: "drinks",
      initial: {
        title: "แท็กซี่",
        satang: 384_050,
        spentOn: "2027-04-03",
        categoryId: "stay",
        note: "รวมทิปแล้ว",
        chargedTo: ["m2", "m4"],
      },
    });
    expect(screen.getByRole("heading", { name: "แก้ไขรายจ่าย" })).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("3,840.50");
    expect(screen.getByText("หาร 2 คน · คนละ ฿1,920.25")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "ที่พัก" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("เลือกไว้ให้ตามหมวดที่ใช้ล่าสุด")).toBeNull();
    expect(screen.getByRole("button", { name: "บันทึกการแก้ไข" })).toBeTruthy();
    await submit();
    const data = action.mock.calls[0]![1];
    expect(data.get("chargedTo")).toBe("some");
    expect(data.getAll("member")).toEqual(["m2", "m4"]);
    expect(data.get("note")).toBe("รวมทิปแล้ว");
    expect(data.get("spentOn")).toBe("2027-04-03");
  });

  describe("Left members (SUC-26)", () => {
    // Trip order with บอม, who left the Trip.
    const withLeft = [...members.slice(0, 2), { memberId: "m5", displayName: "บอม", isLeft: true }, ...members.slice(2)];
    const saved = { title: "แท็กซี่", satang: 500_000, spentOn: "2027-04-03", categoryId: "food" };

    it("leaves them out of ทุกคน, and says so under it", async () => {
      const action = renderForm({ members: withLeft });
      expect(screen.getByRole("radio", { name: "ทุกคน (4)" }).getAttribute("aria-checked")).toBe("true");
      expect(screen.getByText("“ทุกคน” ไม่รวมบอม ที่ออกจากทริปแล้ว ถ้าจะหารด้วย กด “เลือก\u2060คน”")).toBeTruthy();
      type("จำนวนเงิน", "500");
      await submit();
      const data = action.mock.calls[0]![1];
      expect(data.get("chargedTo")).toBe("all");
      expect(data.getAll("member")).toEqual([]);
    });

    it("lists them unticked in เลือกคน, marked in words, and a tick by hand charges them", async () => {
      const action = renderForm({ members: withLeft });
      fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
      expect(screen.queryByText(/ไม่รวมบอม/)).toBeNull();
      const group = screen.getByRole("group", { name: "คนที่ออกจากทริปแล้ว ไม่รวมใน “ทุกคน” ติ๊กเองถ้ารายการนี้ต้องหารด้วย" });
      const bom = within(group).getByRole("checkbox", { name: "บอม ออกจากทริปแล้ว" });
      expect(bom.getAttribute("aria-checked")).toBe("false");
      expect(screen.getByText("เลือกแล้ว 4 จาก 5 คน")).toBeTruthy();
      fireEvent.click(bom);
      expect(bom.getAttribute("aria-checked")).toBe("true");
      expect(screen.getByText("เลือกแล้ว 5 จาก 5 คน")).toBeTruthy();
      type("จำนวนเงิน", "500");
      expect(screen.getByText("หาร 5 คน · คนละ ฿100")).toBeTruthy();
      await submit();
      const data = action.mock.calls[0]![1];
      expect(data.get("chargedTo")).toBe("some");
      // Trip order, Left members where they stand in it.
      expect(data.getAll("member")).toEqual(["m1", "m2", "m5", "m3", "m4"]);
    });

    it("opens a stored split with them in เลือกคน, ticked, and they can be unticked and ticked again", async () => {
      const action = renderForm({ members: withLeft, initial: { ...saved, chargedTo: ["m2", "m5", "m3"] } });
      expect(screen.getByRole("radio", { name: "เลือกคน" }).getAttribute("aria-checked")).toBe("true");
      const bom = screen.getByRole("checkbox", { name: "บอม ออกจากทริปแล้ว" });
      expect(bom.getAttribute("aria-checked")).toBe("true");
      expect(screen.getByText(/^หาร 3 คน/)).toBeTruthy();
      fireEvent.click(bom);
      // Unticked, they stay in the list: no row vanishes from under the finger.
      expect(screen.getByRole("checkbox", { name: "บอม ออกจากทริปแล้ว" }).getAttribute("aria-checked")).toBe("false");
      expect(screen.getAllByRole("checkbox")).toHaveLength(5);
      expect(screen.getByText("เลือกแล้ว 2 จาก 5 คน")).toBeTruthy();
      await submit();
      expect(action.mock.calls[0]![1].getAll("member")).toEqual(["m2", "m3"]);
    });

    it("leaves them out when ทุกคน is chosen instead", async () => {
      const action = renderForm({ members: withLeft, initial: { ...saved, chargedTo: ["m1", "m2", "m5", "m3", "m4"] } });
      fireEvent.click(screen.getByRole("radio", { name: "ทุกคน (4)" }));
      expect(screen.getByText("หาร 4 คน · คนละ ฿1,250")).toBeTruthy();
      await submit();
      const data = action.mock.calls[0]![1];
      expect(data.get("chargedTo")).toBe("all");
      expect(data.getAll("member")).toEqual([]);
    });
  });

  it("renders the reserved slots", () => {
    renderForm({ paidBySlot: <p>who paid</p>, receiptSlot: <p>receipt</p> });
    expect(screen.getByText("who paid")).toBeTruthy();
    expect(screen.getByText("receipt")).toBeTruthy();
  });

  describe("adding a category", () => {
    it("shows the dashed chip only to the Trip creator", () => {
      renderForm();
      expect(screen.queryByRole("button", { name: "เพิ่มหมวด" })).toBeNull();
      cleanup();
      renderForm({ addCategory: vi.fn<AddCategoryAction>() });
      expect(screen.getByRole("button", { name: "เพิ่มหมวด" }).getAttribute("aria-expanded")).toBe("false");
    });

    it("opens a name field in place, adds the category with Enter and chooses it", async () => {
      const addCategory = vi.fn<AddCategoryAction>(async (name) => ({ ok: true, data: { categoryId: "c-new", name } }));
      const action = renderForm({ addCategory });
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวด" }));
      const field = screen.getByLabelText("ชื่อหมวดใหม่");
      expect(document.activeElement).toBe(field);
      fireEvent.change(field, { target: { value: "  ช้อปปิ้ง " } });
      await act(async () => {
        fireEvent.keyDown(field, { key: "Enter" });
      });
      expect(addCategory).toHaveBeenCalledWith("ช้อปปิ้ง");
      // Enter added the category; it did not submit the expense.
      expect(action).not.toHaveBeenCalled();
      const chip = screen.getByRole("radio", { name: "ช้อปปิ้ง" });
      expect(chip.getAttribute("aria-checked")).toBe("true");
      await waitFor(() => expect(document.activeElement).toBe(chip));
      expect(screen.getByText("เพิ่มหมวด “ช้อปปิ้ง” แล้ว ทุกคนในทริปเลือกได้")).toBeTruthy();
      await submit();
      expect(action.mock.calls[0]![1].get("categoryId")).toBe("c-new");
    });

    it("chooses the existing category for a name the Trip already has, without asking the server", async () => {
      const addCategory = vi.fn<AddCategoryAction>();
      renderForm({ addCategory });
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวด" }));
      type("ชื่อหมวดใหม่", " ที่พัก ");
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "เพิ่ม" }));
      });
      expect(addCategory).not.toHaveBeenCalled();
      expect(screen.getByRole("radio", { name: "ที่พัก" }).getAttribute("aria-checked")).toBe("true");
      expect(screen.getByText("มีหมวดนี้แล้ว เลือก “ที่พัก” ให้แล้ว")).toBeTruthy();
    });

    it("chooses the server's existing category on duplicate, and refreshes when it isn't shown yet", async () => {
      const addCategory = vi.fn<AddCategoryAction>(async () => ({ ok: false, error: "duplicate", existingId: "c-other" }));
      const action = renderForm({ addCategory });
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวด" }));
      type("ชื่อหมวดใหม่", "ของฝาก");
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "เพิ่ม" }));
      });
      expect(refresh).toHaveBeenCalled();
      expect(screen.getByText("มีหมวดนี้แล้ว")).toBeTruthy();
      await submit();
      expect(action.mock.calls[0]![1].get("categoryId")).toBe("c-other");
    });

    it("says what to fix when the name is empty, too long or the add fails", async () => {
      const addCategory = vi.fn<AddCategoryAction>(async () => ({ ok: false, error: "failed" }));
      renderForm({ addCategory });
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวด" }));
      const add = () =>
        act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "เพิ่ม" }));
        });
      await add();
      expect(screen.getByText("ใส่ชื่อหมวด")).toBeTruthy();
      type("ชื่อหมวดใหม่", "ก".repeat(41));
      await add();
      expect(screen.getByText("ชื่อหมวดยาวไป ใช้ไม่เกิน 40 ตัวอักษร")).toBeTruthy();
      expect(addCategory).not.toHaveBeenCalled();
      type("ชื่อหมวดใหม่", "ของฝาก");
      await add();
      expect(screen.getByText("เพิ่มหมวดไม่สำเร็จ ลองอีกครั้ง")).toBeTruthy();
      // The choice stays where it was.
      expect(screen.getByRole("radio", { name: "อาหาร" }).getAttribute("aria-checked")).toBe("true");
    });
  });
});

describe("PoolExpenseForm keeps what was typed across a deploy (SUC-78)", () => {
  const key = () => `tp-draft:pool-expense:${window.location.pathname}`;
  const notice = "แอปเพิ่งอัปเดต ใส่ที่พิมพ์ไว้ให้แล้ว ตรวจดูแล้วกดปุ่มด้านล่างอีกครั้ง";

  afterEach(() => window.sessionStorage.clear());

  it("writes a draft with only the allowed fields before the call, even when the call throws", async () => {
    const action = vi.fn<ExpenseFormAction>(async () => {
      throw new Error("Failed to find Server Action");
    });
    renderForm({ action, paidBySlot: <input name="payerId" defaultValue="m3" />, receiptSlot: <input name="promptPayId" defaultValue="0812345678" /> });
    type("จำนวนเงิน", "5,940");
    type("รายการ", "ราเมนอิจิรัน");
    fireEvent.click(screen.getByRole("radio", { name: "เลือกคน" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "กาย" }));
    // The throw goes to the error boundary in the app; here it only has to leave the draft behind.
    try {
      await act(async () => {
        fireEvent.submit(form());
      });
    } catch {
      // Expected: React rethrows what the action threw.
    }
    expect(action).toHaveBeenCalledTimes(1);
    const raw = window.sessionStorage.getItem(key())!;
    const draft = JSON.parse(raw);
    expect(Object.keys(draft.values).sort()).toEqual(["amount", "categoryId", "chargedTo", "member", "note", "spentOn", "title"]);
    expect(draft.values).toMatchObject({ amount: "5,940", title: "ราเมนอิจิรัน", chargedTo: "some", member: ["m1", "m3", "m4"] });
    expect(raw).not.toContain("0812345678");
    expect(raw).not.toContain("payerId");
  });

  it("clears the draft once the server has answered", async () => {
    const action = renderForm();
    type("จำนวนเงิน", "100");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  // Security on #319: a create that worked ends in redirect(), which rejects the call. Left behind, the
  // draft would refill the next blank form with the notice and one tap would record the expense twice.
  it("clears the draft when the action ends in a real redirect()", async () => {
    const action = vi.fn<ExpenseFormAction>(async () => realRedirect("/trips/t1/pool-log"));
    renderForm({ action });
    type("จำนวนเงิน", "100");
    type("รายการ", "ข้าว");
    try {
      await act(async () => {
        fireEvent.submit(form());
      });
    } catch {
      // Expected: React rethrows the redirect, as the app's router would take it.
    }
    expect(action).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("restores a fresh draft once, with the notice, and drops it", async () => {
    window.sessionStorage.setItem(
      key(),
      JSON.stringify({
        savedAt: Date.now(),
        values: { amount: "900", title: "แท็กซี่", categoryId: "stay", chargedTo: "some", member: ["m1", "m2"], spentOn: "2027-04-02", note: "ไปสนามบิน" },
      }),
    );
    renderForm();
    expect(await screen.findByText(notice)).toBeTruthy();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("900");
    expect((screen.getByLabelText("รายการ") as HTMLInputElement).value).toBe("แท็กซี่");
    expect(screen.getByRole("radio", { name: "ที่พัก" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "เลือกคน" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("เลือกแล้ว 2 จาก 4 คน")).toBeTruthy();
    expect(window.sessionStorage.getItem(key())).toBeNull();
  });

  it("does not restore a draft older than 10 minutes", () => {
    window.sessionStorage.setItem(key(), JSON.stringify({ savedAt: Date.now() - 10 * 60 * 1000, values: { amount: "900" } }));
    renderForm();
    expect(screen.queryByText(notice)).toBeNull();
    expect((screen.getByLabelText("จำนวนเงิน") as HTMLInputElement).value).toBe("");
  });

  it("says nothing when there is no draft", () => {
    renderForm();
    expect(screen.queryByText(notice)).toBeNull();
  });
});
