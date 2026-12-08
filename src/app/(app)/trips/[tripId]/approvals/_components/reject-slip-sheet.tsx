"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { QuickPick, QuickPicks } from "@/components/tp/quick-pick";
import { Reason } from "@/components/tp/reason";
import { Sheet } from "@/components/tp/sheet";
import { TextAreaField } from "@/components/tp/field";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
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

export type RejectSlipSheetProps = {
  slip: SlipToReview;
  /** The Money holder deciding: quick picks name them ("…บัญชีแพร"). */
  holderName: string;
  /** The Server Action. FormData: `reason` (1–200 characters). */
  action: FormAction;
  closeHref: string;
  /** The ID of the card button that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
  sentTime: string;
};

const REASON_MAX = 200;

/**
 * S14 reject: a required reason only the Member who sent the Slip sees. A quick pick puts a full,
 * editable sentence in the field; the preview shows it as the Member will.
 */
export function RejectSlipSheet({ slip, holderName, action, closeHref, openerId, sentTime }: RejectSlipSheetProps) {
  const strings = { approvals: useText("approvals", thApprovals), limits: useText("limits", thLimits), slip: useText("slip", thSlip) };
  const t = strings.approvals;
  const r = t.rejectSheet;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [reason, setReason] = useState("");
  const errors = formErrors(state, r.issues, t.failed, undefined, strings.limits.tryLater);
  const formId = useId();
  const picksLabelId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state || state.ok) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const name = slipSenderName(slip, t);
  const values = { holder: holderName, amount: formatBaht(slip.owedSatang) };
  // "จำนวนไม่ตรง" compares with what is owed: a Slip with no Collection has nothing to compare with.
  const picks = r.picks
    .filter(([, sentence]) => slip.collection || !sentence.includes("{amount}"))
    .map(([label, sentence]) => ({ label, sentence: format(sentence, values) }));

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
          <Link href={closeHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
            {r.cancel}
          </Link>
          <Button type="submit" form={formId} icon={X} busy={isPending} busyLabel={r.saving} className="px-4">
            {r.submit}
          </Button>
        </div>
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
            {slip.collection ? <p className="m-0 text-small text-ink-muted">{format(t.confirm.owes, { amount: formatBaht(slip.owedSatang) })}</p> : null}
            <p className="m-0 text-small text-ink-muted">{format(t.sent, { time: sentTime })}</p>
          </div>
        </div>

        <p id={picksLabelId} className="m-0 mt-4 text-label">
          {r.picksLabel}
        </p>
        <QuickPicks labelledBy={picksLabelId} className="mt-1.5">
          {picks.map((pick) => (
            <QuickPick key={pick.label} pressed={reason === pick.sentence} onClick={() => setReason(pick.sentence)}>
              {pick.label}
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
            <Reason name={holderName} text={reason.trim()} className="mt-1.5" />
          </>
        ) : null}
      </form>
    </Sheet>
  );
}
