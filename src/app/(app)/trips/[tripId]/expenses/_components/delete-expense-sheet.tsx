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
import type { ExpenseFormAction } from "./types";
import { useText } from "@/strings/text";
import { expenses as thExpenses } from "@/strings/th/expenses";

export type DeleteExpenseSheetProps = {
  expense: { expenseId: string; title: string; satang: Satang };
  /**
   * The Server Action, already bound to the Trip and this expense: the form sends no fields.
   * `forbidden` once the viewer can't manage money any more, `closed` once the Trip is Closed.
   */
  action: ExpenseFormAction;
  /** Where closing or cancelling goes (the expense). */
  closeHref: string;
};

/** S13 delete: the confirm step. Says the money goes back to the Pool wallet, and that Change history keeps it. */
export function DeleteExpenseSheet({ expense, action, closeHref }: DeleteExpenseSheetProps) {
  const t = useText("expenses", thExpenses);
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  // forbidden and closed can't be fixed by trying again: say why and only offer to close.
  const blocked = state?.ok === false && (state.error === "forbidden" || state.error === "closed") ? state.error : null;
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
      title={<span className="[overflow-wrap:anywhere]">{format(t.delete.title, { title: expense.title })}</span>}
      footer={
        blocked ? (
          <Link ref={closeRef} href={closeHref} className={cn(buttonVariants({ variant: "secondary", block: true }))}>
            {t.delete.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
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
        {blocked ? (
          <Banner live="alert" title={blocked === "closed" ? t.closed : t.delete.forbidden} className="mt-2" />
        ) : (
          <>
            {failed ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}
            <p className="m-0 mt-2">{format(t.delete.body, { amount: formatBaht(expense.satang) })}</p>
          </>
        )}
      </form>
    </Sheet>
  );
}
