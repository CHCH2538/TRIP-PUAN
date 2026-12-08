"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { PICKED_IMAGE_MAX_BYTES, prepareSlipImage } from "@/lib/slip-image";
import type { Strings } from "@/strings";
import { ReceiptField, receiptIssue } from "./receipt-field";
import type { ExpenseActionResult, ExpenseFormAction } from "./types";
import { useText } from "@/strings/text";
import { expenses as thExpenses } from "@/strings/th/expenses";
import { receipts as thReceipts } from "@/strings/th/receipts";

export type AttachReceiptFieldProps = {
  /**
   * attachReceiptAction, bound to the Trip and the expense. FormData: `receipt`, the photo after the
   * browser shrank it. The server checks the type and size again and strips the metadata.
   */
  action: ExpenseFormAction;
  /** The Receipt already attached: its Members-only image route. */
  src?: string;
  expenseTitle: string;
};

const refuse = (code: string): ExpenseActionResult => ({ ok: false, error: "invalid", issues: [{ path: "receipt", code }] });

/** The line under the field for a refusal. failed and forbidden have none: the field already says it didn't land. */
function uploadError(state: ExpenseActionResult, strings: Pick<Strings, "expenses" | "receipts">): string | undefined {
  if (state.ok) return undefined;
  if (state.error === "closed") return strings.expenses.closed;
  if (state.error === "invalid") return receiptIssue(state.issues.find((i) => i.path === "receipt")?.code ?? "", strings.receipts.field.issues);
  return undefined;
}

/**
 * ReceiptField wired to attachReceipt (SUC-21): a picked photo is shrunk like a Slip (prepareSlipImage)
 * and attached at once, replacing any Receipt already there. No removal once it has landed: SUC-21 has
 * no detach. A photo that failed can be tried again or dropped.
 */
export function AttachReceiptField({ action, src, expenseTitle }: AttachReceiptFieldProps) {
  const strings = { expenses: useText("expenses", thExpenses), receipts: useText("receipts", thReceipts) };
  // "เอารูปออก" after a failure: forget the failed attempt.
  const [dropped, setDropped] = useState(false);
  // Never let a throw reach the error boundary: a dropped connection should offer a retry.
  const [state, dispatch, isPending] = useActionState<ExpenseActionResult | null, File>(async (previous, file) => {
    try {
      if (file.size > PICKED_IMAGE_MAX_BYTES) return refuse("too_big");
      let prepared: File;
      try {
        prepared = await prepareSlipImage(file);
      } catch {
        return refuse("not_image");
      }
      const formData = new FormData();
      formData.set("receipt", prepared);
      return await action(previous, formData);
    } catch {
      return { ok: false, error: "failed" };
    }
  }, null);

  const send = (file: File) => {
    setDropped(false);
    startTransition(() => dispatch(file));
  };
  const failed = !isPending && !dropped && state?.ok === false;

  return (
    <ReceiptField
      need="pool"
      src={src}
      status={isPending ? "uploading" : failed ? "failed" : "idle"}
      onPick={send}
      onRetry={send}
      onRemove={failed ? () => setDropped(true) : undefined}
      expenseTitle={expenseTitle}
      error={failed ? uploadError(state, strings) : undefined}
    />
  );
}

export type AttachReceiptSheetProps = AttachReceiptFieldProps & {
  /** Where closing goes (the expense). */
  closeHref: string;
};

/** S13 "แนบรูปใบเสร็จ" (`?receipt=1`): the field on its own, for whoever may attach. The photo is saved on pick. */
export function AttachReceiptSheet({ closeHref, ...field }: AttachReceiptSheetProps) {
  const t = useText("receipts", thReceipts).section;
  const router = useRouter();
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.attach}
      footer={
        <Link href={closeHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
          {t.close}
        </Link>
      }
    >
      <AttachReceiptField {...field} />
    </Sheet>
  );
}
