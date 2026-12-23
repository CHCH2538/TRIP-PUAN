// SUC-25 spending charts (ui-v1 S06b cats, days, numbers). Plain HTML bars, no chart library: one ink
// series on a line track; sun only marks today, always with an ink outline and the word "วันนี้". Every
// figure is printed as text where it fits, and each chart has a table with the same numbers.
// No hooks: these render on the server or inside SpendingSection.
import Link from "next/link";
import type { CSSProperties, Ref } from "react";
import { ChevronRight } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { formatBaht, type Satang } from "@/domain/money";
import { formatDate, formatDateRange } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { barPercent, categoryRows, DAY_FULL_MAX, daySeries, sortCategories, wholePercents, type DayPoint } from "./spending-model";
import type { SpendingCategory, SpendingDay } from "./types";
import { useLocale, useText } from "@/strings/text";
import { spending as thSpending } from "@/strings/th/spending";

const OUTLINE = "shadow-[inset_0_0_0_2px_var(--color-ink)]";

/* ---------------------------------------------------------------- by category */

export type SpendingByCategoryProps = {
  categories: SpendingCategory[];
  /** The "อีก n หมวด" row opens the full table. Without it the row is plain text. */
  onShowAll?: () => void;
};

/**
 * Horizontal bars, biggest first, scaled to the largest row. Each row: name, amount, bar, % of what was
 * spent. A row links to the Pool log for that category; the folded row opens the table.
 */
