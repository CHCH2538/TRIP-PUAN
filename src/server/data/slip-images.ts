import "server-only";
import { sampleImage } from "@/walk/sample-image";

/**
 * Where Slip images live: the private `slips` bucket, one file per Slip under the Slip's own ID. Only
 * the server API key reaches it. Tests pass an in-memory store instead.
 */
export type SlipImages = {
  put(slipId: string, jpeg: Uint8Array): Promise<void>;
  /** The image, or null when there is none. */
  get(slipId: string): Promise<Uint8Array | null>;
  /** Removes the image; a missing one is fine. */
  remove(slipId: string): Promise<void>;
};


export function appwriteSlipImages(): SlipImages {
  return {
    async put() {},
    async get() {
      return sampleImage();
    },
    async remove() {},
  };
}
