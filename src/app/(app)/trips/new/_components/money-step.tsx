"use client";

import { useEffect, useId, useRef } from "react";
import { Plus, UsersRound, Wallet, X } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { IconButton } from "@/components/tp/icon-button";
import { RadioChoices } from "@/components/tp/choice";
import { formatBaht, parseBaht } from "@/domain/money";
import { dateLabel } from "@/domain/dates";
import { monthlyCollections } from "@/domain/monthly-collections";
import { isCalendarDate } from "@/domain/trip-phase";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { PromptPayEntry, ReadQr } from "../../_components/promptpay-entry";
import { TripAccountChoice } from "../../_components/trip-account-choice";
import type { BudgetChoice } from "../../_components/budget-choice";
import { MoneyModeChoices, type MoneyChoice } from "../../_components/money-mode-choices";
import { NoPoolMoney } from "./no-pool-money";
import { newCollectionDraft, type AccountChoice, type CollectionDraft, type CollectionField, type HolderChoice } from "./create-trip-steps";
import { useLocale, useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { noTripAccount as thNoTripAccount } from "@/strings/th/no-trip-account";

/** Where focus goes once the Collections list has re-rendered after an add or a remove. */
type FocusAfter = { kind: "amount" | "remove"; key: number } | { kind: "add" };

type Props = {
  creatorName: string;
  /** SUC-113: asked first. Everything below it but the budget is for "pool" only. */
  moneyMode: MoneyChoice;
  onMoneyModeChange: (mode: MoneyChoice) => void;
  budget: BudgetChoice;
  onBudgetChange: (budget: BudgetChoice) => void;
  budgetError?: string;
  holder: HolderChoice;
  onHolderChange: (holder: HolderChoice) => void;
  account: AccountChoice;
  onAccountChange: (account: AccountChoice) => void;
  /** The creator's Personal account in a few words, masked. Leave out when none is saved: the option is not offered. */
  personalAccount?: string;
  promptPay: PromptPayEntry;
  onPromptPayChange: (value: PromptPayEntry) => void;
  /** Reads a picked QR picture in the browser (SUC-48). */
  readQr: ReadQr;
  error?: string;
  collections: CollectionDraft[];
  onCollectionsChange: (collections: CollectionDraft[]) => void;
  /** The message under a collection's field, by its position. */
  collectionError: (index: number, field: CollectionField) => string | undefined;
  /** SUC-111: the Trip's start date from the details step: a new round's "until" date starts there. */
  startDate: string;
};

/** SUC-111: the once / weekly / monthly pills, as S07's (native radios: no Radix radio group on this page). */
const segmentClass = cn(
  "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-surface-raised px-1.5",
  "text-[14px] leading-none font-semibold whitespace-nowrap text-ink",
  "has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
);

/**
 * SUC-111: a repeating round's plan as the server will make it (ADR 0012). A preview only. Null while a field
 * is empty or not valid yet, or the plan can't be made; a one-off round is its own amount, one time.
 */
function roundPlan(collection: CollectionDraft) {
  const amountSatang = collection.amount.trim() ? parseBaht(collection.amount) : null;
  if (!amountSatang || amountSatang < 1) return null;
  if (collection.repeat === "once") return { count: 1, totalSatang: amountSatang, last: { dueDate: collection.dueDate, amountSatang }, isLastSmaller: false };
  const targetSatang = collection.target.trim() ? parseBaht(collection.target) : null;
  if (!isCalendarDate(collection.dueDate)) return null;
  if (collection.target.trim() && (!targetSatang || targetSatang < 1)) return null;
  if (collection.untilDate && !isCalendarDate(collection.untilDate)) return null;
  const plan = monthlyCollections({
    cadence: collection.repeat,
    firstDueDate: collection.dueDate,
    amountSatang,
    untilDate: collection.untilDate || null,
    targetSatang,
  });
  if (!plan.ok) return null;
  const last = plan.collections.at(-1)!;
  const totalSatang = plan.collections.reduce((sum, c) => sum + c.amountSatang, 0);
  return { count: plan.collections.length, totalSatang, last, isLastSmaller: last.amountSatang < amountSatang };
}

/**
 * What every Member pays across the planned Collections: a preview only, the server parses again.
 * A Collection still blank (just added) doesn't hide the line; one that doesn't read as baht does.
 * SUC-111: a repeating round counts all of its Collections (Ch: "the whole round"), and hides the line
 * until its plan can be worked out.
 */
function perPersonTotal(collections: CollectionDraft[]) {
  let total = 0;
  let counted = 0;
  for (const collection of collections) {
    if (!collection.amount.trim()) continue;
    const plan = roundPlan(collection);
    if (plan === null) return null;
    total += plan.totalSatang;
    counted += 1;
  }
  return counted > 0 ? total : null;
}

/**
 * S03 money step (SUC-86, designer 12288). SUC-113: first, whether the Trip collects money at all; the rest
 * is for one that does. Then, who holds the Pool money: the creator, or someone else
 * / not sure yet. For the creator, which account is the Trip account: a copy of their Personal account
 * (offered only when one is saved; the form never holds its number) or a separate one for this Trip,
 * typed (masked to the last 4 digits whenever the field isn't being edited) or read from their own bank
 * QR and confirmed (SUC-48). Collections (amount per person and a due date) are optional; each becomes
 * "เก็บเงินรอบที่ N" (SUC-10). With "someone else" there is no account yet, so no Collection can be
 * planned: a note says what happens instead.
 */
export function MoneyStep({
  creatorName,
  moneyMode,
  onMoneyModeChange,
  budget,
  onBudgetChange,
  budgetError,
  holder,
  onHolderChange,
  account,
  onAccountChange,
  personalAccount,
  promptPay,
  onPromptPayChange,
  readQr,
  error,
  collections,
  onCollectionsChange,
  collectionError,
  startDate,
}: Props) {
  const locale = useLocale();
  const strings = { createTrip: useText("createTrip", thCreateTrip), noTripAccount: useText("noTripAccount", thNoTripAccount) };
  const t = strings.createTrip.money;
  const none = strings.noTripAccount.create;
  const ids = { holder: useId(), note: useId() };
  const total = collections.length > 0 ? perPersonTotal(collections) : null;

  const listRef = useRef<HTMLFieldSetElement>(null);
  const focusAfter = useRef<FocusAfter | null>(null);

  // The pressed X unmounts on remove, and a new Collection starts below the fold: move focus on purpose.
  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const selector =
      target.kind === "add" ? "[data-add-collection]" : `[data-collection-key="${target.key}"] [data-focus="${target.kind}"]`;
    listRef.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [collections]);

  const change = (key: number, patch: Partial<CollectionDraft>) =>
    onCollectionsChange(collections.map((collection) => (collection.key === key ? { ...collection, ...patch } : collection)));
  const add = () => {
    const key = Math.max(0, ...collections.map((c) => c.key)) + 1;
    focusAfter.current = { kind: "amount", key };
    onCollectionsChange([...collections, newCollectionDraft(key, startDate)]);
  };
  // After a remove, focus the X of the Collection before it (or the new first one), else Add.
  const remove = (index: number) => {
    const rest = collections.filter((_, i) => i !== index);
    const next = rest[Math.max(0, index - 1)];
    focusAfter.current = next ? { kind: "remove", key: next.key } : { kind: "add" };
    onCollectionsChange(rest);
  };

  const holderChoice = (
    <div className="mt-4 grid gap-1.5">
      <span id={ids.holder} className="text-label">
        {t.holder.question}
      </span>
      <RadioChoices
        layout="list"
        labelledBy={ids.holder}
        value={holder}
        onValueChange={(value) => onHolderChange(value as HolderChoice)}
        options={[
          { value: "me", label: t.holder.me, sub: t.holder.meSub, lead: <Avatar name={creatorName} size="sm" /> },
          { value: "later", label: t.holder.later, sub: t.holder.laterSub, lead: <Icon icon={UsersRound} /> },
        ]}
      />
    </div>
  );

  const modeChoice = <MoneyModeChoices value={moneyMode} onChange={onMoneyModeChange} />;
  if (moneyMode !== "pool") {
    return (
      <>
        {modeChoice}
        <NoPoolMoney budget={budget} onBudgetChange={onBudgetChange} />
        {budgetError ? (
          <p role="alert" className="m-0 mt-2 bg-tomato px-2.5 py-1.5 text-small font-semibold text-on-tomato">
            {budgetError}
          </p>
        ) : null}
      </>
    );
  }

  if (holder === "later") {
    return (
      <>
        {modeChoice}
        {holderChoice}
        {/* Not an error and nothing to fix: it says what "someone else" means before the Trip is made. */}
        <section aria-labelledby={ids.note} className="mt-4 border-l-4 border-ink px-4 py-1">
          <h3 id={ids.note} className="m-0 flex items-center gap-2 text-[15px] leading-[1.35] font-bold">
            <Icon icon={Wallet} size={18} />
            {none.title}
          </h3>
          <p className="m-0 mt-1 text-[14px] leading-[1.45] font-medium text-pretty">{none.body}</p>
        </section>
      </>
    );
  }

  return (
    <>
      {modeChoice}
      {holderChoice}
      <TripAccountChoice
        className="mt-6"
        account={account}
        onAccountChange={onAccountChange}
        personalAccount={personalAccount}
        promptPay={promptPay}
        onPromptPayChange={onPromptPayChange}
        readQr={readQr}
        error={error}
      />

      <fieldset ref={listRef} className="m-0 mt-6 min-w-0 border-0 p-0">
        <legend className="p-0 text-label">{t.collections}</legend>
        {collections.map((collection, index) => {
          const title = format(t.collection, { number: index + 1 });
          const repeats = collection.repeat !== "once";
          const plan = repeats ? roundPlan(collection) : null;
          return (
            <div
              key={collection.key}
              role="group"
              aria-label={title}
              data-collection-key={collection.key}
              className="mt-2.5 border-2 border-ink bg-surface-raised px-3 pt-1 pb-3.5"
            >
              <div className="-mr-2 flex items-center justify-between text-body leading-[1.3] font-bold">
                <span>{title}</span>
                <IconButton
                  icon={X}
                  label={format(t.removeCollection, { number: index + 1 })}
                  data-focus="remove"
                  onClick={() => remove(index)}
                />
              </div>
              <fieldset className="m-0 mt-1 flex min-w-0 gap-2 border-0 p-0">
                <legend className="sr-only">{t.repeat.label}</legend>
                {(["once", "weekly", "monthly"] as const).map((value) => (
                  <label key={value} className={segmentClass}>
                    <input
                      type="radio"
                      name={`repeat-${collection.key}`}
                      value={value}
                      checked={collection.repeat === value}
                      onChange={() => change(collection.key, { repeat: value })}
                      className="sr-only"
                    />
                    {t.repeat[value]}
                  </label>
                ))}
              </fieldset>
              {/* SUC-112 (Ch's pick): one full-width row per field at every width, in the Field's own 16px
                  spacing. Two columns stretched each box to its neighbour's height when only one had a help
                  line, so the money and date boxes didn't line up. */}
              <div className="[&>*]:min-w-0">
                <AmountField
                  label={collection.repeat === "weekly" ? t.perWeek : collection.repeat === "monthly" ? t.perMonth : t.collectionAmount}
                  value={collection.amount}
                  data-focus="amount"
                  onValueChange={(amount) => change(collection.key, { amount })}
                  error={collectionError(index, "amount")}
                />
                <Field
                  label={repeats ? t.firstDue : t.collectionDue}
                  type="date"
                  value={collection.dueDate}
                  onChange={(e) => change(collection.key, { dueDate: e.target.value })}
                  help={dateLabel(collection.dueDate, locale)}
                  error={collectionError(index, "dueDate")}
                />
                {repeats ? (
                  <>
                    <Field
                      label={t.until}
                      type="date"
                      min={collection.dueDate || undefined}
                      value={collection.untilDate}
                      onChange={(e) => change(collection.key, { untilDate: e.target.value })}
                      help={dateLabel(collection.untilDate, locale)}
                      error={collectionError(index, "untilDate") ?? collectionError(index, "stop")}
                    />
                    <AmountField
                      label={t.target}
                      value={collection.target}
                      onValueChange={(target) => change(collection.key, { target })}
                      error={collectionError(index, "target")}
                    />
                  </>
                ) : null}
              </div>
              {repeats ? (
                <p role="status" className="m-0 mt-2 text-small font-semibold">
                  {plan
                    ? format(plan.isLastSmaller ? t.planLastSmaller : t.plan, {
                        count: plan.count,
                        date: dateLabel(plan.last.dueDate, locale) ?? plan.last.dueDate,
                        amount: formatBaht(plan.last.amountSatang),
                      })
                    : t.stopHelp}
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="mt-3">
          <Button variant="secondary" size="sm" icon={Plus} onClick={add} data-add-collection="">
            {t.addCollection}
          </Button>
        </div>
        {/* Kept mounted so a changed total is read out. */}
        <div aria-live="polite" aria-atomic="true">
          {total !== null ? (
            <div className="mt-3.5 flex items-center justify-between gap-3 border-t-2 border-ink pt-2.5 text-[15px] leading-[1.4] font-semibold">
              <span>{t.total}</span>
              <Amount satang={total} />
            </div>
          ) : null}
        </div>
        <p className="m-0 mt-2 text-small text-ink-muted">{t.collectionsHelp}</p>
      </fieldset>
    </>
  );
}
