"use client";

import { useActionState, useCallback, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, RotateCw, Send } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Celebration } from "@/components/tp/celebration";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { PromptPayQR } from "@/components/tp/promptpay-qr";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { formatBaht } from "@/domain/money";
import { formatTime } from "@/domain/dates";
import { format } from "@/strings/format";
import { useReturnFocus } from "../../collections/_components/return-focus";
import { AccountChangedNotice, type AccountChangedNoticeProps } from "../../../_components/receiving-account";
import { ReceiverDetails, SaveQrButton } from "../../../_components/receiver-details";
import type { PayDetails } from "../pay-details";
import { PartyFace, actorName, partyName } from "./settlement-parts";
import { confirmerName, roleOf, type SettlementAction, type SettlementActionResult, type SettlementQr, type SettlementTransfer } from "./types";
import { useLocale, useText } from "@/strings/text";
import { settlement as thSettlement } from "@/strings/th/settlement";

export type TransferSheetProps = {
  transfer: SettlementTransfer;
  /** "YYYY-MM-DD" in Bangkok: times today read "20:12 น.", other days with the date. */
  today: string;
  /** Sent as the forms' hidden `version`, so an answer to an old version comes back `changed`. */
  version?: string;
  /** Payer, when the receiver has a PromptPay on file: the server makes the SVG with the exact amount. */
  qr?: SettlementQr;
  /**
   * Payer, with no QR to show (SUC-87): the receiver's bank account, masked, with its show / copy
   * action; or `account: null` when they have nothing on file.
   */
  details?: PayDetails;
  /** The receiver changed their account in the last 7 days (SUC-38, SUC-48). */
  accountChanged?: AccountChangedNoticeProps;
  /** Payer, while the transfer is todo: "โอนแล้ว" (FormData `transferId`, `version`). It does not close the transfer. */
  markSentAction?: SettlementAction;
  /** Payer, while the transfer is sent (SUC-82): "ยกเลิก โอนแล้ว" takes the heads-up back. Same FormData. */
  undoSentAction?: SettlementAction;
  /**
   * Until received, closes the transfer. On success the page renders it received. For the receiver:
   * "ได้รับแล้ว". SUC-82, for a Name-only receiver: whoever the server lets confirm on their behalf
   * (a viewer, or the payer when nobody else can), after a confirm step.
   */
  receiveAction?: SettlementAction;
  /** Straight after an undo: the toast shows once. */
  undone?: boolean;
  /** Received, and this person hasn't seen it yet: the celebration plays once. Otherwise its end frame. */
  celebrate?: boolean;
  /** Received: "แชร์ในกลุ่ม" (C7 progress, no amounts). */
  shareSlot?: ReactNode;
  closeHref: string;
  /** The row that opened it: focus goes back there on close. */
  openerId?: string;
};

/**
 * S15, one Settlement transfer, in a sheet. The payer gets the QR with the exact amount and "บันทึก QR"
 * (or the receiver's bank account to copy; or, with nothing on file, a plain "ask them or pay cash")
 * and "โอนแล้ว", which only tells the receiver, and
 * which they can take back until it is received. The receiver checks their bank and taps "ได้รับแล้ว":
 * that alone closes it. Both then see the same done state. Anyone else sees where it stands. If the
 * transfers were worked out again in the meantime, nothing is saved and the only way on is the latest.
 *
 * SUC-82: a Name-only receiver can't confirm, so the sheet names who does it for them. That person
 * gets the receive layout and a confirm step, because confirming is final. With nobody else in the
 * Trip, the payer's own "โอนแล้ว" closes it, through the same confirm step.
 */
