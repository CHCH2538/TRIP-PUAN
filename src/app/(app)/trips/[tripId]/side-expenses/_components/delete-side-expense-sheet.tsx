"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht, type Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { SideExpenseFormAction } from "./types";
import { useText } from "@/strings/text";
import { noPool as thNoPool } from "@/strings/th/no-pool";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";

export type DeleteSideExpenseSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  sideExpense: { sideExpenseId: string; title: string; satang: Satang; shareCount: number };
  /**
   * The Server Action, bound to this Side expense. FormData: `tripId`. `forbidden` when the viewer
   * did not record it, `closed` once the Trip is Closed. On success it redirects to the list with
   * the "ลบจ่ายแยกแล้ว" toast.
   */
  action: SideExpenseFormAction;
  /** Where closing or cancelling goes (the detail). */
  closeHref: string;
  /** The delete row's id (SIDE_DELETE_ID), so focus goes back to it. */
  openerId?: string;
  /** SUC-113: a no-pool Trip's words, which name no Pool wallet. */
  isNoPool?: boolean;
};

/** The confirm step: the Balances change back, the Pool wallet does not, Change history keeps it. */
export function DeleteSideExpenseSheet({ tripId, sideExpense, action, closeHref, openerId, isNoPool = false }: DeleteSideExpenseSheetProps) {
  const t = useText("sideExpenses", thSideExpenses);
  const np = useText("noPool", thNoPool).detail;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  const blocked = state?.ok === false && (state.error === "forbidden" || state.error === "closed") ? state.error : null;
  const failed = state?.ok === false && !blocked;
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (blocked) closeRef.current?.focus();
  }, [blocked]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={<span className="[overflow-wrap:anywhere]">{format(isNoPool ? np.deleteTitle : t.delete.title, { title: sideExpense.title })}</span>}
      footer={
        blocked ? (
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
        <input type="hidden" name="tripId" value={tripId} />
        {blocked ? (
          <Banner live="alert" title={blocked === "closed" ? t.closed : t.forbidden} className="mt-2" />
        ) : (
          <>
            {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2">
              {format(isNoPool ? np.deleteBody : t.delete.body, { count: sideExpense.shareCount, amount: formatBaht(sideExpense.satang) })}
            </p>
          </>
        )}
      </form>
    </Sheet>
  );
}
