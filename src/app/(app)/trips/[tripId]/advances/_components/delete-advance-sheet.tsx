"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { advanceBlock } from "./advance-format";
import type { Advance, AdvanceFormAction } from "./types";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

export type DeleteAdvanceSheetProps = {
  tripId: string;
  advance: Pick<Advance, "advanceId" | "title" | "satang" | "paidBy">;
  /** Approved: it counts, so deleting changes Balances. Pending or rejected: nothing counted yet. */
  counted: boolean;
  /**
   * FormData: `tripId`, `advanceId`. `forbidden` once the viewer may no longer delete it (the payer,
   * after approval), `closed` once the Trip is Closed, `invalid` / `version` / `changed` when it
   * changed after the sheet opened.
   */
  action: AdvanceFormAction;
  closeHref: string;
};

/** The confirm step, as the Pool expense's: says what changes, and that Change history keeps it. */
export function DeleteAdvanceSheet({ tripId, advance, counted, action, closeHref }: DeleteAdvanceSheetProps) {
  const t = useText("advances", thAdvances);
  // SUC-76: the notice in the reader's language (the rest of this file waits for SUC-30).
  const changed = useText("advances", thAdvances).changed;
  const d = t.delete;
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();
  const blocked = advanceBlock(state);
  const failed = state?.ok === false && !blocked;
  // The confirm button that had focus is gone: hand focus to the one way out.
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (blocked) closeRef.current?.focus();
  }, [blocked]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.push(closeHref);
      }}
      title={<span className="[overflow-wrap:anywhere]">{format(d.title, { title: advance.title })}</span>}
      footer={
        blocked ? (
          <Link ref={closeRef} href={closeHref} className={cn(buttonVariants({ variant: "secondary", block: true }))}>
            {blocked === "changed" ? changed.action : d.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {d.cancel}
            </Link>
            <Button type="submit" form={formId} variant="danger" icon={Trash2} busy={isPending} busyLabel={d.deleting} className="px-4">
              {d.confirm}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction}>
        <input type="hidden" name="tripId" value={tripId} />
        <input type="hidden" name="advanceId" value={advance.advanceId} />
        {blocked ? (
          blocked === "changed" ? (
            <ChangedNotice title={changed.title} body={changed.body} />
          ) : (
            <Banner live="alert" title={blocked === "closed" ? t.closed : t.forbidden} className="mt-2" />
          )
        ) : (
          <>
            {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2">
              {counted ? format(d.bodyCounted, { name: advance.paidBy.displayName, amount: formatBaht(advance.satang) }) : d.bodyNotCounted}
            </p>
          </>
        )}
      </form>
    </Sheet>
  );
}
