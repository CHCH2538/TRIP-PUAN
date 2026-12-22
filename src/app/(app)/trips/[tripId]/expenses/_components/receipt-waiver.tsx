"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ShieldCheck, Undo2 } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { getStrings } from "@/strings";
import { useReturnFocus } from "../../collections/_components/return-focus";
import { memberLabel } from "./expense-format";
import type { ExpenseActionResult, ExpenseFormAction, ExpenseMember } from "./types";
import { useText } from "@/strings/text";
import { expenses as thExpenses } from "@/strings/th/expenses";
import { receipts as thReceipts } from "@/strings/th/receipts";

type Strings = ReturnType<typeof getStrings>["receipts"];

/** Why a waiver action failed, in words; null when it didn't. */
function waiverError(state: ExpenseActionResult | null, t: Strings, closed: string, failed: string): string | null {
  if (!state || state.ok) return null;
  switch (state.error) {
    case "forbidden":
      return t.waive.forbidden;
    case "closed":
      return closed;
    case "invalid":
      return state.issues.some((i) => i.path === "receipt" && i.code === "attached") ? t.waive.attached : failed;
    default:
      return failed;
  }
}

export type WaiveReceiptSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /** Sent as `expenseId`; the title and amount say which expense this is. */
  expense: { expenseId: string; title: string; satang: Satang };
  /** The viewer (the Trip creator or Money holder), for the preview of the line everyone will see. */
  viewer: ExpenseMember;
  /**
   * The Server Action. FormData: `tripId`, `expenseId`. Trip creator or Money holder only
   * (`forbidden`), Trip not Closed (`closed`), `invalid` with `receipt`/`attached` when a Receipt
   * landed meanwhile. On success, redirect to `closeHref` or return ok (the sheet closes itself).
   */
  action: ExpenseFormAction;
  /** Where closing or cancelling goes (the expense). */
  closeHref: string;
  /** The ID of the "ยกเว้นใบเสร็จ" link: focus goes back to it after closing. */
  openerId?: string;
};

/**
 * Waive the Receipt on a Pool expense: one step, nothing to type. Shows the exact line every Member
 * will see, and that it can be undone. Not a destructive style: nothing is lost.
 */
export function WaiveReceiptSheet({ tripId, expense, viewer, action, closeHref, openerId }: WaiveReceiptSheetProps) {
  const strings = { receipts: useText("receipts", thReceipts), expenses: useText("expenses", thExpenses) };
  const t = strings.receipts;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const formId = useId();

  const error = waiverError(state, t, strings.expenses.closed, t.waive.failed);
  // forbidden, closed and attached can't be fixed by trying again: say why and only offer to close.
  const blocked = Boolean(error) && error !== t.waive.failed;
  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (blocked) closeRef.current?.focus();
  }, [blocked]);

  const done = state?.ok === true;
  useEffect(() => {
    if (done) router.replace(closeHref, { scroll: false });
  }, [done, closeHref, router]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.waive.title}
      footer={
        blocked ? (
          <Link ref={closeRef} href={closeHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
            {t.waive.close}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {t.waive.cancel}
            </Link>
            <Button type="submit" form={formId} icon={ShieldCheck} busy={isPending} busyLabel={t.waive.pending} className="px-4">
              {t.waive.confirm}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction}>
        <input type="hidden" name="tripId" value={tripId} />
        <input type="hidden" name="expenseId" value={expense.expenseId} />
        {error ? <Banner live="alert" title={error} className="mt-2" /> : null}

        <div className="mt-2 flex items-baseline justify-between gap-3 border-b-2 border-ink pb-2.5">
          <p className="m-0 min-w-0 text-[16px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">{expense.title}</p>
          <Amount satang={expense.satang} size="sm" />
        </div>

        {blocked ? null : (
          <>
            <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
              {t.waive.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <Icon icon={Check} size={18} className="mt-1 shrink-0" />
                  <span className="text-pretty">{point}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 mt-4 text-label text-ink-muted">{t.waive.everyone}</p>
            <p className="m-0 mt-1.5 flex items-start gap-2.5 border-l-4 border-ink py-1 pl-3 text-[15px] leading-[1.4] font-semibold">
              <Icon icon={ShieldCheck} size={20} className="mt-0.5 shrink-0" />
              <span className="[overflow-wrap:anywhere]">{format(t.waived.line, { name: memberLabel({ ...viewer, isViewer: false }, strings.expenses) })}</span>
            </p>
          </>
        )}
      </form>
    </Sheet>
  );
}

export type UndoReceiptWaiverProps = {
  tripId: string;
  expenseId: string;
  /**
   * The Server Action. FormData: `tripId`, `expenseId`. Same rules as the waiver; the page renders
   * again with the expense back to "ขาดใบเสร็จ" (or attached, if a Receipt came meanwhile).
   */
  action: ExpenseFormAction;
};

/**
 * "ยกเลิกการยกเว้น", under the waived line, for the Trip creator or Money holder. No confirm step: it
 * only brings the mark back, and waiving again is one tap.
 */
export function UndoReceiptWaiver({ tripId, expenseId, action }: UndoReceiptWaiverProps) {
  const strings = { receipts: useText("receipts", thReceipts), expenses: useText("expenses", thExpenses) };
  const t = strings.receipts;
  const [state, formAction, isPending] = useActionState(action, null);
  const error = waiverError(state, t, strings.expenses.closed, t.waived.undoFailed);
  const helpId = useId();
  const errorId = useId();

  return (
    <form action={formAction} className="mt-2 grid justify-items-start gap-1">
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="expenseId" value={expenseId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        icon={Undo2}
        busy={isPending}
        busyLabel={t.waived.undoing}
        className="-ml-1.5"
        aria-describedby={cn(helpId, error && errorId)}
      >
        {t.waived.undo}
      </Button>
      <p id={helpId} className="m-0 text-small text-ink-muted">
        {t.waived.undoHelp}
      </p>
      {error ? (
        <p id={errorId} role="alert" className="m-0 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato">
          {error}
        </p>
      ) : null}
    </form>
  );
}
