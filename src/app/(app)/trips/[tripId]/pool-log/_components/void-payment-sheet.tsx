"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import { TextAreaField } from "@/components/tp/field";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { FormAction } from "../../collections/_components/types";
import { useLocale, useText } from "@/strings/text";
import { poolLog as thPoolLog } from "@/strings/th/pool-log";
import { voidPayment as thVoidPayment } from "@/strings/th/void-payment";

export type VoidPaymentSheetProps = {
  /** The payment as recorded (getVoidPaymentFor). */
  payment: { memberName: string; collectionNumber: number; satang: Satang; method: "transfer" | "cash" | null; receivedDate: string };
  /**
   * The Server Action, bound to the Trip and this payment. FormData: `reason` (optional, up to 200
   * characters). `forbidden` once it is voided or the viewer is no longer Money holder; `payment` /
   * `settling` once the Settlement started. On success it redirects to the Pool log.
   */
  action: FormAction;
  /** Where closing goes (the Pool log, with its filters). */
  closeHref: string;
  /** The payment's Collection: the row's usual place to go. */
  collectionHref: string;
};

const REASON_MAX = 200;

/**
 * SUC-56 M5: a payment recorded by hand, for the Money holder, opened from its Pool log row. Says what
 * voiding does (it stays on record and counts nowhere), takes an optional reason, and is the confirm step.
 */
export function VoidPaymentSheet({ payment, action, closeHref, collectionHref }: VoidPaymentSheetProps) {
  const locale = useLocale();
  const s = { voidPayment: useText("voidPayment", thVoidPayment), poolLog: useText("poolLog", thPoolLog) };
  const t = s.voidPayment.sheet;
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);
  const [reason, setReason] = useState("");
  const formId = useId();

  const issues = state?.ok === false && state.error === "invalid" ? state.issues : [];
  const isSettling = issues.some((i) => i.path === "payment" && i.code === "settling");
  // Nothing more to do here: voided meanwhile, or the Settlement started.
  const isDone = (state?.ok === false && state.error === "forbidden") || isSettling;
  const reasonError = issues.some((i) => i.path === "reason") ? t.reasonTooBig : undefined;
  const failed = state?.ok === false && !isDone && !reasonError;

  // The confirm button that had focus is gone: hand focus to the one way out.
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (isDone) closeRef.current?.focus();
  }, [isDone]);

  const facts = [payment.method && s.poolLog.method[payment.method], payment.receivedDate && format(t.received, { date: formatDate(payment.receivedDate, locale) })]
    .filter(Boolean)
    .join(" · ");

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the row is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={format(s.poolLog.row.payment, { name: payment.memberName, number: payment.collectionNumber })}
      footer={
        isDone ? (
          <Link ref={closeRef} href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }))}>
            {t.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={collectionHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {t.collection}
            </Link>
            <Button type="submit" form={formId} variant="danger" icon={Ban} busy={isPending} busyLabel={t.cancelling} className="px-4">
              {t.confirm}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction} noValidate>
        {isDone ? (
          <Banner live="alert" title={isSettling ? t.settling : t.forbidden} className="mt-2" />
        ) : (
          <>
            {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2 flex flex-wrap items-baseline gap-x-2">
              <Amount satang={payment.satang} size="inline" />
              {facts ? <span className="text-small text-ink-muted">{facts}</span> : null}
            </p>
            <p className="m-0 mt-2">{format(t.body, { name: payment.memberName })}</p>
            <TextAreaField
              label={t.reasonLabel}
              name="reason"
              rows={2}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={reasonError}
            />
          </>
        )}
      </form>
    </Sheet>
  );
}