export function TransferSheet(props: TransferSheetProps) {
  const locale = useLocale();
  const { transfer: x, today, closeHref } = props;
  const t = useText("settlement", thSettlement);
  const router = useRouter();
  useReturnFocus(props.openerId);
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    router.replace(closeHref, { scroll: false });
  };
  const [asking, setAsking] = useState(false);
  const [undone, setUndone] = useState(Boolean(props.undone));
  const hideUndone = useCallback(() => setUndone(false), []);

  const role = roleOf(x);
  const fallback: SettlementAction = async () => ({ ok: false, error: "failed" });
  const [sentState, markSent, sending] = useActionState(props.markSentAction ?? fallback, null);
  const [undoState, undoSent, undoing] = useActionState(props.undoSentAction ?? fallback, null);
  const [receiveState, receive, receiving] = useActionState(props.receiveAction ?? fallback, null);
  const answer: SettlementActionResult | null = receiveState ?? undoState ?? sentState ?? null;
  const error = answer && !answer.ok ? answer.error : null;
  // The transfer is no longer what this sheet shows: nothing more can be done from here.
  const stale = error === "changed" || error === "received";

  const fromName = partyName(x.from, t);
  const toName = partyName(x.to, t);
  const done = x.status === "received";
  const behalf = x.onBehalf;
  const confirmer = confirmerName(x, t);
  // Confirming for a Name-only receiver: someone else, or the payer when nobody else can (solo).
  const confirmsFor = Boolean(props.receiveAction) && role !== "receiver";

  const hidden = (
    <>
      <input type="hidden" name="transferId" value={x.transferId} />
      {props.version ? <input type="hidden" name="version" value={props.version} /> : null}
    </>
  );

  // The same button ChangedNotice draws, for the one notice here that has no body line.
  const latest = (
    <Button variant="secondary" size="sm" icon={RotateCw} onClick={close} className="mt-2">
      {t.changed.action}
    </Button>
  );
  const changed =
    error === "changed" ? (
      // The transfers were worked out again, so this one may be gone: close onto the latest list.
      <ChangedNotice {...t.changed} closeHref={closeHref} onReload={() => setOpen(false)} />
    ) : error === "received" ? (
      // Too late to undo: the receiver confirmed it. One line, and the same way on to the latest list.
      <div className="mt-2">
        <Banner
          live="alert"
          title={behalf ? format(t.undo.tooLateOnBehalf, { confirmer, name: actorName(x.to) }) : format(t.undo.tooLate, { name: actorName(x.to) })}
        />
        {latest}
      </div>
    ) : error ? (
      <Banner live="alert" title={error === "closed" ? t.closed : error === "forbidden" ? t.forbidden : t.failed} className="mt-2" />
    ) : null;

  const closeButton = (
    <Button variant="secondary" block onClick={close}>
      {t.pay.close}
    </Button>
  );

  let title: string;
  let body: ReactNode;
  let footer: ReactNode;

  if (done) {
    title = role === "receiver" ? t.receive.title : role === "payer" ? t.pay.title : t.view.title;
    const when = x.receivedAt ? formatTime(x.receivedAt, today, locale) : "";
    body = (
      <div className="grid justify-items-center pt-1 text-center">
        <Celebration stamp={t.done.stamp} still={!props.celebrate} confetti={Boolean(props.celebrate)} />
        <h3 className="m-0 mt-2 text-[20px] leading-[1.3] font-bold">{t.done.title}</h3>
        <p className="m-0 mt-1 text-body">
          {format(t.done.line, { from: fromName, to: toName, amount: formatBaht(x.satang) })}
        </p>
        {x.receivedAt ? (
          <p className="m-0 text-small text-ink-muted">
            {x.receivedOnBehalf
              ? x.receivedOnBehalf.sole
                ? format(t.done.clearedSolo, { when })
                : format(t.done.confirmedOnBehalf, { confirmer: x.receivedOnBehalf.by, name: actorName(x.to), when })
              : format(t.done.confirmedBy, { name: actorName(x.to), when })}
          </p>
        ) : null}
      </div>
    );
    footer = props.shareSlot ? (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        {props.shareSlot}
        <Button onClick={close} className="px-4">
          {t.done.finish}
        </Button>
      </div>
    ) : (
      <Button block onClick={close}>
        {t.done.finish}
      </Button>
    );
  } else if (asking && confirmsFor && !stale) {
    // The confirm step (SUC-82): final, so it is asked once more, with what the history will say.
    title = role === "payer" ? t.onBehalf.confirmTitleSolo : format(t.onBehalf.confirmTitle, { name: toName });
    body = (
      <>
        {changed}
        <p className="m-0 pt-1 text-body text-pretty">
          {format(role === "payer" ? t.onBehalf.confirmBodySolo : t.onBehalf.confirmBody, { payer: fromName, name: toName, amount: formatBaht(x.satang) })}
        </p>
      </>
    );
    footer = (
      <div className="grid gap-3">
        <form action={receive}>
          {hidden}
          <Button type="submit" block icon={Check} busy={receiving} busyLabel={t.receive.confirming}>
            {role === "payer" ? t.onBehalf.confirmSolo : t.onBehalf.confirm}
          </Button>
        </form>
        <Button variant="secondary" block onClick={() => setAsking(false)}>
          {t.onBehalf.notYet}
        </Button>
      </div>
    );
  } else if (role === "payer") {
    const sent = x.status === "sent";
    const receiver = actorName(x.to);
    const solo = confirmsFor;
    title = t.pay.title;
    body = (
      <>
        {props.accountChanged ? <AccountChangedNotice {...props.accountChanged} bank={props.details?.account?.kind === "bank"} className="mb-3" /> : null}
        {changed}
        <div className="grid justify-items-center pt-1 text-center">
          <p className="m-0 text-[16px] leading-[1.4] font-bold">{format(x.from.kind === "pool" ? t.pay.fromPool : t.pay.to, { name: toName })}</p>
          <Amount satang={x.satang} size="lg" className="mt-1" />
          {props.qr ? (
            <div data-vaul-no-drag="" className="mt-3.5 grid justify-items-center">
              <PromptPayQR
                svg={props.qr.svg}
                label={format(t.pay.qrLabel, { amount: formatBaht(x.satang), name: receiver })}
                to={format(t.pay.qrTo, { name: receiver, masked: props.qr.masked })}
              />
              <p className="m-0 mt-2 text-small text-ink-muted">
                {t.pay.amountInQr} · {t.pay.longPressSave}
              </p>
              <SaveQrButton svg={props.qr.svg} fileName={`trip-puan-qr-${x.transferId}.png`} toast="inline" className="mt-2" />
            </div>
          ) : (
            <div data-vaul-no-drag="" className="mt-3.5 w-full text-left">
              <ReceiverDetails
                name={receiver}
                satang={x.satang}
                account={props.details?.account ?? null}
                emptyNote={
                  behalf ? { title: format(t.pay.noQrTitleNameOnly, { name: receiver }), body: format(t.pay.noQrBodyNameOnly, { name: receiver }) } : undefined
                }
                revealAction={props.details?.revealAction}
                toast="inline"
              />
            </div>
          )}
        </div>
        {sent && !solo ? (
          <>
            {/* Not once the undo came back `received`: the banner above says it is confirmed, so nothing waits. */}
            {error === "received" ? null : (
              <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-semibold">
                <Icon icon={Clock} className="mt-0.5 shrink-0" />
                {behalf
                  ? format(t.pay.waitingOnBehalf, { when: x.sentAt ? formatTime(x.sentAt, today, locale) : "", confirmer, name: receiver })
                  : format(t.pay.waiting, { name: receiver, when: x.sentAt ? formatTime(x.sentAt, today, locale) : "" })}
              </p>
            )}
            {props.undoSentAction && !stale ? (
              <form action={undoSent} className="mt-1">
                {hidden}
                <Button type="submit" variant="ghost" size="sm" busy={undoing} busyLabel={t.undo.busy}>
                  {t.undo.button}
                </Button>
                <p className="m-0 text-small text-ink-muted text-pretty">{t.undo.help}</p>
              </form>
            ) : null}
          </>
        ) : (
          <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
            <Icon icon={Clock} className="mt-0.5 shrink-0" />
            {solo
              ? format(t.pay.noteSolo, { name: receiver })
              : behalf
                ? format(t.pay.noteOnBehalf, { name: receiver, confirmer })
                : format(t.pay.note, { name: receiver })}
          </p>
        )}
      </>
    );
    footer = stale ? (
      closeButton
    ) : solo ? (
      <Button block icon={Send} onClick={() => setAsking(true)}>
        {t.pay.sentSolo}
      </Button>
    ) : sent || !props.markSentAction ? (
      closeButton
    ) : (
      <form action={markSent}>
        {hidden}
        <Button type="submit" block icon={Send} busy={sending} busyLabel={t.pay.sending}>
          {t.pay.sent}
        </Button>
      </form>
    );
  } else if (role === "receiver" || confirmsFor) {
    // The receiver, or whoever confirms for a Name-only receiver: the same layout, their own words.
    const payer = actorName(x.from);
    const forThem = role !== "receiver";
    title = forThem ? format(t.onBehalf.title, { name: toName }) : t.receive.title;
    body = (
      <>
        {changed}
        <div className="grid justify-items-center pt-2 text-center">
          <PartyFace party={x.from} size="lg" />
          <p className="m-0 mt-2.5 text-[16px] leading-[1.4] font-bold">
            {forThem ? format(t.list.from, { from: fromName, to: toName }) : format(x.to.kind === "pool" ? t.receive.intoPool : t.receive.from, { name: fromName })}
          </p>
          <Amount satang={x.satang} size="lg" className="mt-1" />
          <div className="mt-3">
            {x.status === "sent" && x.sentAt ? (
              <Pill variant="wait" className="h-auto min-h-7 py-1 whitespace-normal">
                {format(t.receive.sentAt, { name: payer, when: formatTime(x.sentAt, today, locale) })}
              </Pill>
            ) : (
              <p className="m-0 text-small text-ink-muted">{forThem ? format(t.onBehalf.notSent, { payer }) : format(t.receive.notSent, { name: payer })}</p>
            )}
          </div>
          <p className="m-0 mt-3 text-[14px] leading-normal font-semibold text-pretty">{forThem ? format(t.onBehalf.body, { name: toName }) : t.receive.check}</p>
        </div>
      </>
    );
    footer =
      !props.receiveAction || stale ? (
        closeButton
      ) : forThem ? (
        <Button block icon={Check} onClick={() => setAsking(true)}>
          {t.onBehalf.button}
        </Button>
      ) : (
        <form action={receive}>
          {hidden}
          <Button type="submit" block icon={Check} busy={receiving} busyLabel={t.receive.confirming}>
            {t.receive.confirm}
          </Button>
        </form>
      );
  } else {
    title = t.view.title;
    body = (
      <div className="grid justify-items-center pt-2 text-center">
        <span className="flex items-center gap-2">
          <PartyFace party={x.from} />
          <span aria-hidden="true" className="font-display text-[20px] font-bold">
            →
          </span>
          <PartyFace party={x.to} />
        </span>
        <p className="m-0 mt-2.5 text-[16px] leading-[1.4] font-bold">{format(t.list.from, { from: fromName, to: toName })}</p>
        <Amount satang={x.satang} size="lg" className="mt-1" />
        <p className="m-0 mt-3 text-small text-ink-muted">
          {behalf ? format(t.view.waitingOnBehalf, { confirmer, name: actorName(x.to) }) : format(t.view.waitingFor, { name: actorName(x.to) })}
        </p>
      </div>
    );
    footer = closeButton;
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => !next && close()} title={title} footer={footer}>
        {body}
      </Sheet>
      <Toast message={undone ? t.undo.toast : undefined} onDismiss={hideUndone} />
    </>
  );
}
