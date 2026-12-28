// The names a Pool log row uses, apart from the list itself: a Balance and the Change history use them too, and
// don't need the list's Slip eyes (SUC-117).
import { hasOwnCollectionName } from "@/domain/collection-name";
import { format, type getStrings } from "@/strings";
import type { PoolLogMemberRef } from "./types";

type Strings = ReturnType<typeof getStrings>;

/** "นุ่น" or "นุ่น (ฉัน)". */
export function memberName(member: PoolLogMemberRef, t: Strings["poolLog"]): string {
  return member.isViewer ? format(t.viewer, { name: member.displayName }) : member.displayName;
}

/** A Collection's own name, only when it is not the default "เก็บเงินรอบที่ n" (SUC-30: in any language). */
export function customCollectionName(collection: { collectionNumber: number; name: string }): string | null {
  return hasOwnCollectionName(collection.name, collection.collectionNumber) ? collection.name : null;
}
