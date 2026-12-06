// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Satang } from "@/domain/money";
import { getStrings } from "@/strings";
import { ReceiverDetails, SaveQrButton, type LoadQrAction, type ReceiverAccount, type RevealAccountAction } from "./receiver-details";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
const saveQrImage = vi.fn<(svg: string, fileName: string) => Promise<"shared" | "downloaded" | "cancelled">>();
vi.mock("../[tripId]/collections/[collectionId]/pay/_components/save-qr", () => ({ saveQrImage: (svg: string, fileName: string) => saveQrImage(svg, fileName) }));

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

const t = getStrings().receiverDetails;
const SATANG = 125_000 as Satang;
// Example values only: obviously fake numbers.
const BANK: ReceiverAccount = { kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ท." };
const PROMPTPAY: ReceiverAccount = { kind: "promptpay", last4: "0001" };
const FULL_BANK = { kind: "bank", number: "1110000000", name: "ชื่อ ทดสอบเต็ม" } as const;
const FULL_PROMPTPAY = { kind: "promptpay", number: "0800000001" } as const;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';

/** A clipboard that takes ClipboardItems (as Safari and Chrome do), keeping what was written as text. */
const written: string[] = [];
let clipboardWorks = true;
class FakeClipboardItem {
  constructor(readonly items: Record<string, Promise<Blob> | Blob>) {}
}
beforeEach(() => {
  written.length = 0;
  clipboardWorks = true;
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      write: async (items: FakeClipboardItem[]) => {
        // The browser reads the promise either way; a refusal comes after.
        const blob = await items[0]!.items["text/plain"]!;
        if (!clipboardWorks) throw new DOMException("not allowed", "NotAllowedError");
        written.push(await blob.text());
      },
    },
  });
});
afterEach(() => {
  cleanup();
  refresh.mockClear();
  saveQrImage.mockReset();
  vi.unstubAllGlobals();
});

const reveal = (answer: Awaited<ReturnType<RevealAccountAction>>) => vi.fn<RevealAccountAction>(async () => answer);
const copyButton = (label: string) => screen.getByRole("button", { name: `คัดลอก${label}` });
const html = () => document.body.innerHTML;

