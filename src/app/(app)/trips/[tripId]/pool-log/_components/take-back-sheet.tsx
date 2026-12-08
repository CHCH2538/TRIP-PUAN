"use client";

import { useActionState, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { AmountField } from "@/components/tp/amount-field";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { bahtParts, formatBaht, parseBaht, type Satang } from "@/domain/money";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { advanceBlock } from "../../advances/_components/advance-format";
import type { AdvanceFormAction } from "../../advances/_components/types";
import { formErrors } from "../../collections/_components/issues";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";
import { poolLog as thPoolLog } from "@/strings/th/pool-log";

/** What the sheet shows, from `getTakeBackFor` (the data layer works every figure out; the sheet only reads them). */
export type TakeBackFigures = {
  /** What the Pool wallet owes the Money holder for their own-money costs. */
  owedSatang: Satang;
  /** The Pool wallet now: 0 under a Shortfall. */
  walletSatang: Satang;
  /** The most one take-back may be: what is owed, what the Pool wallet holds, or what the oldest costs cover. */
  mostSatang: Satang;
  /** Which of those holds it back. */
  limit: "owed" | "wallet" | "covered";
};

export type TakeBackSheetProps = {
  take: TakeBackFigures;
  /**
   * The Server Action, bound to the Trip and the version the sheet was read at. FormData: `amount` (baht
   * text). `invalid` with `amount` / `more_than_most`: over the limit. `settlement` / `started`: the
   * Settlement began. `version` / `changed`: the costs or take-backs moved after the sheet opened. On
   * success it redirects to the Pool log with the toast.
   */
  action: AdvanceFormAction;
  /** Where closing goes (the Pool log, with its filters). */
  closeHref: string;
};

/**
 * SUC-84 (ADR 0009 section 4): the Money holder takes money back from the Pool wallet for what they paid
 * with their own money. Only an amount: the server works out the most allowed and which costs it covers.
 * Everyone sees the result in the Pool log, as money out.
 */
export function TakeBackSheet({ take, action, closeHref }: TakeBackSheetProps) {
  const s = { poolLog: useText("poolLog", thPoolLog), advances: useText("advances", thAdvances) };
  const t = s.poolLog.takeBack;
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, null);
  const [amount, setAmount] = useState(take.mostSatang > 0 ? bahtParts(take.mostSatang).digits : "");
  const [cancelled, setCancelled] = useState(false);
  const formId = useId();

  const issues = state?.ok === false && state.error === "invalid" ? state.issues : [];
  const settling = issues.some((i) => i.path === "settlement" && i.code === "started");
  const blocked = advanceBlock(state);
  const errors = blocked || settling ? { fields: new Map<string, string>() } : formErrors(state as ActionResult | null, t.issues, t.failed);

  const taking = amount.trim() ? parseBaht(amount) : null;
  const over = taking !== null && taking > take.mostSatang;
  const max = formatBaht(take.mostSatang);
  const amountError = over || issues.some((i) => i.path === "amount" && i.code === "more_than_most") ? format(t.over, { max }) : errors.fields.get("amount");
  const valid = taking !== null && taking > 0 && !over;

  // The three lines: owed, in the Pool wallet, and what is left. Short: the wallet holds less than is owed, so
  // the last line is what is still owed for the Settlement.
  const short = take.walletSatang < take.owedSatang;
  const after = valid ? taking : 0;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.title}
      footer={
        settling ? (
          <Button
            type="button"
            variant="secondary"
            block
            onClick={() => {
              router.replace(closeHref, { scroll: false });
            }}
          >
            {t.cancel}
          </Button>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              className="px-4"
              disabled={cancelled}
              onClick={() => {
                // Disabled on the first tap: a second tap must not push the route twice.
                setCancelled(true);
                router.replace(closeHref, { scroll: false });
              }}
            >
              {t.cancel}
            </Button>
            <Button type="submit" form={formId} icon={ArrowUpRight} busy={isPending} busyLabel={t.saving} disabled={Boolean(blocked)} className="px-4">
              {valid ? format(t.submit, { amount: formatBaht(taking) }) : t.submitPlain}
            </Button>
          </div>
        )
      }
    >
      <form id={formId} action={formAction} noValidate>
        {settling ? (
          <Banner live="alert" title={t.settling} className="mt-2" />
        ) : blocked ? (
          blocked === "changed" ? (
            <ChangedNotice {...s.advances.changed} closeHref={closeHref} />
          ) : (
            <Banner live="alert" title={blocked === "closed" ? t.closed : t.forbidden} className="mt-2" />
          )
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        {settling ? null : (
          <>
            <p className="m-0 mt-2">{t.description}</p>
            <AmountField
              label={t.amountLabel}
              name="amount"
              value={amount}
              onValueChange={setAmount}
              error={amountError}
              // Over the limit reads as a warning before the server says no.
              help={<span className={cn(over && "font-semibold text-ink")}>{format(take.limit === "wallet" ? t.helpWallet : t.help, { max })}</span>}
            />
            <dl className="m-0 mt-4 border-t-2 border-ink">
              <Line label={t.owes} satang={take.owedSatang} />
              <Line label={t.wallet} satang={take.walletSatang} />
              {short ? (
                <Line label={t.leftShort} satang={take.owedSatang - after} />
              ) : (
                <Line label={t.left} satang={take.walletSatang - after} />
              )}
            </dl>
            <p className="m-0 mt-4 flex items-start gap-2 text-[14px] leading-normal font-medium">
              <Icon icon={ArrowUpRight} className="mt-0.5" />
              {t.footnote}
            </p>
          </>
        )}
      </form>
    </Sheet>
  );
}

function Line({ label, satang }: { label: string; satang: Satang }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-[11px] text-[15px] leading-[1.4] font-medium">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="m-0">
        <Amount satang={satang} size="inline" className="font-semibold text-ink" />
      </dd>
    </div>
  );
}
