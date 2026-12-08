"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert, Users } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field, TextAreaField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { RadioChoices } from "@/components/tp/choice";
import { Sheet } from "@/components/tp/sheet";
import { bahtParts, formatBaht, parseBaht, type Satang } from "@/domain/money";
import { dateLabel } from "@/domain/dates";
import { format } from "@/strings/format";
import { formErrors } from "../../_components/issues";
import { useReturnFocus } from "../../_components/return-focus";
import type { FormAction } from "../../_components/types";
import { useLocale, useText } from "@/strings/text";
import { collections as thCollections } from "@/strings/th/collections";
import { limits as thLimits } from "@/strings/th/limits";

export type RecordPaymentSheetProps = {
  member: { memberId: string; displayName: string };
  /**
   * The default amount in the box, and what the status line compares against. For a partial row
   * the page passes the Member's remainingSatang (what is still owed), not the Collection amount.
   */
  owedSatang: Satang;
  /** "YYYY-MM-DD" from the server: the default received date and the latest allowed. */
  today: string;
  /**
   * The Server Action. FormData: `memberId`, `amount` (baht text, more than 0), `receivedDate`,
   * `method` ("transfer" | "cash"), `note` (optional, up to 200 characters) and `requestKey`.
   */
  action: FormAction;
  /**
   * SUC-56 M5: a one-time key the page makes when it opens the sheet. Sent with every submit, so a
   * double tap or a retry saves the payment once. Kept for the sheet's life, even if the page renders again.
   */
  requestKey: string;
  /** Where closing the sheet goes (the Collection). */
  closeHref: string;
  /** The ID of the link that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
  /** The Money holder's name: the transfer choice reads "โอนเข้าบัญชี<name>". Without it, "โอนเข้าบัญชี". */
  holderName?: string;
};

const NOTE_MAX = 200;

/** S08 record: the Trip creator or Money holder records a payment by hand (cash, a lost Slip, a part payment). */
export function RecordPaymentSheet({ member, owedSatang, today, action, closeHref, openerId, holderName, requestKey }: RecordPaymentSheetProps) {
  const locale = useLocale();
  const strings = { collections: useText("collections", thCollections), limits: useText("limits", thLimits) };
  const t = strings.collections;
  const tryLater = strings.limits.tryLater;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [amount, setAmount] = useState(owedSatang > 0 ? bahtParts(owedSatang).digits : "");
  const [receivedDate, setReceivedDate] = useState(today);
  const [method, setMethod] = useState("");
  const [note, setNote] = useState("");
  const [key] = useState(requestKey);

  const errors = formErrors(state, t.record.issues, t.failed, undefined, tryLater);
  const formRef = useRef<HTMLFormElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (!state || state.ok || !touched.current) return;
    // The first field to fix; for the method group, the radio that takes focus (the chosen or the first).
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
  const name = member.displayName;

  // The line under the amount says what the status will be.
  const received = amount.trim() ? parseBaht(amount) : null;
  let status: string = t.record.statusHint;
  if (received !== null && received > 0) {
    status =
      received > owedSatang
        ? format(t.record.statusOver, { name, amount: formatBaht(received - owedSatang) })
        : received === owedSatang
          ? format(t.record.statusPaid, { name })
          : format(t.record.statusPartial, { name, owed: formatBaht(owedSatang), left: formatBaht(owedSatang - received) });
  }
  const methodError = errors.fields.get("method");

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the opener is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.record.title}
      footer={
        <Button type="submit" form={formId} block busy={isPending} busyLabel={t.record.saving}>
          {received !== null && received > 0
            ? format(t.record.submit, { name, amount: formatBaht(received) })
            : t.record.submitPlain}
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
        <input type="hidden" name="memberId" value={member.memberId} />
        <input type="hidden" name="requestKey" value={key} />

        {errors.fields.size > 0 ? (
          <Banner live="alert" title={format(t.record.errorSummary, { count: errors.fields.size })} className="mt-2" />
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        <div className="mt-2 flex items-center gap-3">
          <Avatar name={name} />
          <div className="min-w-0">
            <p className="m-0 text-[16px] leading-[1.35] font-bold [overflow-wrap:anywhere]">{name}</p>
            <p className="m-0 text-small text-ink-muted">
              {t.record.owes}{" "}
              <Amount satang={owedSatang} size="inline" />
            </p>
          </div>
        </div>

        <AmountField
          label={t.record.amountLabel}
          name="amount"
          value={amount}
          onValueChange={setAmount}
          error={errors.fields.get("amount")}
          help={status}
        />

        <div className="mt-4 grid gap-1.5">
          <p id={methodLabelId} className="m-0 text-label">
            {t.record.methodLabel}
          </p>
          <RadioChoices
            labelledBy={methodLabelId}
            name="method"
            value={method}
            onValueChange={setMethod}
            describedBy={methodError ? methodErrorId : undefined}
            invalid={Boolean(methodError)}
            options={[
              {
                value: "transfer",
                label: holderName ? format(t.record.transferTo, { name: holderName }) : t.record.transfer,
              },
              { value: "cash", label: t.record.cash },
            ]}
          />
          {methodError ? (
            <p
              id={methodErrorId}
              className="m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato"
            >
              <Icon icon={TriangleAlert} size={16} />
              {methodError}
            </p>
          ) : null}
        </div>

        <Field
          label={t.record.dateLabel}
          name="receivedDate"
          type="date"
          max={today}
          value={receivedDate}
          onChange={(event) => setReceivedDate(event.target.value)}
          error={errors.fields.get("receivedDate")}
          help={dateLabel(receivedDate, locale)}
        />

        <TextAreaField
          label={t.record.noteLabel}
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={errors.fields.get("note")}
        />

        <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
          <Icon icon={Users} className="mt-0.5" />
          {t.record.footnote}
        </p>
      </form>
    </Sheet>
  );
}
