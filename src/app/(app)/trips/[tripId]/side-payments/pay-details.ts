import "server-only";
import { payeeReceivingMethodOf } from "@/server/data/account-promptpay";
import type { MutationContext } from "@/server/data/mutation";
import type { Satang } from "@/domain/money";
import { qrSvg } from "@/server/qr-svg";
import { revealPayeeAccountAction } from "../settlement/actions";
import { receiverAccountOf } from "../settlement/pay-details";
import type { PaymentDetails } from "./_components/payment-view";

/**
 * How the sender pays one Side payment (SUC-85, ADR 0010 section 3): the receiver's Personal account, masked, and for
 * PromptPay the QR for the stored total. Read through the one gate (payeeRowFor), which lets the sender in only
 * while the Side payment is to_pay or sent. No new way to an account: a null from the gate is "nothing on file".
 * A PromptPay that is a national ID is paid by QR only (no copy). The whole number comes from the show / copy
 * action, which runs the same gate again.
 */
export async function sidePaymentDetailsOf(
  ctx: Pick<MutationContext, "actor" | "db">,
  tripId: string,
  receiverMemberId: string,
  satang: Satang,
  today: string,
): Promise<PaymentDetails> {
  const view = await payeeReceivingMethodOf(ctx, tripId, receiverMemberId, today, satang);
  if (!view) return { account: null };
  const { method } = view;
  const copies = method.kind === "bank" || method.idKind !== "national-id";
  return {
    account: receiverAccountOf(method),
    ...(method.kind === "promptpay" && view.payload ? { qr: { svg: qrSvg(view.payload), masked: method.masked } } : {}),
    ...(copies ? { revealAction: revealPayeeAccountAction.bind(null, tripId, receiverMemberId) } : {}),
  };
}
