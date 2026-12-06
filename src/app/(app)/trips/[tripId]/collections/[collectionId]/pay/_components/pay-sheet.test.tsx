// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaySheet, type PaySheetProps } from "./pay-sheet";
import { formatThaiDate } from "@/domain/thai-date";
import { maskPromptPayId } from "@/domain/promptpay-id";

const PHONE_MASK = maskPromptPayId({ kind: "phone", value: "0812344821" }); // "xxx-xxx-4821"
const NATIONAL_ID_MASK = maskPromptPayId({ kind: "national-id", value: "1101700230708" }); // "x-xxxx-xxxx0-70-8"

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh, push: vi.fn(), back: vi.fn() }) }));

// A clearly fake QR: two squares, no payload.
const FAKE_QR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="2" height="2"/><rect x="2" y="2" width="2" height="2"/></svg>`;

const base: PaySheetProps = {
  qrSvg: FAKE_QR,
  satang: 1000000,
  collectionNumber: 1,
  dueDate: "2027-01-15",
  isEarly: false,
  holder: { displayName: "แพร", maskedPromptPayId: PHONE_MASK },
  slipHref: "/trips/t1/collections/c1/slip",
  closeHref: "/trips/t1",
};

function renderSheet(props: Partial<PaySheetProps> = {}) {
  render(<PaySheet {...base} {...props} />);
  return screen.getByRole("dialog");
}

/** jsdom has no image loading or canvas: load every image at once and give canvas a PNG. */
function stubCanvas() {
  class LoadingImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("Image", LoadingImage);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (callback) {
    callback(new Blob(["png"], { type: "image/png" }));
  });
  return { drawImage };
}

beforeEach(() => {
  // vaul and Radix read these; jsdom leaves them out.
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  replace.mockReset();
  refresh.mockReset();
});

describe("PaySheet", () => {
  it("shows the amount, the QR label and the Money holder with the masked ID only", () => {
    const sheet = renderSheet();
    expect(within(sheet).getByText("จ่ายเข้ากองกลาง")).toBeTruthy();
    expect(within(sheet).getByText(`เก็บเงินรอบที่ 1 · ภายใน ${formatThaiDate("2027-01-15")}`)).toBeTruthy();
    expect(sheet.textContent).toContain("฿10,000");
    expect(within(sheet).getByRole("img", { name: "QR พร้อมเพย์ ฿10,000 ให้แพร" })).toBeTruthy();
    expect(within(sheet).getByText("พร้อมเพย์ แพร (คนถือเงิน)")).toBeTruthy();
    // Screen readers hear the last four digits, not "x x x x x x"; the mask itself is hidden from them.
    expect(within(sheet).getByText("xxx-xxx-4821").getAttribute("aria-hidden")).toBe("true");
    expect(within(sheet).getByText("พร้อมเพย์ลงท้าย 4821")).toBeTruthy();
    // Only the masked form ever reaches the page.
    expect(sheet.textContent).not.toMatch(/\d{9,}/);
  });

  it("keeps the long national-ID mask whole", () => {
    const sheet = renderSheet({ holder: { displayName: "แพร", maskedPromptPayId: NATIONAL_ID_MASK } });
    const id = within(sheet).getByText(NATIONAL_ID_MASK);
    expect(id.className).toContain("whitespace-nowrap");
    expect(within(sheet).getByText(/^พร้อมเพย์ลงท้าย \d{4}$/)).toBeTruthy();
  });

  it("says when a Collection is not due yet and that paying early is fine", () => {
    expect(renderSheet().textContent).not.toContain("ยังไม่ถึงกำหนด");
    cleanup();
    const sheet = renderSheet({ isEarly: true, collectionNumber: 2, dueDate: "2027-03-01", satang: 500000 });
    expect(within(sheet).getByText("ยังไม่ถึงกำหนด จ่ายก่อนได้เลย")).toBeTruthy();
    expect(within(sheet).getByText(`เก็บเงินรอบที่ 2 · ภายใน ${formatThaiDate("2027-03-01")}`)).toBeTruthy();
  });

  it("shows a custom Collection name, else the numbered default", () => {
    const sheet = renderSheet({ collectionName: "ค่ามัดจำที่พัก" });
    expect(within(sheet).getByText(`ค่ามัดจำที่พัก · ภายใน ${formatThaiDate("2027-01-15")}`)).toBeTruthy();
    expect(sheet.textContent).not.toContain("เก็บเงินรอบที่");
    cleanup();
    expect(renderSheet({ collectionName: "  " }).textContent).toContain("เก็บเงินรอบที่\u00a01 · ภายใน");
  });

  it("offers a long press on the QR image as a way to save it", () => {
    const sheet = renderSheet();
    expect(within(sheet).getByText("หรือกดค้างที่รูป QR เพื่อบันทึก")).toBeTruthy();
    const img = within(sheet).getByRole("img", { name: /QR พร้อมเพย์/ });
    // Nothing that blocks the browser's save-image menu.
    expect(img.className).not.toMatch(/pointer-events-none|select-none/);
    expect(img.closest("[data-vaul-no-drag]")).toBeTruthy();
  });

  it("links the primary action to the Slip upload", () => {
    const sheet = renderSheet();
    const link = within(sheet).getByRole("link", { name: "โอนแล้ว ส่งสลิป" });
    expect(link.getAttribute("href")).toBe(base.slipHref);
  });

  it("shares the QR as a PNG file when the browser can, then says what to do next", async () => {
    const { drawImage } = stubCanvas();
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share });
    const sheet = renderSheet();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
    expect(drawImage).toHaveBeenCalledOnce();
    const file = (share.mock.calls[0]?.[0] as { files: File[] }).files[0];
    expect(file?.type).toBe("image/png");
    expect(file?.name).toBe("trip-puan-qr-1.png");
    expect(within(sheet).getByText("บันทึกรูป QR แล้ว เปิดแอปธนาคาร แล้วเลือกสแกนจากรูป")).toBeTruthy();
  });

  it("downloads the PNG when the browser cannot share files", async () => {
    stubCanvas();
    vi.stubGlobal("navigator", { ...navigator, canShare: undefined, share: undefined });
    // jsdom has no object URLs; a subclass keeps the real URL untouched for other tests.
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = () => "blob:qr";
      static revokeObjectURL = () => {};
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const sheet = renderSheet();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
    expect(click).toHaveBeenCalledOnce();
    expect(within(sheet).getByText("บันทึกรูป QR แล้ว เปิดแอปธนาคาร แล้วเลือกสแกนจากรูป")).toBeTruthy();
  });

  it("says nothing when the person closes the share sheet", async () => {
    stubCanvas();
    const share = vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError"));
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share });
    const sheet = renderSheet();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
    expect(sheet.textContent).not.toContain("บันทึกรูป QR แล้ว");
    expect(sheet.textContent).not.toContain("ไม่สำเร็จ");
  });

  it("shows a way out when the QR cannot be saved", async () => {
    stubCanvas();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const sheet = renderSheet();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
    expect(within(sheet).getByText("บันทึก QR ไม่สำเร็จ แคปหน้าจอแทนได้เลย")).toBeTruthy();
  });

  it("goes to closeHref when closed", () => {
    const sheet = renderSheet();
    fireEvent.click(within(sheet).getByRole("button", { name: "ปิด" }));
    expect(replace).toHaveBeenCalledWith(base.closeHref);
  });
});

// SUC-105: pay part of what is owed first. Three states: A (the full amount, as before), B (typing an
// amount, no QR), C (a part QR made). The amount lives in this component only.
describe("PaySheet: part payment (SUC-105)", () => {
  const PART_QR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="1" height="1"/></svg>`;
  const partOk = (satang: number) => ({ ok: true as const, text: String(satang / 100), svg: PART_QR, satang, owedSatang: 1_000_000 });
  const partPayAction = vi.fn();
  const sheetWithAction = () => renderSheet({ partPayAction });
  const field = (sheet: HTMLElement) => within(sheet).getByRole("textbox", { name: "จ่ายรอบนี้เท่าไร" }) as HTMLInputElement;
  const type = (sheet: HTMLElement, text: string) => fireEvent.change(field(sheet), { target: { value: text } });
  const makeQr = async (sheet: HTMLElement) => act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "ทำ QR ใหม่" })));
  const edit = (sheet: HTMLElement) => fireEvent.click(within(sheet).getByRole("button", { name: "เปลี่ยนจำนวน" }));
  const qrImg = (sheet: HTMLElement) => within(sheet).queryByRole("img", { name: /QR พร้อมเพย์/ });
  const errorLine = (sheet: HTMLElement, text: string) => within(sheet).getByText(text);

  beforeEach(() => partPayAction.mockReset());

  describe("A: the full amount", () => {
    it("is as before, with one new button under the amount", () => {
      const sheet = sheetWithAction();
      expect(within(sheet).getByRole("button", { name: "เปลี่ยนจำนวน" })).toBeTruthy();
      expect(sheet.textContent).toContain("฿10,000");
      expect(qrImg(sheet)).toBeTruthy();
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
      expect(within(sheet).getByRole("link", { name: "โอนแล้ว ส่งสลิป" })).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "บันทึก QR" }).getAttribute("aria-disabled")).toBeNull();
    });

    it("has no way to change the amount where the page gave no action to make a QR", () => {
      const sheet = renderSheet();
      expect(within(sheet).queryByRole("button", { name: "เปลี่ยนจำนวน" })).toBeNull();
    });
  });

  describe("B: editing", () => {
    it("shows the field prefilled with what is owed, focused, with help and no QR", () => {
      const sheet = sheetWithAction();
      edit(sheet);
      expect(field(sheet).value).toBe("10,000");
      expect(document.activeElement).toBe(field(sheet));
      expect(within(sheet).getByText("ต้องจ่ายทั้งหมด ฿10,000 จ่ายบางส่วนก่อนได้")).toBeTruthy();
      expect(qrImg(sheet)).toBeNull();
      expect(within(sheet).getByText("กด “ทำ QR ใหม่” แล้ว QR จะขึ้นตรงนี้")).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "จ่ายเต็ม ฿10,000" })).toBeTruthy();
      // Not the big amount any more: the field is the amount.
      expect(within(sheet).queryByRole("button", { name: "เปลี่ยนจำนวน" })).toBeNull();
    });

    it("prefills an amount with satang as typed baht", () => {
      const sheet = renderSheet({ partPayAction, satang: 125_050 });
      edit(sheet);
      expect(field(sheet).value).toBe("1,250.50");
    });

    it("turns the footer off while editing: no save, no Slip", () => {
      const sheet = sheetWithAction();
      edit(sheet);
      expect(within(sheet).getByRole("button", { name: "บันทึก QR" }).getAttribute("aria-disabled")).toBe("true");
      expect(within(sheet).queryByRole("link", { name: "โอนแล้ว ส่งสลิป" })).toBeNull();
      expect(within(sheet).getByRole("button", { name: "โอนแล้ว ส่งสลิป" }).getAttribute("aria-disabled")).toBe("true");
    });

    it("keeps the amount off the URL: nothing is navigated or replaced", async () => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "400");
      partPayAction.mockResolvedValue(partOk(40_000));
      await makeQr(sheet);
      expect(replace).not.toHaveBeenCalled();
      expect(window.location.search).toBe("");
    });

    it("Enter on the field is the same as 'ทำ QR ใหม่': the field and that button are one form", async () => {
      const sheet = sheetWithAction();
      edit(sheet);
      const submit = within(sheet).getByRole("button", { name: "ทำ QR ใหม่" });
      expect(submit.getAttribute("type")).toBe("submit");
      expect(field(sheet).form).toBe(submit.closest("form"));
      type(sheet, "400");
      partPayAction.mockResolvedValue(partOk(40_000));
      await act(async () => fireEvent.submit(field(sheet).form!));
      expect(partPayAction).toHaveBeenCalledTimes(1);
    });

    it("'จ่ายเต็ม' goes back to A with the full QR, and nothing is asked of the server", () => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "400");
      fireEvent.click(within(sheet).getByRole("button", { name: "จ่ายเต็ม ฿10,000" }));
      expect(qrImg(sheet)).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "เปลี่ยนจำนวน" })).toBeTruthy();
      expect(within(sheet).queryByRole("textbox")).toBeNull();
      expect(partPayAction).not.toHaveBeenCalled();
      // Back in B the field starts from what is owed again.
      edit(sheet);
      expect(field(sheet).value).toBe("10,000");
    });
  });

  describe("errors: inline on the field, the sheet stays in B, the QR stays hidden", () => {
    it.each([
      ["", "ใส่จำนวนเงินที่จะจ่าย"],
      ["1,2", "ใส่เป็นตัวเลข เช่น 500"],
      ["0", "ใส่จำนวนเงินมากกว่า ฿0"],
      ["0.00", "ใส่จำนวนเงินมากกว่า ฿0"],
      ["10,000.01", "จ่ายได้ไม่เกิน ฿10,000 ที่ต้องจ่าย"],
      ["20000", "จ่ายได้ไม่เกิน ฿10,000 ที่ต้องจ่าย"],
    ])("typed %j: %s, and the server is not asked", async (typed, message) => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, typed);
      await makeQr(sheet);
      expect(errorLine(sheet, message)).toBeTruthy();
      expect(field(sheet).getAttribute("aria-invalid")).toBe("true");
      expect(field(sheet).value).toBe(typed);
      expect(qrImg(sheet)).toBeNull();
      expect(partPayAction).not.toHaveBeenCalled();
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
    });

    it.each([
      [{ ok: false, text: "500", error: "owed_changed", owedSatang: 75_000 }, "จำนวนที่ต้องจ่ายเปลี่ยนเป็น ฿750 แล้ว ใส่จำนวนอีกครั้ง", true],
      [{ ok: false, text: "500", error: "rate_limited" }, "ลองใหม่อีกครั้งในอีกสักครู่", false],
      [{ ok: false, text: "500", error: "failed" }, "มีบางอย่างผิดพลาด", false],
    ])("the server says %j: shows its line, keeps what was typed, reads the page again only when what is owed changed", async (answer, message, refreshes) => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "500");
      partPayAction.mockResolvedValue(answer);
      await makeQr(sheet);
      expect(errorLine(sheet, message)).toBeTruthy();
      expect(field(sheet).value).toBe("500");
      expect(qrImg(sheet)).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(refreshes ? 1 : 0);
    });

    it("an error after a part QR was made leaves the old QR hidden", async () => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "400");
      partPayAction.mockResolvedValue(partOk(40_000));
      await makeQr(sheet);
      edit(sheet);
      type(sheet, "");
      await makeQr(sheet);
      expect(qrImg(sheet)).toBeNull();
      expect(within(sheet).getByText("ใส่จำนวนเงินที่จะจ่าย")).toBeTruthy();
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
    });
  });

  describe("C: a part QR made", () => {
    async function madeQr(sheet: HTMLElement, satang = 40_000) {
      edit(sheet);
      type(sheet, String(satang / 100));
      partPayAction.mockResolvedValue(partOk(satang));
      await makeQr(sheet);
    }

    it("sends the typed baht to the action, and shows the pill, the chosen amount, the line and the new QR", async () => {
      const sheet = sheetWithAction();
      await madeQr(sheet);
      const sent = partPayAction.mock.calls[0]![1] as FormData;
      expect(sent.get("amount")).toBe("400");
      expect(within(sheet).getByText("จ่ายบางส่วน")).toBeTruthy();
      expect(within(sheet).getByText("จากที่ต้องจ่าย ฿10,000 · จะเหลือ ฿9,600")).toBeTruthy();
      expect(sheet.textContent).toContain("฿400");
      expect(sheet.textContent).not.toContain("฿10,000.");
      const img = within(sheet).getByRole("img", { name: "QR พร้อมเพย์ ฿400 ให้แพร" });
      expect(decodeURIComponent(img.getAttribute("src")!)).toContain(PART_QR);
      expect(within(sheet).queryByRole("textbox")).toBeNull();
      expect(within(sheet).getByRole("button", { name: "เปลี่ยนจำนวน" })).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "จ่ายเต็ม ฿10,000" })).toBeTruthy();
    });

    it("turns the footer back on", async () => {
      const sheet = sheetWithAction();
      await madeQr(sheet);
      expect(within(sheet).getByRole("link", { name: "โอนแล้ว ส่งสลิป" }).getAttribute("href")).toBe(base.slipHref);
      expect(within(sheet).getByRole("button", { name: "บันทึก QR" }).getAttribute("aria-disabled")).toBeNull();
    });

    it("saves the part QR, and its file name carries the chosen amount; the full QR keeps today's name", async () => {
      const { drawImage } = stubCanvas();
      const share = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share });
      const sheet = sheetWithAction();
      await madeQr(sheet);
      await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
      expect(drawImage).toHaveBeenCalledOnce();
      expect((share.mock.calls[0]?.[0] as { files: File[] }).files[0]?.name).toBe("trip-puan-qr-1-400.png");
      fireEvent.click(within(sheet).getByRole("button", { name: "จ่ายเต็ม ฿10,000" }));
      await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
      expect((share.mock.calls[1]?.[0] as { files: File[] }).files[0]?.name).toBe("trip-puan-qr-1.png");
    });

    it("an amount with satang is in the file name as typed baht", async () => {
      stubCanvas();
      const share = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share });
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "400.5");
      partPayAction.mockResolvedValue(partOk(40_050));
      await makeQr(sheet);
      await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: "บันทึก QR" })));
      expect((share.mock.calls[0]?.[0] as { files: File[] }).files[0]?.name).toBe("trip-puan-qr-1-400.50.png");
    });

    it("'จ่ายเต็ม' goes back to A: the full QR and amount, no pill, no line", async () => {
      const sheet = sheetWithAction();
      await madeQr(sheet);
      fireEvent.click(within(sheet).getByRole("button", { name: "จ่ายเต็ม ฿10,000" }));
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
      expect(sheet.textContent).not.toContain("จากที่ต้องจ่าย");
      expect(sheet.textContent).toContain("฿10,000");
      expect(within(sheet).getByRole("img", { name: "QR พร้อมเพย์ ฿10,000 ให้แพร" })).toBeTruthy();
    });

    it("'เปลี่ยนจำนวน' goes to B and hides the QR again", async () => {
      const sheet = sheetWithAction();
      await madeQr(sheet);
      edit(sheet);
      expect(field(sheet).value).toBe("400");
      expect(qrImg(sheet)).toBeNull();
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
      expect(within(sheet).getByRole("button", { name: "บันทึก QR" }).getAttribute("aria-disabled")).toBe("true");
    });

    it("the whole amount typed is state A: no pill, no line, the page's own QR", async () => {
      const sheet = sheetWithAction();
      edit(sheet);
      type(sheet, "10000");
      await makeQr(sheet);
      expect(within(sheet).queryByText("จ่ายบางส่วน")).toBeNull();
      expect(sheet.textContent).not.toContain("จากที่ต้องจ่าย");
      expect(within(sheet).getByRole("img", { name: "QR พร้อมเพย์ ฿10,000 ให้แพร" })).toBeTruthy();
      expect(within(sheet).getByRole("button", { name: "เปลี่ยนจำนวน" })).toBeTruthy();
    });

    it("the first QR can be replaced by another amount", async () => {
      const sheet = sheetWithAction();
      await madeQr(sheet);
      edit(sheet);
      type(sheet, "250");
      partPayAction.mockResolvedValue(partOk(25_000));
      await makeQr(sheet);
      expect(within(sheet).getByText("จากที่ต้องจ่าย ฿10,000 · จะเหลือ ฿9,750")).toBeTruthy();
      expect(within(sheet).getByRole("img", { name: "QR พร้อมเพย์ ฿250 ให้แพร" })).toBeTruthy();
    });
  });
});
