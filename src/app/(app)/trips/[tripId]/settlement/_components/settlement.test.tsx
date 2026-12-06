// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { PayDetails } from "./pay-card";
import { SettlementList } from "./settlement-list";
import { SettlementSection } from "./settlement-section";
import { TransferSheet } from "./transfer-sheet";
import type { SettlementAction, SettlementParty, SettlementTransfer } from "./types";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));
const saveQrImage = vi.fn<(svg: string, fileName: string) => Promise<"shared" | "downloaded" | "cancelled">>();
vi.mock("../../collections/[collectionId]/pay/_components/save-qr", () => ({ saveQrImage: (svg: string, fileName: string) => saveQrImage(svg, fileName) }));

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
  saveQrImage.mockReset();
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
// Example values only: obviously fake numbers. What a page may carry: masked, plus the action.
const BANK_DETAILS: PayDetails = {
  account: { kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ท." },
  revealAction: async () => ({ ok: true, data: { kind: "bank", number: "1110000000", name: "ชื่อ ทดสอบเต็ม" } }),
};
const PROMPTPAY_DETAILS: PayDetails = {
  account: { kind: "promptpay", last4: "5512" },
  qrAction: async () => ({ ok: true, data: { svg: QR.svg } }),
  revealAction: async () => ({ ok: true, data: { kind: "promptpay", number: "0800005512" } }),
};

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

  it("the payer sees what to pay: a card for the receiver, the summary, and the whole Trip's count", () => {
    render(<SettlementSection started transfers={transfersAs("นุ่น")} listHref="#all" />);
    expect(screen.getByRole("heading", { name: "ที่ฉันต้องโอน" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "ที่ฉันจะได้รับ" })).toBeNull();
    expect(screen.getByRole("heading", { name: "โอนให้ ต้น" })).toBeTruthy();
    expect(screen.getByText("1 คน · ฿770")).toBeTruthy();
    expect(screen.getByText("กดคัดลอกแล้ววางในแอปธนาคาร ชื่อในแอปธนาคารต้องตรงกับชื่อบัญชีที่นี่")).toBeTruthy();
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

  it("a receiver with nothing on file: the card says so and how to pay instead", () => {
    render(<SettlementSection started transfers={transfersAs("บอม")} listHref="#all" pay={{ details: { x4: { account: null } } }} />);
    expect(screen.getByRole("heading", { name: "มิ้นท์ยังไม่ได้ใส่บัญชีรับเงิน" })).toBeTruthy();
    expect(screen.getByText("ถามเลขบัญชีของมิ้นท์ในแชต หรือจ่ายเป็นเงินสด แล้วกดปุ่มด้านล่าง")).toBeTruthy();
  });

  it("SUC-87: a receiver with an account on file sees what payers see, masked, with the way to change it", () => {
    render(<SettlementSection started transfers={transfersAs("ต้น")} listHref="#all" shownAs={{ method: "กสิกรไทย ···· 7890", changeHref: "#account" }} />);
    expect(screen.getByText("คนที่โอนให้คุณเห็น กสิกรไทย ···· 7890")).toBeTruthy();
    expect(screen.getByRole("link", { name: "เปลี่ยน" }).getAttribute("href")).toBe("#account");
    expect(screen.queryByText(/^ใส่บัญชีรับเงิน/)).toBeNull();
  });

  it("SUC-87: with none, the way in to add one, in the new words", () => {
    render(<SettlementSection started transfers={transfersAs("ต้น")} listHref="#all" myPromptPaySlot={<a href="#pp">พร้อมเพย์รับเงินของฉัน</a>} />);
    expect(screen.getByText("ใส่บัญชีรับเงิน พร้อมเพย์หรือบัญชีธนาคาร คนที่โอนให้คุณจะกดคัดลอกได้เลย")).toBeTruthy();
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

  it("payer with nothing on file: no QR, ask them or pay cash", () => {
    render(<TransferSheet transfer={transfersAs("บอม")[3]!} today={TODAY} markSentAction={vi.fn()} details={{ account: null }} closeHref="#s" />);
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "มิ้นท์ยังไม่ได้ใส่บัญชีรับเงิน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "โอนแล้ว" })).toBeTruthy();
  });

  it("SUC-87, payer of a bank account: its masked details with copy, no QR and nothing saying they have no account", () => {
    render(<TransferSheet transfer={transfersAs("บอม")[3]!} today={TODAY} markSentAction={vi.fn()} details={BANK_DETAILS} closeHref="#s" />);
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /ยังไม่ได้ใส่/ })).toBeNull();
    expect(screen.getByText("กสิกรไทย")).toBeTruthy();
    expect(screen.getByText("···· 0000")).toBeTruthy();
    expect(screen.getByText("ชื่อ ท.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "คัดลอกเลขบัญชี" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "บันทึก QR" })).toBeNull();
    expect(screen.getByRole("button", { name: "โอนแล้ว" })).toBeTruthy();
  });

  it("SUC-87, payer with a QR: บันทึก QR sits under it", () => {
    render(<TransferSheet transfer={transfersAs("นุ่น")[0]!} today={TODAY} qr={QR} markSentAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByRole("button", { name: "บันทึก QR" })).toBeTruthy();
  });

  it("SUC-87, a save that fails: the QR is on the sheet, so it says to take a screenshot", async () => {
    saveQrImage.mockRejectedValueOnce(new Error("qr_no_canvas"));
    render(<TransferSheet transfer={transfersAs("นุ่น")[0]!} today={TODAY} qr={QR} markSentAction={vi.fn()} closeHref="#s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึก QR" }));
    });
    expect(await screen.findByText("บันทึก QR ไม่สำเร็จ แคปหน้าจอแทนได้เลย")).toBeTruthy();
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

// SUC-82: น้อง is a Name-only Member. แพร pays her; ต้น (the Trip creator) confirms on her behalf.
describe("a transfer to a Name-only Member (SUC-82)", () => {
  type OnBehalf = NonNullable<SettlementTransfer["onBehalf"]>;
  const toNong = (me: string, onBehalf: OnBehalf, more: Partial<SettlementTransfer> = {}): SettlementTransfer => ({
    transferId: "n1",
    from: m("แพร", me),
    to: m("น้อง", me),
    satang: 50_000 as Satang,
    status: "todo",
    receiverHasPromptPay: false,
    href: "#n1",
    onBehalf,
    ...more,
  });
  const byCreator = (mayConfirm: boolean): OnBehalf => ({ by: "creator", mayConfirm, confirmerName: "ต้น" });
  const SENT = { status: "sent", sentAt: "2027-04-10T06:12:00Z" } as const;
  const tap = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

  it("the payer is told who confirms for them, never that the Name-only Member will", () => {
    render(<TransferSheet transfer={toNong("แพร", byCreator(false))} today={TODAY} markSentAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByText("โอนแล้วกด “โอนแล้ว” น้องไม่มีบัญชี LINE ในทริป ต้นจะยืนยันแทน")).toBeTruthy();
    expect(document.body.textContent).not.toContain("น้องจะเป็นคนยืนยันว่าได้รับ");
  });

  it("the payer who told can take it back: a ghost button under the waiting line, and ปิด stays", async () => {
    const undo = vi.fn<SettlementAction>(async () => ({ ok: true, data: undefined }));
    render(<TransferSheet transfer={toNong("แพร", byCreator(false), SENT)} today={TODAY} version="v7" undoSentAction={undo} closeHref="#s" />);
    expect(screen.getByText("แจ้งแล้วเมื่อ 13:12 น. · รอต้นยืนยันแทนน้อง")).toBeTruthy();
    expect(screen.getByText("กดผิด หรือยังไม่ได้โอนจริง ยกเลิกได้จนกว่าจะมีคนยืนยันว่าได้รับ")).toBeTruthy();
    // The sheet's own close, and the footer's ปิด.
    expect(screen.getAllByRole("button", { name: "ปิด" })).toHaveLength(2);
    await tap("ยกเลิก “โอนแล้ว”");
    expect(undo).toHaveBeenCalledTimes(1);
    expect(undo.mock.calls[0]![1].get("transferId")).toBe("n1");
    expect(undo.mock.calls[0]![1].get("version")).toBe("v7");
  });

  it("any payer who told can take it back, to a receiver with an account too; not without the action", () => {
    const sent = transfersAs("กาย")[1]!;
    const { unmount } = render(<TransferSheet transfer={sent} today={TODAY} undoSentAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByRole("button", { name: "ยกเลิก “โอนแล้ว”" })).toBeTruthy();
    unmount();
    render(<TransferSheet transfer={sent} today={TODAY} closeHref="#s" />);
    expect(screen.queryByRole("button", { name: "ยกเลิก “โอนแล้ว”" })).toBeNull();
  });

  it("an undo that came too late says who confirmed, and the only way on is the latest", async () => {
    const undo: SettlementAction = async () => ({ ok: false, error: "received" });
    render(<TransferSheet transfer={toNong("แพร", byCreator(false), SENT)} today={TODAY} undoSentAction={undo} closeHref="#s" />);
    await tap("ยกเลิก “โอนแล้ว”");
    expect(screen.getByText("ยกเลิกไม่ได้ ต้นยืนยันแทนน้องแล้ว")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยกเลิก “โอนแล้ว”" })).toBeNull();
    expect(screen.getByRole("button", { name: "โหลดรายการโอนล่าสุด" })).toBeTruthy();
  });

  it("after an undo the payer is told once that it is back to not sent", async () => {
    vi.useFakeTimers();
    try {
      render(<TransferSheet transfer={toNong("แพร", byCreator(false))} today={TODAY} markSentAction={vi.fn()} undone closeHref="#s" />);
      await act(async () => void vi.advanceTimersByTime(200));
      expect(screen.getByText("ยกเลิกแล้ว รายการนี้กลับเป็นยังไม่โอน")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("the confirmer gets the receive layout and a confirm step before anything is sent", async () => {
    const receive = vi.fn<SettlementAction>(async () => ({ ok: true, data: undefined }));
    render(<TransferSheet transfer={toNong("ต้น", byCreator(true), SENT)} today={TODAY} version="v7" receiveAction={receive} closeHref="#s" />);
    expect(screen.getByRole("heading", { name: "ยืนยันแทนน้อง" })).toBeTruthy();
    expect(screen.getByText("แพรแจ้งว่าโอนแล้ว 13:12 น.")).toBeTruthy();
    expect(screen.getByText("น้องไม่มีบัญชี LINE ในทริป กดยืนยันเมื่อรู้แน่ว่าเงินถึงน้องแล้ว เช่นถามน้องก่อน")).toBeTruthy();

    await tap("ยืนยันแทนว่าได้รับแล้ว");
    expect(receive).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "ยืนยันแทนน้อง?" })).toBeTruthy();
    expect(screen.getByText("แพร → น้อง ฿500 จะเคลียร์ และแก้กลับไม่ได้ ประวัติจะบันทึกว่าคุณยืนยันแทน")).toBeTruthy();

    await tap("ยังก่อน");
    expect(receive).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "ยืนยันแทนน้อง" })).toBeTruthy();

    await tap("ยืนยันแทนว่าได้รับแล้ว");
    await tap("ยืนยันแทน");
    expect(receive).toHaveBeenCalledTimes(1);
    expect(receive.mock.calls[0]![1].get("transferId")).toBe("n1");
    expect(receive.mock.calls[0]![1].get("version")).toBe("v7");
  });

  it("the confirmer is told when the payer has not said they sent it", () => {
    render(<TransferSheet transfer={toNong("ต้น", byCreator(true))} today={TODAY} receiveAction={vi.fn()} closeHref="#s" />);
    expect(screen.getByText("แพรยังไม่ได้แจ้งว่าโอน")).toBeTruthy();
  });

  it("a confirm that lost the race shows the latest is needed, back on the sheet", async () => {
    const receive: SettlementAction = async () => ({ ok: false, error: "changed" });
    render(<TransferSheet transfer={toNong("กาย", { by: "member", mayConfirm: true })} today={TODAY} receiveAction={receive} closeHref="#s" />);
    await tap("ยืนยันแทนว่าได้รับแล้ว");
    await tap("ยืนยันแทน");
    expect(screen.getByText("รายการโอนเปลี่ยนก่อนคุณบันทึก")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยืนยันแทน" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ยืนยันแทนว่าได้รับแล้ว" })).toBeNull();
  });

  it("solo: the payer's โอนแล้ว clears it, through the same confirm step with the solo words", async () => {
    const receive = vi.fn<SettlementAction>(async () => ({ ok: true, data: undefined }));
    render(<TransferSheet transfer={toNong("แพร", { by: "payer", mayConfirm: true })} today={TODAY} receiveAction={receive} closeHref="#s" />);
    expect(screen.getByText("ไม่มีใครในทริปยืนยันแทนน้องได้ กด “โอนแล้ว” แล้วรายการนี้จะเคลียร์เลย")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "โอนแล้ว" })).toBeNull();
    await tap("โอนแล้ว เคลียร์รายการนี้");
    expect(receive).not.toHaveBeenCalled();
    expect(screen.getByText("แพร → น้อง ฿500 จะเคลียร์ และแก้กลับไม่ได้ ประวัติจะบันทึกว่าไม่มีใครยืนยันแทนได้")).toBeTruthy();
    // The payer confirms for nobody: the step is named for what the tap does.
    expect(screen.getByRole("heading", { name: "เคลียร์รายการนี้?" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยืนยันแทน" })).toBeNull();
    await tap("โอนแล้ว เคลียร์");
    expect(receive).toHaveBeenCalledTimes(1);
  });

  it("everyone else sees who it waits for: the named confirmer, or another member", () => {
    const { unmount } = render(<TransferSheet transfer={toNong("กาย", byCreator(false))} today={TODAY} closeHref="#s" />);
    expect(screen.getByText("รอต้นยืนยันแทนน้อง")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยืนยันแทนว่าได้รับแล้ว" })).toBeNull();
    unmount();
    render(<TransferSheet transfer={toNong("ต้น", { by: "member", mayConfirm: false })} today={TODAY} closeHref="#s" />);
    expect(screen.getByText("รอสมาชิกคนอื่นยืนยันแทนน้อง")).toBeTruthy();
  });

  it("done: says who confirmed for them, or that nobody else could", () => {
    const done = { status: "received", receivedAt: "2027-04-10T07:30:00Z", onBehalf: undefined } as const;
    const { unmount } = render(<TransferSheet transfer={toNong("กาย", byCreator(false), { ...done, receivedOnBehalf: { by: "ต้น", sole: false } })} today={TODAY} closeHref="#s" />);
    expect(screen.getByText("ต้นยืนยันแทนน้อง 14:30 น.")).toBeTruthy();
    unmount();
    render(<TransferSheet transfer={toNong("แพร", byCreator(false), { ...done, receivedOnBehalf: { by: "แพร", sole: true } })} today={TODAY} closeHref="#s" />);
    expect(screen.getByText("เคลียร์เมื่อ 14:30 น. · ไม่มีใครยืนยันแทนได้")).toBeTruthy();
  });

  it("Trip home: the confirmer gets รอคุณยืนยันแทน with the open transfers, each opening its sheet", () => {
    const transfers = [toNong("ต้น", byCreator(true), SENT), ...transfersAs("ต้น").slice(3)];
    render(<SettlementSection started transfers={transfers} listHref="#all" />);
    expect(screen.getByRole("heading", { name: "รอคุณยืนยันแทน" })).toBeTruthy();
    const row = screen.getByRole("link", { name: /แพร → น้อง/ });
    expect(row.getAttribute("href")).toBe("#n1");
    expect(row.textContent).toContain("แจ้งว่าโอนแล้ว");
    expect(screen.queryByText("คุณไม่ต้องโอนหรือรับเงิน ยอดของคุณลงตัวแล้ว")).toBeNull();
  });

  it("Trip home: no such section for anyone else, once it is received, or for the solo payer", () => {
    const { unmount } = render(<SettlementSection started transfers={[toNong("กาย", byCreator(false))]} listHref="#all" />);
    expect(screen.queryByRole("heading", { name: "รอคุณยืนยันแทน" })).toBeNull();
    unmount();
    const received = toNong("ต้น", byCreator(true), { status: "received", receivedAt: "2027-04-10T07:30:00Z" });
    const second = render(<SettlementSection started transfers={[received]} listHref="#all" />);
    expect(screen.queryByRole("heading", { name: "รอคุณยืนยันแทน" })).toBeNull();
    second.unmount();
    render(<SettlementSection started transfers={[toNong("แพร", { by: "payer", mayConfirm: true })]} listHref="#all" />);
    expect(screen.queryByRole("heading", { name: "รอคุณยืนยันแทน" })).toBeNull();
  });

  it("Trip home: the payer's row says who confirms for the Name-only Member", () => {
    render(<SettlementSection started transfers={[toNong("แพร", byCreator(false))]} listHref="#all" />);
    expect(screen.getByText("ต้นยืนยันแทนน้อง")).toBeTruthy();
  });
});

describe("the payer's cards on the Trip home (SUC-87)", () => {
  const sent = () => vi.fn<SettlementAction>(async () => ({ ok: true, data: undefined }));
  // นุ่น pays ต้น (PromptPay) and มิ้นท์ (a bank account).
  const two = (): SettlementTransfer[] => [
    transfersAs("นุ่น")[0]!,
    { transferId: "x5", from: m("นุ่น", "นุ่น"), to: m("มิ้นท์", "นุ่น"), satang: 125_000 as Satang, status: "todo", receiverHasPromptPay: false, href: "#x5" },
  ];
  const details = { x1: PROMPTPAY_DETAILS, x5: BANK_DETAILS };

  it("one card for each receiver, with the count of people and the total still to pay", () => {
    render(<SettlementSection started transfers={two()} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByRole("heading", { name: "โอนให้ ต้น" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "โอนให้ มิ้นท์" })).toBeTruthy();
    expect(screen.getByText("2 คน · ฿2,020")).toBeTruthy();
    expect(screen.getAllByText("ยังไม่โอน")).toHaveLength(2);
  });

  it("a PromptPay card: the last 4 digits, copy, the QR's link with the amount, and บันทึก QR", () => {
    render(<SettlementSection started transfers={two()} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByText("···· 5512")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดู QR พร้อมเพย์ ฿770" }).getAttribute("href")).toBe("#x1");
    expect(screen.getAllByRole("button", { name: "บันทึก QR" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "คัดลอกพร้อมเพย์" })).toBeTruthy();
  });

  // The designer's pass on #284: a card shows no QR to screenshot, so its line names the link that does.
  it("a save that fails on a card: it says to open the QR's link and take a screenshot there", async () => {
    saveQrImage.mockRejectedValueOnce(new Error("qr_no_canvas"));
    render(<SettlementSection started transfers={two()} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึก QR" }));
    });
    expect(await screen.findByText("บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน")).toBeTruthy();
    expect(screen.queryByText("บันทึก QR ไม่สำเร็จ แคปหน้าจอแทนได้เลย")).toBeNull();
  });

  // The designer on #286 (comment 7448698839): each way the card's save can fail has its own line.
  const cardWhoseQrAnswers = (answer: Awaited<ReturnType<NonNullable<PayDetails["qrAction"]>>>) =>
    render(
      <SettlementSection
        started
        transfers={[two()[0]!]}
        listHref="#all"
        pay={{ details: { x1: { ...PROMPTPAY_DETAILS, qrAction: async () => answer } }, version: "v7", markSentAction: sent() }}
      />,
    );
  const tapSaveQr = () =>
    act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึก QR" }));
    });

  it("the server refuses the card's QR (the transfer was received, the Trip Closed): the transfer may have changed", async () => {
    cardWhoseQrAnswers({ ok: false, error: "forbidden" });
    await tapSaveQr();
    expect(await screen.findByText("บันทึก QR ไม่ได้ รายการโอนอาจเปลี่ยนไปแล้ว")).toBeTruthy();
    expect(screen.queryByText("บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน")).toBeNull();
    expect(saveQrImage).not.toHaveBeenCalled();
  });

  it("the card's QR could not be fetched: the line that names the QR's link", async () => {
    cardWhoseQrAnswers({ ok: false, error: "failed" });
    await tapSaveQr();
    expect(await screen.findByText("บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน")).toBeTruthy();
    expect(saveQrImage).not.toHaveBeenCalled();
  });

  it("too many taps on a card's บันทึก QR: try again in a moment", async () => {
    cardWhoseQrAnswers({ ok: false, error: "rate_limited" });
    await tapSaveQr();
    expect(await screen.findByText("ลองใหม่อีกครั้งในอีกสักครู่")).toBeTruthy();
    expect(screen.queryByText("บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน")).toBeNull();
    expect(screen.queryByText("บันทึก QR ไม่ได้ รายการโอนอาจเปลี่ยนไปแล้ว")).toBeNull();
  });

  it("a bank card: the bank, the last 4 digits and the short name, with no QR", () => {
    render(<SettlementSection started transfers={[two()[1]!]} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByText("กสิกรไทย")).toBeTruthy();
    expect(screen.getByText("···· 0000")).toBeTruthy();
    expect(screen.getByText("ชื่อ ท.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /QR/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "บันทึก QR" })).toBeNull();
  });

  it("the page carries no whole number and no whole account name", () => {
    render(<SettlementSection started transfers={two()} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    expect(document.body.innerHTML).not.toContain("1110000000");
    expect(document.body.innerHTML).not.toContain("0800005512");
    expect(document.body.innerHTML).not.toContain("ชื่อ ทดสอบเต็ม");
    // Nor a QR: its picture is fetched on the tap of "บันทึก QR".
    expect(document.body.innerHTML).not.toContain('viewBox="0 0 1 1"');
  });

  it("โอนให้{name}แล้ว sends the transfer and the version: the first is the primary, the rest secondary", async () => {
    const action = sent();
    render(<SettlementSection started transfers={two()} listHref="#all" pay={{ details, version: "v7", markSentAction: action }} />);
    const first = screen.getByRole("button", { name: "โอนให้ต้นแล้ว" });
    const second = screen.getByRole("button", { name: "โอนให้มิ้นท์แล้ว" });
    expect(first.className).toContain("bg-ink");
    expect(second.className).not.toContain("bg-ink");
    await act(async () => {
      fireEvent.click(second);
    });
    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0]![1];
    expect(data.get("transferId")).toBe("x5");
    expect(data.get("version")).toBe("v7");
    // Never an amount or a receiver from the form.
    expect([...data.keys()].sort()).toEqual(["transferId", "version"]);
  });

  it("once told: the pill, the waiting line, and no second button", () => {
    const transfers = [{ ...two()[0]!, status: "sent" as const, sentAt: "2027-04-10T06:12:00Z" }];
    render(<SettlementSection started transfers={transfers} listHref="#all" pay={{ details, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByText("แจ้งว่าโอนแล้ว")).toBeTruthy();
    expect(screen.getByText("รอต้นกดยืนยันว่าเงินเข้าแล้ว")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "โอนให้ต้นแล้ว" })).toBeNull();
    // Still to pay, so still counted.
    expect(screen.getByText("1 คน · ฿770")).toBeTruthy();
  });

  it("a Trip that takes no marks: the cards show whom and how much, with no account and no button", () => {
    render(<SettlementSection started transfers={two()} listHref="#all" />);
    expect(screen.getByRole("heading", { name: "โอนให้ ต้น" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/ยังไม่ได้ใส่บัญชีรับเงิน/)).toBeNull();
  });

  it("a received transfer keeps its card with no account, and is not in the summary", () => {
    const transfers = [{ ...two()[0]!, status: "received" as const, receivedAt: "2027-04-10T07:00:00Z" }, two()[1]!];
    render(<SettlementSection started transfers={transfers} listHref="#all" pay={{ details: { x5: BANK_DETAILS }, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByText("ได้รับแล้ว")).toBeTruthy();
    expect(screen.getByText("1 คน · ฿1,250")).toBeTruthy();
    expect(screen.queryByText("···· 5512")).toBeNull();
    expect(screen.queryByRole("button", { name: "โอนให้ต้นแล้ว" })).toBeNull();
  });

  it("the transfers were worked out again before the tap: nothing saved, the card says so and has no retry", async () => {
    const action = vi.fn<SettlementAction>(async () => ({ ok: false, error: "changed" }));
    render(<SettlementSection started transfers={[two()[1]!]} listHref="#all" pay={{ details, version: "v7", markSentAction: action }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "โอนให้มิ้นท์แล้ว" }));
    });
    expect(await screen.findByText("รายการโอนเปลี่ยนก่อนคุณบันทึก")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "โอนให้มิ้นท์แล้ว" })).toBeNull();
  });

  it("SUC-82, a Name-only receiver: its own words for no account, and who confirms for them", () => {
    const nameOnly: SettlementTransfer = { ...two()[1]!, onBehalf: { by: "creator", mayConfirm: false, confirmerName: "ต้น" } };
    render(<SettlementSection started transfers={[nameOnly]} listHref="#all" pay={{ details: { x5: { account: null } }, version: "v7", markSentAction: sent() }} />);
    expect(screen.getByRole("heading", { name: "มิ้นท์ไม่มีพร้อมเพย์ในทริป" })).toBeTruthy();
    expect(screen.getByText("ต้นยืนยันแทนมิ้นท์")).toBeTruthy();
    expect(screen.getByRole("button", { name: "โอนให้มิ้นท์แล้ว" })).toBeTruthy();
  });

  it("SUC-82, solo: the button opens the sheet, where the confirm step is; nothing is sent from the card", () => {
    const solo: SettlementTransfer = { ...two()[1]!, onBehalf: { by: "payer", mayConfirm: true } };
    const action = sent();
    render(<SettlementSection started transfers={[solo]} listHref="#all" pay={{ details: { x5: { account: null } }, version: "v7", markSentAction: action }} />);
    expect(screen.getByRole("link", { name: "โอนให้มิ้นท์แล้ว" }).getAttribute("href")).toBe("#x5");
    expect(screen.queryByRole("button", { name: "โอนให้มิ้นท์แล้ว" })).toBeNull();
  });
});

