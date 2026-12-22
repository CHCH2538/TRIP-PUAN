import Link from "next/link";
import { History, List as ListIcon, SearchX } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { ResultBlock } from "./day-group";
import { PoolLogFilterBar } from "./pool-log-filter-bar";
import { isFiltered } from "./pool-log-href";
import { PoolLogList } from "./pool-log-list";
import { PoolLogSearch } from "./pool-log-search";
import { PoolLogTotals } from "./pool-log-totals";
import { PoolOwed, type TakeBackBox } from "./pool-owed-box";
import type { PoolLogFilterOptions, PoolLogFilters, PoolLogMatch, PoolLogRowEntry, PoolLogTotals as Totals, PoolOwedBox } from "./types";
import { useStrings } from "@/strings/use-strings";

export type PoolLogScreenProps = {
  /** The whole Trip, never filtered. */
  totals: Totals;
  /** This page of matching entries, newest first. */
  entries: PoolLogRowEntry[];
  /** SUC-84: what the Pool wallet owes each Member for their own-money costs. Empty: no box. */
  owed?: PoolOwedBox[];
  /** SUC-84: the take-back button in the Money holder's own box. Leave out for everyone else. */
  takeBack?: TakeBackBox;
  /** What the server applied, after dropping ids that are not in the Trip. */
  filters: PoolLogFilters;
  filterOptions: PoolLogFilterOptions;
  /** Every match (not just this page). Needed when a filter or search is on. */
  match?: PoolLogMatch;
  /** "/trips/<tripId>/pool-log". */
  basePath: string;
  /** "/trips/<tripId>/pool-log/history". */
  historyHref: string;
  /** "ดูเพิ่ม": the same filters with 30 more (poolLogMoreHref). Leave out on the last page. */
  moreHref?: string;
};

const linkClass =
  "inline-flex min-h-11 items-center gap-1.5 text-[14px] leading-[1.2] font-semibold whitespace-nowrap underline decoration-2 underline-offset-4";

/**
 * S12: the Pool log under the page's TopBar ("บันทึกกองกลาง"). Totals (or, when filtered, what
 * matched), search, filters, then the entries by day. Read-only for every Member.
 */
export function PoolLogScreen({ totals, entries, owed = [], takeBack, filters, filterOptions, match, basePath, historyHref, moreHref }: PoolLogScreenProps) {
  const t = useStrings().poolLog;
  const filtered = isFiltered(filters);
  const nothingYet = !filtered && entries.length === 0;

  const summary = match
    ? [
        format(t.match.count, { count: match.count }),
        match.inSatang > 0 && format(t.match.in, { amount: formatBaht(match.inSatang) }),
        match.outSatang > 0 && format(t.match.out, { amount: formatBaht(match.outSatang) }),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const found = (match?.count ?? entries.length) > 0;
  // Only a search is on (no filter chip): its clear control says ล้างคำค้น, not ล้างตัวกรอง (C-12).
  const searchOnly = Boolean(filters.q) && !isFiltered({ ...filters, q: undefined });
  const clearLabel = searchOnly ? t.search.clear : t.match.clear;
  const showSummary = filtered && found;

  return (
    <div>
      {/*
        The result count is a live region that stays on the page from the first render, so a search
        (a client navigation, PoolLogSearch) announces its new count (C-26). It shows only when
        something matched: with no match, the block below says so, with the one clear control (C-12),
        and the region still reads ไม่พบรายการ.
      */}
      <div className={showSummary ? "flex items-center justify-between gap-3" : undefined}>
        <p role="status" className={showSummary ? "m-0 text-[14px] leading-[1.4] font-semibold" : "sr-only"}>
          {filtered ? (found && summary ? summary : t.match.none) : ""}
        </p>
        {showSummary ? (
          <Link href={basePath} className={linkClass}>
            {clearLabel}
          </Link>
        ) : null}
      </div>
      {filtered ? null : (
        <>
          <PoolLogTotals totals={totals} className="mt-space-5" />
          <PoolOwed owed={owed} takeBack={takeBack} className="mt-3" />
          <p className="m-0 mt-1 flex justify-end">
            <Link href={historyHref} className={linkClass}>
              <Icon icon={History} size={18} />
              {t.historyLink}
            </Link>
          </p>
        </>
      )}

      {nothingYet ? (
        <ResultBlock icon={ListIcon} title={t.empty.title} body={t.empty.body} />
      ) : (
        <>
          <PoolLogSearch basePath={basePath} filters={filters} className="mt-3" />
          <PoolLogFilterBar basePath={basePath} filters={filters} options={filterOptions} className="mt-3" />
          {entries.length === 0 ? (
            <ResultBlock
              icon={SearchX}
              title={searchOnly && filters.q ? format(t.noMatch.titleSearch, { q: filters.q }) : t.noMatch.title}
              body={searchOnly ? t.noMatch.bodySearch : t.noMatch.body}
              action={
                <Link href={basePath} className={cn(buttonVariants({ variant: "secondary" }))}>
                  {searchOnly ? t.search.clear : t.noMatch.clear}
                </Link>
              }
            />
          ) : (
            <PoolLogList entries={entries} />
          )}
          {moreHref && entries.length > 0 ? (
            <Link href={moreHref} scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }), "mt-space-5")}>
              {t.more}
            </Link>
          ) : null}
        </>
      )}
    </div>
  );
}
