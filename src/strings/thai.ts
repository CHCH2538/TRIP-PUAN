import type { Strings } from ".";
import { th } from "./th";

/**
 * The Thai catalogue, for code that can reach the browser (SUC-30): the same as `getStrings()` from
 * `@/strings` with no argument, without bundling every catalogue. Client components read the reader's
 * language with `useStrings()`; this is only for a Thai default.
 */
export function getStrings(): Strings {
  return th;
}
