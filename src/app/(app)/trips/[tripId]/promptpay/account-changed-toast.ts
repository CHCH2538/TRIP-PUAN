import "server-only";
import { formatTime } from "@/domain/dates";
import type { MutationContext } from "@/server/data/mutation";
import { getWaitingReceivingAccountFor } from "@/server/data/pool-wallets";
import { format, type Strings } from "@/strings";
import type { Locale } from "@/strings/locale";

/**
 * A moment as the SUC-62 copy writes it: always with the day, in Bangkok time ("6 ธ.ค. 14:30 น.",
 * "6 Dec, 14:30"). formatTime leaves the day out only on `today`, so none is given.
 */
export const whenOf = (iso: string, locale: Locale) => formatTime(iso, "", locale);

/**
 * The toast after changing the receiving account (`accountChanged` in the query, from actions.ts): "1"
 * changed now; "waiting" (SUC-62) saved, with when the new account starts, read from the Trip itself.
 * Null for anything else, or when nothing waits any more.
 */
export async function accountChangedToast(
  ctx: Pick<MutationContext, "actor" | "db">,
  tripId: string,
  flag: string | string[] | undefined,
  strings: Strings,
  locale: Locale,
): Promise<string | null> {
  if (flag === "1") return strings.receivingAccount.change.toast;
  if (flag !== "waiting") return null;
  const waiting = await getWaitingReceivingAccountFor(ctx, tripId);
  return waiting ? format(strings.receivingAccount.change.toastWaiting, { when: whenOf(waiting.effectiveAt, locale) }) : null;
}
