"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check, ReceiptText, TriangleAlert } from "lucide-react";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import type { Strings } from "@/strings";
import { advanceBlock } from "./advance-format";
import type { AdvanceFormAction } from "./types";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

export type AdvanceDecisionProps = {
  tripId: string;
  advanceId: string;
  /**
   * The approve Server Action. FormData: `tripId`, `advanceId`. On success it redirects with the
   * toast (`?approved=<advanceId>`). `forbidden` when it is no longer pending or the viewer can't
   * approve (their own Advance included), `closed` when the Trip was Closed, `invalid` with
   * `receipt` / `receipt-required` when the Receipt went and no waiver stands, `invalid` with
   * `version` / `changed` when it changed after the screen opened (dev binds the version).
   */
  approveAction: AdvanceFormAction;
  /**
   * A Receipt photo is attached, or the Trip creator or Money holder waived it. False: the approve
   * button gives way to a line saying what it needs; reject still works.
   */
  hasReceiptOrWaiver: boolean;
  /** Opens the reject sheet (`?reject=<advanceId>`). */
  rejectHref: string;
  /** The reject link's ID, so the closed sheet hands focus back to it. */
  rejectId?: string;
  size?: "sm" | "md";
};

/**
 * Approve in one tap, reject through the reason sheet: the same pair as the S14 Slip card, reject
 * (outline) first and the counted choice (solid) last. Approving can't hurt anyone that an edit
 * can't undo, so it has no confirm step; rejecting needs words for the payer.
 */
export function AdvanceDecision({ tripId, advanceId, approveAction, hasReceiptOrWaiver, rejectHref, rejectId, size = "sm" }: AdvanceDecisionProps) {
  const t = useText("advances", thAdvances);
  // SUC-76: the notice in the reader's language (the rest of this file waits for SUC-30).
  const changedCopy = useText("advances", thAdvances).changed;
  const [state, formAction, isPending] = useActionState(approveAction, null);
  // The answer the person already reloaded past, so the fresh Advance shows without it.
  const [cleared, setCleared] = useState<typeof state>(null);
  const answer = state === cleared ? null : state;
  const changed = advanceBlock(answer) === "changed";
  const error = answer && !answer.ok && !changed ? errorText(t, answer) : null;

  return (
    <div className="mt-3.5">
      {/* Changed meanwhile: no approve or reject on what the person hasn't seen; the notice is the way on. */}
      {changed ? (
        <ChangedNotice {...changedCopy} onReload={() => setCleared(state)} className="mt-0" />
      ) : (
        <form action={formAction} className="grid grid-cols-2 items-center gap-3">
          <input type="hidden" name="tripId" value={tripId} />
          <input type="hidden" name="advanceId" value={advanceId} />
          <Link id={rejectId} href={rejectHref} scroll={false} className={cn(buttonVariants({ variant: "secondary", size }))}>
            {t.detail.decide.reject}
          </Link>
          {hasReceiptOrWaiver ? (
            <Button type="submit" size={size} icon={Check} busy={isPending} busyLabel={t.approve.saving}>
              {t.approve.submit}
            </Button>
          ) : (
            // Where approve would be: what it waits for, in words. Not a disabled button, which a
            // screen reader may skip and which never says why. items-center above: a long note never
            // stretches the reject button beside it.
            <p className="m-0 flex items-start gap-1.5 self-center text-[13px] leading-[1.4] font-semibold">
              <Icon icon={ReceiptText} size={16} className="mt-px shrink-0" />
              {t.approve.needsReceipt}
            </p>
          )}
        </form>
      )}
      {/* role=alert: the button the person pressed is still there, and they need to hear why nothing happened. */}
      {error ? (
        <p role="alert" className="m-0 mt-2 flex items-start gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato">
          <Icon icon={TriangleAlert} size={16} className="mt-px" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function errorText(t: Strings["advances"], state: Exclude<Awaited<ReturnType<AdvanceFormAction>>, { ok: true }>): string {
  if (state.error === "closed") return t.closed;
  if (state.error === "forbidden") return t.forbidden;
  if (state.error === "invalid" && state.issues.some((i) => i.path === "receipt")) return t.approve.receiptRequired;
  return t.failed;
}
