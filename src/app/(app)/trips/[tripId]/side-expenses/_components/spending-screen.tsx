// Server-safe (no "use client"). SUC-113: the รายจ่าย tab of a no-pool Trip, in place of กองกลาง.
import Link from "next/link";
import { EyeOff, Lock, Plus, ReceiptText } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { TopBar } from "@/components/tp/top-bar";
import { cn } from "@/lib/utils";
import type { HiddenBillView } from "@/server/data/side-expenses";
import type { TripSpendingView } from "@/server/data/trip-spending";
import { format } from "@/strings";
import { useStrings } from "@/strings/use-strings";
import { BudgetByPerson, BudgetLine } from "../../_components/budget-line";
import { SpendingSection } from "../../_components/spending/spending-section";
import { DayHeading, ResultBlock } from "../../pool-log/_components/day-group";
import { groupBySpentOn, SIDE_ADD_ID, SideExpenseRow } from "./side-expense-list";
import type { SideExpenseRowData } from "./types";

export type SpendingScreenProps = {
  /** What the viewer may see whole, newest first. */
  rows: SideExpenseRowData[];
  /** The other Members' hidden bills: an amount, and whose it is only when that was the promise. */
  hiddenBills: HiddenBillView[];
  spending: TripSpendingView;
  view: "bills" | "chart";
  /** Bangkok today, "YYYY-MM-DD". */
  today: string;
  /** This screen, without a query. */
  basePath: string;
  backHref: string;
  /** Any Member while the Trip takes changes. */
  addHref?: string;
  ownBudgetHref?: string;
  closed?: boolean;
  /** Demos: every state as set, not the device's remembered chart. */
  remember?: boolean;
};

const TAB = "inline-flex min-h-11 items-center rounded-full px-3.5 text-[14px] leading-[1.2] font-semibold whitespace-nowrap no-underline";

/** Another Member's hidden bill: not a link, there is nothing more to see. */
export function HiddenBillRow({ bill }: { bill: HiddenBillView }) {
  const t = useStrings().noPool.spending;
  return (
    <ListRow
      lead={
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-dashed border-ink">
          <Icon icon={EyeOff} size={20} />
        </span>
      }
      oneLine
      title={bill.owner ? format(t.hiddenOwner, { name: bill.owner.displayName }) : t.hiddenRow}
      sub={bill.owner ? t.hiddenItem : t.hiddenAnonymous}
      end={<Amount satang={bill.satang} size="sm" />}
    />
  );
}

export function SpendingScreen({ rows, hiddenBills, spending, view, today, basePath, backHref, addHref, ownBudgetHref, closed, remember }: SpendingScreenProps) {
  const strings = useStrings();
  const t = strings.noPool.spending;
  const isEmpty = rows.length === 0 && hiddenBills.length === 0;
  const tab = (key: SpendingScreenProps["view"], label: string) => (
    <Link
      href={key === "bills" ? basePath : `${basePath}?view=chart`}
      replace
      scroll={false}
      aria-current={view === key ? "true" : undefined}
      className={cn(TAB, view === key ? "bg-ink text-surface" : "text-ink")}
    >
      {label}
    </Link>
  );
  const add = (label: string) =>
    addHref ? (
      <Link id={SIDE_ADD_ID} href={addHref} scroll={false} className={buttonVariants({ size: "sm" })}>
        <Icon icon={Plus} />
        <span>{label}</span>
      </Link>
    ) : null;

  return (
    <div>
      <TopBar title={t.title} backHref={backHref} />
      <BudgetLine totalSatang={spending.totalSatang} budget={spending.budget} ownBudgetHref={ownBudgetHref} className="mt-2" />
      {closed ? (
        <p className="m-0 mt-3 flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={Lock} size={16} />
          {strings.sideExpenses.list.locked}
        </p>
      ) : null}

      {isEmpty ? (
        <ResultBlock icon={ReceiptText} title={closed ? t.lockedEmpty : t.empty} body={closed ? strings.sideExpenses.list.locked : t.emptyBody} action={add(t.addFirst)} />
      ) : (
        <div className="mt-space-4 flex flex-wrap items-center justify-between gap-2">
          <nav aria-label={t.views} className="inline-flex gap-1 rounded-full border-2 border-ink p-0.5">
            {tab("bills", t.bills)}
            {tab("chart", t.chart)}
          </nav>
          {add(t.add)}
        </div>
      )}

      {view === "bills" ? (
        <>
          {groupBySpentOn(rows).map((group) => (
            <section key={group.day}>
              {/* The rows below it added up, so someone else's hidden bill never shows which day it was. */}
              <DayHeading day={group.day} totalSatang={group.rows.reduce((sum, row) => sum + row.satang, 0)} />
              <List>
                {group.rows.map((row) => (
                  <SideExpenseRow key={row.sideExpenseId} row={row} isNoPool />
                ))}
              </List>
            </section>
          ))}
          {hiddenBills.length > 0 ? (
            // No day: when it was paid is part of what is hidden.
            <section aria-labelledby="personal-spending">
              <h2 id="personal-spending" className="m-0 mt-[22px] mb-1 flex items-center gap-2.5 text-[14px] leading-[1.4] font-bold after:h-0.5 after:flex-1 after:bg-ink after:content-['']">
                {t.personal}
              </h2>
              <p className="m-0 text-small text-ink-muted">{t.personalSub}</p>
              <List>
                {hiddenBills.map((bill, i) => (
                  <HiddenBillRow key={i} bill={bill} />
                ))}
              </List>
            </section>
          ) : null}
        </>
      ) : isEmpty ? null : (
        <SpendingSection
          categories={spending.charts.categories}
          days={spending.charts.days}
          beforeTripSatang={spending.charts.beforeTripSatang}
          personalSatang={spending.charts.personalSatang}
          today={today}
          remember={remember}
        />
      )}
      {view === "chart" && spending.budget?.type === "split" ? <BudgetByPerson budget={spending.budget} /> : null}
    </div>
  );
}
