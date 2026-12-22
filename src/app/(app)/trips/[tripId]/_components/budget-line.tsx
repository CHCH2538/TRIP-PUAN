// Server-safe (no "use client"). SUC-113: what a no-pool Trip has spent against its budget.
import type { ReactNode } from "react";
import Link from "next/link";
import { EyeOff, TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { ProgressBar } from "@/components/tp/progress-bar";
import { Section } from "@/components/tp/section";
import { formatBaht, type Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import type { BudgetView } from "@/server/data/trip-spending";
import { format } from "@/strings";
import { useStrings } from "@/strings/use-strings";
import { memberLabel } from "../expenses/_components/expense-format";

const percentOf = (spent: Satang, budget: Satang) => (budget > 0 ? (spent / budget) * 100 : spent > 0 ? 100 : 0);

/** "เหลือ ฿8,000", or "เกินงบ ฿500" with a mark: going over blocks nothing, it only says so. */
function Left({ spent, budget }: { spent: Satang; budget: Satang }) {
  const t = useStrings().tripMoney.budget;
  if (spent <= budget) return <>{format(t.remaining, { amount: formatBaht(budget - spent) })}</>;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon icon={TriangleAlert} size={16} strokeWidth={2.5} />
      {format(t.overBy, { amount: formatBaht(spent - budget) })}
    </span>
  );
}

function Meter({ label, spent, budget }: { label?: ReactNode; spent: Satang; budget: Satang }) {
  const t = useStrings().tripMoney.budget;
  const line = format(t.line, { spent: formatBaht(spent), budget: formatBaht(budget) });
  return (
    <div className="mt-2">
      {label ? <p className="m-0 mb-1.5 text-label">{label}</p> : null}
      <ProgressBar value={percentOf(spent, budget)} label={line} className="h-2.5" />
      <p className="m-0 mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[14px] leading-[1.45] font-semibold">
        <span className="font-medium text-ink-muted">{label ? line : format(t.of, { budget: formatBaht(budget) })}</span>
        <span>
          <Left spent={spent} budget={budget} />
        </span>
      </p>
    </div>
  );
}

export type BudgetLineProps = {
  /** Every bill of the Trip, hidden ones included. */
  totalSatang: Satang;
  budget: BudgetView | null;
  /** Opens the viewer's own private budget. Only while they may set it. */
  ownBudgetHref?: string;
  className?: string;
};

/** The id on the own-budget link, for the sheet's `openerId`. */
export const OWN_BUDGET_ID = "own-budget";

/**
 * The slim line on top of รายจ่าย (and on the Trip home): what the Trip spent, then the budget that matters
 * to the viewer. A Trip budget is one number for everyone, a split one the viewer's own part, a private one
 * only ever their own.
 */
export function BudgetLine({ totalSatang, budget, ownBudgetHref, className }: BudgetLineProps) {
  const { noPool: strings, tripMoney } = useStrings();
  const t = tripMoney.budget;
  const mine = budget?.type === "split" ? budget.members.find((m) => m.member.isViewer) : undefined;
  return (
    <div className={cn("border-y-2 border-ink py-3", className)}>
      <p className="m-0 flex items-center justify-between gap-3">
        <span className="text-label">{strings.spending.total}</span>
        <Amount satang={totalSatang} size="sm" className="text-[22px]" />
      </p>
      {budget?.type === "trip" ? <Meter spent={budget.spentSatang} budget={budget.satang} /> : null}
      {budget?.type === "split" ? (
        mine ? <Meter label={t.myPart} spent={mine.spentSatang} budget={mine.satang} /> : <Meter spent={budget.spentSatang} budget={budget.satang} />
      ) : null}
      {budget?.type === "private" && budget.satang !== null ? (
        <Meter
          label={
            <span className="flex flex-wrap items-center gap-x-2">
              {t.myOwn}
              <span className="inline-flex items-center gap-1 text-small font-medium text-ink-muted">
                <Icon icon={EyeOff} size={14} />
                {t.myOwnHint}
              </span>
            </span>
          }
          spent={budget.spentSatang}
          budget={budget.satang}
        />
      ) : null}
      {budget?.type === "private" && ownBudgetHref ? (
        <Link
          id={OWN_BUDGET_ID}
          href={ownBudgetHref}
          scroll={false}
          className="-mb-2 inline-flex min-h-11 items-center text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4"
        >
          {budget.satang === null ? t.setMine : t.editMine}
        </Link>
      ) : null}
    </div>
  );
}

/** A split budget, person by person. Bills hidden before it was split are in nobody's part: one line of their own. */
export function BudgetByPerson({ budget }: { budget: Extract<BudgetView, { type: "split" }> }) {
  const t = useStrings().tripMoney.budget;
  return (
    <Section title={t.perPerson}>
      <List>
        {budget.members.map(({ member, satang, spentSatang }) => (
          <ListRow
            key={member.memberId}
            lead={<Avatar name={member.displayName} still />}
            title={memberLabel(member)}
            sub={satang > 0 ? format(t.line, { spent: formatBaht(spentSatang), budget: formatBaht(satang) }) : `${format(t.spent, { spent: formatBaht(spentSatang) })} · ${t.notShared}`}
            end={
              satang > 0 ? (
                <span className="text-[14px] leading-[1.35] font-semibold">
                  <Left spent={spentSatang} budget={satang} />
                </span>
              ) : undefined
            }
          />
        ))}
      </List>
      {budget.personalSatang > 0 ? (
        <p className="m-0 mt-2.5 flex items-start justify-between gap-3 text-small text-ink-muted">
          <span>{t.personalLine}</span>
          <Amount satang={budget.personalSatang} size="inline" className="font-semibold text-ink" />
        </p>
      ) : null}
    </Section>
  );
}
