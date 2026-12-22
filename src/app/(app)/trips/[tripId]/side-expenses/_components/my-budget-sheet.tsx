"use client";

import { useActionState, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { AmountField } from "@/components/tp/amount-field";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import type { Satang } from "@/domain/money";
import { useText } from "@/strings/text";
import { tripMoney as thTripMoney } from "@/strings/th/trip-money";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { bahtText } from "../../expenses/_components/expense-format";

/** SUC-113: the viewer's own private budget. Nobody else ever reads it. Empty removes it. FormData: `amount`. */
export function MyBudgetSheet({ satang, action, closeHref, openerId }: { satang: Satang | null; action: FormAction; closeHref: string; openerId?: string }) {
  const t = useText("tripMoney", thTripMoney).budget;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [amount, setAmount] = useState(satang === null ? "" : bahtText(satang));
  const formId = useId();
  const code = state?.ok === false && state.error === "invalid" ? state.issues.find((i) => i.path === "amount")?.code : undefined;
  const fieldError = code ? (code === "too_small" ? t.errors.too_small : t.errors.invalid) : undefined;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.mineTitle}
      description={t.mineBody}
      footer={
        <Button type="submit" form={formId} block busy={isPending} busyLabel={t.saving}>
          {t.save}
        </Button>
      }
    >
      <form id={formId} action={formAction} noValidate>
        {state?.ok === false && !fieldError ? <Banner live="alert" title={t.errors.failed} className="mt-2" /> : null}
        <AmountField label={t.amount.private} name="amount" value={amount} onValueChange={setAmount} placeholder="0" error={fieldError} />
      </form>
    </Sheet>
  );
}
