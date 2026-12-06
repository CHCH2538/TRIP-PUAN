/**
 * A Collection's name on screen (SUC-30). An untyped name is stored as null and shown as the default,
 * "เก็บเงินรอบที่ {number}" / "Collection {number}", in the viewer's language. Older rows may hold the Thai
 * default as text; that counts as the default too. A name someone typed is shown as typed.
 */
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import type { Strings } from "@/strings";

/** False for no name, or the Thai default for this Collection's number. */
export function hasOwnCollectionName(name: string | null | undefined, number: number): boolean {
  const typed = name?.trim();
  return Boolean(typed) && typed !== format(getStrings().collections.defaultName, { number });
}

export function collectionName(name: string | null | undefined, number: number, strings: Strings): string {
  return hasOwnCollectionName(name, number) ? name!.trim() : format(strings.collections.defaultName, { number });
}
