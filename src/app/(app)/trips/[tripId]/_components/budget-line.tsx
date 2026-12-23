// Server-safe (no "use client"). SUC-113: what a no-pool Trip has spent against its budget.
import type { ReactNode } from "react";
import Link from "next/link";
import { EyeOff, TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List } from "@/components/tp/list-row";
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
  // Inline, not flex: the words keep the line's baseline, level with the budget at the other end.
  return (
    <span className="whitespace-nowrap">
      <Icon icon={TriangleAlert} size={16} strokeWidth={2.5} className="mr-1 inline-block align-[-0.15em]" />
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
      <p className="m-0 mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] leading-[1.45] font-semibold">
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
export function BudgetByPerson({ budget, className }: { budget: Extract<BudgetView, { type: "split" }>; className?: string }) {
  const t = useStrings().tripMoney.budget;
  return (
    <Section title={t.perPerson} className={className}>
      <List>
        {budget.members.map(({ member, satang, spentSatang }) => {
          const line = format(t.line, { spent: formatBaht(spentSatang), budget: formatBaht(satang) });
          return (
            <li key={member.memberId} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2.5">
              <Avatar name={member.displayName} still />
              <div className="min-w-0 flex-1">
                <p className="m-0 flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[16px] leading-[1.5] font-semibold">{memberLabel(member)}</span>
                  {satang > 0 ? (
                    <span className="shrink-0 text-[14px] leading-[1.35] font-semibold">
                      <Left spent={spentSatang} budget={satang} />
                    </span>
                  ) : null}
                </p>
                {satang > 0 ? <ProgressBar value={percentOf(spentSatang, satang)} label={line} className="mt-1 h-2" /> : null}
                <p className="m-0 mt-1 truncate text-small text-ink-muted">{satang > 0 ? line : `${format(t.spent, { spent: formatBaht(spentSatang) })} · ${t.notShared}`}</p>
              </div>
            </li>
          );
        })}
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
