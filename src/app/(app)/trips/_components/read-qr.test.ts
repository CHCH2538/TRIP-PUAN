import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";

const readBarcodes = vi.fn();
const prepareZXingModule = vi.fn();
vi.mock("zxing-wasm/reader", () => ({ readBarcodes: (...a: unknown[]) => readBarcodes(...a), prepareZXingModule: (...a: unknown[]) => prepareZXingModule(...a), ZXING_WASM_VERSION: "9.9.9" }));

const { pickPromptPayQr, readQrInBrowser } = await import("./read-qr");

// Generated sample payloads only, with the obviously fake IDs the other PromptPay tests use.
const mine = promptPayPayload(parsePromptPayId("0812345678")!);
const image = (bytes = 10, type = "image/png") => new File([new Uint8Array(bytes)], "qr.png", { type });

describe("pickPromptPayQr", () => {
  it("takes the PromptPay receive code, even when another QR comes first", () => {
    expect(pickPromptPayQr(["https://example.com", mine])).toMatchObject({ ok: true, payload: mine, id: { value: "0812345678" }, hadAmount: false });
  });

  it("says why when no QR is a PromptPay receive code, and no-qr when there is none", () => {
    expect(pickPromptPayQr(["https://example.com"])).toEqual({ ok: false, reason: "not-payment" });
    expect(pickPromptPayQr([])).toEqual({ ok: false, reason: "no-qr" });
  });
});

describe("readQrInBrowser", () => {
  it("loads the reader's WebAssembly from this app, never a CDN, and reads the picture on the device", async () => {
    readBarcodes.mockResolvedValueOnce([{ isValid: true, text: mine }]);
    expect(await readQrInBrowser(image())).toMatchObject({ ok: true, id: { value: "0812345678" } });
    const { overrides } = prepareZXingModule.mock.calls[0]![0] as { overrides: { locateFile: (p: string, prefix: string) => string } };
    expect(overrides.locateFile("zxing_reader.wasm", "https://cdn.jsdelivr.net/x/")).toBe("/api/qr-reader?v=9.9.9");
  });

  it("refuses a file that isn't a picture or is far too big, without decoding it", async () => {
    readBarcodes.mockClear();
    expect(await readQrInBrowser(image(10, "application/pdf"))).toEqual({ ok: false, reason: "no-qr" });
    expect(await readQrInBrowser(image(16 * 1024 * 1024))).toEqual({ ok: false, reason: "no-qr" });
    expect(readBarcodes).not.toHaveBeenCalled();
  });

  it("says it couldn't read the picture when the reader fails", async () => {
    readBarcodes.mockRejectedValueOnce(new Error("decode"));
    expect(await readQrInBrowser(image())).toEqual({ ok: false, reason: "damaged" });
  });
});

describe("the reader's code", () => {
  it("loads only when a picture is read, never with the page (SUC-107)", () => {
    const source = readFileSync(new URL("./read-qr.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^import[^;]*from "zxing-wasm/m);
    expect(source).toContain('import("zxing-wasm/reader")');
  });
});
