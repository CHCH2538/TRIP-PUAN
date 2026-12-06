// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../_components/types";
import { EditCollectionSheet, type EditCollectionSheetProps } from "./edit-collection-sheet";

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

const ok: FormAction = async () => ({ ok: true, data: undefined });

function renderSheet<A extends FormAction>(
  action: A = vi.fn(ok) as unknown as A,
  name: string | null = null,
  amountsLock: EditCollectionSheetProps["amountsLock"] = "holder",
): A {
  render(
    <EditCollectionSheet
      collection={{ collectionId: "c2", collectionNumber: 2, name, dueDate: "2027-03-01" }}
      today="2027-01-16"
      action={action}
      closeHref="/trips/t1/collections/c2"
      amountsLock={amountsLock}
    />,
  );
  return action;
}

const nameInput = () => screen.getByLabelText("ชื่อรอบ (ไม่ใส่ก็ได้)") as HTMLInputElement;
const dueInput = () => screen.getByLabelText("ครบกำหนด") as HTMLInputElement;
const submit = () =>
  act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });

describe("EditCollectionSheet", () => {
  it("names the Collection and starts from its name and due date", () => {
    renderSheet(vi.fn(ok), "ค่าที่พัก");
    expect(screen.getByRole("heading", { name: "แก้ไขเก็บเงินรอบที่\u00a02" })).toBeTruthy();
    expect(nameInput().value).toBe("ค่าที่พัก");
    expect(dueInput().value).toBe("2027-03-01");
    expect(dueInput().min).toBe("2027-01-16");
  });

  it("leaves the name empty for the default name, and says which it will be", () => {
    renderSheet();
    expect(nameInput().value).toBe("");
    expect(nameInput().placeholder).toBe("เก็บเงินรอบที่ 2");
    // SUC-64: and warns that the name shows in the LINE group.
    expect(screen.getByText("ไม่ใส่ จะใช้ชื่อ เก็บเงินรอบที่ 2 · ชื่อนี้ขึ้นในกลุ่ม LINE ด้วย อย่าใส่ชื่อคน")).toBeTruthy();
  });

  it("says amounts are not edited here and that the edit goes into Change history", () => {
    renderSheet();
    expect(screen.getByText("การแก้ไขจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น")).toBeTruthy();
    expect(screen.queryByLabelText(/ต่อคน|จำนวน/)).toBeNull();
  });

  it.each([
    ["creator", "ลดจำนวนเงินได้ที่ “ลดจำนวนเงิน” ในหน้ารอบนี้"],
    ["holder", "จำนวนเงินลดได้เฉพาะคนสร้างทริป"],
    ["settling", "จำนวนเงินแก้ไม่ได้ เพราะเริ่มเคลียร์เงินแล้ว"],
  ] as const)("tells the %s why amounts are not here (SUC-106)", (amountsLock, line) => {
    renderSheet(undefined, null, amountsLock);
    expect(screen.getByText(line)).toBeTruthy();
    // One line, not the other two.
    expect(document.body.textContent?.match(/จำนวนเงินลดได้เฉพาะ|จำนวนเงินแก้ไม่ได้|ลดจำนวนเงินได้ที่/g)).toHaveLength(1);
  });

  it("sends name and dueDate only", async () => {
    const action = renderSheet(vi.fn<FormAction>(ok));
    fireEvent.change(nameInput(), { target: { value: "ค่าเรือ" } });
    fireEvent.change(dueInput(), { target: { value: "2027-02-20" } });
    await submit();
    const data = action.mock.calls[0]![1] as FormData;
    expect([...data.keys()].sort()).toEqual(["dueDate", "name"]);
    expect(data.get("name")).toBe("ค่าเรือ");
    expect(data.get("dueDate")).toBe("2027-02-20");
  });

  it.each([
    ["dueDate", "required", "เลือกวันครบกำหนด"],
    ["dueDate", "invalid", "เลือกวันจากปฏิทิน"],
    ["dueDate", "past", "วันครบกำหนดต้องเป็นวันนี้หรือหลังจากนี้"],
    ["name", "too_long", "ชื่อยาวไป ตัดให้สั้นลง"],
  ])("shows %s %s under its field, with a summary", async (path, code, message) => {
    renderSheet(vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path, code }] })));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("แก้ 1 ช่องก่อนบันทึก");
    const input = path === "name" ? nameInput() : dueInput();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)!.textContent).toBe(message);
  });

  it.each(["failed", "forbidden"] as const)("shows one generic line for %s, keeping what was typed", async (error) => {
    renderSheet(vi.fn<FormAction>(async () => ({ ok: false, error })));
    fireEvent.change(nameInput(), { target: { value: "ค่าเรือ" } });
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("บันทึกไม่สำเร็จ ลองอีกครั้ง");
    expect(nameInput().value).toBe("ค่าเรือ");
  });
});
