import { collectionName } from "@/domain/collection-name";
import { groupCollectionName } from "@/domain/group-disclosure";
import { formatThaiDate } from "@/domain/thai-date";
import { format } from "@/strings";
import { getRawRequestStrings } from "@/server/locale";

type CollectionShareTextInput = {
  /** The name as typed, or null for the default one. */
  name: string | null;
  number: number;
  /** Members who owe on it (exempt Members left out). */
  owingCount: number;
  dueDate: string;
  payUrl: string;
};

/**
 * The Collection notice for the LINE group (C2), as the share link's text: name, due date and the pay
 * link. No amount (SUC-77): the link shows each Member their own. The name follows the group rule
 * (SUC-64): with one Member owing it is the default name, decided here and not by the caller.
 */
export function collectionShareText({ name, number, owingCount, dueDate, payUrl }: CollectionShareTextInput): string {
  const strings = getRawRequestStrings();
  const shown = collectionName(groupCollectionName(name, owingCount), number, strings);
  return format(strings.collections.share.text, { name: shown, date: formatThaiDate(dueDate), url: payUrl });
}
