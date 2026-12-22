import "server-only";
import sharp from "sharp";

/** THROWAWAY: one plain picture for every sample Slip and Receipt. */
export async function sampleImage(): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#dfe7e2"/><rect x="60" y="80" width="600" height="1120" fill="#fff"/><rect x="120" y="180" width="480" height="60" fill="#8aa"/><rect x="120" y="300" width="360" height="30" fill="#bcc"/><rect x="120" y="360" width="420" height="30" fill="#bcc"/><rect x="240" y="800" width="240" height="240" fill="#333"/></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).jpeg().toBuffer());
}
