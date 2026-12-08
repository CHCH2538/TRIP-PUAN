import Link from "next/link";
import { History, Lock } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { DayHeading, ResultBlock, groupByDay } from "../../_components/day-group";
import type { ChangeEntry, ChangeSubject } from "../../_components/types";
import { ChangeRow, subjectLabel } from "./change-row";
import { useStrings } from "@/strings/use-strings";

export type ChangeHistoryProps = {
  /** Newest first. */
  changes: ChangeEntry[];
  /** One record's history (`?record=<recordId>`): names it, with "ดูทั้งหมด" back to every change. */
  recordFilter?: { subject: ChangeSubject; clearHref: string };
  /** The next page, built by the server. Leave out on the last page. */
  moreHref?: string;
};

/**
 * Change history under the page's TopBar ("ประวัติการแก้ไข"): every create, edit and delete of a money
 * record, grouped by day. Every Member sees the same list, and nothing on it can be changed.
 */
export function ChangeHistory({ changes, recordFilter, moreHref }: ChangeHistoryProps) {
  const poolLog = useStrings().poolLog;
  const t = poolLog.history;
  return (
    <div>
      <p className="m-0 flex items-start gap-2 border-l-4 border-ink bg-surface-raised p-3 text-[14px] leading-[1.5] font-medium">
        <Icon icon={Lock} size={18} className="mt-0.5" />
        <span>{t.note}</span>
      </p>

      {recordFilter ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="m-0 min-w-0 text-[14px] leading-[1.4] font-semibold">
            {format(t.only, { subject: subjectLabel(recordFilter.subject, poolLog) })}
          </p>
          <Link
            href={recordFilter.clearHref}
            className="inline-flex min-h-11 shrink-0 items-center text-[14px] font-semibold whitespace-nowrap underline decoration-2 underline-offset-4"
          >
            {t.showAll}
          </Link>
        </div>
      ) : null}

      {changes.length === 0 ? (
        <ResultBlock icon={History} title={t.empty.title} body={t.empty.body} />
      ) : (
        groupByDay(changes).map((group) => (
          <section key={group.day}>
            <DayHeading day={group.day} />
            <ul className="m-0 list-none p-0">
              {group.items.map((change) => (
                <ChangeRow key={change.changeId} change={change} day={group.day} />
              ))}
            </ul>
          </section>
        ))
      )}

      {moreHref && changes.length > 0 ? (
        <Link href={moreHref} scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }), "mt-space-5")}>
          {t.more}
        </Link>
      ) : null}
    </div>
  );
}
