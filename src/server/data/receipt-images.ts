import "server-only";
import { sampleImage } from "@/walk/sample-image";

/**
 * Where Receipt photos live (SUC-21): the private bucket shared with Slips (schema.ts BUCKETS), one file per Receipt under its own
 * ID (a replaced Receipt gets a new ID). Only the server API key reaches it. Tests pass an in-memory store.
 */
export type ReceiptImages = {
  put(fileId: string, jpeg: Uint8Array): Promise<void>;
  /** The image, or null when there is none. */
  get(fileId: string): Promise<Uint8Array | null>;
  /** Removes the image; a missing one is fine. */
  remove(fileId: string): Promise<void>;
};


export function appwriteReceiptImages(): ReceiptImages {
  return {
    async put() {},
    async get() {
      return sampleImage();
    },
    async remove() {},
  };
}
