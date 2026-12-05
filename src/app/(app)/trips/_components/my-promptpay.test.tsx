// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { MyPromptPayForm, MyPromptPayRow, type MyPromptPayCurrent } from "./my-promptpay";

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
afterEach(cleanup);

// Example value only.
const MINE: MyPromptPayCurrent = { kind: "phone", masked: "xxx-xxx-1111" as MaskedPromptPayId, last4: "1111" };
const ok = () => vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
const base = { readQr: vi.fn(), cancelHref: "/trips/t1/members" };

describe("MyPromptPayRow", () => {
  it("shows the masked account on file, linking to the screen", () => {
    render(<MyPromptPayRow current={MINE} href="/promptpay?from=t1" />);
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/promptpay?from=t1");
    expect(row.textContent).toContain("พร้อมเพย์รับเงินของฉัน");
    expect(row.textContent).toContain("เบอร์มือถือ xxx-xxx-1111");
  });

  it("says why to add one when nothing is on file", () => {
    render(<MyPromptPayRow current={null} href="/promptpay" />);
    expect(screen.getByRole("link").textContent).toContain("ยังไม่ได้ใส่");
  });
});

describe("MyPromptPayForm", () => {
  it("shows the account on file as a ruled note, not a boxed field (SUC-74)", () => {
    render(<MyPromptPayForm {...base} current={MINE} saveAction={ok()} />);
    const box = screen.getByText("xxx-xxx-1111").parentElement!.parentElement!;
    expect(box.className).toContain("border-l-4");
    expect(box.className).not.toMatch(/border-2|border-dashed/);
  });

  it("says who sees it before anything is typed", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} />);
    expect(screen.getByRole("heading", { name: "ใครเห็นบ้าง" })).toBeTruthy();
    expect(screen.getByText("เฉพาะคนที่ต้องโอนให้คุณ และเฉพาะตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByText("ในแอปเห็นแค่ 4 ตัวท้าย คนอื่นในทริปไม่เห็น")).toBeTruthy();
  });

  it("saves a first account straight away, with no sheet", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={null} saveAction={save} />);
    fireEvent.click(screen.getByRole("button", { name: "บันทึกพร้อมเพย์" }));
    expect(screen.getByText("ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกพร้อมเพย์" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    const sent = save.mock.calls[0]?.[1] as FormData;
    expect(sent.get("promptPayId")).toBe("0898765432");
    expect(sent.get("promptPayQr")).toBeNull();
  });

  it("says to try again later when the server can't save PromptPay right now (SUC-53)", async () => {
    const unavailable = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "unavailable" }] }));
    render(<MyPromptPayForm {...base} current={null} saveAction={unavailable} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกพร้อมเพย์" }));
    });
    expect(screen.getByText("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง")).toBeTruthy();
  });

  it("changes through เปลี่ยน, then a sheet that says payers see the new QR", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={MINE} saveAction={save} removeAction={ok()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    fireEvent.change(screen.getByRole("textbox", { name: "บัญชีใหม่" }), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByRole("heading", { name: "เปลี่ยนเป็นบัญชีนี้?" })).toBeTruthy();
    expect(screen.getByText("เป็น xxx-xxx-5432")).toBeTruthy();
    expect(screen.getByText("คนที่ยังไม่ได้โอนให้คุณจะเห็น QR ของบัญชีใหม่ทันที")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "เปลี่ยนบัญชี" }).at(-1)!);
    });
    expect((save.mock.calls[0]?.[1] as FormData).get("promptPayId")).toBe("0898765432");
  });

  it("catches the same account before the server does, and shows the server's", async () => {
    const same = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "same" }] }));
    render(<MyPromptPayForm {...base} current={MINE} saveAction={same} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0811111111" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText("เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "เปลี่ยนเป็นบัญชีนี้?" })).toBeNull();
    expect(same).not.toHaveBeenCalled();
  });

  it("removes through a sheet that says payers get no QR, in the normal style", async () => {
    const remove = ok();
    render(<MyPromptPayForm {...base} current={MINE} saveAction={ok()} removeAction={remove} />);
    fireEvent.click(screen.getByRole("button", { name: "ลบพร้อมเพย์" }));
    expect(screen.getByRole("heading", { name: "ลบพร้อมเพย์รับเงิน?" })).toBeTruthy();
    expect(screen.getByText("คนที่ต้องโอนให้คุณจะไม่เห็น QR ต้องโอนให้คุณเอง")).toBeTruthy();
    const confirm = screen.getAllByRole("button", { name: "ลบพร้อมเพย์" }).at(-1)!;
    expect(confirm.className).not.toContain("tomato");
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("offers no remove with nothing on file", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} removeAction={ok()} />);
    expect(screen.queryByRole("button", { name: "ลบพร้อมเพย์" })).toBeNull();
  });
});
