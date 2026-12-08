// S06a approval: the Money holder's "รออนุมัติ" block at the top of the Trip home (ui-v1 S06a/approval).
// The Slips waiting, oldest first, then the Advances waiting for the viewer (SUC-22), and one way on: S14.
import Link from "next/link";
import { Clock } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import { formatTime } from "@/domain/dates";
import type { SlipToReview } from "@/server/data/slip-review";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";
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
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.approvals;
  const a = strings.advances.queue;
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
            title={slip.isFromRemovedMember ? t.homeRowRemoved : format(t.homeRow, { name: slip.memberName })}
            sub={`${slip.collection ? collectionLabel(slip.collection.number, slip.collection.name ?? undefined, strings.slip) : t.noCollection} · ${formatTime(slip.sentAt, today, locale)}`}
            end={slip.collection ? <Amount satang={slip.owedSatang} size="inline" /> : undefined}
          />
        ))}
        {advances.map((advance) => (
          <ListRow
            key={advance.advanceId}
            lead={<Avatar name={advance.payerName} />}
            title={format(a.homeRow, { name: advance.payerName })}
            sub={`${advance.title} · ${formatTime(advance.recordedAt, today, locale)}`}
            end={<Amount satang={advance.satang} size="inline" />}
          />
        ))}
      </List>
      <div className="mt-3.5">
        <Link href={href} className={buttonVariants({ block: true })}>
          {approvalsReviewLabel(t, slips.length, advances.length)}
        </Link>
      </div>
    </Section>
  );
}
