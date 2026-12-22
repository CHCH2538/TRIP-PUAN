"use client";

import { useId } from "react";
import { AmountField } from "@/components/tp/amount-field";
import { RadioChoices } from "@/components/tp/choice";
import { useText } from "@/strings/text";
import { tripMoney as thTripMoney } from "@/strings/th/trip-money";
import type { BudgetChoice, BudgetError } from "./budget-choice";

const TYPES = ["none", "trip", "split", "private"] as const;

/** SUC-113: the four kinds of budget, each with an example, and the amount. The same on Create Trip and in Trip settings. */
export function BudgetFields({
  value,
  onChange,
  error,
  hideSplitHelp = false,
}: {
  value: BudgetChoice;
  onChange: (value: BudgetChoice) => void;
  error: BudgetError | null;
  hideSplitHelp?: boolean;
}) {
  const t = useText("tripMoney", thTripMoney).budget;
  const id = useId();
  const { type } = value;
  return (
    <>
      <p id={id} className="m-0 mt-2 mb-1.5 text-label">
        {t.question}
      </p>
      <RadioChoices
        layout="list"
        labelledBy={id}
        value={type}
        // The Trip's number is not a private one: it doesn't follow over, nor the other way round.
        onValueChange={(next) => onChange({ type: next as BudgetChoice["type"], amount: next === "private" || type === "private" ? "" : value.amount })}
        options={TYPES.map((key) => ({ value: key, label: t.types[key].label, sub: t.types[key].example }))}
      />
      {type === "none" ? null : (
        <AmountField
          key={type}
          label={t.amount[type]}
          value={value.amount}
          onValueChange={(amount) => onChange({ type, amount })}
          placeholder="0"
          error={error ? t.errors[error] : undefined}
          help={type === "trip" || (type === "split" && hideSplitHelp) ? undefined : t.amountHelp[type]}
        />
      )}
    </>
  );
}
