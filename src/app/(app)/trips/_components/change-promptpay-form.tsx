"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Banner, Button, Icon, Sheet, buttonVariants } from "@/components/tp";
import { maskPromptPayId, parsePromptPayId, type MaskedPromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { emptyPromptPayEntry, type PromptPayEntry, type ReadQr } from "./promptpay-entry";
import { PromptPayField } from "./promptpay-field";
import { useStrings } from "@/strings/client";

export type ChangePromptPayFormProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /** The account money goes to now, masked. */
  current: MaskedPromptPayId;
  /** Its last 4 digits, to catch "the same account" before the server does. */
  currentLast4: string;
  /**
   * Money holder only (`forbidden` otherwise). The form sends `promptPayId` (typed) or `promptPayQr`
   * (the QR's text), which the server parses itself. `invalid` with path "promptPayId" when it does not
   * read as a PromptPay ID or is the same account. On success it redirects with the toast.
   */
  action: FormAction;
  readQr: ReadQr;
  cancelHref: string;
  /** SUC-62: the new account would wait 12 hours (something was paid): the sheet says so. */
  waits?: boolean;
  /** SUC-62: a change already waits; this line goes above the save button. */
  pendingNote?: string;
};

const idOf = (entry: PromptPayEntry): PromptPayId | null => (entry.kind === "qr" ? entry.id : parsePromptPayId(entry.text));

/**
 * The Money holder changes the receiving account, at any time (SUC-48): the account now, then the new
 * one typed or from a QR, then a sheet that says what changes for Members before anything is saved.
 */
export function ChangePromptPayForm({ tripId, current, currentLast4, action, readQr, cancelHref, waits = false, pendingNote }: ChangePromptPayFormProps) {
  const strings = useStrings();
  const t = strings.receivingAccount;
  const c = t.change;
  const [entry, setEntry] = useState<PromptPayEntry>(emptyPromptPayEntry);
  const [confirming, setConfirming] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  const next = idOf(entry);
  const forbidden = state?.ok === false && state.error === "forbidden";
  const serverInvalid = state?.ok === false && state.error === "invalid";
  const failed = state?.ok === false && state.error === "failed";
  // SUC-53: the server can't save a PromptPay right now: try later, not "wrong number".
  const unavailable = state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.code === "unavailable");
  const error = localError ?? (unavailable ? t.unavailable : serverInvalid ? c.invalid : undefined);

  const review = () => {
    if (!next) return setLocalError(c.invalid);
    // Same last 4 and same kind is almost surely the same account; the server checks the whole ID.
    if (next.value.slice(-4) === currentLast4 && maskPromptPayId(next).length === current.length) return setLocalError(c.same);
    setLocalError(null);
    setConfirming(true);
  };

  return (
    <form id={formId} action={formAction} className="pb-6">
      <input type="hidden" name="tripId" value={tripId} />
      {forbidden ? <Banner live="alert" title={c.forbidden} className="mt-3" /> : null}
      {failed ? <Banner live="alert" title={c.failed} className="mt-3" /> : null}

      <div className="mt-4 grid gap-1.5">
        <span className="text-label">{c.current}</span>
        <p className="m-0 flex min-h-[52px] items-center border-2 border-dashed border-ink-muted px-3.5 text-body text-ink-muted">
          <span aria-hidden="true">{current}</span>
          <span className="sr-only">{format(strings.pay.promptPayEnds, { digits: currentLast4 })}</span>
        </p>
      </div>

      <PromptPayField
        value={entry}
        onChange={(value) => {
          setEntry(value);
          setLocalError(null);
        }}
        readQr={readQr}
        label={c.lead}
        help={c.help}
        error={error}
        names={{ typed: "promptPayId", qr: "promptPayQr" }}
        className="mt-space-5"
      />

      {pendingNote ? <p className="m-0 mt-space-5 text-body text-ink-muted text-pretty">{pendingNote}</p> : null}

      <div className="mt-space-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Link href={cancelHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
          {c.cancel}
        </Link>
        <Button onClick={review} disabled={forbidden} className="px-4">
          {c.submit}
        </Button>
      </div>

      {confirming && next ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setConfirming(false)}
          title={c.sheetTitle}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setConfirming(false)} className="px-4">
                {c.cancel}
              </Button>
              <Button type="submit" form={formId} icon={Check} busy={isPending} busyLabel={c.pending} className="px-4">
                {c.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body">
            <span className="text-ink-muted">{format(c.from, { masked: current })}</span>
            <Icon icon={ArrowRight} size={18} />
            <span className="font-display text-[19px] font-bold">{format(c.to, { masked: maskPromptPayId(next) })}</span>
          </p>
          <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
            {(waits ? c.waitPoints : c.points).map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Icon icon={Check} size={18} className="mt-1 shrink-0" />
                <span className="text-pretty">{point}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
    </form>
  );
}
