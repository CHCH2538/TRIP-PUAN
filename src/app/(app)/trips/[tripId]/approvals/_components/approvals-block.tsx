// S06a approval: the Money holder's "รออนุมัติ" block at the top of the Trip home (ui-v1 S06a/approval).
// The Slips waiting, oldest first, then the Advances waiting for the viewer (SUC-22), and one way on: S14.
import Link from "next/link";
import { Clock } from "lucide-react";
import { Amount, Avatar, Icon, List, ListRow, Section, buttonVariants } from "@/components/tp";
import type { Satang } from "@/domain/money";
import { formatThaiTime } from "@/domain/thai-date";
import type { SlipToReview } from "@/server/data/slip-review";
import { format, getStrings } from "@/strings";
import { useStrings } from "@/strings/use-strings";
import { collectionLabel } from "../../collections/[collectionId]/slip/_components/slip-status";
import { slipSenderName } from "./slip-blocker";
import { approvalsReviewLabel } from "./review-label";

/** A waiting Advance the viewer may decide, as the Trip home lists it. */
export type AdvanceWaiting = { advanceId: string; title: string; satang: Satang; payerName: string; recordedAt: string };

export type ApprovalsBlockProps = {
  slips: SlipToReview[];
  /** SUC-22: the Advances waiting for the viewer (the Money holder), oldest first. */
  advances?: AdvanceWaiting[];
  /** "YYYY-MM-DD", Bangkok. */
  today: string;
  /** S14. */
  href: string;
};

export function ApprovalsBlock({ slips, advances = [], today, href }: ApprovalsBlockProps) {
  const t = getStrings().approvals;
  const a = getStrings().advances.queue;
  return (
    <Section
      title={
        <span className="inline-flex items-center gap-2">
          <Icon icon={Clock} />
          {format(t.tripLink, { count: slips.length + advances.length })}
        </span>
      }
    >
      <List>
        {slips.map((slip) => (
          <ListRow
            key={slip.slipId}
            lead={<Avatar name={slipSenderName(slip, t)} />}
            title={format(t.homeRow, { name: slipSenderName(slip, t) })}
            sub={`${slip.collection ? collectionLabel(slip.collection.number, slip.collection.name ?? undefined) : t.noCollection} · ${formatThaiTime(slip.sentAt, today)}`}
            end={slip.collection ? <Amount satang={slip.owedSatang} size="inline" /> : undefined}
          />
        ))}
        {advances.map((advance) => (
          <ListRow
            key={advance.advanceId}
            lead={<Avatar name={advance.payerName} />}
            title={format(a.homeRow, { name: advance.payerName })}
            sub={`${advance.title} · ${formatThaiTime(advance.recordedAt, today)}`}
            end={<Amount satang={advance.satang} size="inline" />}
          />
        ))}
      </List>
      <div className="mt-3.5">
        <Link href={href} className={buttonVariants({ block: true })}>
          {approvalsReviewLabel(useStrings().approvals, slips.length, advances.length)}
        </Link>
      </div>
    </Section>
  );
}
