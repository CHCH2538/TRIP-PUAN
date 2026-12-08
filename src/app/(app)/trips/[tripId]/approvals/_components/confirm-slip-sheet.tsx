"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert, Wallet } from "lucide-react";
import { AmountField } from "@/components/tp/amount-field";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices } from "@/components/tp/choice";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { bahtParts, formatBaht, parseBaht } from "@/domain/money";
import type { SlipToReview } from "@/server/data/slip-review";
import { format } from "@/strings/format";
import { formErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { SlipZoom } from "./slip-zoom";
import { collectionLabel } from "../../collections/[collectionId]/slip/_components/slip-status";
import { slipSenderName } from "./slip-blocker";
import { useText } from "@/strings/text";
import { approvals as thApprovals } from "@/strings/th/approvals";
import { limits as thLimits } from "@/strings/th/limits";
import { slip as thSlip } from "@/strings/th/slip";

export type ConfirmSlipSheetProps = {
  slip: SlipToReview;
  /** The Server Action. FormData: `amount` (baht text) and `checkedBank` ("true" when ticked). */
  action: FormAction;
  /** Where closing the sheet goes (the queue). */
  closeHref: string;
  /** The ID of the card button that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
  sentTime: string;
};

/**
 * S14 amount: the Money holder confirms what reached their bank account. It starts at what is owed
 * (the QR has no amount); the line under it says what the Member's status will be. A flagged Slip, or
 * one with no Collection, needs the "found it in my bank app" tick; the server refuses it without.
 */
export function ConfirmSlipSheet({ slip, action, closeHref, openerId, sentTime }: ConfirmSlipSheetProps) {
  const strings = { approvals: useText("approvals", thApprovals), limits: useText("limits", thLimits), slip: useText("slip", thSlip) };
  const t = strings.approvals;
  const c = t.confirm;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const owed = slip.owedSatang;
  const [amount, setAmount] = useState(owed > 0 ? bahtParts(owed).digits : "");
  const [ticked, setTicked] = useState<string[]>([]);
  const errors = formErrors(state, c.issues, t.failed, undefined, strings.limits.tryLater);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state || state.ok) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] [role="checkbox"]')?.focus();
  }, [state]);

  const name = slipSenderName(slip, t);
  const received = amount.trim() ? parseBaht(amount) : null;
  let status: string = c.statusHint;
  if (received !== null && received > 0) {
    status = !slip.collection
      ? format(c.statusBalance, { name })
      : received > owed
        ? format(c.statusOver, { name, owed: formatBaht(owed), extra: formatBaht(received - owed) })
        : received === owed
          ? c.statusPaid
          : format(c.statusPartial, { name, owed: formatBaht(owed), left: formatBaht(owed - received) });
  }
  const bankError = errors.fields.get("checkedBank");
  const bankErrorId = useId();
  const reasons = [
    slip.holderChanged ? c.whyHolderChanged : null,
    slip.isUnchecked ? c.whyUnreadable : null,
    !slip.collection ? format(c.whyNoCollection, { name }) : null,
  ].filter((line): line is string => line !== null);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the card is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={c.title}
      footer={
        <Button type="submit" form={formId} block busy={isPending} busyLabel={c.saving}>
          {received !== null && received > 0 ? format(c.submit, { amount: formatBaht(received) }) : c.submitPlain}
        </Button>
      }
    >
      <form id={formId} ref={formRef} action={formAction} noValidate>
        {errors.form ? <Banner live="alert" title={errors.form} className="mt-2" /> : null}

        <div className="mt-2 grid grid-cols-[auto_1fr] items-start gap-3">
          <SlipZoom src={slip.imageSrc} alt={format(t.slipAlt, { name })} size="sm" />
          <div className="min-w-0">
            <p className="m-0 [overflow-wrap:anywhere]">
              <b>{name}</b> · {slip.collection ? collectionLabel(slip.collection.number, slip.collection.name ?? undefined, strings.slip) : t.noCollection}
            </p>
            {slip.collection ? <p className="m-0 text-small text-ink-muted">{format(c.owes, { amount: formatBaht(owed) })}</p> : null}
            <p className="m-0 text-small text-ink-muted">{format(t.sent, { time: sentTime })}</p>
          </div>
        </div>

        <AmountField
          label={c.amountLabel}
          name="amount"
          value={amount}
          onValueChange={setAmount}
          error={errors.fields.get("amount")}
          help={status}
        />
        <p className="m-0 mt-1.5 text-small text-ink-muted">{format(c.friendHint, { name })}</p>

        <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
          <Icon icon={Wallet} className="mt-0.5" />
          {slip.collection ? c.note : c.noteNoCollection}
        </p>

        {slip.needsBankCheck ? (
          <div className="mt-4 grid gap-1.5" data-invalid={bankError ? "" : undefined}>
            {reasons.map((line) => (
              <p key={line} className="m-0 text-small">
                {line}
              </p>
            ))}
            <p className="m-0 text-small font-semibold">{c.findInBank}</p>
            <CheckChoices
              label={c.checkedBank}
              layout="grid"
              className="grid-cols-1"
              value={ticked}
              onValueChange={setTicked}
              options={[{ value: "checkedBank", label: c.checkedBank }]}
              describedBy={bankError ? bankErrorId : undefined}
              invalid={Boolean(bankError)}
            />
            <input type="hidden" name="checkedBank" value={ticked.includes("checkedBank") ? "true" : "false"} />
            {bankError ? (
              <p id={bankErrorId} className="m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato">
                <Icon icon={TriangleAlert} size={16} />
                {bankError}
              </p>
            ) : null}
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
