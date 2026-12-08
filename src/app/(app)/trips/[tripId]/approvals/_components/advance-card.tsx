// One Advance in the S14 queue, the Slip card's sibling: the Receipt beside who paid what, how it is
// split, and the two actions. Approving is one tap; rejecting opens the reason sheet.
import type { ReactNode } from "react";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { Section } from "@/components/tp/section";
import type { Satang } from "@/domain/money";
import { formatTime } from "@/domain/dates";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";
import { AdvanceDecision } from "../../advances/_components/advance-decision";
import { advanceOpenerId } from "../../advances/_components/advance-detail";
import type { AdvanceFormAction } from "../../advances/_components/types";
import type { ExpenseMember } from "../../expenses/_components/types";

/** One pending Advance, as S14 lists it (oldest first). */
export type AdvanceToReview = {
  advanceId: string;
  title: string;
  satang: Satang;
  categoryName: string;
  paidBy: ExpenseMember;
  /** ISO timestamp. */
  recordedAt: string;
  /** "หาร 6 คน · คนละ ฿990", already worked out (splitLine). */
  splitText: string;
  /** False when no Receipt is attached (SUC-21): the card says so in words. */
  hasReceipt: boolean;
  /** No photo, but the Trip creator or Money holder waived it: it can be approved. */
  receiptWaived?: boolean;
};

export type AdvanceCardProps = {
  tripId: string;
  advance: AdvanceToReview;
  /** "YYYY-MM-DD", Bangkok: times today show without the day. */
  today: string;
  /** The Advance detail: the title links there, for the full split and the Receipt. */
  href: string;
  approveAction: AdvanceFormAction;
  /** `?reject=<advanceId>` on S14. */
  rejectHref: string;
  /** False while a new Money holder is asked: nothing can be decided (as Slips). */
  canDecide: boolean;
  /** SUC-21: the Receipt thumbnail (72px wide, as SlipThumb). A dashed tile with the icon when there is none. */
  receiptSlot?: ReactNode;
};

export function AdvanceCard({ tripId, advance, today, href, approveAction, rejectHref, canDecide, receiptSlot }: AdvanceCardProps) {
  const locale = useLocale();
  const t = useStrings().advances;
  const name = advance.paidBy.displayName;
  return (
    <article className="mt-3 border-t-2 border-ink pt-3 first:border-t-0">
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        {receiptSlot ?? (
          // No Receipt: a muted filled square (straight, no border: a placeholder, not an "add" button) where the photo would be.
          <span aria-hidden="true" className="grid h-24 w-[72px] place-items-center bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] text-ink-muted">
            <Icon icon={ReceiptText} size={28} />
          </span>
        )}
        <div className="min-w-0">
          <p className="m-0 [overflow-wrap:anywhere]">
            <b>{name}</b> · {advance.categoryName}
          </p>
          <p className="m-0 mt-0.5 font-semibold [overflow-wrap:anywhere]">
            <Link href={href} className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">
              {advance.title}
            </Link>
          </p>
          <p className="m-0 my-1">
            <Amount satang={advance.satang} size="inline" />
          </p>
          <p className="m-0 text-small text-ink-muted">{advance.splitText}</p>
          <p className="m-0 text-small text-ink-muted">{format(t.queue.recorded, { time: formatTime(advance.recordedAt, today, locale) })}</p>
          {advance.hasReceipt ? null : advance.receiptWaived ? (
            <Pill icon={ReceiptText} className="mt-2">
              {t.queue.waived}
            </Pill>
          ) : (
            <>
              <Pill variant="unpaid" icon={ReceiptText} className="mt-2">
                {t.queue.noReceipt}
              </Pill>
              <p className="m-0 mt-1.5 text-small [overflow-wrap:anywhere]">{format(t.queue.noReceiptHelp, { name })}</p>
            </>
          )}
        </div>
      </div>
      {canDecide ? (
        <AdvanceDecision
          tripId={tripId}
          advanceId={advance.advanceId}
          approveAction={approveAction}
          hasReceiptOrWaiver={advance.hasReceipt || advance.receiptWaived === true}
          rejectHref={rejectHref}
          rejectId={advanceOpenerId.reject(advance.advanceId)}
        />
      ) : null}
    </article>
  );
}

export type AdvanceQueueProps = Omit<AdvanceCardProps, "advance" | "href" | "approveAction" | "rejectHref" | "receiptSlot"> & {
  advances: AdvanceToReview[];
  hrefFor: (advanceId: string) => string;
  approveActionFor: (advanceId: string) => AdvanceFormAction;
  rejectHrefFor: (advanceId: string) => string;
  /** SUC-21: each card's Receipt thumbnail. */
  receiptFor?: (advanceId: string) => ReactNode;
};

/** S14's second section, under the Slips: "สำรองจ่ายรออนุมัติ (2)". Renders nothing when empty. */
export function AdvanceQueue({ advances, hrefFor, approveActionFor, rejectHrefFor, receiptFor, ...card }: AdvanceQueueProps) {
  const t = useStrings().advances;
  if (advances.length === 0) return null;
  return (
    <Section title={format(t.queue.title, { count: advances.length })}>
      {advances.map((a) => (
        <AdvanceCard
          key={a.advanceId}
          {...card}
          advance={a}
          href={hrefFor(a.advanceId)}
          approveAction={approveActionFor(a.advanceId)}
          rejectHref={rejectHrefFor(a.advanceId)}
          receiptSlot={receiptFor?.(a.advanceId)}
        />
      ))}
    </Section>
  );
}
