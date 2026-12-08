import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import type { QrReadResult, ReadQr } from "./promptpay-entry";

/**
 * The browser side of SUC-48: decode the QR in a picked picture on the device, then check it is a
 * PromptPay receive-money QR. The picture is never uploaded or kept; only the QR's text goes to the
 * server, which parses it again itself. The reader's WebAssembly comes from our own server.
 * The reader's code loads only when a picture is picked, so the pages that offer it stay light (SUC-107).
 */

/** A phone screenshot is a few MB at most; anything far bigger isn't a QR picture worth decoding. */
const MAX_BYTES = 15 * 1024 * 1024;

type Reader = typeof import("zxing-wasm/reader");

let ready: Promise<Reader> | null = null;

function loadReader(): Promise<Reader> {
  ready ??= import("zxing-wasm/reader")
    .then(async (reader) => {
      await reader.prepareZXingModule({
        // The library's default fetches the WebAssembly from a CDN: never.
        overrides: {
          locateFile: (path: string, prefix: string) =>
            path.endsWith(".wasm") ? `/api/qr-reader?v=${reader.ZXING_WASM_VERSION}` : prefix + path,
        },
        fireImmediately: true,
      });
      return reader;
    })
    .catch((error: unknown) => {
      ready = null;
      throw error;
    });
  return ready;
}

/** The first QR in the picture that is a PromptPay receive code wins; otherwise the first refusal. */
export function pickPromptPayQr(texts: readonly string[]): QrReadResult {
  let refusal: QrReadResult | null = null;
  for (const text of texts) {
    const read = readPromptPayQr(text);
    if (read.ok) return { ok: true, payload: text, id: read.id, hadAmount: read.hadAmount };
    refusal ??= { ok: false, reason: read.reason };
  }
  return refusal ?? { ok: false, reason: "no-qr" };
}

export const readQrInBrowser: ReadQr = async (file) => {
  if (!file.type.startsWith("image/") || file.size > MAX_BYTES) return { ok: false, reason: "no-qr" };
  try {
    const { readBarcodes } = await loadReader();
    const found = await readBarcodes(file, { formats: ["QRCode"], maxNumberOfSymbols: 4, tryHarder: true });
    return pickPromptPayQr(found.filter((f) => f.isValid).map((f) => f.text));
  } catch {
    // The reader couldn't load or decode: say it couldn't be read (the message offers typing instead).
    return { ok: false, reason: "damaged" };
  }
};
