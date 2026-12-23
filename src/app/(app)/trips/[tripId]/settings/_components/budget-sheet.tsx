"use client";

import { useActionState, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { AmountField } from "@/components/tp/amount-field";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Sheet } from "@/components/tp/sheet";
import { formatBaht, parseBaht, type Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import type { BudgetType } from "@/domain/trip-budget";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { tripMoney as thTripMoney } from "@/strings/th/trip-money";
import { budgetError, NO_BUDGET, type BudgetChoice, type BudgetError } from "../../../_components/budget-choice";
import { BudgetFields } from "../../../_components/budget-fields";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { bahtText } from "../../expenses/_components/expense-format";

export type BudgetSheetProps = {
  /** `satang` with "private" is the viewer's own. */
  budget: { type: BudgetType; satang: Satang | null } | null;
  /** The Members a split budget is shared between, in Trip order, with each part now. */
  members: Array<{ memberId: string; displayName: string; satang: Satang | null }>;
  /**
   * FormData: `type` ("none" or a BudgetType), `amount` (baht text) and, for a split budget, one
   * `part.<memberId>` per Member. The server adds the parts up again.
   */
  action: FormAction;
  closeHref: string;
  openerId?: string;
};

const equalParts = (total: Satang | null, members: BudgetSheetProps["members"]): Record<string, string> =>
  Object.fromEntries(
    total && members.length > 0 ? splitEqually(total, members.map((m) => m.memberId)).map((p) => [p.memberId, bahtText(p.satang)]) : members.map((m) => [m.memberId, ""]),
  );

/**
 * SUC-113: the Trip's budget in Trip settings: the sheet of Create Trip, plus each Member's part of a split
 * budget. The parts start equal and follow the budget until one is edited; then a line says what is left to share.
 */
export function BudgetSheet({ budget, members, action, closeHref, openerId }: BudgetSheetProps) {
  const t = useText("tripMoney", thTripMoney).budget;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [choice, setChoice] = useState<BudgetChoice>(budget ? { type: budget.type, amount: budget.satang === null ? "" : bahtText(budget.satang) } : NO_BUDGET);
  const [error, setError] = useState<BudgetError | null>(null);
  // null: equal, whatever the budget is.
  const [edited, setEdited] = useState<Record<string, string> | null>(() => {
    if (budget?.type !== "split" || budget.satang === null) return null;
    const now = Object.fromEntries(members.map((m) => [m.memberId, bahtText(m.satang ?? 0)]));
    const equal = equalParts(budget.satang, members);
    return members.every((m) => now[m.memberId] === equal[m.memberId]) ? null : now;
  });
  const [partsRefused, setPartsRefused] = useState(false);
  const formId = useId();
  const partsId = useId();

  const total = choice.amount.trim() ? parseBaht(choice.amount) : null;
  const isSplit = choice.type === "split";
  const parts = edited ?? equalParts(total, members);
  const amounts = members.map((m) => (parts[m.memberId]?.trim() ? parseBaht(parts[m.memberId]!) : 0));
  const left = total === null || amounts.includes(null) ? null : total - amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0);

  const issues = state?.ok === false && state.error === "invalid" ? state.issues : [];
  const membersChanged = issues.some((i) => i.path === "parts" && i.code === "members_changed");
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.sheetTitle}
      description={t.sheetBody}
      footer={
        <Button type="submit" form={formId} block busy={isPending} busyLabel={t.saving}>
          {t.save}
        </Button>
      }
    >
      <form
        id={formId}
        action={formAction}
        noValidate
        onSubmit={(event) => {
          const found = budgetError(choice);
          const refused = !found && isSplit && left !== 0;
          setError(found);
          setPartsRefused(refused);
          if (found || refused) event.preventDefault();
        }}
      >
        <input type="hidden" name="type" value={choice.type} />
        <input type="hidden" name="amount" value={choice.amount} />
        {membersChanged ? (
          <ChangedNotice title={t.errors.membersChanged} body={t.errors.membersChangedBody} action={t.errors.membersChangedAction} closeHref={closeHref} />
        ) : state?.ok === false ? (
          <Banner live="alert" title={t.errors.failed} className="mt-2" />
        ) : null}
        <BudgetFields
          value={choice}
          onChange={(next) => {
            setChoice(next);
            setError(null);
            setPartsRefused(false);
          }}
          error={error}
          // The parts are right below, so nothing sends the person to Trip settings.
          hideSplitHelp
        />
        {budget && choice.type !== budget.type ? <p className="m-0 mt-3 text-small text-pretty text-ink-muted">{t.typeChange}</p> : null}
        {isSplit && total ? (
          <div role="group" aria-labelledby={partsId} className="mt-5 border-t-2 border-ink pt-3">
            <div className="flex items-center justify-between gap-3">
              <p id={partsId} className="m-0 text-label">
                {t.parts}
              </p>
              {edited ? (
                <button
                  type="button"
                  onClick={() => {
                    setEdited(null);
                    setPartsRefused(false);
                  }}
                  className="inline-flex min-h-11 items-center text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4"
                >
                  {t.equal}
                </button>
              ) : null}
            </div>
            {members.map((m) => (
              <AmountField
                key={m.memberId}
                name={edited ? `part.${m.memberId}` : undefined}
                label={m.displayName}
                value={parts[m.memberId] ?? ""}
                onValueChange={(text) => {
                  setEdited({ ...parts, [m.memberId]: text });
                  setPartsRefused(false);
                }}
                placeholder="0"
                error={parts[m.memberId]?.trim() && parseBaht(parts[m.memberId]!) === null ? t.errors.invalid : undefined}
              />
            ))}
            <p
              aria-live="polite"
              // A bar across the whole sheet, down over its bottom padding: narrower, its line reads as the edge
              // of the field that is scrolling under it.
              className={cn("sticky -bottom-5 m-0 -mx-5 mt-3 border-t-2 border-ink bg-surface-raised px-5 py-2.5 text-[15px] leading-[1.4] font-semibold", partsRefused && "bg-tomato text-on-tomato")}
            >
              {partsRefused ? `${t.errors.parts} · ` : null}
              {left === null ? null : left === 0 ? t.even : format(left > 0 ? t.left : t.over, { amount: formatBaht(Math.abs(left)) })}
            </p>
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
