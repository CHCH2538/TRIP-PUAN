// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { SettlementList } from "./settlement-list";
import { SettlementSection } from "./settlement-section";
import { TransferSheet } from "./transfer-sheet";
import type { SettlementAction, SettlementParty, SettlementTransfer } from "./types";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));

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

// Example people only.
const m = (name: string, me: string): SettlementParty => ({ kind: "member", memberId: name, displayName: name, isMe: name === me });
const pool = (holderIsMe: boolean): SettlementParty => ({ kind: "pool", holderName: "แพร", holderIsMe });

function transfersAs(me: string): SettlementTransfer[] {
  return [
    { transferId: "x1", from: m("นุ่น", me), to: m("ต้น", me), satang: 77_000 as Satang, status: "todo", receiverHasPromptPay: true, href: "#x1" },
    { transferId: "x2", from: m("กาย", me), to: m("ต้น", me), satang: 31_000 as Satang, status: "sent", sentAt: "2027-04-10T06:12:00Z", receiverHasPromptPay: true, href: "#x2" },
    { transferId: "x3", from: pool(me === "แพร"), to: m("ฟ้า", me), satang: 42_050 as Satang, status: "received", sentAt: "2027-04-10T02:00:00Z", receivedAt: "2027-04-10T02:30:00Z", receiverHasPromptPay: true, href: "#x3" },
    { transferId: "x4", from: m("บอม", me), to: m("มิ้นท์", me), satang: 12_500 as Satang, status: "todo", receiverHasPromptPay: false, href: "#x4" },
  ];
}

const QR = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>', masked: "xxx-xxx-5512" as MaskedPromptPayId };
const TODAY = "2027-04-10";

