import "server-only";
import type { Satang } from "@/domain/money";
import { settlementClosedCard, settlementProgressCard, settlementStartedCard, type FlexShareMessage } from "@/domain/share-cards";
import type { TripColors } from "@/domain/trip-theme";
import type { SettlementTransferView } from "@/server/data/settlement";
import { qrSvg } from "@/server/qr-svg";
import type { SettlementQr, SettlementStatus, SettlementTransfer } from "./_components/types";

// The data layer's Settlement in the shape of the designer's screens (SUC-27, #155). The calculation
// is not bent: this only adds links and turns the QR payload into its SVG.

export const settlementPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/settlement`;

export const transferHref = (tripId: string, transferId: string) => `${settlementPath(tripId)}?transfer=${encodeURIComponent(transferId)}`;

/** One transfer for the screens: everything but the QR, which only the payer's sheet gets (qrOf). */
export function uiTransferOf(tripId: string, t: SettlementTransferView): SettlementTransfer {
  return {
    transferId: t.transferId,
    from: t.from,
    to: t.to,
    satang: t.satang,
    status: t.status,
    ...(t.sentAt && { sentAt: t.sentAt }),
    ...(t.receivedAt && { receivedAt: t.receivedAt }),
    ...(t.onBehalf && { onBehalf: t.onBehalf }),
    ...(t.receivedOnBehalf && { receivedOnBehalf: t.receivedOnBehalf }),
    receiverHasPromptPay: t.receiverHasPromptPay,
    href: transferHref(tripId, t.transferId),
  };
}

/**
 * The payer's QR, made on the server for this request only: the data layer gives a payload only to the
 * payer, through SUC-38's gate (or the Pool wallet's account). Never cached, never logged.
 */
export const qrOf = (t: SettlementTransferView): SettlementQr | undefined => (t.qr ? { svg: qrSvg(t.qr.payload), masked: t.qr.masked } : undefined);

/** LINE's share link for where the picker can't open: the card's own words, then the link. */
export const shareHrefOf = (card: FlexShareMessage, url: string): string => `https://line.me/R/share?text=${encodeURIComponent(`${card.altText}\n${url}`)}`;

/**
 * What a Member shares to the group from the Trip home (SUC-42 C6, C7), from the transfers the page
 * already read: only their statuses, so no amount, Balance or name can reach a card.
 *   - nothing to transfer: C7b (everyone is already square; the rule is in settlementStartedCard)
 *   - Settling, nothing received yet: C6; otherwise C7a
 *   - Closed: C7b once every transfer is received; with some still open it never says "all settled", so C7a
 */
export function settlementShareFor(input: {
  phase: "settling" | "closed";
  tripName: string;
  colors: TripColors;
  /** The Trip's total spent: one figure for the whole group. */
  totalSpentSatang: Satang;
  /** The Trip's Members (the home's memberCount); the cards leave the total out below 3 (M6). */
  memberCount: number;
  statuses: readonly SettlementStatus[];
  /** C6 and C7a open the Settlement; C7b opens the Trip home. */
  urls: { settlement: string; trip: string };
}): { messages: FlexShareMessage[]; fallbackUrl: string } {
  const { tripName, colors, totalSpentSatang, memberCount, urls } = input;
  const totalCount = input.statuses.length;
  const doneCount = input.statuses.filter((s) => s === "received").length;
  let card: FlexShareMessage;
  let url = urls.settlement;
  if (totalCount === 0 || (input.phase === "closed" && doneCount === totalCount)) {
    url = urls.trip;
    card = settlementClosedCard({ tripName, colors, totalSpentSatang, memberCount, url });
  } else if (input.phase === "settling" && doneCount === 0) {
    card = settlementStartedCard({ tripName, colors, totalSpentSatang, memberCount, transferCount: totalCount, url });
  } else {
    card = settlementProgressCard({ tripName, colors, doneCount, totalCount, url });
  }
  return { messages: [card], fallbackUrl: shareHrefOf(card, url) };
}
