"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { useText } from "@/strings/text";
import { tripMoney as thTripMoney } from "@/strings/th/trip-money";
import { BudgetFields } from "../../_components/budget-fields";
import { budgetError, budgetRowText, type BudgetChoice, type BudgetError } from "../../_components/budget-choice";

/**
 * SUC-113: what the money step asks on a Trip that collects no money. One row for the budget, which opens a
 * sheet: nothing else has to be decided here, and the Trip creator changes it later in Trip settings.
 */
export function NoPoolMoney({ budget, onBudgetChange }: { budget: BudgetChoice; onBudgetChange: (budget: BudgetChoice) => void }) {
  const t = useText("tripMoney", thTripMoney);
  const [open, setOpen] = useState(false);
  // The sheet's own copy: closing it without the button changes nothing.
  const [draft, setDraft] = useState(budget);
  const [error, setError] = useState<BudgetError | null>(null);

  const openSheet = () => {
    setDraft(budget);
    setError(null);
    setOpen(true);
  };
  const use = () => {
    const found = budgetError(draft);
    setError(found);
    if (found) return;
    onBudgetChange(draft);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-haspopup="dialog"
        className="mt-6 flex min-h-[60px] w-full cursor-pointer items-center gap-3 border-0 border-y-2 border-ink bg-transparent px-0 py-2 text-left font-[inherit] text-inherit"
      >
        <span className="text-label">{t.budget.title}</span>
        <span className="min-w-0 flex-1 text-right text-[15px] leading-[1.35] font-semibold">{budgetRowText(budget, t.budget)}</span>
        <Icon icon={ChevronRight} size={18} className="shrink-0 text-ink-muted" />
      </button>
      <p className="m-0 mt-2 text-small text-pretty text-ink-muted">{t.mode.createNote}</p>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t.budget.sheetTitle}
        description={t.budget.sheetBody}
        footer={
          <Button block onClick={use}>
            {t.budget.save}
          </Button>
        }
      >
        <BudgetFields
          value={draft}
          onChange={(next) => {
            setDraft(next);
            setError(null);
          }}
          error={error}
        />
      </Sheet>
    </>
  );
}
