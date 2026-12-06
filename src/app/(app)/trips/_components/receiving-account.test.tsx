// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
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

const promptPay = (digits: string): MaskedReceivingMethod => ({ kind: "promptpay", idKind: "phone", masked: `xxx-xxx-${digits}` as MaskedPromptPayId, last4: digits });

describe("ChangePromptPayForm", () => {
  const props = {
    tripId: "t1",
    current: promptPay("1111"),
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
    expect(screen.getByRole("heading", { name: "เปลี่ยนบัญชีทริปเป็นบัญชีนี้?" })).toBeTruthy();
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
    expect(screen.queryByRole("heading", { name: "เปลี่ยนบัญชีทริปเป็นบัญชีนี้?" })).toBeNull();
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

describe("ChangePromptPayForm: the Trip account is chosen, set the first time, and never removed (SUC-86)", () => {
  const base = { tripId: "t1", readQr: async () => OK, cancelHref: "/trips/t1" };
  const c = getStrings().receivingAccount.change;
  const money = getStrings().createTrip.money;
  const confirmOk = getStrings().myPromptPay.confirm;
  const sentOf = (action: ReturnType<typeof vi.fn<FormAction>>) => action.mock.calls[0]?.[1] as FormData;

  it("a first set says 'บันทึกบัญชีทริป', never waits, and reads a typed number back in full before it is saved", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ChangePromptPayForm {...base} current={null} action={action} />);
    // Nothing to replace: no "now receiving into", no change sheet, no 12-hour words.
    expect(screen.queryByText(c.current)).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: c.save }));
    const sheet = screen.getByRole("dialog", { name: confirmOk.title });
    expect(within(sheet).getByText("0898765432")).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: confirmOk.ok })));
    const sent = sentOf(action);
    expect(sent.get("tripAccount")).toBe("separate");
    expect(sent.get("promptPayId")).toBe("0898765432");
    expect(screen.queryByText(c.waitPoints[0]!)).toBeNull();
  });

  it("a first set with a Personal account on file offers it first, and sends the choice alone, never a number", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ChangePromptPayForm {...base} current={null} personalAccount="พร้อมเพย์ ···· 5678" action={action} />);
    const choice = screen.getByRole("radiogroup", { name: money.account.label });
    expect(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.personal}`) }).getAttribute("aria-checked")).toBe("true");
    // A number typed first, then the Personal account chosen: only the choice goes.
    fireEvent.click(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.separate}`) }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    fireEvent.click(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.personal}`) }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: c.save })));
    const sent = sentOf(action);
    expect(sent.get("tripAccount")).toBe("personal");
    expect(sent.get("promptPayId")).toBeNull();
    expect(sent.get("promptPayQr")).toBeNull();
  });

  it("a replace can switch to the Personal account: the sheet names the Trip account, and the request carries no number", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ChangePromptPayForm {...base} current={promptPay("1111")} personalAccount="พร้อมเพย์ ···· 5678" action={action} />);
    const choice = screen.getByRole("radiogroup", { name: money.account.label });
    fireEvent.click(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.personal}`) }));
    fireEvent.click(screen.getByRole("button", { name: c.submit }));
    const sheet = screen.getByRole("dialog", { name: c.sheetTitle });
    expect(within(sheet).getByText("เป็น พร้อมเพย์ ···· 5678")).toBeTruthy();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: c.confirm })));
    const sent = sentOf(action);
    expect(sent.get("tripAccount")).toBe("personal");
    expect(sent.get("promptPayId")).toBeNull();
  });

  it("says the Personal account is gone when the server says there is none to copy any more", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "tripAccount", code: "no_personal" }] }));
    render(<ChangePromptPayForm {...base} current={null} personalAccount="พร้อมเพย์ ···· 5678" action={action} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: c.save })));
    expect(screen.queryByText(money.account.personal)).toBeNull();
    expect(screen.getByRole("textbox")).toBeTruthy();
  });

  it("has no remove action anywhere on the screen (ADR 0008 section 5, designer 12322 point 2)", () => {
    for (const current of [null, promptPay("1111")]) {
      render(<ChangePromptPayForm {...base} current={current} personalAccount="พร้อมเพย์ ···· 5678" action={vi.fn<FormAction>()} />);
      expect(screen.queryByText(/ลบ|remove|delete/i)).toBeNull();
      cleanup();
    }
  });
});

describe("ReceivingAccountRow and AccountChangedNotice", () => {
  it("is the Trip account's row: the Landmark mark, the method and masked account, and who pays into it, linking to the Trip account screen", () => {
    render(<ReceivingAccountRow method={promptPay("5678")} href="/trips/t1/promptpay" />);
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/trips/t1/promptpay");
    expect(row.textContent).toContain("บัญชีทริป");
    expect(row.textContent).toContain("พร้อมเพย์ ···· 5678 · สมาชิกโอนเงินกองกลางเข้าบัญชีนี้");
    expect(row.querySelector("svg.lucide-landmark")).not.toBeNull();
    expect(row.querySelector(".rounded-full")).toBeNull();
  });

  it("says 'ยังไม่ได้ใส่' while the Trip has no Trip account yet", () => {
    render(<ReceivingAccountRow method={null} href="/trips/t1/promptpay" />);
    expect(screen.getByRole("link").textContent).toContain(getStrings().moneyHolder.notSet);
  });

  it("says who changed the account and when, calmly", () => {
    render(<AccountChangedNotice holderName="ต้น" changedOn="2026-12-05" />);
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("ต้นเปลี่ยนบัญชีรับเงินเมื่อ");
    expect(notice.className).toContain("bg-sun");
    expect(notice.textContent).toContain(getStrings().receivingAccount.notice.body);
  });

  it("the bank variant does not talk about a QR", () => {
    render(<AccountChangedNotice holderName="ต้น" changedOn="2026-12-05" bank />);
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain(getStrings().receivingAccount.notice.bodyBank);
    expect(notice.textContent).not.toContain("QR");
  });
});