describe("ReceiverDetails (SUC-87, ADR 0008 §7)", () => {
  it("a bank account: the bank, the last 4 digits, the short name and the amount, and no QR of any kind", () => {
    render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={reveal({ ok: true, data: FULL_BANK })} />);
    expect(screen.getByText("ธนาคาร")).toBeTruthy();
    expect(screen.getByText("กสิกรไทย")).toBeTruthy();
    expect(screen.getByText("···· 0000")).toBeTruthy();
    expect(screen.getByText("ลงท้าย 0000")).toBeTruthy();
    expect(screen.getByText("ชื่อ ท.")).toBeTruthy();
    expect(screen.getByText("1,250.00")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: getStrings().pay.saveQr })).toBeNull();
  });

  it("the first render asks the server for nothing and holds no whole number or name", () => {
    const action = reveal({ ok: true, data: FULL_BANK });
    render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={action} />);
    expect(action).not.toHaveBeenCalled();
    expect(html()).not.toContain(FULL_BANK.number);
    expect(html()).not.toContain(FULL_BANK.name);
  });

  it("copy the account number: one call to the action, plain digits to the clipboard, a toast with no digit, and nothing kept", async () => {
    const action = reveal({ ok: true, data: FULL_BANK });
    render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={action} />);
    await act(async () => {
      fireEvent.click(copyButton("เลขบัญชี"));
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(written).toEqual(["1110000000"]);
    const toast = await screen.findByText("คัดลอกเลขบัญชีของบุญมาแล้ว");
    expect(toast.textContent).not.toMatch(/\d/);
    // Not in the page, not in a sheet: the number went to the clipboard only.
    expect(html()).not.toContain(FULL_BANK.number);
    expect(html()).not.toContain(FULL_BANK.name);
    expect(screen.queryByRole("heading", { name: t.copyFailed.title })).toBeNull();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it("every tap asks the server again: a second copy is a second call", async () => {
    const action = reveal({ ok: true, data: FULL_BANK });
    render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={action} />);
    await act(async () => {
      fireEvent.click(copyButton("เลขบัญชี"));
    });
    await act(async () => {
      fireEvent.click(copyButton("เลขบัญชี"));
    });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("a PromptPay: the last 4 digits, its own toast, a link to the QR with the amount, and บันทึก QR under it", async () => {
    saveQrImage.mockResolvedValue("shared");
    const action = reveal({ ok: true, data: FULL_PROMPTPAY });
    render(<ReceiverDetails name="ต้น" satang={SATANG} account={PROMPTPAY} revealAction={action} qr={{ svg: SVG, fileName: "qr.png", href: "#x1" }} />);
    expect(screen.getByText("···· 0001")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดู QR พร้อมเพย์ ฿1,250" }).getAttribute("href")).toBe("#x1");
    await act(async () => {
      fireEvent.click(copyButton("พร้อมเพย์"));
    });
    expect(written).toEqual(["0800000001"]);
    expect(await screen.findByText("คัดลอกเลขพร้อมเพย์ของต้นแล้ว")).toBeTruthy();
    expect(html()).not.toContain(FULL_PROMPTPAY.number);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: getStrings().pay.saveQr }));
    });
    expect(saveQrImage).toHaveBeenCalledWith(SVG, "qr.png");
    expect(await screen.findByText(getStrings().pay.saved)).toBeTruthy();
  });

  it("the amount copies as a bank app takes it, with no call to the server", async () => {
    const action = reveal({ ok: true, data: FULL_BANK });
    render(<ReceiverDetails name="บุญมา" satang={125_050 as Satang} account={BANK} revealAction={action} />);
    await act(async () => {
      fireEvent.click(copyButton("จำนวน"));
    });
    expect(written).toEqual(["1250.50"]);
    expect(action).not.toHaveBeenCalled();
    const toast = await screen.findByText("คัดลอกจำนวนเงินแล้ว");
    expect(toast.textContent).not.toMatch(/\d/);
  });

  describe("a PromptPay paid by QR only (a national ID number, §7.5)", () => {
    it("has no copy button for the number and says to use the QR, never why; the amount copy and the QR stay", async () => {
      render(<ReceiverDetails name="ต้น" satang={SATANG} account={PROMPTPAY} qr={{ svg: SVG, fileName: "qr.png", href: "#x1" }} />);
      expect(screen.queryByRole("button", { name: "คัดลอกพร้อมเพย์" })).toBeNull();
      expect(screen.getByText("เลขพร้อมเพย์นี้คัดลอกไม่ได้ ใช้ QR แทน")).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/บัตรประชาชน|national/i);
      expect(screen.getByRole("link", { name: "ดู QR พร้อมเพย์ ฿1,250" })).toBeTruthy();
      expect(screen.getByRole("button", { name: getStrings().pay.saveQr })).toBeTruthy();
      await act(async () => {
        fireEvent.click(copyButton("จำนวน"));
      });
      expect(written).toEqual(["1250.00"]);
    });

    it("has no fallback sheet either: a failed amount copy shows no number", async () => {
      clipboardWorks = false;
      render(<ReceiverDetails name="ต้น" satang={SATANG} account={PROMPTPAY} qr={{ svg: SVG, fileName: "qr.png", href: "#x1" }} />);
      await act(async () => {
        fireEvent.click(copyButton("จำนวน"));
      });
      expect(await screen.findByText(t.copyFailed.title)).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  describe("when the browser refuses the clipboard (§7.4)", () => {
    it("shows the whole number and name once, in a sheet, and forgets them when it closes", async () => {
      clipboardWorks = false;
      const before = window.history.length;
      const action = reveal({ ok: true, data: FULL_BANK });
      render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={action} />);
      expect(screen.queryByRole("dialog")).toBeNull();
      await act(async () => {
        fireEvent.click(copyButton("เลขบัญชี"));
      });
      const sheet = await screen.findByRole("dialog");
      expect(screen.getByRole("heading", { name: "คัดลอกให้ไม่ได้" })).toBeTruthy();
      expect(sheet.textContent).toContain("แอปนี้คัดลอกเองไม่ได้ กดค้างที่เลขบัญชีแล้วเลือกคัดลอก");
      expect(sheet.textContent).toContain("กสิกรไทย");
      const number = screen.getByText("1110000000");
      expect(number.className).toContain("select-all");
      expect(sheet.textContent).toContain("ชื่อ ทดสอบเต็ม");
      expect(sheet.textContent).toContain("1,250.00");
      expect(sheet.textContent).toContain("ปิดแล้วเลขบัญชีจะซ่อนอีกครั้ง");
      // No history entry, nothing in the address.
      expect(window.history.length).toBe(before);
      expect(window.location.href).not.toContain("1110000000");

      await act(async () => {
        // The sheet's own corner button has the same name; the footer's is the last.
        fireEvent.click(screen.getAllByRole("button", { name: "ปิด" }).at(-1)!);
      });
      expect(html()).not.toContain(FULL_BANK.number);
      expect(html()).not.toContain(FULL_BANK.name);
    });

    it("a PromptPay number shows the same way", async () => {
      clipboardWorks = false;
      render(<ReceiverDetails name="ต้น" satang={SATANG} account={PROMPTPAY} revealAction={reveal({ ok: true, data: FULL_PROMPTPAY })} />);
      await act(async () => {
        fireEvent.click(copyButton("พร้อมเพย์"));
      });
      expect((await screen.findByRole("dialog")).textContent).toContain("0800000001");
    });

    it("with no clipboard at all (an old in-app browser), the sheet is the way", async () => {
      vi.unstubAllGlobals();
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
      render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={reveal({ ok: true, data: FULL_BANK })} />);
      await act(async () => {
        fireEvent.click(copyButton("เลขบัญชี"));
      });
      expect((await screen.findByRole("dialog")).textContent).toContain("1110000000");
    });
  });

  describe("when the server refuses (the transfer is received, the Trip Closed, no longer owed)", () => {
    it("copies nothing, opens no sheet, says so and reads the page again", async () => {
      render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={reveal({ ok: false, error: "forbidden" })} />);
      await act(async () => {
        fireEvent.click(copyButton("เลขบัญชี"));
      });
      expect(await screen.findByText(t.refused)).toBeTruthy();
      expect(written).toEqual([]);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("too many taps: try again in a moment, and the page stays", async () => {
      render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={reveal({ ok: false, error: "rate_limited" })} />);
      await act(async () => {
        fireEvent.click(copyButton("เลขบัญชี"));
      });
      expect(await screen.findByText(getStrings().limits.tryLater)).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    });

    it("the action failing outright is a refusal too", async () => {
      const action = vi.fn<RevealAccountAction>(async () => {
        throw new Error("network");
      });
      render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={action} />);
      await act(async () => {
        fireEvent.click(copyButton("เลขบัญชี"));
      });
      expect(await screen.findByText(t.refused)).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  // The designer's review of #286: under 360 px the copy buttons show their icon only, so the masked
  // number fits beside them. The word stays for a screen reader, and the name is the button's own label.
  it("a copy button keeps its name where its word is hidden on a narrow phone", () => {
    render(<ReceiverDetails name="บุญมา" satang={SATANG} account={BANK} revealAction={vi.fn()} />);
    const button = copyButton("เลขบัญชี");
    expect(button.getAttribute("aria-label")).toBe("คัดลอกเลขบัญชี");
    expect(button.querySelector("span.max-\\[359px\\]\\:sr-only")?.textContent).toBe("คัดลอก");
  });

  describe("nothing on file", () => {
    it("says so and how to pay instead, with nothing to copy", () => {
      render(<ReceiverDetails name="มิ้นท์" satang={SATANG} account={null} />);
      expect(screen.getByRole("heading", { name: "มิ้นท์ยังไม่ได้ใส่บัญชีรับเงิน" })).toBeTruthy();
      expect(screen.getByText("ถามเลขบัญชีของมิ้นท์ในแชต หรือจ่ายเป็นเงินสด แล้วกดปุ่มด้านล่าง")).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("takes other words for a receiver who can't add one", () => {
      render(<ReceiverDetails name="ป้าแดง" satang={SATANG} account={null} emptyNote={{ title: "หัวข้อ", body: "เนื้อความ" }} />);
      expect(screen.getByRole("heading", { name: "หัวข้อ" })).toBeTruthy();
      expect(screen.getByText("เนื้อความ")).toBeTruthy();
    });
  });
});

describe("SaveQrButton", () => {
  it("says when the picture could not be saved, and nothing when the person backed out", async () => {
    saveQrImage.mockRejectedValueOnce(new Error("qr_no_canvas"));
    render(<SaveQrButton svg={SVG} fileName="qr.png" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: getStrings().pay.saveQr }));
    });
    expect(await screen.findByText(getStrings().pay.saveFailed)).toBeTruthy();
    cleanup();
    saveQrImage.mockResolvedValueOnce("cancelled");
    render(<SaveQrButton svg={SVG} fileName="qr.png" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: getStrings().pay.saveQr }));
    });
    expect(screen.queryByText(getStrings().pay.saved)).toBeNull();
  });

  // Security's LOW 1 on #284: a card on the Trip home is given no QR. It asks for the picture on the tap.
  describe("with the QR fetched on the tap (a card on the Trip home)", () => {
    const loader = (answer: Awaited<ReturnType<LoadQrAction>>) => vi.fn<LoadQrAction>(async () => answer);
    // No QR shows where the picture is fetched, so the line names the link that shows it.
    const ON_CARD = "บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน";
    const tap = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name: getStrings().pay.saveQr }));
      });

    it("asks nothing before the tap; a tap fetches the picture and saves it, and every tap asks again", async () => {
      saveQrImage.mockResolvedValue("shared");
      const load = loader({ ok: true, data: { svg: SVG } });
      render(<SaveQrButton svg={load} fileName="qr.png" />);
      expect(load).not.toHaveBeenCalled();
      expect(html()).not.toContain('viewBox="0 0 1 1"');
      await tap();
      expect(load).toHaveBeenCalledTimes(1);
      expect(saveQrImage).toHaveBeenCalledExactlyOnceWith(SVG, "qr.png");
      expect(await screen.findByText(getStrings().pay.saved)).toBeTruthy();
      await tap();
      expect(load).toHaveBeenCalledTimes(2);
      // Nothing of the picture stays in the page.
      expect(html()).not.toContain('viewBox="0 0 1 1"');
    });

    it("the server refuses (the transfer is received, the Trip Closed): nothing is saved, it says so and reads the page again", async () => {
      render(<SaveQrButton svg={loader({ ok: false, error: "forbidden" })} fileName="qr.png" />);
      await tap();
      expect(saveQrImage).not.toHaveBeenCalled();
      expect(await screen.findByText("บันทึก QR ไม่ได้ รายการโอนอาจเปลี่ยนไปแล้ว")).toBeTruthy();
      expect(screen.queryByText(ON_CARD)).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("too many taps: try again in a moment, and the page stays", async () => {
      render(<SaveQrButton svg={loader({ ok: false, error: "rate_limited" })} fileName="qr.png" />);
      await tap();
      expect(saveQrImage).not.toHaveBeenCalled();
      expect(await screen.findByText(getStrings().limits.tryLater)).toBeTruthy();
      expect(refresh).not.toHaveBeenCalled();
    });

    it("the picture is fetched but can't be saved: the same line", async () => {
      saveQrImage.mockRejectedValueOnce(new Error("qr_no_canvas"));
      render(<SaveQrButton svg={loader({ ok: true, data: { svg: SVG } })} fileName="qr.png" />);
      await tap();
      expect(await screen.findByText(ON_CARD)).toBeTruthy();
    });

    it("the action failing outright says the picture could not be saved", async () => {
      const load = vi.fn<LoadQrAction>(async () => {
        throw new Error("offline");
      });
      render(<SaveQrButton svg={load} fileName="qr.png" />);
      await tap();
      expect(saveQrImage).not.toHaveBeenCalled();
      expect(await screen.findByText(ON_CARD)).toBeTruthy();
    });
  });
});
