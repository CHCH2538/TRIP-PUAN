"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Check } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { useText } from "@/strings/text";
import { tripLifecycle as thTripLifecycle } from "@/strings/th/trip-lifecycle";

export type ArchiveTripSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /**
   * The Server Action. Trip creator only (`forbidden` otherwise); on success it redirects to Trip
   * settings with `?archived=1`, the "เก็บทริปแล้ว" toast.
   */
  action: FormAction;
  /** Where closing or cancelling goes (Trip settings). */
  closeHref: string;
  /** The ID of the link that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
};

/**
 * Archive a Trip: one step, nothing to type. Says what changes for everyone, and that it can be undone.
 * Not a destructive style: nothing is lost.
 */
export function ArchiveTripSheet({ tripId, action, closeHref, openerId }: ArchiveTripSheetProps) {
  const t = useText("tripLifecycle", thTripLifecycle);
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  const forbidden = state?.ok === false && state.error === "forbidden";
  const failed = state?.ok === false && !forbidden;
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (forbidden) closeRef.current?.focus();
  }, [forbidden]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.archive.title}
      footer={
        forbidden ? (
          <Link ref={closeRef} href={closeHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
            {t.archive.cancel}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {t.archive.cancel}
            </Link>
            <Button type="submit" form={formId} icon={Archive} busy={isPending} busyLabel={t.archive.pending} className="px-4">
              {t.archive.confirm}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction}>
        <input type="hidden" name="tripId" value={tripId} />
        {forbidden ? <Banner live="alert" title={t.forbidden} className="mt-2" /> : null}
        {failed ? <Banner live="alert" title={t.archive.failed} className="mt-2" /> : null}
        <ul className="m-0 mt-2 grid list-none gap-2.5 p-0 text-body">
          {t.archive.points.map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <Icon icon={Check} size={18} className="mt-1 shrink-0" />
              <span className="text-pretty">{point}</span>
            </li>
          ))}
        </ul>
      </form>
    </Sheet>
  );
}
