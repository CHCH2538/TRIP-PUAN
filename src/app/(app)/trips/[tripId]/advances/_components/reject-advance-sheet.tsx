"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { QuickPick, QuickPicks } from "@/components/tp/quick-pick";
import { Reason } from "@/components/tp/reason";
import { Sheet } from "@/components/tp/sheet";
import { TextAreaField } from "@/components/tp/field";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { formErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { ActionResult } from "@/lib/action-result";
import { advanceBlock } from "./advance-format";
import type { Advance, AdvanceFormAction } from "./types";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

export type RejectAdvanceSheetProps = {
  tripId: string;
  advance: Pick<Advance, "advanceId" | "title" | "satang" | "paidBy" | "category">;
  /** The Money holder deciding: the preview shows their words under their name. */
  deciderName: string;
  /**
   * The Server Action. FormData: `tripId`, `advanceId`, `reason` (1–200 characters). `invalid` with
   * path `reason` (`required`, `too_long`); `forbidden` once it is no longer pending; `invalid` /
   * `version` / `changed` when it changed after the sheet opened.
   */
  action: AdvanceFormAction;
  closeHref: string;
  /** The reject link that opened this sheet: focus goes back to it after closing. */
  openerId?: string;
};

const REASON_MAX = 200;

/**
 * Reject an Advance with a required reason: the S14 Slip reject sheet's pattern. A quick pick puts a
 * full, editable sentence in the field; the preview shows it as the payer will. Other Members see only
 * "ไม่อนุมัติ".
 */
export function RejectAdvanceSheet({ tripId, advance, deciderName, action, closeHref, openerId }: RejectAdvanceSheetProps) {
  const t = useText("advances", thAdvances);
  // SUC-76: the notice in the reader's language (the rest of this file waits for SUC-30).
  const changed = useText("advances", thAdvances).changed;
  const r = t.reject;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [reason, setReason] = useState("");
  const blocked = advanceBlock(state);
  const errors = blocked ? { fields: new Map<string, string>() } : formErrors(state as ActionResult | null, r.issues, t.failed);
  const formId = useId();
  const picksLabelId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state || state.ok) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const name = advance.paidBy.displayName;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the card is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={r.title}
      footer={
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
            {r.cancel}
          </Link>
          <Button type="submit" form={formId} icon={X} busy={isPending} busyLabel={r.saving} className="px-4">
            {r.submit}
          </Button>
        </div>
      }
    >
      <form id={formId} ref={formRef} action={formAction} noValidate>
        <input type="hidden" name="tripId" value={tripId} />
        <input type="hidden" name="advanceId" value={advance.advanceId} />
        {blocked ? (
          blocked === "changed" ? (
            <ChangedNotice {...changed} closeHref={closeHref} />
          ) : (
            <Banner live="alert" title={blocked === "closed" ? t.closed : t.forbidden} className="mt-2" />
          )
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        <div className="mt-2 grid grid-cols-[auto_1fr] items-start gap-3">
          <Avatar name={name} still />
          <div className="min-w-0">
            <p className="m-0 [overflow-wrap:anywhere]">
              <b>{name}</b> · {advance.title}
            </p>
            <p className="m-0 text-small text-ink-muted">
              {format(t.detail.kind, { category: advance.category.name })} · <Amount satang={advance.satang} size="inline" />
            </p>
          </div>
        </div>

        <p id={picksLabelId} className="m-0 mt-4 text-label">
          {r.picksLabel}
        </p>
        <QuickPicks labelledBy={picksLabelId} className="mt-1.5">
          {r.picks.map(([label, sentence]) => (
            <QuickPick key={label} pressed={reason === sentence} onClick={() => setReason(sentence)}>
              {label}
            </QuickPick>
          ))}
        </QuickPicks>

        <TextAreaField
          label={r.label}
          name="reason"
          rows={3}
          maxLength={REASON_MAX}
          placeholder={format(r.placeholder, { name })}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={errors.fields.get("reason")}
          help={format(r.help, { name })}
        />

        {reason.trim() ? (
          <>
            <p className="m-0 mt-4 text-label">{format(r.preview, { name })}</p>
            <Reason name={deciderName} text={reason.trim()} heading={format(t.detail.reasonFrom, { name: deciderName })} className="mt-1.5" />
          </>
        ) : null}
      </form>
    </Sheet>
  );
}
