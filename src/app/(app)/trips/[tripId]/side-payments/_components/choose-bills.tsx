"use client";

import { useActionState, useState } from "react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices, type ChoiceOption } from "@/components/tp/choice";
import { Pill } from "@/components/tp/pill";
import { MAX_SIDE_PAYMENT_ITEMS } from "@/domain/side-payments";
import { formatDate } from "@/domain/dates";
import { formatBaht, type Satang } from "@/domain/money";
import { format } from "@/strings/format";
import type { SidePaymentAction, SidePaymentActionResult } from "../actions";
import { useLocale, useText } from "@/strings/text";
import { limits as thLimits } from "@/strings/th/limits";
import { pay as thPay } from "@/strings/th/pay";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";
import { sidePayments as thSidePayments } from "@/strings/th/side-payments";

export type ChooseBill = { sideExpenseId: string; title: string; spentOn: string; shareCount: number; satang: Satang; inPayment: boolean };
export type ChooseGroup = { payeeId: string; payeeName: string; bills: ChooseBill[]; alsoOwesMeSatang: Satang };

/** A refusal's own line; anything else is the generic one. */
function RefusalLine({ result }: { result: SidePaymentActionResult | null }) {
  const t = {
    sidePayments: useText("sidePayments", thSidePayments),
    limits: useText("limits", thLimits),
    sideExpenses: useText("sideExpenses", thSideExpenses),
    pay: useText("pay", thPay),
  };
  if (!result || result.ok) return null;
  const line =
    result.error === "too_big"
      ? t.sidePayments.choose.tooBig
      : result.error === "settlement_started"
        ? t.sidePayments.choose.settlementStarted
        : result.error === "rate_limited"
          ? t.limits.tryLater
          : result.error === "forbidden"
            ? t.sideExpenses.forbidden
            : t.sideExpenses.failed;
  return <Banner live="alert" title={line} className="mt-3" />;
}

/**
 * One box for one payer (SUC-85): their bills I owe, ticked one by one, and one button that pays them the
 * total. The total on the button is for the eye: the form sends only the ticked IDs and the server works the
 * amount out again from its own share rows.
 */
function PayerBox({ group, action, preselected }: { group: ChooseGroup; action: SidePaymentAction; preselected: boolean }) {
  const t = useText("sidePayments", thSidePayments).choose;
  const locale = useLocale();
  const tickable = group.bills.filter((b) => !b.inPayment);
  const [ticked, setTicked] = useState<string[]>(() => (preselected ? tickable.map((b) => b.sideExpenseId) : []));
  const [state, submit, pending] = useActionState(action, null);
  const pickedSatang = tickable.filter((b) => ticked.includes(b.sideExpenseId)).reduce((sum, b) => sum + b.satang, 0);
  const allTicked = tickable.length > 0 && ticked.length === tickable.length;
  const tooMany = ticked.length > MAX_SIDE_PAYMENT_ITEMS;
  const options: ChoiceOption[] = group.bills.map((b) => ({
    value: b.sideExpenseId,
    disabled: b.inPayment,
    label: (
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">{b.title}</span>
        <Amount satang={b.satang} size="inline" className="shrink-0" />
      </span>
    ),
    sub: b.inPayment ? <Pill variant="wait">{t.inPayment}</Pill> : format(t.billSub, { date: formatDate(b.spentOn, locale), n: b.shareCount }),
  }));
  const total = group.bills.reduce((sum, b) => sum + b.satang, 0);
  const titleId = `payer-${group.payeeId}`;
  return (
    <form action={submit} className="mt-space-5 border-t-2 border-ink pt-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="m-0 text-section">
            {format(t.groupName, { name: group.payeeName })}
          </h2>
          <p className="m-0 text-small text-ink-muted">{format(t.groupSub, { n: group.bills.length, amount: formatBaht(total) })}</p>
        </div>
        {tickable.length > 0 ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setTicked(allTicked ? [] : tickable.map((b) => b.sideExpenseId))}>
            {allTicked ? t.clearSelected : t.selectAll}
          </Button>
        ) : null}
      </div>
      <CheckChoices layout="list" labelledBy={titleId} options={options} value={ticked} onValueChange={setTicked} className="mt-3" />
      {ticked.map((id) => (
        <input key={id} type="hidden" name="sideExpenseId" value={id} />
      ))}
      {group.alsoOwesMeSatang > 0 ? <p className="m-0 mt-3 text-small text-ink-muted text-pretty">{format(t.alsoOwesMe, { name: group.payeeName, amount: formatBaht(group.alsoOwesMeSatang) })}</p> : null}
      <Button type="submit" block className="mt-3" disabled={ticked.length === 0 || tooMany} busy={pending}>
        {ticked.length === 0 ? t.payEmpty : format(t.pay, { name: group.payeeName, amount: formatBaht(pickedSatang) })}
      </Button>
      <p className="m-0 mt-1.5 text-small text-ink-muted" aria-live="polite">
        {tooMany ? t.tooMany : format(t.selected, { k: ticked.length, n: group.bills.length })}
      </p>
      <RefusalLine result={state} />
    </form>
  );
}

/**
 * "จ่ายแยกที่ฉันต้องคืน" (SUC-85): one box per payer. Where the Settlement has started, or the Trip takes no
 * changes, only the line that says so.
 */
export function ChooseBills({ groups, preselectPayeeId, canPay, settlementStarted, createAction }: { groups: ChooseGroup[]; preselectPayeeId?: string; canPay: boolean; settlementStarted: boolean; createAction: SidePaymentAction }) {
  const t = useText("sidePayments", thSidePayments).choose;
  return (
    <div>
      <p className="m-0 mt-2 text-body text-pretty">{t.lead}</p>
      {!canPay ? (
        settlementStarted ? (
          <Banner variant="info" title={t.settlementStarted} className="mt-3" />
        ) : null
      ) : (
        // The payee you came for goes first, with their free bills already ticked.
        [...groups].sort((a, b) => Number(b.payeeId === preselectPayeeId) - Number(a.payeeId === preselectPayeeId)).map((g) => <PayerBox key={g.payeeId} group={g} action={createAction} preselected={g.payeeId === preselectPayeeId} />)
      )}
    </div>
  );
}
