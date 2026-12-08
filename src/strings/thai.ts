import type { Strings } from ".";
import { th } from "./th";

/**
 * The whole Thai catalogue: the same as `getStrings()` from `@/strings` with no argument, without the
 * other languages. Server code only: code that can reach the browser imports the Thai area it needs from
 * `@/strings/th/<area>` and reads the reader's language with `useText()` (SUC-108).
 */
export function getStrings(): Strings {
  return th;
}
