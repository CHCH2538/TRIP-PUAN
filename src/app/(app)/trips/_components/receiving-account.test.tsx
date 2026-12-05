// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { getStrings } from "@/strings";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { ChangePromptPayForm } from "./change-promptpay-form";
import { emptyPromptPayEntry, type PromptPayEntry, type QrReadResult, type ReadQr } from "./promptpay-entry";
import { PromptPayField } from "./promptpay-field";
import { AccountChangedNotice, ReceivingAccountRow } from "./receiving-account";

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

// A generated example payload, not anyone's real QR.
const OK: QrReadResult = { ok: true, payload: "00020101021129370016A000000677010111011300668123456785802TH5303764630400AB", id: { kind: "phone", value: "0812345678" }, hadAmount: false };

function Harness({ readQr, initial = emptyPromptPayEntry }: { readQr: ReadQr; initial?: PromptPayEntry }) {
  const [value, setValue] = useState(initial);
  return (
    <form>
      <PromptPayField value={value} onChange={setValue} readQr={readQr} label="พร้อมเพย์ของคนถือเงิน" names={{ typed: "promptPayId", qr: "promptPayQr" }} />
    </form>
  );
}

const upload = async () => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(["x"], "qr.png", { type: "image/png" })] } });
  });
};

describe("PromptPayField", () => {
  it("keeps typing, and offers อัปโหลด QR ของฉัน as the second way", () => {
    render(<Harness readQr={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "พร้อมเพย์ของคนถือเงิน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "อัปโหลด QR ของฉัน" })).toBeTruthy();
  });

  it("confirms the read account, masked, before it counts", async () => {
    render(<Harness readQr={async () => OK} />);
    await upload();
    expect(screen.getByRole("heading", { name: "ใช้บัญชีนี้รับเงิน?" })).toBeTruthy();
    expect(document.body.textContent).toContain("โอนเข้า พร้อมเพย์ xxx-xxx-5678");
    expect(screen.getByText("โอนเข้า พร้อมเพย์ เบอร์มือถือ ลงท้าย 5678")).toBeTruthy();
    expect(document.body.textContent).not.toContain("0812345678");
    expect(document.querySelector('input[name="promptPayQr"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ใช้บัญชีนี้" }));
    expect((document.querySelector('input[name="promptPayQr"]') as HTMLInputElement).value).toBe(OK.ok && OK.payload);
    expect(document.querySelector('input[name="promptPayId"]')).toBeNull();
    expect(screen.getByText(/จาก QR ของคุณ/)).toBeTruthy();
    // The confirm box is gone: focus lands on the set account's เปลี่ยน, not the page.
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "เปลี่ยน" }));
  });

  it("says the amount in the QR is not used", async () => {
    render(<Harness readQr={async () => ({ ...(OK as Extract<QrReadResult, { ok: true }>), hadAmount: true })} />);
    await upload();
    expect(screen.getByText(/ใช้แค่เลขบัญชี/)).toBeTruthy();
  });

  it.each([
    ["no-qr", "ไม่เจอ QR ในรูปนี้"],
    ["not-payment", "QR นี้ไม่ใช่ QR รับเงิน"],
    ["not-promptpay", "QR นี้ไม่ใช่พร้อมเพย์ของคุณ"],
    ["damaged", "อ่าน QR นี้ไม่ได้"],
  ] as const)("refuses %s with its own message, and points to typing", async (reason, title) => {
    render(<Harness readQr={async () => ({ ok: false, reason })} />);
    await upload();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(title);
    expect(alert.textContent).toContain("หรือพิมพ์เบอร์มือถือแทน");
  });

  it("goes back to typing with เปลี่ยน", async () => {
    render(<Harness readQr={async () => OK} initial={{ kind: "qr", payload: "p", id: { kind: "phone", value: "0812345678" }, hadAmount: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    expect(screen.getByRole("textbox")).toBeTruthy();
  });
});

describe("ChangePromptPayForm", () => {
  const props = {
    tripId: "t1",
    current: "xxx-xxx-1111" as MaskedPromptPayId,
    currentLast4: "1111",
    readQr: async () => OK,
    cancelHref: "/trips/t1",
  };

  it("checks the new number, then confirms in a sheet that Members will be told", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ChangePromptPayForm {...props} action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText("ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์")).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByRole("heading", { name: "เปลี่ยนเป็นบัญชีนี้?" })).toBeTruthy();
    expect(screen.getByText("สมาชิกจะเห็นแจ้งในหน้าจ่ายเงิน 7 วันว่าคุณเปลี่ยนบัญชี")).toBeTruthy();
    expect(screen.getByText("เป็น xxx-xxx-5432")).toBeTruthy();

    const confirm = screen.getAllByRole("button", { name: "เปลี่ยนบัญชี" }).at(-1)!;
    await act(async () => {
      fireEvent.click(confirm);
    });
    const sent = action.mock.calls[0]?.[1] as FormData;
    expect(sent.get("tripId")).toBe("t1");
    expect(sent.get("promptPayId")).toBe("0898765432");
    expect(sent.get("promptPayQr")).toBeNull();
  });

  it("says the new account waits 12 hours when it will, never that it changes at once (SUC-62)", () => {
    const t = getStrings().receivingAccount.change;
    render(<ChangePromptPayForm {...props} action={vi.fn<FormAction>()} waits pendingNote={t.pendingLine} />);
    expect(screen.getByText(t.pendingLine)).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText(t.waitPoints[0]!)).toBeTruthy();
    expect(screen.queryByText(t.points[0]!)).toBeNull();
  });

  it("catches the same account before the server does", () => {
    render(<ChangePromptPayForm {...props} action={vi.fn<FormAction>()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0811111111" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText("เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "เปลี่ยนเป็นบัญชีนี้?" })).toBeNull();
  });

  it("says to try again later when the server can't save PromptPay right now (SUC-53)", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "unavailable" }] }));
    render(<ChangePromptPayForm {...props} action={action} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "เปลี่ยนบัญชี" }).at(-1)!);
    });
    expect(screen.getByText("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง")).toBeTruthy();
    expect(screen.queryByText("ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์")).toBeNull();
  });
});

describe("ReceivingAccountRow and AccountChangedNotice", () => {
  it("shows the kind and the masked account, linking to the change screen", () => {
    render(<ReceivingAccountRow kind="phone" masked={"xxx-xxx-5678" as MaskedPromptPayId} href="/trips/t1/promptpay" />);
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/trips/t1/promptpay");
    expect(row.textContent).toContain("พร้อมเพย์รับเงิน");
    expect(row.textContent).toContain("เบอร์มือถือ xxx-xxx-5678");
  });

  it("says who changed the account and when, calmly", () => {
    render(<AccountChangedNotice holderName="ต้น" changedOn="2026-12-05" />);
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("ต้นเปลี่ยนบัญชีรับเงินเมื่อ");
    expect(notice.className).toContain("bg-sun");
  });
});
