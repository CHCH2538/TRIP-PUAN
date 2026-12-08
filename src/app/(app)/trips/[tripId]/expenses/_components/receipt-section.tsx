// No "use client": Expense detail (S13) is a server component; the thumbnail and undo are client leaves.
import Link from "next/link";
import { Camera, ShieldCheck } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { ReceiptMissingPill, ReceiptWaivedLine } from "./receipt-mark";
import type { ReceiptState } from "./receipt-src";
import { ReceiptThumb } from "./receipt-viewer";
import { UndoReceiptWaiver, type UndoReceiptWaiverProps } from "./receipt-waiver";
import { useStrings } from "@/strings/use-strings";

export type ExpenseReceiptProps = {
  /** Where this expense stands on its Receipt (dev-lead derives it). */
  receipt: ReceiptState;
  /** The expense's title, for the image's alt. */
  expenseTitle: string;
  /** Whoever may attach a photo (the edit sheet, or a page with a ReceiptField). Leave out to hide. */
  attachHref?: string;
  /**
   * Trip creator or Money holder, Pool expense, Trip not Closed: the link that opens
   * WaiveReceiptSheet (`?waive=1`). Shown only while the Receipt is missing.
   */
  waive?: { href: string; openerId: string };
  /**
   * Same people: undo a waiver. Shown only while waived. Not offered in SUC-21 (the data layer has no
   * undo, and the waive sheet says so): leave it out.
   */
  undo?: UndoReceiptWaiverProps;
};

const linkClass = cn(buttonVariants({ variant: "secondary", size: "sm" }));

/**
 * The Receipt part of Expense detail (S13), passed as `receiptSlot`. A thumbnail that opens full
 * screen; the waived line with who waived it; or, with neither, "ขาดใบเสร็จ" in words and what
 * completes it. Every Member sees the same; only the actions depend on who is looking.
 */
export function ExpenseReceipt({ receipt, expenseTitle, attachHref, waive, undo }: ExpenseReceiptProps) {
  const t = useStrings().receipts;
  const attach = attachHref ? (
    <Link href={attachHref} className={linkClass}>
      <Icon icon={Camera} />
      {t.section.attach}
    </Link>
  ) : null;

  let body;
  switch (receipt.kind) {
    case "attached":
      body = (
        <div className="mt-3 flex items-end gap-4">
          <ReceiptThumb src={receipt.src} alt={format(t.viewer.alt, { title: expenseTitle })} />
          <p className="m-0 pb-1 text-small text-ink-muted">{t.section.tapToView}</p>
        </div>
      );
      break;
    case "waived":
      body = (
        <div className="mt-3">
          <ReceiptWaivedLine by={receipt.by} at={receipt.at} />
          {undo ? <UndoReceiptWaiver {...undo} /> : null}
          {attach ? <div className="mt-2">{attach}</div> : null}
        </div>
      );
      break;
    case "missing":
      // Dashed: the same "still owed" outline as the pill. The words lead, so colour never carries it.
      body = (
        <div className="mt-3 border-2 border-dashed border-ink px-4 py-3.5">
          <ReceiptMissingPill />
          <p className="m-0 mt-2 text-[16px] leading-[1.35] font-bold">{t.missing.title}</p>
          <p className="m-0 mt-1 text-[14px] leading-[1.45] font-medium text-pretty">{t.missing.body}</p>
          {attach || waive ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              {attach}
              {waive ? (
                <Link id={waive.openerId} href={waive.href} scroll={false} className={linkClass}>
                  <Icon icon={ShieldCheck} />
                  {t.waive.open}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      );
      break;
    case "notNeeded":
      body = (
        <div className="mt-2">
          <p className="m-0 text-small text-ink-muted">{t.section.notNeeded}</p>
          {attach ? <div className="mt-2">{attach}</div> : null}
        </div>
      );
      break;
  }

  return <Section title={t.section.title}>{body}</Section>;
}
