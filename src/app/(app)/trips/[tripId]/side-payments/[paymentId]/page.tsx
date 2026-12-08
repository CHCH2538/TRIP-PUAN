import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { formatTime } from "@/domain/dates";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getPayeeAccountChangedFor } from "@/server/data/account-promptpay";
import { getSidePaymentFor } from "@/server/data/side-payment-views";
import { getLocale, getRequestStrings } from "@/server/locale";
import { cancelSidePaymentAction, confirmSidePaymentAction, markSentAction, notReceivedAction, soloConfirmAction, undoSentAction } from "../actions";
import { PaymentView, type PaymentActions } from "../_components/payment-view";
import { paymentPath, sidePaymentsPath } from "../paths";
import { sidePaymentDetailsOf } from "../pay-details";

// SUC-85 one Side payment: the sender pays and marks it sent, the receiver (or whoever confirms for a Name-only
// receiver) confirms. For those people only; anyone else gets "not found". Read per request: the sender's QR
// carries the receiver's PromptPay, so nothing here is cached. The amount in the QR is the stored one, read from
// the database by getSidePaymentFor: nothing in the URL or a form can set it. `?confirmed=1` and `?cancelled=1`
// show the one-time toasts the actions redirect with.
export default async function SidePaymentPage({ params, searchParams }: PageProps<"/trips/[tripId]/side-payments/[paymentId]">) {
  const locale = await getLocale();
  const { tripId, paymentId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(paymentPath(tripId, paymentId));
  const ctx = await getDataContext();
  const payment = await getSidePaymentFor(ctx, tripId, paymentId);
  if (!payment) notFound();

  const today = bangkokToday();
  const isSender = payment.viewerRole === "sender";
  const open = payment.canAct && (payment.status === "to_pay" || payment.status === "sent");
  const details = isSender && open ? await sidePaymentDetailsOf(ctx, tripId, payment.receiver.memberId, payment.amountSatang, today) : undefined;
  const accountChanged = isSender && open ? await getPayeeAccountChangedFor(ctx, tripId, payment.receiver.memberId, today) : null;

  const actions: PaymentActions = {
    ...(open && isSender && payment.status === "to_pay" ? { markSent: markSentAction.bind(null, tripId) } : {}),
    ...(open && isSender && payment.status === "sent" ? { undoSent: undoSentAction.bind(null, tripId) } : {}),
    ...(open && payment.status === "to_pay" ? { cancel: cancelSidePaymentAction.bind(null, tripId) } : {}),
    ...(open && isSender && payment.solo ? { soloConfirm: soloConfirmAction.bind(null, tripId) } : {}),
    ...(open && payment.mayConfirm && payment.status === "sent" ? { confirm: confirmSidePaymentAction.bind(null, tripId), notReceived: notReceivedAction.bind(null, tripId) } : {}),
  };
  const toast = query.confirmed === "1" ? "confirmed" : query.cancelled === "1" ? "cancelled" : null;
  const t = getRequestStrings().sidePayments;

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.title} backHref={isSender ? sidePaymentsPath(tripId) : tripPath} />
      <PaymentView
        data={{
          paymentId: payment.paymentId,
          step: payment.step,
          status: payment.status,
          role: payment.viewerRole,
          mayConfirm: payment.mayConfirm,
          senderName: payment.sender.displayName,
          receiverName: payment.receiver.displayName,
          amountSatang: payment.amountSatang,
          items: payment.items.map((i) => ({ sideExpenseId: i.sideExpenseId, title: i.title, satang: i.satang })),
          notReceived: payment.notReceivedAt !== null,
          canAct: payment.canAct,
          solo: payment.solo,
          confirmedSole: payment.confirmedSole,
          cancelledBySettlement: payment.cancelledBySettlement,
          confirmedWhen: payment.confirmedAt ? formatTime(payment.confirmedAt, today, locale) : null,
        }}
        details={details}
        accountChanged={accountChanged ?? undefined}
        actions={actions}
        toast={toast}
        chooseHref={sidePaymentsPath(tripId)}
        homeHref={tripPath}
      />
    </main>
  );
}
