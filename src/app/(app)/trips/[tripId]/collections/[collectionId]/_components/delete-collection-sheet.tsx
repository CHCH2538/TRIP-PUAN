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
import { useReturnFocus } from "../../_components/return-focus";
import type { FormAction } from "../../_components/types";
import { useText } from "@/strings/text";
import { collections as thCollections } from "@/strings/th/collections";

export type DeleteCollectionSheetProps = {
  collection: { collectionId: string; collectionNumber: number; name: string | null };
  /**
   * The Server Action, already bound to the Trip and this Collection: the form sends no fields.
   * `forbidden` once anyone has paid or sent a Slip; on success it redirects to the Trip home.
   */
  action: FormAction;
  /** Where closing or cancelling goes (the Collection). */
  closeHref: string;
  /** The ID of the link that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
};

/** S08 delete: the confirm step. Says what happens, and that Change history keeps it. */
export function DeleteCollectionSheet({ collection, action, closeHref, openerId }: DeleteCollectionSheetProps) {
  const t = useText("collections", thCollections);
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  // Someone paid or sent a Slip after the sheet opened: deleting can't work any more.
  const forbidden = state?.ok === false && state.error === "forbidden";
  const failed = state?.ok === false && !forbidden;
  const number = collection.collectionNumber;
  // The confirm button that had focus is gone: hand focus to the one way out.
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (forbidden) closeRef.current?.focus();
  }, [forbidden]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the opener is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={format(t.delete.title, { number })}
      footer={
        forbidden ? (
          <Link ref={closeRef} href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }))}>
            {t.delete.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {t.delete.cancel}
            </Link>
            <Button type="submit" form={formId} variant="danger" icon={Trash2} busy={isPending} busyLabel={t.delete.deleting} className="px-4">
              {t.delete.confirm}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction}>
        {forbidden ? (
          <Banner live="alert" title={t.delete.forbidden} className="mt-2" />
        ) : (
          <>
            {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2">{t.delete.body}</p>
          </>
        )}
      </form>
    </Sheet>
  );
}
