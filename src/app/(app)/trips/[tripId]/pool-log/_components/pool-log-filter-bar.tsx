"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { formatDate } from "@/domain/dates";
import { digestWindow } from "@/domain/pool-digest";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { poolLogHref } from "./pool-log-href";
import type { PoolLogDirection, PoolLogFilterOptions, PoolLogFilters } from "./types";
import { useLocale, useText } from "@/strings/text";
import { leftMember as thLeftMember } from "@/strings/th/left-member";
import { poolLog as thPoolLog } from "@/strings/th/pool-log";

export type PoolLogFilterBarProps = {
  /** "/trips/<tripId>/pool-log". */
  basePath: string;
  /** The filters the server applied. */
  filters: PoolLogFilters;
  options: PoolLogFilterOptions;
  className?: string;
};

type Key = "member" | "collection" | "category" | "date";
type Option = { value: string; label: string };

const chipClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink px-4 text-[14px] leading-[1.2] font-semibold whitespace-nowrap";

function FilterChip({
  name,
  current,
  options,
  allLabel,
  title,
  hrefFor,
}: {
  name: string;
  current?: string;
  options: Option[];
  allLabel: string;
  title: string;
  hrefFor: (value: string | undefined) => string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === current);
  const t = useText("poolLog", thPoolLog).filters;
  const rows: Array<Option & { href: string; on: boolean }> = [
    { value: "", label: allLabel, href: hrefFor(undefined), on: !chosen },
    ...options.map((o) => ({ ...o, href: hrefFor(o.value), on: o.value === chosen?.value })),
  ];

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={title}
      trigger={
        <button
          type="button"
          aria-label={chosen ? format(t.chosen, { filter: name, value: chosen.label }) : undefined}
          className={cn(chipClass, chosen ? "bg-ink text-surface" : "bg-transparent text-ink")}
        >
          {chosen ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
          <span className="max-w-[12ch] truncate">{chosen ? chosen.label : name}</span>
          <Icon icon={ChevronDown} size={16} strokeWidth={3} />
        </button>
      }
    >
      <ul className="m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.value || "all"}>
            <Link
              href={row.href}
              aria-current={row.on ? "true" : undefined}
              onClick={() => setOpen(false)}
              className="flex min-h-[60px] items-center gap-3 border-b border-line text-[16px] leading-[1.35] font-semibold text-inherit no-underline hover:underline hover:underline-offset-3"
            >
              <span className="min-w-0 flex-1">{row.label}</span>
              {row.on ? <Icon icon={Check} strokeWidth={3} /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/**
 * Stage 2: ทั้งหมด, เงินเข้า, เงินออก as three link chips. A category filter means money out, so
 * เงินออก shows as on while one is set; เงินเข้า and ทั้งหมด clear it.
 */
function DirectionChips({ basePath, filters }: { basePath: string; filters: PoolLogFilters }) {
  const t = useText("poolLog", thPoolLog).filters.dir;
  const current: PoolLogDirection | undefined = filters.dir ?? (filters.category ? "out" : undefined);
  const chips: Array<{ key: string; label: string; on: boolean; href: string }> = [
    { key: "all", label: t.all, on: !current, href: poolLogHref(basePath, filters, { dir: undefined, category: undefined, limit: undefined }) },
    { key: "in", label: t.in, on: current === "in", href: poolLogHref(basePath, filters, { dir: "in", category: undefined, limit: undefined }) },
    { key: "out", label: t.out, on: current === "out", href: poolLogHref(basePath, filters, { dir: "out", limit: undefined }) },
  ];
  return (
    <div role="group" aria-label={t.label} className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <Link
          key={chip.key}
          href={chip.href}
          aria-current={chip.on ? "true" : undefined}
          className={cn(chipClass, "no-underline", chip.on ? "bg-ink text-surface" : "bg-transparent text-ink")}
        >
          {chip.on ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
          {chip.label}
        </Link>
      ))}
    </div>
  );
}

/**
 * The S12 filter row: สมาชิก, รอบเก็บเงิน, หมวด, วันที่ (Stage 2 puts เงินเข้า / เงินออก above them).
 * A chip that is on is filled ink with a tick and names its value. Each opens a sheet of links; the
 * server filters and the browser never does. A filter with fewer than two choices is left out.
 */
export function PoolLogFilterBar({ basePath, filters, options, className }: PoolLogFilterBarProps) {
  const locale = useLocale();
  const strings = { poolLog: useText("poolLog", thPoolLog), leftMember: useText("leftMember", thLeftMember) };
  const t = strings.poolLog;
  const href = (key: Key) => (value: string | undefined) =>
    poolLogHref(basePath, filters, {
      [key]: value,
      limit: undefined,
      // A category means money out: drop a เงินเข้า filter that could never match.
      ...(key === "category" && value && filters.dir === "in" ? { dir: undefined } : {}),
    });

  const chips: Array<{ key: Key; options: Option[]; strings: { chip: string; title: string; all: string } }> = [
    {
      key: "member",
      strings: t.filters.member,
      options: options.members.map((m) => ({
        value: m.memberId,
        label: m.isViewer
          ? format(t.viewer, { name: m.displayName })
          : m.isLeft
            ? format(strings.leftMember.nameLeft, { name: m.displayName })
            : m.displayName,
      })),
    },
    {
      key: "collection",
      strings: t.filters.collection,
      options: options.collections.map((c) => ({ value: c.collectionId, label: c.name })),
    },
    {
      key: "category",
      strings: t.filters.category,
      options: (options.categories ?? []).map((c) => ({ value: c.categoryId, label: c.name })),
    },
    {
      key: "date",
      strings: t.filters.date,
      options: options.days.map((day) => ({ value: day, label: formatDate(day, locale) })),
    },
  ];
  const shown = chips.filter((c) => c.options.length >= 2 || filters[c.key]);
  const directions = options.directions ?? [];
  const showDirection = (directions.includes("in") && directions.includes("out")) || Boolean(filters.dir);
  if (shown.length === 0 && !showDirection && !filters.window) return null;
  // SUC-84: the digest card's window, in the date chip's short dates ("14 ม.ค. 20:00 – 15 ม.ค. 20:00").
  const windowChip = filters.window
    ? format(t.filters.window.chip, {
        from: formatDate(digestWindow(filters.window).start.toISOString().slice(0, 10), locale),
        to: formatDate(filters.window, locale),
      })
    : null;

  return (
    <div role="group" aria-label={t.filters.label} className={cn("grid gap-2", className)}>
      {showDirection ? <DirectionChips basePath={basePath} filters={filters} /> : null}
      {shown.length > 0 || windowChip ? (
        <div className="flex flex-wrap gap-2">
          {windowChip ? (
            <Link
              href={poolLogHref(basePath, filters, { window: undefined, limit: undefined })}
              aria-current="true"
              aria-label={format(t.filters.window.clear, { value: windowChip })}
              className={cn(chipClass, "bg-ink text-surface no-underline")}
            >
              <Icon icon={Check} size={16} strokeWidth={3} />
              <span>{windowChip}</span>
            </Link>
          ) : null}
          {shown.map((c) => (
            <FilterChip
              key={c.key}
              name={c.strings.chip}
              title={c.strings.title}
              allLabel={c.strings.all}
              current={filters[c.key]}
              options={c.options}
              hrefFor={href(c.key)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
