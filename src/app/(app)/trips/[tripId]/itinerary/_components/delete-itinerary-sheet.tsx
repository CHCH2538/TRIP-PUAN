"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { FormAction } from "../../collections/_components/types";
import { useText } from "@/strings/text";
import { itinerary as thItinerary } from "@/strings/th/itinerary";

export type DeleteItinerarySheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  item: { itemId: string; title: string };
  /**
   * The Server Action (Trip creator only). FormData: `tripId`, `itemId`. `forbidden` for anyone but
   * the Trip creator. On success it redirects to the Itinerary.
   */
  action: FormAction;
  /** Where cancelling goes: back to the edit sheet (`?item=<id>`). */
  closeHref: string;
  /** Where closing goes after a refusal, and after success: the Itinerary. Defaults to closeHref. */
  listHref?: string;
};

/** The delete step for one Itinerary item. Plain about it: everyone stops seeing it, and it can't come back. */
export function DeleteItinerarySheet({ tripId, item, action, closeHref, listHref = closeHref }: DeleteItinerarySheetProps) {
  const t = useText("itinerary", thItinerary);
  const d = t.delete;
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  const forbidden = state?.ok === false && state.error === "forbidden";
  const failed = state?.ok === false && !forbidden;
  // The confirm button that had focus is gone: hand focus to the one way out.
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (forbidden) closeRef.current?.focus();
  }, [forbidden]);
  useEffect(() => {
    if (state?.ok) router.replace(listHref, { scroll: false });
  }, [state, listHref, router]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(forbidden ? listHref : closeHref, { scroll: false });
      }}
      title={<span className="[overflow-wrap:anywhere]">{format(d.title, { title: item.title })}</span>}
      footer={
        forbidden ? (
          <Link ref={closeRef} href={listHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
            {d.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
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
        <input type="hidden" name="itemId" value={item.itemId} />
        {forbidden ? (
          <Banner live="alert" title={t.forbidden} className="mt-2" />
        ) : (
          <>
            {failed ? <Banner live="alert" title={d.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2 text-body">{d.body}</p>
          </>
        )}
      </form>
    </Sheet>
  );
}
