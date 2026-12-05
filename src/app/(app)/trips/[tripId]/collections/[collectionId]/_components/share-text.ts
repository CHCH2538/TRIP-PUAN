import { formatThaiDate } from "@/domain/thai-date";
import { format } from "@/strings";
import { getRequestStrings } from "@/server/locale";

/**
 * The Collection notice for the LINE group (C2), as the share link's text: name, due date and the pay
 * link. No amount (SUC-77): the link shows each Member their own.
 */
export function collectionShareText({ name, dueDate, payUrl }: { name: string; dueDate: string; payUrl: string }): string {
  return format(getRequestStrings().collections.share.text, { name, date: formatThaiDate(dueDate), url: payUrl });
}