describe("SettlementSection", () => {
  it("before it starts: the Trip creator or Money holder gets one button", () => {
    render(<SettlementSection started={false} canStart startAction={vi.fn()} starterNames={["ต้น", "แพร"]} />);
    expect(screen.getByRole("button", { name: "เริ่มเคลียร์เงิน" })).toBeTruthy();
  });

  it("before it starts: everyone else is told whom it waits for, with no button", () => {
    render(<SettlementSection started={false} canStart={false} starterNames={["ต้น", "แพร"]} />);
    expect(screen.getByText("รอต้นหรือแพร กดเริ่มเคลียร์เงิน")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("the payer sees what to pay and one primary for the next transfer", () => {
    render(<SettlementSection started transfers={transfersAs("นุ่น")} listHref="#all" />);
    expect(screen.getByRole("heading", { name: "ที่ฉันต้องโอน" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "ที่ฉันจะได้รับ" })).toBeNull();
    const primary = screen.getByRole("link", { name: "โอน ฿770 ให้ ต้น" });
    expect(primary.getAttribute("href")).toBe("#x1");
    expect(screen.getByText("ต้นเป็นคนกดยืนยัน")).toBeTruthy();
    expect(screen.getAllByText("เคลียร์แล้ว 1 จาก 4 รายการ").length).toBeGreaterThan(0);
  });

  it("the receiver confirms, and gets the way in to add a PromptPay when given", () => {
    render(<SettlementSection started transfers={transfersAs("ต้น")} listHref="#all" myPromptPaySlot={<a href="#pp">พร้อมเพย์รับเงินของฉัน</a>} />);
    expect(screen.getByText("รับจาก นุ่น")).toBeTruthy();
    expect(screen.getByText("รับจาก กาย")).toBeTruthy();
    expect(screen.getAllByText("คุณกดยืนยันเมื่อเงินเข้า")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "พร้อมเพย์รับเงินของฉัน" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^โอน ฿/ })).toBeNull();
  });

  it("a receiver with no PromptPay shows the payer how to pay instead", () => {
    render(<SettlementSection started transfers={transfersAs("บอม")} listHref="#all" />);
    expect(screen.getByText("ยังไม่มีพร้อมเพย์ · โอนตามที่ตกลงกัน")).toBeTruthy();
  });

  it("the Money holder pays out of the Pool wallet, and the recalculated notice shows", () => {
    render(<SettlementSection started transfers={transfersAs("แพร")} listHref="#all" recalculatedOn="2027-04-10" />);
    expect(screen.getByText("โอนจากกองกลางให้ ฟ้า")).toBeTruthy();
    expect(screen.getByText(/^รายการโอนเปลี่ยนเมื่อ/)).toBeTruthy();
    expect(screen.getByText("รายการของคุณเคลียร์ครบแล้ว")).toBeTruthy();
  });

  it("nothing to pay or receive", () => {
    render(<SettlementSection started transfers={transfersAs("วรรณ")} listHref="#all" />);
    expect(screen.getByText("คุณไม่ต้องโอนหรือรับเงิน ยอดของคุณลงตัวแล้ว")).toBeTruthy();
  });
});

describe("SettlementList", () => {
  it("lists every transfer, names the Money holder for the Pool wallet, and says what happens at the end", () => {
    render(<SettlementList transfers={transfersAs("นุ่น")} />);
    expect(screen.getByText("นุ่น (ฉัน) → ต้น")).toBeTruthy();
    expect(screen.getByText("กองกลาง (แพรโอน) → ฟ้า")).toBeTruthy();
    expect(screen.getByText("4 รายการ")).toBeTruthy();
    expect(screen.getByText("เมื่อได้รับครบทุกรายการ คนสร้างทริปปิดทริปได้")).toBeTruthy();
  });

  it("all received", () => {
    render(<SettlementList transfers={transfersAs("นุ่น").map((x) => ({ ...x, status: "received" as const }))} />);
    expect(screen.getByText("ได้รับครบทุกรายการแล้ว ยอดของทุกคนเป็น ฿0")).toBeTruthy();
  });

  it("empty", () => {
    render(<SettlementList transfers={[]} />);
    expect(screen.getByText("ไม่มีรายการโอน ยอดของทุกคนลงตัวแล้ว")).toBeTruthy();
  });
});

describe("TransferSheet", () => {
  it("payer with a QR: the masked account only, and โอนแล้ว sends the transfer and version", async () => {
    const action = vi.fn<SettlementAction>(async () => ({ ok: true, data: undefined }));
    render(<TransferSheet transfer={transfersAs("นุ่น")[0]!} today={TODAY} version="v7" qr={QR} markSentAction={action} closeHref="#s" />);
    expect(screen.getByRole("img", { name: "QR พร้อมเพย์ ฿770 ให้ต้น" })).toBeTruthy();
    expect(document.body.textContent).toContain("xxx-xxx-5512");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "โอนแล้ว" }));
    });
    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0]![1];
    expect(data.get("transferId")).toBe("x1");
    expect(data.get("version")).toBe("v7");
  });

  it("payer with no PromptPay on file: no QR, pay them directly", () => {
    render(<TransferSheet transfer={transfersAs("บอม")[3]!} today={TODAY} markSentAction={vi.fn()} closeHref="#s" />);
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "มิ้นท์ยังไม่ได้ใส่พร้อมเพย์" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "โอนแล้ว" })).toBeTruthy();
  });

  it("payer who already told: waiting, and no second โอนแล้ว", () => {
    render(<TransferSheet transfer={transfersAs("กาย")[1]!} today={TODAY} qr={QR} markSentAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByText(/รอต้นยืนยัน/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "โอนแล้ว" })).toBeNull();
  });

  it("receiver can confirm even when the payer has not told (cash)", () => {
    render(<TransferSheet transfer={transfersAs("ต้น")[0]!} today={TODAY} receiveAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByText("นุ่นยังไม่ได้แจ้งว่าโอน กดยืนยันได้เลยถ้าเงินเข้าแล้ว")).toBeTruthy();
    expect(screen.getByText("เช็กยอดในแอปธนาคารก่อนกดยืนยัน")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ได้รับแล้ว" })).toBeTruthy();
  });

  it("changed meanwhile: nothing saved, no retry, the only way on is the latest", async () => {
    const action: SettlementAction = async () => ({ ok: false, error: "changed" });
    render(<TransferSheet transfer={transfersAs("ต้น")[0]!} today={TODAY} receiveAction={action} closeHref="#s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ได้รับแล้ว" }));
    });
    expect(screen.getByText("รายการโอนเปลี่ยนก่อนคุณบันทึก")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ได้รับแล้ว" })).toBeNull();
    const reload = screen.getByRole("button", { name: "โหลดรายการโอนล่าสุด" });
    expect(document.activeElement).toBe(reload);
    fireEvent.click(reload);
    expect(replace).toHaveBeenCalledWith("#s", { scroll: false });
  });

  it("a closed Trip says so", async () => {
    const action: SettlementAction = async () => ({ ok: false, error: "closed" });
    render(<TransferSheet transfer={transfersAs("ต้น")[0]!} today={TODAY} receiveAction={action} closeHref="#s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ได้รับแล้ว" }));
    });
    expect(screen.getByText("ทริปนี้ปิดแล้ว แก้ไขไม่ได้")).toBeTruthy();
  });

  it("done: both sides see the same state, with share and เสร็จ", () => {
    render(<TransferSheet transfer={transfersAs("ฟ้า")[2]!} today={TODAY} shareSlot={<button type="button">แชร์ในกลุ่ม</button>} closeHref="#s" />);
    expect(screen.getByRole("heading", { name: "เคลียร์รายการนี้แล้ว" })).toBeTruthy();
    expect(screen.getByText("กองกลาง → ฟ้า ฿420.50")).toBeTruthy();
    expect(screen.getByRole("button", { name: "แชร์ในกลุ่ม" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "เสร็จ" })).toBeTruthy();
  });

  it("someone else's transfer: where it stands, nothing to press but close", () => {
    render(<TransferSheet transfer={transfersAs("มิ้นท์")[1]!} today={TODAY} closeHref="#s" />);
    expect(screen.getByText("รอต้นกดยืนยันว่าได้รับ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ได้รับแล้ว" })).toBeNull();
    expect(screen.queryByRole("button", { name: "โอนแล้ว" })).toBeNull();
  });
});
