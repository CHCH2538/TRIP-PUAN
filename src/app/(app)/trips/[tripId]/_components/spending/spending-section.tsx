"use client";
// SUC-25 "ใช้ไปกับอะไร" on the Trip home (ui-v1 S06b), the Trip phase's spendingSlot. Two views (หมวด /
// รายวัน) and a plain-number toggle; the choice is remembered on this device. Approved Pool expenses
// only: the same total as "ใช้ไป" in the hero.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, List as ListIcon } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { SpendingByCategory, SpendingByDay, SpendingCategoryTable, SpendingDayTable } from "./spending-charts";
import { daySeries } from "./spending-model";
import type { SpendingCategory, SpendingData } from "./types";
import { useText } from "@/strings/text";
import { noPool as thNoPool } from "@/strings/th/no-pool";
import { spending as thSpending } from "@/strings/th/spending";

export type SpendingView = "category" | "day";

export type SpendingSectionProps = SpendingData & {
  /** The head link: the Pool log, money out (`pool-log?dir=out`). A no-pool Trip has none. */
  poolLogHref?: string;
  /** SUC-113: what the Trip's hidden bills add up to: one row by category, a line under the days. */
  personalSatang?: number;
  /** First paint before the device's remembered choice is read. Demos and tests set it. */
  initialView?: SpendingView;
  initialTable?: boolean;
  /** Read and keep the choice on this device. Off in demos, where every state must show as set. */
  remember?: boolean;
};

/** The remembered view. Not a form value; a missing or blocked storage (LINE's browser) falls back to the chart by category. */
export const SPENDING_VIEW_KEY = "tp:spending-view";

type Choice = { view: SpendingView; table: boolean };

// The saved choice as an external store, so the server render and hydration use the props and the
// device's choice arrives right after, without setState in an effect.
const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function readRaw(): string | null {
  try {
    return window.localStorage.getItem(SPENDING_VIEW_KEY);
  } catch {
    return null;
  }
}
const readServer = () => null;

function parse(raw: string | null): Choice | null {
  if (!raw) return null;
  const [view, table] = raw.split(":");
  if (view !== "category" && view !== "day") return null;
  return { view, table: table === "table" };
}

function save({ view, table }: Choice) {
  try {
    window.localStorage.setItem(SPENDING_VIEW_KEY, `${view}:${table ? "table" : "chart"}`);
  } catch {
    // Storage off: the choice lasts for this visit only (the component's own state).
  }
  listeners.forEach((onChange) => onChange());
}

const TOGGLE =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[14px] leading-[1.2] font-semibold whitespace-nowrap";

export function SpendingSection({
  categories: named,
  days,
  today,
  beforeTripSatang = 0,
  poolLogHref,
  personalSatang = 0,
  initialView = "category",
  initialTable = false,
  remember = true,
}: SpendingSectionProps) {
  const t = useText("spending", thSpending);
  const np = useText("noPool", thNoPool).spending;
  const categories: SpendingCategory[] =
    personalSatang > 0 ? [...named, { categoryId: "personal", name: np.personal, satang: personalSatang, isPersonal: true }] : named;
  const [local, setLocal] = useState<Choice>({ view: initialView, table: initialTable });
  const saved = parse(useSyncExternalStore(subscribe, readRaw, readServer));
  const { view, table } = remember && saved ? saved : local;
  const tableRef = useRef<HTMLTableElement>(null);
  const focusTable = useRef(false);

  useEffect(() => {
    // The folded row swaps itself for the table: focus follows, so it is not lost with the row.
    if (focusTable.current && table) tableRef.current?.focus();
    focusTable.current = false;
  }, [table]);

  const choose = (nextView: SpendingView, nextTable: boolean) => {
    const next = { view: nextView, table: nextTable };
    setLocal(next);
    if (remember) save(next);
  };

  const categoryTotal = categories.reduce((sum, c) => sum + Math.max(0, c.satang), 0);
  if (categoryTotal <= 0) {
    return (
      <Section title={t.title}>
        <p className="m-0 mt-2.5 text-[15px] leading-[1.5] text-ink-muted">{t.empty}</p>
      </Section>
    );
  }

  const series = daySeries(days, today);
  const summary =
    view === "category"
      ? format(poolLogHref ? t.summary.category : np.chartSummary, { count: named.filter((c) => c.satang > 0).length, total: formatBaht(categoryTotal) })
      : format(t.summary.day, { sofar: series.sofar, days: days.length, total: formatBaht(series.daysSatang + beforeTripSatang) });

  const seg = (key: SpendingView, label: string) => {
    const on = view === key;
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => choose(key, table)}
        className={cn(TOGGLE, on ? "bg-ink text-surface" : "bg-transparent text-ink")}
      >
        {on ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
        {label}
      </button>
    );
  };

  return (
    <Section title={t.title} link={poolLogHref ? { href: poolLogHref, label: t.poolLog } : undefined}>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t.view.label} className="inline-flex gap-2 rounded-full border-2 border-ink p-0.5">
          {seg("category", t.view.category)}
          {seg("day", t.view.day)}
        </div>
        <button
          type="button"
          aria-pressed={table}
          onClick={() => choose(view, !table)}
          className={cn(TOGGLE, "min-h-[52px] border-2 border-ink", table ? "bg-ink text-surface" : "bg-transparent text-ink")}
        >
          <Icon icon={table ? Check : ListIcon} size={16} strokeWidth={table ? 3 : 2.25} />
          {t.view.numbers}
        </button>
      </div>
      <p className="m-0 mt-2.5 text-small text-ink-muted">{summary}</p>
      {view === "category" ? (
        table ? (
          <SpendingCategoryTable categories={categories} ref={tableRef} />
        ) : (
          <SpendingByCategory
            categories={categories}
            onShowAll={() => {
              focusTable.current = true;
              choose("category", true);
            }}
          />
        )
      ) : table ? (
        <SpendingDayTable days={days} today={today} beforeTripSatang={beforeTripSatang} ref={tableRef} />
      ) : (
        <SpendingByDay days={days} today={today} beforeTripSatang={beforeTripSatang} />
      )}
      {personalSatang > 0 ? (
        <p className="m-0 mt-2.5 text-small text-pretty text-ink-muted">
          {view === "category" ? np.chartPersonalNote : format(np.dayPersonal, { amount: formatBaht(personalSatang) })}
        </p>
      ) : null}
    </Section>
  );
}
