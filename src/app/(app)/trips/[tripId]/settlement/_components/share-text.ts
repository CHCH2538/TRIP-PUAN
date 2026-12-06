import { format } from "@/strings";
import type { SettlementTransfer } from "./types";
import { getRawRequestStrings } from "@/server/locale";

/**
 * C7 Settlement progress, as the text a Member shares to the group (LINE's share URL, or LIFF with a
 * text message until the C7 Flex card is designed). Counts only: no amount and no Member, so it never
 * gives away anyone's Balance or transfer (owner rule, share.ts).
 */
export function settlementProgressShareText({ tripName, transfers, url }: { tripName: string; transfers: readonly SettlementTransfer[]; url: string }): string {
  const t = getRawRequestStrings().settlement.share;
  const done = transfers.filter((x) => x.status === "received").length;
  const total = transfers.length;
  return format(done === total ? t.textDone : t.text, { trip: tripName, done, total, url });
}
