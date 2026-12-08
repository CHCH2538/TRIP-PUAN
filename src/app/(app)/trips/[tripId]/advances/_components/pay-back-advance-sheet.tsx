"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Field, TextAreaField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { RadioChoices } from "@/components/tp/choice";
import { Sheet } from "@/components/tp/sheet";
import { bahtParts, formatBaht, parseBaht, type Satang } from "@/domain/money";
import { dateLabel } from "@/domain/dates";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { formErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import { advanceBlock } from "./advance-format";
import type { Advance, AdvanceFormAction } from "./types";
import { useLocale, useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

export type PayBackAdvanceSheetProps = {
  tripId: string;
  advance: Pick<Advance, "advanceId" | "title" | "paidBy">;
  /** What the Pool wallet still owes on this Advance: the amount in the box, and the most it takes. */
  owedSatang: Satang;
  /** "YYYY-MM-DD" (Bangkok): the default and latest pay-back date. */
  today: string;
  /**
   * Money holder only, never on their own Advance. FormData: `tripId`, `advanceId`, `amount` (baht
   * text, more than 0, at most owedSatang: `too_big` over it), `paidOn` ("YYYY-MM-DD"), `method`
   * ("transfer" | "cash"), `note` (optional, up to 200). On success it redirects with the toast
   * (`?paidBack=<paybackId>`). `invalid` / `version` / `changed` when it changed after the sheet
   * opened (another pay-back, an edit).
   */
  action: AdvanceFormAction;
  closeHref: string;
  /** The "คืนเงินให้…ตอนนี้" link: focus goes back to it after closing. */
  openerId?: string;
  /**
   * Reserved: the transfer Slip. S08 record (the Money holder recording by hand) takes no Slip, so
   * this sheet doesn't either; a Slip control can go here if the PM wants one.
   */
  slipSlot?: ReactNode;
};

const NOTE_MAX = 200;

/**
 * The Money holder pays an approved Advance back before the Settlement (the S08 record pattern):
 * the amount owed, prefilled; how and when; a note. It shows in the Pool log as money out.
 */
export function PayBackAdvanceSheet({ tripId, advance, owedSatang, today, action, closeHref, openerId, slipSlot }: PayBackAdvanceSheetProps) {
  const locale = useLocale();
  const t = useText("advances", thAdvances);
  const changed = t.changed;
  const p = t.payBack;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [amount, setAmount] = useState(owedSatang > 0 ? bahtParts(owedSatang).digits : "");
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState("");
  const [note, setNote] = useState("");

  const blocked = advanceBlock(state);
  const errors = blocked ? { fields: new Map<string, string>() } : formErrors(state as ActionResult | null, p.issues, t.failed);
  const formRef = useRef<HTMLFormElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (!state || state.ok || !touched.current) return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target =
      invalid?.getAttribute("role") === "radiogroup"
        ? (invalid.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? invalid.querySelector<HTMLElement>('[role="radio"]'))
        : invalid;
    target?.focus();
  }, [state]);

  const formId = useId();
  const methodLabelId = useId();
  const methodErrorId = useId();
  const name = advance.paidBy.displayName;

  const paying = amount.trim() ? parseBaht(amount) : null;
  const over = paying !== null && paying > owedSatang;
  let status = p.statusHint;
  if (paying !== null && paying > 0) {
    status = over
      ? format(p.statusOver, { owed: formatBaht(owedSatang) })
      : paying === owedSatang
        ? p.statusFull
        : format(p.statusPart, { left: formatBaht(owedSatang - paying) });
  }
  const methodError = errors.fields.get("method");

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={<span className="[overflow-wrap:anywhere]">{format(p.title, { name })}</span>}
      footer={
        <Button type="submit" form={formId} block icon={ArrowUpRight} busy={isPending} busyLabel={p.saving}>
          {paying !== null && paying > 0 && !over ? format(p.submit, { amount: formatBaht(paying) }) : p.submitPlain}
        </Button>
      }
    >
      <form
        id={formId}
        ref={formRef}
        action={formAction}
        noValidate
        onPointerDown={() => (touched.current = true)}
        onKeyDown={() => (touched.current = true)}
      >
        <input type="hidden" name="tripId" value={tripId} />
        <input type="hidden" name="advanceId" value={advance.advanceId} />

        {blocked ? (
          blocked === "changed" ? (
            <ChangedNotice {...changed} closeHref={closeHref} />
          ) : (
            <Banner live="alert" title={blocked === "closed" ? t.closed : t.forbidden} className="mt-2" />
          )
        ) : errors.fields.size > 0 ? (
          <Banner live="alert" title={format(p.errorSummary, { count: errors.fields.size })} className="mt-2" />
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        <div className="mt-2 flex items-center gap-3">
          <Avatar name={name} still />
          <div className="min-w-0">
            <p className="m-0 text-[16px] leading-[1.35] font-bold [overflow-wrap:anywhere]">{advance.title}</p>
            <p className="m-0 text-small text-ink-muted">
              {format(p.owed, { name })} <Amount satang={owedSatang} size="inline" className="font-semibold text-ink" />
            </p>
          </div>
        </div>

        <AmountField
          label={p.amountLabel}
          name="amount"
          value={amount}
          onValueChange={setAmount}
          error={errors.fields.get("amount")}
          // Over the owed amount reads as a warning before the server says no.
          help={<span className={cn(over && "font-semibold text-ink")}>{status}</span>}
        />

        <div className="mt-4 grid gap-1.5">
          <p id={methodLabelId} className="m-0 text-label">
            {p.methodLabel}
          </p>
          <RadioChoices
            labelledBy={methodLabelId}
            name="method"
            value={method}
            onValueChange={setMethod}
            describedBy={methodError ? methodErrorId : undefined}
            invalid={Boolean(methodError)}
            options={[
              { value: "transfer", label: p.transfer },
              { value: "cash", label: p.cash },
            ]}
          />
          {methodError ? (
            <p id={methodErrorId} className="m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato">
              <Icon icon={TriangleAlert} size={16} />
              {methodError}
            </p>
          ) : null}
        </div>

        <Field
          label={p.dateLabel}
          name="paidOn"
          type="date"
          max={today}
          value={paidOn}
          onChange={(event) => setPaidOn(event.target.value)}
          error={errors.fields.get("paidOn")}
          help={dateLabel(paidOn, locale)}
        />

        <TextAreaField
          label={p.noteLabel}
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={errors.fields.get("note")}
        />

        {slipSlot}

        <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
          <Icon icon={ArrowUpRight} className="mt-0.5" />
          {p.footnote}
        </p>
      </form>
    </Sheet>
  );
}
