// No "use client": rows and Expense detail are server components.
import type { ReactNode } from "react";
import { ReceiptText, ShieldCheck } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { formatTime } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { memberLabel } from "./expense-format";
import type { ExpenseMember } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

/**
 * "ขาดใบเสร็จ": a Pool expense with neither a Receipt nor a waiver. The unpaid pill's dashed outline
 * (something still owed) with a receipt icon; the words carry it, never the colour or the dash alone.
 */
export function ReceiptMissingPill({ className, label }: { className?: string; label?: string }) {
  const words = useStrings().receipts.missing.pill;
  return (
    <Pill variant="unpaid" icon={ReceiptText} className={className}>
      {label ?? words}
    </Pill>
  );
}

/**
 * A row title with the "ขาดใบเสร็จ" pill after it, for the Pool log row and any expense list. Pass
 * `missing` straight from the data; when false this is just the title.
 *
 * The title is plain inline text and the pill is one inline box after it (SUC-83). The pill follows
 * the last word, and goes to the next line whole when it doesn't fit. Nothing here is a flex item, so
 * the title can never be squeezed to one letter per line beside the pill ("tes / t", SUC-63); a long
 * unbroken name still breaks at the row edge, as ListRow's title does.
 *
 * The row's amount never shrinks, so on a narrow screen or with large text the title column can be
 * narrower than the pill. Side padding is 8px here (99px wide), so it fits the 103px column of a 320px
 * screen. In anything narrower the pill takes the column's width and its words wrap inside it, so it
 * never sticks out over the amount.
 */
export function ReceiptMarkedTitle({ children, missing, label }: { children: ReactNode; missing: boolean; label?: string }) {
  if (!missing) return <>{children}</>;
  return (
    <>
      <span data-receipt-title>{children}</span>
      {/* A real space: where the line may break before the pill, and a pause for a screen reader. */}{" "}
      <ReceiptMissingPill label={label} className="my-1 h-auto min-h-7 max-w-full px-2 py-1 text-left align-middle leading-[1.2] whitespace-normal [overflow-wrap:anywhere]" />
    </>
  );
}

export type ReceiptWaivedLineProps = {
  /** The Trip creator or Money holder who waived it, by their name now. */
  by: ExpenseMember;
  /** ISO timestamp of the waiver. */
  at: string;
  className?: string;
};

/**
 * The line every Member sees on a waived Pool expense: "ไม่มีใบเสร็จ · ต้น ยกเว้นให้", then when.
 * Solid ink rule on the left and a shield: settled, on purpose, by a named person.
 */
export function ReceiptWaivedLine({ by, at, className }: ReceiptWaivedLineProps) {
  const locale = useLocale();
  const t = useStrings().receipts.waived;
  return (
    <p className={cn("m-0 flex items-start gap-2.5 border-l-4 border-ink py-1 pl-3", className)}>
      <Icon icon={ShieldCheck} size={20} className="mt-0.5 shrink-0" />
      <span className="min-w-0">
        <span className="block text-[15px] leading-[1.4] font-semibold [overflow-wrap:anywhere]">
          {format(t.line, { name: memberLabel(by) })}
        </span>
        <span className="block text-small text-ink-muted">{format(t.when, { time: formatTime(at, "", locale) })}</span>
      </span>
    </p>
  );
}