export function SpendingByCategory({ categories, onShowAll }: SpendingByCategoryProps) {
  const t = useText("spending", thSpending);
  const rows = categoryRows(categories);
  const max = Math.max(0, ...rows.map((r) => (r.kind === "category" ? r.category.satang : r.satang)));
  const rowClass =
    "group grid w-full min-h-11 grid-cols-[minmax(0,1fr)_18px] items-center gap-x-2.5 gap-y-2 border-b border-line py-3 text-left text-inherit no-underline";

  return (
    <ul className="m-0 mt-1 list-none p-0">
      {rows.map((row) => {
        const folded = row.kind === "more";
        const satang = folded ? row.satang : row.category.satang;
        const inner = (
          <>
            <span className="flex min-w-0 items-start justify-between gap-3">
              <span className="min-w-0 text-[16px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">
                <span className="group-hover:underline group-hover:underline-offset-3">
                  {folded ? format(t.category.more, { count: row.count }) : row.category.name}
                </span>
                {folded ? <span className="block text-small text-ink-muted">{row.names.join(", ")}</span> : null}
              </span>
              <Amount satang={satang} size="sm" className="shrink-0 leading-[1.35]" />
            </span>
            <span className="col-start-1 flex items-center gap-2.5">
              <span aria-hidden="true" className="h-3 flex-1 bg-line">
                <span
                  className={cn("block h-full", folded || row.category.isPersonal ? cn("bg-surface", OUTLINE) : "bg-ink")}
                  style={{ width: `${barPercent(satang, max).toFixed(1)}%` }}
                />
              </span>
              <span className="min-w-[3em] text-right text-[14px] leading-none font-bold tabular-nums">
                {row.percent}%<span className="sr-only">{t.category.shareSr}</span>
              </span>
            </span>
            {folded || row.category.href ? <Icon icon={ChevronRight} size={18} className="col-start-2 row-span-2 row-start-1 text-ink-muted" /> : null}
          </>
        );
        return (
          <li key={folded ? "more" : row.category.categoryId}>
            {folded ? (
              onShowAll ? (
                <button type="button" onClick={onShowAll} className={cn(rowClass, "cursor-pointer bg-transparent px-0 font-[inherit]")}>
                  {inner}
                  <span className="sr-only">{t.category.moreSr}</span>
                </button>
              ) : (
                <div className={cn(rowClass, "grid-cols-[minmax(0,1fr)]")}>{inner}</div>
              )
            ) : row.category.href ? (
              <Link href={row.category.href} className={rowClass}>
                {inner}
              </Link>
            ) : (
              <div className={cn(rowClass, "group-hover:no-underline grid-cols-[minmax(0,1fr)]")}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------------- by day */

export type SpendingByDayProps = {
  days: SpendingDay[];
  today: string;
  beforeTripSatang?: Satang;
};

/** Bar heights in px: the full layout keeps room on top for each column's amount. */
const PLOT = { full: 124, compact: 140 } as const;

/** Compact x labels: every day up to two weeks; longer Trips label day 1, every 7th day and today. */
function compactLabel(point: DayPoint, index: number, count: number): string {
  const show = count <= 14 || index === 0 || index % 7 === 0 || point.state === "today";
  return show ? String(Number(point.date.slice(8, 10))) : "";
}

/**
 * One column per Trip day, ฿0 days included, on a 2px ink baseline. Up to 5 days each column prints its
 * amount and date; longer Trips go compact (day numbers, the range under the axis, the highest day in
 * the key) so 14 days still fit 320px. The dashed line is the daily average so far, named in the key.
 */
export function SpendingByDay({ days, today, beforeTripSatang = 0 }: SpendingByDayProps) {
  const locale = useLocale();
  const t = useText("spending", thSpending);
  const s = daySeries(days, today);
  const n = s.points.length;
  if (n === 0) return null;
  const compact = n > DAY_FULL_MAX;
  const H = compact ? PLOT.compact : PLOT.full;
  const px = (satang: Satang) => Math.round((barPercent(satang, s.maxSatang) / 100) * H);
  const cols: CSSProperties = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };
  const range = formatDateRange(s.points[0]!.date, s.points[n - 1]!.date, locale);
  const todayIndex = s.points.findIndex((p) => p.state === "today");
  const showAverage = s.sofar >= 2 && s.maxSatang > 0;

  const series = s.points
    .map((p) => {
      const values = { date: formatDate(p.date, locale), amount: formatBaht(p.satang) };
      return format(p.state === "future" ? t.day.pointFuture : p.state === "today" ? t.day.pointToday : t.day.pointPast, values);
    })
    .join(", ");
  const label = [
    format(t.day.chartLabel, { dates: range, series }),
    s.sofar > 0 ? format(t.day.chartAverage, { amount: formatBaht(s.averageSatang), count: s.sofar }) : null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div className="mt-3.5">
      <div role="img" aria-label={label}>
        <div className={cn("relative grid h-[170px] items-end border-b-2 border-ink", compact ? "gap-1" : "gap-0")} style={cols}>
          {s.points.map((p) => (
            <div key={p.date} className="flex h-full min-w-0 flex-col items-center justify-end">
              {compact ? null : p.state === "future" ? (
                <span className="mb-1.5 text-center text-[13px] leading-[1.3] font-medium text-ink-muted">{t.day.future}</span>
              ) : (
                <span className="relative z-[2] mb-1.5 bg-surface px-0.5 text-[13px] leading-[1.3] font-bold whitespace-nowrap tabular-nums">
                  {formatBaht(p.satang)}
                </span>
              )}
              {p.state === "future" ? null : (
                <span
                  data-day-bar={p.date}
                  className={cn("block", compact ? "w-full max-w-[26px]" : "w-[26px]", p.state === "today" ? cn("bg-sun", OUTLINE) : "bg-ink")}
                  style={{ height: `${px(p.satang)}px` }}
                />
              )}
            </div>
          ))}
          {showAverage ? (
            <span
              aria-hidden="true"
              data-average
              className="absolute inset-x-0 z-[1] h-0.5 bg-[repeating-linear-gradient(90deg,var(--color-ink-muted)_0_6px,transparent_6px_10px)] shadow-[0_0_0_1px_var(--color-surface)]"
              style={{ bottom: `${px(s.averageSatang)}px` }}
            />
          ) : null}
        </div>
        <div className={cn("mt-1.5 grid text-center text-[13px] leading-[1.35] font-medium", compact && "gap-1")} style={cols}>
          {s.points.map((p, i) => (
            <span
              key={p.date}
              className={cn("min-w-0 whitespace-nowrap", p.state === "future" && "text-ink-muted", p.state === "today" && "font-bold")}
            >
              {compact ? compactLabel(p, i, n) : formatDate(p.date, locale)}
            </span>
          ))}
        </div>
        {todayIndex >= 0 ? (
          <div className="mt-1 grid" style={cols}>
            <span
              className={cn(
                "rounded-full bg-sun px-2 py-0.5 text-[13px] leading-[1.2] font-bold whitespace-nowrap text-on-sun",
                todayIndex === 0 && compact ? "justify-self-start" : todayIndex === n - 1 && compact ? "justify-self-end" : "justify-self-center",
              )}
              style={{ gridColumnStart: todayIndex + 1 }}
            >
              {t.day.today}
            </span>
          </div>
        ) : null}
        {compact ? <p className="m-0 mt-1 text-small text-ink-muted">{range}</p> : null}
      </div>
      {showAverage ? (
        <p className="m-0 mt-3 flex items-center gap-2 text-small">
          <i aria-hidden="true" className="h-0.5 w-[22px] flex-none bg-[repeating-linear-gradient(90deg,var(--color-ink-muted)_0_6px,transparent_6px_10px)]" />
          <span>{format(t.day.averageKey, { amount: formatBaht(s.averageSatang), count: s.sofar })}</span>
        </p>
      ) : null}
      {compact && s.highest ? (
        <p className="m-0 mt-1.5 text-small">
          {format(t.day.highest, { date: formatDate(s.highest.date, locale), amount: formatBaht(s.highest.satang) })}
        </p>
      ) : null}
      {beforeTripSatang > 0 ? (
        <p className="m-0 mt-1.5 text-small text-ink-muted">{format(t.day.beforeTrip, { amount: formatBaht(beforeTripSatang) })}</p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- plain numbers */

const TABLE = "mt-2.5 w-full border-collapse text-[15px] leading-[1.4] font-medium focus-visible:outline-offset-4";
const TH_COL = "border-b-2 border-ink py-1.5 text-left text-small font-semibold text-ink-muted";
const CELL = "border-b border-line py-[11px] align-top";
const NUM = "pl-3 text-right whitespace-nowrap";
const FOOT = "border-t-2 border-ink py-[11px] align-top font-bold";

export type SpendingCategoryTableProps = { categories: SpendingCategory[]; ref?: Ref<HTMLTableElement> };

/** Every category (none folded), its amount and % of what was spent, then the total. */
export function SpendingCategoryTable({ categories, ref }: SpendingCategoryTableProps) {
  const t = useText("spending", thSpending);
  const sorted = sortCategories(categories);
  const percents = wholePercents(sorted.map((c) => c.satang));
  const total = sorted.reduce((sum, c) => sum + c.satang, 0);
  return (
    <table ref={ref} tabIndex={-1} className={TABLE}>
      <caption className="sr-only">{t.table.categoryCaption}</caption>
      <thead>
        <tr>
          <th scope="col" className={TH_COL}>
            {t.table.category}
          </th>
          <th scope="col" className={cn(TH_COL, NUM)}>
            {t.table.spent}
          </th>
          <th scope="col" className={cn(TH_COL, NUM)}>
            {t.table.share}
          </th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((c, i) => (
          <tr key={c.categoryId}>
            <th scope="row" className={cn(CELL, "text-left font-semibold [overflow-wrap:anywhere]")}>
              {c.href ? (
                <Link href={c.href} className="inline-flex min-h-11 items-center text-inherit underline decoration-1 underline-offset-3">
                  {c.name}
                </Link>
              ) : (
                c.name
              )}
            </th>
            <td className={cn(CELL, NUM)}>
              <Amount satang={c.satang} size="sm" className="text-[16px]" />
            </td>
            <td className={cn(CELL, NUM, "tabular-nums")}>{percents[i]}%</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" className={cn(FOOT, "text-left")}>
            {format(t.table.categoryTotal, { count: sorted.filter((c) => !c.isPersonal).length })}
          </th>
          <td className={cn(FOOT, NUM)}>
            <Amount satang={total} size="sm" className="text-[16px]" />
          </td>
          <td className={cn(FOOT, NUM, "tabular-nums")}>100%</td>
        </tr>
      </tfoot>
    </table>
  );
}

export type SpendingDayTableProps = SpendingByDayProps & { ref?: Ref<HTMLTableElement> };

/** Each Trip day with its amount, "วันนี้" and "ยังไม่ถึง" in words, then the total and the daily average. */
export function SpendingDayTable({ days, today, beforeTripSatang = 0, ref }: SpendingDayTableProps) {
  const locale = useLocale();
  const t = useText("spending", thSpending);
  const s = daySeries(days, today);
  const total = s.daysSatang + beforeTripSatang;
  return (
    <table ref={ref} tabIndex={-1} className={TABLE}>
      <caption className="sr-only">{t.table.dayCaption}</caption>
      <thead>
        <tr>
          <th scope="col" className={TH_COL}>
            {t.table.day}
          </th>
          <th scope="col" className={cn(TH_COL, NUM)}>
            {t.table.spent}
          </th>
        </tr>
      </thead>
      <tbody>
        {beforeTripSatang > 0 ? (
          <tr>
            <th scope="row" className={cn(CELL, "text-left font-semibold")}>
              {t.table.beforeTrip}
            </th>
            <td className={cn(CELL, NUM)}>
              <Amount satang={beforeTripSatang} size="sm" className="text-[16px]" />
            </td>
          </tr>
        ) : null}
        {s.points.map((p) => (
          <tr key={p.date}>
            <th scope="row" className={cn(CELL, "text-left font-semibold", p.state === "future" && "font-medium text-ink-muted")}>
              {formatDate(p.date, locale)}
              {p.state === "today" ? (
                <span className="ml-1.5 inline-block rounded-full bg-sun px-2 py-0.5 text-[13px] leading-[1.2] font-bold text-on-sun">
                  {t.day.today}
                </span>
              ) : null}
            </th>
            <td className={cn(CELL, NUM)}>
              {p.state === "future" ? (
                <span className="text-small text-ink-muted">{t.day.future}</span>
              ) : (
                <Amount satang={p.satang} size="sm" className="text-[16px]" />
              )}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" className={cn(FOOT, "text-left")}>
            {beforeTripSatang > 0 ? t.table.totalAll : format(t.table.dayTotal, { count: s.sofar })}
          </th>
          <td className={cn(FOOT, NUM)}>
            <Amount satang={total} size="sm" className="text-[16px]" />
          </td>
        </tr>
        {s.sofar > 0 ? (
          <tr>
            <th scope="row" className="py-[11px] text-left align-top font-bold">
              {t.table.average}
            </th>
            <td className={cn("py-[11px] align-top font-bold", NUM)}>
              <Amount satang={s.averageSatang} size="sm" className="text-[16px]" />
            </td>
          </tr>
        ) : null}
      </tfoot>
    </table>
  );
}
