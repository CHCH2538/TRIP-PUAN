// A server component. SUC-113: how the Trip handles money, and its budget, in Trip settings (Trip creator only).
import { List, ListRow } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { useStrings } from "@/strings/use-strings";
import { bahtText } from "../../expenses/_components/expense-format";
import { budgetRowText } from "../../../_components/budget-choice";
import type { MoneyChoice } from "../../../_components/money-mode-choices";
import type { BudgetType } from "@/domain/trip-budget";

/** The ids on the two rows, for the sheets' `openerId`. */
export const MONEY_MODE_ID = "trip-money-mode";
export const BUDGET_ID = "trip-budget";

export type MoneySectionProps = {
  mode: MoneyChoice;
  budget: { type: BudgetType; satang: number | null } | null;
  /** Left out: the row is not a link (Pool money was logged, or the Trip takes no changes). */
  modeHref?: string;
  budgetHref?: string;
};

export function MoneySection({ mode, budget, modeHref, budgetHref }: MoneySectionProps) {
  const strings = useStrings();
  const t = strings.noPool.settings;
  const { mode: modes, budget: b } = strings.tripMoney;
  return (
    <Section title={t.section} className="mb-6">
      <List>
        <ListRow id={MONEY_MODE_ID} href={modeHref} title={t.mode} sub={modes[mode]} />
        {mode === "pool" ? null : (
          <ListRow
            id={BUDGET_ID}
            href={budgetHref}
            title={b.title}
            sub={budgetRowText({ type: budget?.type ?? "none", amount: budget?.satang ? bahtText(budget.satang) : "" }, b)}
          />
        )}
      </List>
      <p className="mt-2 mb-0 text-small text-ink-muted">{t.creatorOnly}</p>
    </Section>
  );
}
