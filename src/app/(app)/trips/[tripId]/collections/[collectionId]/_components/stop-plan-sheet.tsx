"use client";

import { useActionState, useId } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarX2 } from "lucide-react";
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

export type StopPlanSheetProps = {
  /** The plan's months due after today: the most stopping removes (months with a payment stay). */
  futureMonths: number;
  /**
   * The Server Action, already bound to the Trip and this Collection: the form sends no fields.
   * On success it redirects to the Trip home with how many months went.
   */
  action: FormAction;
  /** Where closing or cancelling goes (the Collection). */
  closeHref: string;
  /** The ID of the link that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
};

/** SUC-109 (ADR 0012): the confirm step for stopping a monthly plan. Says what goes and what stays. */
export function StopPlanSheet({ futureMonths, action, closeHref, openerId }: StopPlanSheetProps) {
  const t = useText("collections", thCollections);
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();
  const failed = state?.ok === false;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.stopPlan.title}
      footer={
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
            {t.stopPlan.cancel}
          </Link>
          <Button type="submit" form={formId} variant="danger" icon={CalendarX2} busy={isPending} busyLabel={t.stopPlan.stopping} className="px-4">
            {t.stopPlan.confirm}
          </Button>
        </div>
      }
    >
      <form id={formId} action={formAction}>
        {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
        <p className="m-0 mt-2">{format(t.stopPlan.body, { count: futureMonths })}</p>
      </form>
    </Sheet>
  );
}
