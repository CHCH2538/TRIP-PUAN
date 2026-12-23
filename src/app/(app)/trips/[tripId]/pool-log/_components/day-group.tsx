import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import type { Satang } from "@/domain/money";
import { bangkokDay } from "@/domain/thai-date";
import { formatDate } from "@/domain/dates";
import { useLocale } from "@/strings/text";

/** Splits items (already newest first) into Bangkok days, keeping their order. */
export function groupByDay<T extends { at: string }>(items: T[]): Array<{ day: string; items: T[] }> {
  const groups: Array<{ day: string; items: T[] }> = [];
  for (const item of items) {
    const day = bangkokDay(item.at);
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

/** One day's heading in a dated list: "15 ม.ค." then a 2px ink rule to the edge (ui-v1 `.grp`), or to that day's total. */
export function DayHeading({ day, totalSatang }: { day: string; totalSatang?: Satang }) {
  const locale = useLocale();
  return (
    <h2 className="m-0 mt-[22px] mb-1 flex items-center gap-2.5 text-[14px] leading-[1.4] font-bold after:h-0.5 after:flex-1 after:bg-ink after:content-['']">
      {formatDate(day, locale)}
      {totalSatang === undefined ? null : (
        <>
          {" "}
          <Amount satang={totalSatang} size="inline" className="order-1" />
        </>
      )}
    </h2>
  );
}

/**
 * An empty or no-match result: a glyph mixing a square (with the icon) and a sun disc, a title, a
 * line of help, and an optional action. Same shapes as OfflineState. The title is an h2 under the
 * page's h1, so heading navigation finds it (C-13).
 */
export function ResultBlock({
  icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: ReactNode;
  body: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-2 pt-9 pb-2 text-center">
      <span aria-hidden="true" className="relative block h-[100px] w-28">
        <i className="absolute top-0 right-1 size-[60px] rounded-full bg-sun" />
        <b className="absolute bottom-0 left-2.5 grid size-[76px] place-items-center border-2 border-ink bg-surface">
          <Icon icon={icon} size={36} strokeWidth={2.5} />
        </b>
      </span>
      <h2 className="m-0 mt-2.5 text-[20px] leading-[1.35] font-bold [overflow-wrap:anywhere]">{title}</h2>
      <p className="m-0 max-w-[30ch] text-body text-balance text-ink-muted">{body}</p>
      {action ? <div className="mt-space-4">{action}</div> : null}
    </div>
  );
}
