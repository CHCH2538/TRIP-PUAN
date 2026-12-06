"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Send } from "lucide-react";
import { Amount, Banner, Button, Icon, buttonVariants } from "@/components/tp";
import { format } from "@/strings/format";
import { useStrings } from "@/strings/client";
import { ReceiverDetails, type LoadQrAction, type ReceiverAccount, type RevealAccountAction } from "../../../_components/receiver-details";
import { PartyFace, TransferStatus, actorName, partyName } from "./settlement-parts";
import { confirmerName, type SettlementAction, type SettlementTransfer } from "./types";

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

export type PayCardProps = {
  transfer: SettlementTransfer;
  /** Leave out when there is nothing to show: a transfer that is received, or a Trip that takes no payment. */
  details?: PayDetails;
  /** Sent as the form's hidden `version` (as S15). */
  version?: string;
  /** "โอนให้{name}แล้ว": S15's "โอนแล้ว" (FormData `transferId`, `version`). It does not close the transfer. */
  markSentAction?: SettlementAction;
  /** The first transfer still to make gets the primary button; the rest get secondary ones. */
  primary?: boolean;
};

const fallback: SettlementAction = async () => ({ ok: false, error: "failed" });

/**
 * One transfer the viewer pays, on the Trip home (SUC-87): whom, how much, where it stands, the
 * receiver's account to copy or scan, and the button that tells them it is sent. Taking that back, and
 * the confirm step for a Name-only receiver nobody else can confirm for, stay on the transfer's sheet (S15).
 */
export function PayCard({ transfer: x, details, version, markSentAction, primary = false }: PayCardProps) {
  const strings = useStrings();
  const t = strings.settlement;
  const s = t.section;
  const router = useRouter();
  const [state, markSent, sending] = useActionState(markSentAction ?? fallback, null);
  const error = state && !state.ok ? state.error : null;
  // The transfer is no longer what this card shows: read the page again.
  const stale = error === "changed" || error === "received";
  useEffect(() => {
    if (stale) router.refresh();
  }, [stale, router]);

  const toName = partyName(x.to, t);
  const receiver = actorName(x.to);
  const behalf = x.onBehalf;
  // Nobody else can confirm for a Name-only receiver: the payer's own tap closes it, after S15's confirm step.
  const solo = Boolean(behalf?.mayConfirm);
  const sentLabel = format(s.sentButton, { name: toName });

  return (
    <article className="min-w-0 border-2 border-ink bg-surface-raised p-4">
      <header className="flex items-center gap-3">
        <PartyFace party={x.to} />
        <h3 className="m-0 min-w-0 flex-1 text-[16px] leading-[1.4] font-bold">{format(x.from.kind === "pool" ? s.payFromPool : s.payTo, { name: toName })}</h3>
        <span className="grid shrink-0 justify-items-end gap-1">
          <Amount satang={x.satang} size="md" />
          <TransferStatus status={x.status} />
        </span>
      </header>

      {details ? (
        <ReceiverDetails
          name={receiver}
          satang={x.satang}
          account={details.account}
          emptyNote={
            behalf ? { title: format(t.pay.noQrTitleNameOnly, { name: receiver }), body: format(t.pay.noQrBodyNameOnly, { name: receiver }) } : undefined
          }
          revealAction={details.revealAction}
          qr={details.qrAction ? { svg: details.qrAction, fileName: `trip-puan-qr-${x.transferId}.png`, href: x.href } : undefined}
          className="mt-3 border-t-2 border-ink pt-2"
        />
      ) : null}

      {error ? (
        <Banner
          live="alert"
          title={stale ? t.changed.title : error === "closed" ? t.closed : error === "forbidden" ? t.forbidden : error === "rate_limited" ? strings.limits.tryLater : t.failed}
          className="mt-3"
        />
      ) : null}

      {x.status === "sent" ? (
        <p className="m-0 mt-3 flex items-start gap-2 text-[14px] leading-normal font-semibold">
          <Icon icon={Clock} className="mt-0.5 shrink-0" />
          {behalf ? format(t.view.waitingOnBehalf, { confirmer: confirmerName(x, t), name: receiver }) : format(s.waitingLine, { name: receiver })}
        </p>
      ) : x.status === "todo" && solo ? (
        <Link href={x.href} className={`${buttonVariants({ variant: primary ? "primary" : "secondary", block: true })} mt-3`}>
          <Icon icon={Send} />
          <span>{sentLabel}</span>
        </Link>
      ) : x.status === "todo" && markSentAction && !stale ? (
        <form action={markSent} className="mt-3">
          <input type="hidden" name="transferId" value={x.transferId} />
          {version ? <input type="hidden" name="version" value={version} /> : null}
          <Button type="submit" variant={primary ? "primary" : "secondary"} block icon={Send} busy={sending} busyLabel={t.pay.sending}>
            {sentLabel}
          </Button>
        </form>
      ) : null}
      {behalf && !solo && x.status === "todo" ? (
        <p className="m-0 mt-2 text-small text-ink-muted">{format(s.confirmsOnBehalf, { confirmer: confirmerName(x, t), name: receiver })}</p>
      ) : null}
    </article>
  );
}
