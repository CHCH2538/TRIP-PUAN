// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaySheet, type PaySheetProps } from "./pay-sheet";
import { formatThaiDate } from "@/domain/thai-date";
import { maskPromptPayId } from "@/domain/promptpay-id";

const PHONE_MASK = maskPromptPayId({ kind: "phone", value: "0812344821" }); // "xxx-xxx-4821"
const NATIONAL_ID_MASK = maskPromptPayId({ kind: "national-id", value: "1101700230708" }); // "x-xxxx-xxxx0-70-8"

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn(), back: vi.fn() }) }));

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
