"use client";

import { useActionState } from "react";
import { ArchiveRestore } from "lucide-react";
import { Button } from "@/components/tp/button";
import { cn } from "@/lib/utils";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { useText } from "@/strings/text";
import { tripLifecycle as thTripLifecycle } from "@/strings/th/trip-lifecycle";

export type UnarchiveButtonProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /**
   * Trip creator only. On success it redirects to Trip settings with `?unarchived=1`, the
   * "เอาทริปกลับมาแล้ว" toast.
   */
  action: FormAction;
  block?: boolean;
  className?: string;
};

/** "เอาทริปกลับมา": one press, no confirm. Bringing a Trip back loses nothing. */
export function UnarchiveButton({ tripId, action, block, className }: UnarchiveButtonProps) {
  const t = useText("tripLifecycle", thTripLifecycle);
  const [state, formAction, isPending] = useActionState(action, null);
  const error = state?.ok === false ? (state.error === "forbidden" ? t.forbidden : t.settings.unarchiveFailed) : null;
  return (
    <form action={formAction} className={cn("grid justify-items-start gap-2", block && "justify-items-stretch", className)}>
      <input type="hidden" name="tripId" value={tripId} />
      <Button type="submit" variant="secondary" size={block ? "md" : "sm"} block={block} icon={ArchiveRestore} busy={isPending} busyLabel={t.settings.unarchivePending}>
        {t.settings.unarchive}
      </Button>
      {error ? (
        <p role="alert" className="m-0 text-small font-semibold">
          {error}
        </p>
      ) : null}
    </form>
  );
}
