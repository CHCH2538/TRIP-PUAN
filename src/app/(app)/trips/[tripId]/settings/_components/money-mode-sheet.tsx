"use client";

import { useActionState, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import { useText } from "@/strings/text";
import { noPool as thNoPool } from "@/strings/th/no-pool";
import { MoneyModeChoices, type MoneyChoice } from "../../../_components/money-mode-choices";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";

export type MoneyModeSheetProps = {
  current: MoneyChoice;
  /** FormData: `moneyMode`. `invalid` with path "moneyMode" (`pool_used`): Pool money was logged meanwhile. */
  action: FormAction;
  closeHref: string;
  openerId?: string;
};

/** SUC-113: how the Trip handles money, changed after it was created. Bills logged already stay as they are. */
export function MoneyModeSheet({ current, action, closeHref, openerId }: MoneyModeSheetProps) {
  const t = useText("noPool", thNoPool).settings;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [mode, setMode] = useState(current);
  const formId = useId();
  const isUsed = state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.code === "pool_used");
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.changeMode}
      description={t.modeSheetBody}
      footer={
        <Button type="submit" form={formId} block busy={isPending} busyLabel={t.saving}>
          {t.save}
        </Button>
      }
    >
      <form id={formId} action={formAction}>
        <input type="hidden" name="moneyMode" value={mode} />
        {state?.ok === false ? <Banner live="alert" title={isUsed ? t.poolUsed : t.failed} className="mt-2" /> : null}
        <MoneyModeChoices value={mode} onChange={setMode} />
        {current !== "pool" && mode === "pool" ? <p className="m-0 mt-3 text-small text-pretty text-ink-muted">{t.poolOnNote}</p> : null}
      </form>
    </Sheet>
  );
}
