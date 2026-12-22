"use client";

import { useId } from "react";
import { HandCoins, NotebookPen, Wallet } from "lucide-react";
import { RadioChoices } from "@/components/tp/choice";
import { Icon } from "@/components/tp/icon";
import type { MoneyMode } from "@/domain/trip-budget";
import { useText } from "@/strings/text";
import { tripMoney as thTripMoney } from "@/strings/th/trip-money";

/** SUC-113: how a Trip handles money. "pool" collects it, as every Trip did before; the other two are a no-pool Trip. */
export type MoneyChoice = "pool" | MoneyMode;

export function MoneyModeChoices({
  value,
  onChange,
  disabled = [],
  describedBy,
}: {
  value: MoneyChoice;
  onChange: (value: MoneyChoice) => void;
  disabled?: readonly MoneyChoice[];
  describedBy?: string;
}) {
  const t = useText("tripMoney", thTripMoney).mode;
  const id = useId();
  const option = (key: MoneyChoice, label: string, sub: string, icon: typeof Wallet) => ({
    value: key,
    label,
    sub,
    lead: <Icon icon={icon} />,
    disabled: disabled.includes(key),
  });
  return (
    <div className="mt-4 grid gap-1.5">
      <span id={id} className="text-label">
        {t.question}
      </span>
      <RadioChoices
        layout="list"
        labelledBy={id}
        describedBy={describedBy}
        value={value}
        onValueChange={(next) => onChange(next as MoneyChoice)}
        options={[
          option("pool", t.pool, t.poolSub, Wallet),
          option("log", t.log, t.logSub, NotebookPen),
          option("treat", t.treat, t.treatSub, HandCoins),
        ]}
      />
    </div>
  );
}
