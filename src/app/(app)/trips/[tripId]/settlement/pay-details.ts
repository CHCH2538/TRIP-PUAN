import "server-only";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { payeeReceivingMethodOf } from "@/server/data/account-promptpay";
import type { MutationContext } from "@/server/data/mutation";
import { tripBankAccountInSettlementOf, type SettlementTransferView } from "@/server/data/settlement";
import type { LoadQrAction, ReceiverAccount, RevealAccountAction } from "../../_components/receiver-details";
import { loadPayQrAction, revealPayeeAccountAction, revealPoolAccountAction } from "./actions";
import { isMine } from "./_components/types";

// SUC-87: what a page may carry about the receivers the viewer pays (ADR 0008 §7). Its own module, beside
// view-data.ts, because it binds the show / copy action and actions.ts already imports view-data.ts.

/**
 * How to pay one transfer's receiver (SUC-87), made on the server for the payer only and only while the
 * transfer can still be paid. Masked values and two actions: never a whole number, a whole account name
 * or a QR (ADR 0008 §7).
 */
export type PayDetails = {
  /** Null: the receiver has nothing on file. */
  account: ReceiverAccount | null;
  /** PromptPay: fetches the QR with this transfer's exact amount, on the tap of "บันทึก QR". */
  qrAction?: LoadQrAction;
  /** Left out where the number is never copied (a PromptPay paid by QR only). */
  revealAction?: RevealAccountAction;
};

/** A masked Receiving method as the payer's card carries it: the last 4 digits, the bank, the shortened name. */
export const receiverAccountOf = (method: MaskedReceivingMethod): ReceiverAccount =>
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
 * only; or, when the Trip account is a bank account (SUC-86), its masked details read through the
 * payer's own gate (tripBankAccountInSettlementOf), with the show / copy action bound to this Trip.
 *
 * No QR, as payload or as picture: a QR holds the whole PromptPay ID, and only the transfer a payer
 * opens has one in its page (S15). Where getSettlementFor's own gate allowed one, the action that
 * fetches the picture on the tap of "บันทึก QR" is bound to this transfer instead.
 */
export async function payDetailsOf(ctx: Pick<MutationContext, "actor" | "db">, tripId: string, t: SettlementTransferView, today: string): Promise<PayDetails | undefined> {
  if (t.status === "received" || !isMine(t.from)) return undefined;
  const qrAction = t.qr ? loadPayQrAction.bind(null, tripId, t.transferId) : undefined;
  if (t.to.kind === "pool") {
    if (t.qr && qrAction) return { account: { kind: "promptpay", last4: t.qr.last4 }, qrAction };
    const bank = await tripBankAccountInSettlementOf(ctx, tripId, today);
    return bank ? { account: receiverAccountOf({ kind: "bank", account: bank }), revealAction: revealPoolAccountAction.bind(null, tripId) } : undefined;
  }
  const memberId = t.to.memberId;
  const payee = await payeeReceivingMethodOf(ctx, tripId, memberId, today);
  if (!payee) return { account: null };
  const { method } = payee;
  const copies = method.kind === "bank" || method.idKind !== "national-id";
  return {
    account: receiverAccountOf(method),
    ...(qrAction && method.kind === "promptpay" && { qrAction }),
    ...(copies && { revealAction: revealPayeeAccountAction.bind(null, tripId, memberId) }),
  };
}
