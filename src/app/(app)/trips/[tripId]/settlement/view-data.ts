import "server-only";
import { settlementClosedCard, settlementProgressCard, settlementStartedCard, type FlexShareMessage } from "@/domain/share-cards";
import type { TripColors } from "@/domain/trip-theme";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { payeeReceivingMethodOf } from "@/server/data/account-promptpay";
import type { MutationContext } from "@/server/data/mutation";
import type { SettlementTransferView } from "@/server/data/settlement";
import { qrSvg } from "@/server/qr-svg";
import type { ReceiverAccount } from "../../_components/receiver-details";
import { revealPayeeAccountAction } from "./actions";
import type { PayDetails } from "./_components/pay-card";
import { isMine, type SettlementQr, type SettlementStatus, type SettlementTransfer } from "./_components/types";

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

/** A masked Receiving method as the payer's card carries it: the last 4 digits, the bank, the shortened name. */
const receiverAccountOf = (method: MaskedReceivingMethod): ReceiverAccount =>
  method.kind === "bank"
    ? { kind: "bank", bankCode: method.account.bankCode, last4: method.account.last4, shortName: method.account.shortName }
    : { kind: "promptpay", last4: method.last4 };

/**
 * SUC-87: how the viewer pays one transfer, for a page. Undefined unless the viewer is its payer and it
 * is not yet received; call it only for a started Settlement on a Trip that still takes payments.
 *
 * Masked values only (ADR 0008 §7.1). To a Member: their Receiving method in use, read through the gate
 * (payeeReceivingMethodOf), with the show / copy action bound to them unless their PromptPay is paid by
 * QR only. Into the Pool wallet: the Trip account the data layer already gave this payer a QR for, by QR
 * only. The QR is the picture getSettlementFor's own gate allowed, never a payload.
 */
export async function payDetailsOf(ctx: Pick<MutationContext, "actor" | "db">, tripId: string, t: SettlementTransferView, today: string): Promise<PayDetails | undefined> {
  if (t.status === "received" || !isMine(t.from)) return undefined;
  const qr = t.qr ? qrSvg(t.qr.payload) : undefined;
  if (t.to.kind === "pool") return t.qr && qr ? { account: { kind: "promptpay", last4: t.qr.masked.slice(-4) }, qrSvg: qr } : undefined;
  const memberId = t.to.memberId;
  const payee = await payeeReceivingMethodOf(ctx, tripId, memberId, today);
  if (!payee) return { account: null };
  const { method } = payee;
  const copies = method.kind === "bank" || method.idKind !== "national-id";
  return {
    account: receiverAccountOf(method),
    ...(qr && method.kind === "promptpay" && { qrSvg: qr }),
    ...(copies && { revealAction: revealPayeeAccountAction.bind(null, tripId, memberId) }),
  };
}

/** payDetailsOf for every transfer the viewer still pays, by transfer ID (the Trip home's cards). */
export async function payDetailsFor(
  ctx: Pick<MutationContext, "actor" | "db">,
  tripId: string,
  transfers: readonly SettlementTransferView[],
  today: string,
): Promise<Record<string, PayDetails>> {
  const all = await Promise.all(transfers.map(async (t) => [t.transferId, await payDetailsOf(ctx, tripId, t, today)] as const));
  return Object.fromEntries(all.filter((entry): entry is readonly [string, PayDetails] => entry[1] !== undefined));
}

/** LINE's share link for where the picker can't open: the card's own words, then the link. */
export const shareHrefOf = (card: FlexShareMessage, url: string): string => `https://line.me/R/share?text=${encodeURIComponent(`${card.altText}\n${url}`)}`;

/**
 * What a Member shares to the group from the Trip home (SUC-42 C6, C7), from the transfers the page
 * already read: only their statuses, so no amount, total, Balance or name can reach a card (SUC-77).
 *   - nothing to transfer: C7b (everyone is already square; the rule is in settlementStartedCard)
 *   - Settling, nothing received yet: C6; otherwise C7a
 *   - Closed: C7b once every transfer is received; with some still open it never says "all settled", so C7a
 */
export function settlementShareFor(input: {
  phase: "settling" | "closed";
  tripName: string;
  colors: TripColors;
  statuses: readonly SettlementStatus[];
  /** C6 and C7a open the Settlement; C7b opens the Trip home. */
  urls: { settlement: string; trip: string };
}): { messages: FlexShareMessage[]; fallbackUrl: string } {
  const { tripName, colors, urls } = input;
  const totalCount = input.statuses.length;
  const doneCount = input.statuses.filter((s) => s === "received").length;
  let card: FlexShareMessage;
  let url = urls.settlement;
  if (totalCount === 0 || (input.phase === "closed" && doneCount === totalCount)) {
    url = urls.trip;
    card = settlementClosedCard({ tripName, colors, url });
  } else if (input.phase === "settling" && doneCount === 0) {
    card = settlementStartedCard({ tripName, colors, transferCount: totalCount, url });
  } else {
    card = settlementProgressCard({ tripName, colors, doneCount, totalCount, url });
  }
  return { messages: [card], fallbackUrl: shareHrefOf(card, url) };
}
