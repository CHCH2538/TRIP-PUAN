import "server-only";
import { formatDayTime } from "@/domain/dates";
import type { MutationContext } from "@/server/data/mutation";
import { getWaitingReceivingAccountFor } from "@/server/data/pool-wallets";
import { format, type Strings } from "@/strings";
import type { Locale } from "@/strings/locale";

/** A moment as the SUC-62 copy writes it: always with the day, in Bangkok time. */
export const whenOf = formatDayTime;

/**
 * The toast after changing the Trip account (`accountChanged` in the query, from actions.ts): "1" changed
 * now; "set" (SUC-86) the Trip's first, saved and in use at once; "waiting" (SUC-62) saved, with when the
 * new account starts, read from the Trip itself.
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
  // SUC-86: the Trip's first Trip account. In use at once: the saved toast only, never a wait.
  if (flag === "set") return strings.receivingAccount.change.toastSet;
  if (flag !== "waiting") return null;
  const waiting = await getWaitingReceivingAccountFor(ctx, tripId);
  return waiting ? format(strings.receivingAccount.change.toastWaiting, { when: whenOf(waiting.effectiveAt, locale) }) : null;
}
