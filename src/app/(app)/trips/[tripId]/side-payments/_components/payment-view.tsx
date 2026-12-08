"use client";

import { useActionState, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Send } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { PromptPayQR } from "@/components/tp/promptpay-qr";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { formatBaht, type Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { format } from "@/strings/format";
import { AccountChangedNotice, type AccountChangedNoticeProps } from "../../../_components/receiving-account";
import { ReceiverDetails, SaveQrButton, type ReceiverAccount, type RevealAccountAction } from "../../../_components/receiver-details";
import type { SidePaymentAction, SidePaymentActionResult } from "../actions";
import { useText } from "@/strings/text";
import { limits as thLimits } from "@/strings/th/limits";
import { pay as thPay } from "@/strings/th/pay";
import { settlement as thSettlement } from "@/strings/th/settlement";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";
import { sidePayments as thSidePayments } from "@/strings/th/side-payments";

export type PaymentData = {
  paymentId: string;
  step: number;
  status: "to_pay" | "sent" | "confirmed" | "cancelled";
  role: "sender" | "receiver" | "on_behalf";
  /** The viewer may confirm: the receiver, or whoever confirms for a Name-only receiver. */
  mayConfirm: boolean;
  senderName: string;
  receiverName: string;
  amountSatang: Satang;
  items: Array<{ sideExpenseId: string; title: string; satang: Satang }>;
  /** The receiver said the money has not come in, and it is back to "ยังไม่โอน". */
  notReceived: boolean;
  /** The Trip takes changes and the Settlement has not started. */
  canAct: boolean;
  /** The sender is the one who may confirm, as nobody else can for a Name-only receiver (SUC-82 solo). */
  solo: boolean;
  /** Confirmed by the sender alone: the line under the pill. `confirmedWhen` is the time as the page formatted it. */
  confirmedSole: boolean;
  confirmedWhen: string | null;
  /** The Settlement started before it was confirmed: it reads as cancelled, with a notice for both sides. */
  cancelledBySettlement: boolean;
};

/** How the sender pays: SUC-87's receiver card. Masked values only; the whole number comes from the show / copy action. */
export type PaymentDetails = { account: ReceiverAccount | null; revealAction?: RevealAccountAction; qr?: { svg: string; masked: MaskedPromptPayId } };

export type PaymentActions = {
  markSent?: SidePaymentAction;
  undoSent?: SidePaymentAction;
  cancel?: SidePaymentAction;
  confirm?: SidePaymentAction;
  notReceived?: SidePaymentAction;
  /** The sender's one button when `solo`: "sent" and the confirm. */
  soloConfirm?: SidePaymentAction;
};

const none: SidePaymentAction = async () => ({ ok: false, error: "failed" });

/** What a refusal says. `changed` has no line of its own: the page is read again and the generic one shows. */
function useRefusalLine(result: SidePaymentActionResult | null, senderName: string): string | null {
  const t = {
    sidePayments: useText("sidePayments", thSidePayments),
    limits: useText("limits", thLimits),
    sideExpenses: useText("sideExpenses", thSideExpenses),
    pay: useText("pay", thPay),
  };
  if (!result || result.ok) return null;
  switch (result.error) {
    case "settlement_started":
      return t.sidePayments.choose.settlementStarted;
    case "sent":
      // The receiver tried to cancel a payment the sender has already marked as sent.
      return format(t.sidePayments.cancel.refusedSent, { name: senderName });
    case "rate_limited":
      return t.limits.tryLater;
    case "forbidden":
      return t.sideExpenses.forbidden;
    default:
      return t.sideExpenses.failed;
  }
}

function Hidden({ data }: { data: PaymentData }) {
  return (
    <>
      <input type="hidden" name="paymentId" value={data.paymentId} />
      <input type="hidden" name="step" value={data.step} />
    </>
  );
}

function Items({ data, line }: { data: PaymentData; line: string | null }) {
  const t = useText("sidePayments", thSidePayments).pay;
  return (
    <section className="mt-space-5 border-t-2 border-ink pt-3">
      <h2 className="m-0 text-section">{t.itemsTitle}</h2>
      <ul className="m-0 mt-2 list-none p-0">
        {data.items.map((item) => (
          <li key={item.sideExpenseId} className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-1">
            <span className="min-w-0 truncate text-body">{item.title}</span>
            <Amount satang={item.satang} size="inline" className="shrink-0 text-body font-semibold" />
          </li>
        ))}
      </ul>
      {line ? <p className="m-0 mt-2 text-small text-ink-muted text-pretty">{line}</p> : null}
    </section>
  );
}

/**
 * One Side payment (SUC-85). The sender: the receiver's card (SUC-87, unchanged), the bills in it, and "โอนให้{name}แล้ว"
 * (then a wait line and "ยกเลิก “โอนแล้ว”"), or "ยกเลิกการโอนนี้" while it is not sent. The receiver: the bills, the
 * cancel button while it is not sent, and the confirm sheet once it is. Every move sends the payment and the step
 * the screen showed; the server checks the rest again.
 */
export function PaymentView(props: {
  data: PaymentData;
  details?: PaymentDetails;
  accountChanged?: AccountChangedNoticeProps;
  actions: PaymentActions;
  /** The toast the move redirected with. */
  toast?: "confirmed" | "cancelled" | null;
  chooseHref: string;
  homeHref: string;
}) {
  const { data, details, actions } = props;
  const strings = { sidePayments: useText("sidePayments", thSidePayments), settlement: useText("settlement", thSettlement) };
  const t = strings.sidePayments;
  const router = useRouter();
  const [markState, mark, marking] = useActionState(actions.markSent ?? none, null);
  const [undoState, undo, undoing] = useActionState(actions.undoSent ?? none, null);
  const [cancelState, cancel, cancelling] = useActionState(actions.cancel ?? none, null);
  const [notState, notReceived, notReceiving] = useActionState(actions.notReceived ?? none, null);
  const [confirmState, confirm, confirming] = useActionState(actions.confirm ?? none, null);
  const [soloState, soloRun, soloing] = useActionState(actions.soloConfirm ?? none, null);
  const [toast, setToast] = useState(props.toast ?? null);
  const hideToast = useCallback(() => setToast(null), []);
  const [asking, setAsking] = useState(false);

  const isSender = data.role === "sender";
  const answer = [soloState, confirmState, notState, cancelState, undoState, markState].find((s) => s !== null) ?? null;
  const line = useRefusalLine(answer, data.senderName);
  const n = data.items.length;
  const hidden = <Hidden data={data} />;
  const open = data.canAct && (data.status === "to_pay" || data.status === "sent");
  // The sender closes their own: one button, one final step. Never for the receiver or anyone confirming for them.
  const soloOpen = isSender && data.solo && open && Boolean(actions.soloConfirm);

  const toastMessage =
    toast === "confirmed"
      ? format(t.confirm.toast, { n, name: isSender ? data.receiverName : data.senderName })
      : toast === "cancelled"
        ? isSender
          ? format(t.cancel.toastSender, { n })
          : t.cancel.toastReceiver
        : undefined;

  const pill =
    data.status === "confirmed" ? (
      <Pill variant="paid">{t.pay.confirmedPill}</Pill>
    ) : data.status === "sent" ? (
      <Pill variant="wait">{t.pay.sentPill}</Pill>
    ) : data.status === "to_pay" ? (
      <Pill variant="unpaid">{t.pay.notSent}</Pill>
    ) : null;

  // By role (designer): the sender pays, the receiver is paid by the sender, and a Member confirming for a Name-only receiver sees who sends to whom.
  const headline = isSender
    ? format(t.pay.to, { name: data.receiverName })
    : data.role === "receiver"
      ? format(strings.settlement.receive.from, { name: data.senderName })
      : format(strings.settlement.list.from, { from: data.senderName, to: data.receiverName });

  const head = (
    <div className="grid justify-items-center pt-1 text-center">
      <p className="m-0 text-[16px] leading-[1.4] font-bold">{headline}</p>
      <Amount satang={data.amountSatang} size="lg" className="mt-1" />
      {pill ? <div className="mt-2">{pill}</div> : null}
      {data.status === "confirmed" && data.confirmedSole && data.confirmedWhen ? (
        <p className="m-0 mt-1 text-small text-ink-muted">{format(t.solo.confirmedSub, { when: data.confirmedWhen })}</p>
      ) : null}
    </div>
  );

  let body;
  if (isSender) {
    const showDetails = open && details;
    body = (
      <>
        {props.accountChanged && showDetails ? <AccountChangedNotice {...props.accountChanged} bank={details?.account?.kind === "bank"} className="mb-3" /> : null}
        {data.notReceived && data.status === "to_pay" ? <Banner variant="info" title={format(t.pay.notReceived, { name: data.receiverName })} className="mb-3" /> : null}
        {head}
        {showDetails ? (
          <div className="mt-3.5 w-full text-left">
            {details.qr ? (
              <div className="grid justify-items-center">
                <PromptPayQR
                  svg={details.qr.svg}
                  label={format(strings.settlement.pay.qrLabel, { amount: formatBaht(data.amountSatang), name: data.receiverName })}
                  to={format(strings.settlement.pay.qrTo, { name: data.receiverName, masked: details.qr.masked })}
                />
                <SaveQrButton svg={details.qr.svg} fileName={`trip-puan-qr-${data.paymentId}.png`} className="mt-2" />
              </div>
            ) : null}
            <ReceiverDetails name={data.receiverName} satang={data.amountSatang} account={details.account} revealAction={details.revealAction} className={details.qr ? "mt-3" : undefined} />
          </div>
        ) : null}
        <Items data={data} line={data.status === "sent" ? format(t.pay.itemsLineWaiting, { n }) : data.status === "to_pay" ? t.pay.itemsLine : null} />
        {soloOpen ? (
          <>
            <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
              <Icon icon={Clock} className="mt-0.5 shrink-0" />
              {format(t.solo.note, { name: data.receiverName, n })}
            </p>
            <Button block icon={Send} className="mt-4" onClick={() => setAsking(true)}>
              {t.solo.button}
            </Button>
          </>
        ) : null}
        {open && data.status === "sent" && !soloOpen ? (
          <>
            <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-semibold">
              <Icon icon={Clock} className="mt-0.5 shrink-0" />
              {format(t.pay.waiting, { name: data.receiverName })}
            </p>
            {actions.undoSent ? (
              <form action={undo} className="mt-1">
                {hidden}
                <Button type="submit" variant="ghost" size="sm" busy={undoing} busyLabel={t.cancel.busy}>
                  {t.pay.undo}
                </Button>
              </form>
            ) : null}
          </>
        ) : null}
        {open && data.status === "to_pay" ? (
          <>
            {actions.markSent && !soloOpen ? (
              <form action={mark} className="mt-4">
                {hidden}
                <Button type="submit" block icon={Send} busy={marking} busyLabel={t.pay.sending}>
                  {format(t.pay.sent, { name: data.receiverName })}
                </Button>
              </form>
            ) : null}
            {actions.cancel ? (
              <form action={cancel} className="mt-3">
                {hidden}
                <p className="m-0 mb-1 text-small text-ink-muted text-pretty">{format(t.cancel.help, { n })}</p>
                <Button type="submit" variant="ghost" size="sm" busy={cancelling} busyLabel={t.cancel.busy}>
                  {t.cancel.button}
                </Button>
              </form>
            ) : null}
          </>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        {head}
        <Items data={data} line={data.status === "sent" ? format(t.pay.itemsLineWaiting, { n }) : null} />
        {open && data.status === "to_pay" && actions.cancel ? (
          <form action={cancel} className="mt-4">
            {hidden}
            <p className="m-0 mb-1 text-small text-ink-muted text-pretty">{format(t.cancel.receiverLine, { name: data.senderName })}</p>
            <Button type="submit" variant="secondary" block busy={cancelling} busyLabel={t.cancel.busy}>
              {format(t.cancel.receiverButton, { name: data.senderName })}
            </Button>
          </form>
        ) : null}
      </>
    );
  }

  const confirmOpen = !isSender && data.mayConfirm && open && data.status === "sent" && Boolean(actions.confirm);
  const onBehalf = strings.settlement.onBehalf;

  return (
    <>
      {data.cancelledBySettlement ? <Banner variant="info" title={t.settlementNotice} className="mb-3" /> : null}
      {body}
      {line && !confirmOpen && !(soloOpen && asking) ? <Banner live="alert" title={line} className="mt-3" /> : null}
      {soloOpen && asking ? (
        <Sheet
          open
          onOpenChange={(next) => !next && setAsking(false)}
          title={t.solo.confirmTitle}
          footer={
            <div className="grid gap-3">
              <form action={soloRun}>
                {hidden}
                <input type="hidden" name="from" value={data.status} />
                <Button type="submit" block icon={Check} busy={soloing} busyLabel={t.confirm.busy}>
                  {t.solo.confirm}
                </Button>
              </form>
              <Button variant="secondary" block onClick={() => setAsking(false)}>
                {strings.settlement.onBehalf.notYet}
              </Button>
            </div>
          }
        >
          <p className="m-0 text-body text-pretty">{format(t.solo.confirmBody, { amount: formatBaht(data.amountSatang), name: data.receiverName, n })}</p>
          <Amount satang={data.amountSatang} size="lg" className="mt-3" />
          {line ? <Banner live="alert" title={line} className="mt-3" /> : null}
        </Sheet>
      ) : null}
      {confirmOpen ? (
        <Sheet
          open
          onOpenChange={(next) => !next && router.replace(props.homeHref, { scroll: false })}
          title={
            asking
              ? format(onBehalf.confirmTitle, { name: data.receiverName })
              : data.role === "on_behalf"
                ? format(onBehalf.title, { name: data.receiverName })
                : format(t.confirm.title, { name: data.senderName })
          }
          footer={
            asking ? (
              <div className="grid gap-3">
                <form action={confirm}>
                  {hidden}
                  <Button type="submit" block icon={Check} busy={confirming} busyLabel={t.confirm.busy}>
                    {onBehalf.confirm}
                  </Button>
                </form>
                <Button variant="secondary" block onClick={() => setAsking(false)}>
                  {onBehalf.notYet}
                </Button>
              </div>
            ) : (
              <div className="grid gap-3">
                {data.role === "on_behalf" ? (
                  <Button block icon={Check} onClick={() => setAsking(true)}>
                    {onBehalf.button}
                  </Button>
                ) : (
                  <form action={confirm}>
                    {hidden}
                    <Button type="submit" block icon={Check} busy={confirming} busyLabel={t.confirm.busy}>
                      {t.confirm.yes}
                    </Button>
                  </form>
                )}
                {actions.notReceived ? (
                  <form action={notReceived}>
                    {hidden}
                    <Button type="submit" variant="secondary" block busy={notReceiving}>
                      {t.confirm.no}
                    </Button>
                  </form>
                ) : null}
              </div>
            )
          }
        >
          <p className="m-0 text-body text-pretty">
            {asking
              ? format(onBehalf.confirmBody, { payer: data.senderName, name: data.receiverName, amount: formatBaht(data.amountSatang) })
              : data.role === "on_behalf"
                ? format(onBehalf.body, { name: data.receiverName })
                : format(t.confirm.description, { n, name: data.senderName })}
          </p>
          <Amount satang={data.amountSatang} size="lg" className="mt-3" />
          {line ? <Banner live="alert" title={line} className="mt-3" /> : null}
        </Sheet>
      ) : null}
      <Toast message={toastMessage} onDismiss={hideToast} />
    </>
  );
}
