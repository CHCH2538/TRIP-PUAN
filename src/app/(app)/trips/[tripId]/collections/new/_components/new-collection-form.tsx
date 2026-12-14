"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Wallet } from "lucide-react";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { dateLabel } from "@/domain/dates";
import { bahtParts, formatBaht, parseBaht, type Satang } from "@/domain/money";
import { monthlyCollections, type PlanCadence } from "@/domain/monthly-collections";
import { isCalendarDate } from "@/domain/trip-phase";
import type { ActionResult } from "@/lib/action-result";
import { useSkewDraft } from "@/lib/skew-draft";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { joinNames } from "../../../../_components/left-pill";
import { DueHelp } from "../../_components/due-help";
import { formErrors } from "../../_components/issues";
import type { FormAction } from "../../_components/types";
import { useLocale, useText } from "@/strings/text";
import { collections as thCollections } from "@/strings/th/collections";
import { errors as thErrors } from "@/strings/th/errors";
import { leftMember as thLeftMember } from "@/strings/th/left-member";
import { limits as thLimits } from "@/strings/th/limits";

export type NewCollectionMember = { memberId: string; displayName: string };

export type NewCollectionFormProps = {
  /** Every Member who is asked to pay, in Trip order: Left members out (SUC-26). */
  members: NewCollectionMember[];
  /** SUC-26: the Left members, in Trip order. Named under the per-Member list, so nobody wonders where they went. */
  leftMembers?: NewCollectionMember[];
  /** This Collection's number: the default name is "เก็บเงินรอบที่ {n}". */
  collectionNumber: number;
  /** "YYYY-MM-DD". */
  defaultDueDate?: string;
  /** "YYYY-MM-DD" from the server: the earliest due date the picker offers (the server checks too). */
  today?: string;
  /**
   * Shortfall prompt (`?topUp=1`, Trip creator or Money holder): collect again to cover the
   * Shortfall. The server computes both: the Shortfall, and it divided by every Member, rounded up
   * to whole baht. Prefills the amount and says why.
   */
  topUp?: { shortfallSatang: Satang; suggestedPerMemberSatang: Satang };
  /** SUC-111: a repeating plan's "until" date starts at the Trip's start date ("YYYY-MM-DD"), when it is still ahead. */
  defaultUntilDate?: string;
  /**
   * The Server Action. FormData: `name` (may be empty), `amount` (baht text for everyone),
   * `dueDate` ("YYYY-MM-DD") and `amount.<memberId>` only for Members whose amount was changed.
   * ADR 0012: `repeat` ("once" | "weekly" | "monthly"), and when it repeats `untilDate` and `target` (either may be empty).
   */
  action: FormAction;
};

/** SUC-78: what is kept across a deploy, by name. */
const DRAFT_FIELDS = ["amount", "dueDate", "name", "repeat", "untilDate", "target"] as const;

/** ADR 0012 / SUC-111: the once / weekly / monthly pills, as RadioChoices' segmented layout. The focus ring follows the hidden radio. */
const segmentClass = cn(
  "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-surface-raised px-1.5",
  "text-[14px] leading-none font-semibold whitespace-nowrap text-ink",
  "has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
);

/** `amount.<memberId>` issues all share one message table. */
const issueGroup = (path: string) => (path.startsWith("amount.") ? "memberAmount" : path);

/**
 * The live total under the amount, for the creator to sanity-check. A preview only: the server
 * parses everything again. Null while any amount is empty or not a number, or nobody pays.
 */
function previewTotal(members: NewCollectionMember[], amount: string, overrides: Record<string, string>) {
  const shared = amount.trim() ? parseBaht(amount) : null;
  let total: Satang = 0;
  let count = 0;
  for (const { memberId } of members) {
    const own = overrides[memberId]?.trim();
    const satang = own ? parseBaht(own) : shared;
    if (satang === null) return null;
    total += satang;
    if (satang > 0) count += 1;
  }
  return count > 0 ? { total, count } : null;
}

/**
 * ADR 0012: the monthly plan as the server will make it, to show before saving. A preview only: the server
 * works it out again. Null while a field is empty or not valid yet, or the plan can't be made.
 */
function previewPlan(cadence: PlanCadence, amount: string, dueDate: string, untilDate: string, target: string) {
  const amountSatang = amount.trim() ? parseBaht(amount) : null;
  const targetSatang = target.trim() ? parseBaht(target) : null;
  if (!amountSatang || amountSatang < 1 || !isCalendarDate(dueDate)) return null;
  if (target.trim() && (!targetSatang || targetSatang < 1)) return null;
  if (untilDate && !isCalendarDate(untilDate)) return null;
  const plan = monthlyCollections({ cadence, firstDueDate: dueDate, amountSatang, untilDate: untilDate || null, targetSatang });
  if (!plan.ok) return null;
  const last = plan.collections.at(-1)!;
  return { count: plan.collections.length, last, isLastSmaller: last.amountSatang < amountSatang };
}

/** S07: start a Collection. Same amount for everyone, with an optional per-Member override list. */
export function NewCollectionForm({
  members,
  leftMembers = [],
  collectionNumber,
  defaultDueDate,
  defaultUntilDate,
  today,
  topUp,
  action,
}: NewCollectionFormProps) {
  const strings = {
    collections: useText("collections", thCollections),
    limits: useText("limits", thLimits),
    errors: useText("errors", thErrors),
    leftMember: useText("leftMember", thLeftMember),
  };
  const t = strings.collections;
  const locale = useLocale();
  const tryLater = strings.limits.tryLater;
  // Controlled fields: React resets uncontrolled ones after every submit, and an error must keep them.
  // A top-up starts at the suggested amount, as the person would type it ("540").
  const [amount, setAmount] = useState(topUp ? bahtParts(topUp.suggestedPerMemberSatang).digits : "");
  const [dueDate, setDueDate] = useState(defaultDueDate ?? "");
  const [name, setName] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  // ADR 0012: a top-up covers one Shortfall, so it is always one Collection.
  const [repeat, setRepeat] = useState<"once" | PlanCadence>("once");
  const [untilDate, setUntilDate] = useState(defaultUntilDate ?? "");
  const [target, setTarget] = useState("");
  const cadence: PlanCadence | null = repeat === "once" || topUp ? null : repeat;
  const isMonthly = cadence !== null;
  const isWeekly = cadence === "weekly";
  const plans = t.new.monthly;
  const [open, setOpen] = useState(false);

  // SUC-78: a new version went live while the form was open. The reload puts back what was typed, once.
  // The shared amount, the due date and the name; the per-Member amounts are typed again.
  const draft = useSkewDraft("new-collection", DRAFT_FIELDS, (saved) => {
    if (typeof saved.amount === "string") setAmount(saved.amount);
    if (typeof saved.dueDate === "string") setDueDate(saved.dueDate);
    if (typeof saved.name === "string") setName(saved.name);
    if (saved.repeat === "monthly" || saved.repeat === "weekly") setRepeat(saved.repeat);
    if (typeof saved.untilDate === "string") setUntilDate(saved.untilDate);
    if (typeof saved.target === "string") setTarget(saved.target);
  });
  // Written before the call, so it is there when the call throws; once the server has answered it isn't needed.
  const [state, formAction, isPending] = useActionState<ActionResult | null, FormData>(async (previous, formData) => {
    // "once" is the default, so a one-off Collection's draft stays as it was before ADR 0012.
    const saved = Object.fromEntries(
      DRAFT_FIELDS.map((field) => [field, formData.get(field)]).filter(([field, value]) => !(field === "repeat" && value === "once")),
    );
    return draft.run(saved, () => action(previous, formData));
  }, null);

  const errors = formErrors(state, t.new.issues, t.failed, issueGroup, tryLater);
  // A per-Member issue opens the list, so the message is never hidden (adjusting state on a new result).
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if ([...errors.fields.keys()].some((path) => path.startsWith("amount."))) setOpen(true);
  }

  // Move focus to the first field to fix, but only once the person has worked in this form.
  const formRef = useRef<HTMLFormElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (!state || state.ok || !touched.current) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const panelId = useId();
  const defaultName = format(t.defaultName, { number: collectionNumber });
  const preview = previewTotal(members, amount, overrides);
  const changedCount = members.filter((m) => overrides[m.memberId]?.trim()).length;
  const plan = cadence ? previewPlan(cadence, amount, dueDate, untilDate, target) : null;
  const planName = isWeekly ? plans.weeklyDefaultName : plans.defaultName;
  const planLine = plan
    ? format(plan.isLastSmaller ? plans.planLastSmaller : plans.plan, {
        count: plan.count,
        date: dateLabel(plan.last.dueDate, locale) ?? plan.last.dueDate,
        amount: formatBaht(plan.last.amountSatang),
      })
    : null;

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      onPointerDown={() => (touched.current = true)}
      onKeyDown={() => (touched.current = true)}
    >
      {errors.fields.size > 0 ? (
        <Banner live="alert" title={format(t.new.errorSummary, { count: errors.fields.size })} className="mb-1" />
      ) : errors.form ? (
        <Banner live="alert" title={errors.form} className="mb-1" />
      ) : draft.restored && !state ? (
        <Banner variant="info" title={strings.errors.draftRestored} className="mb-1" />
      ) : null}

      {topUp ? (
        <p className="m-0 mt-2 flex items-start gap-2 border-l-4 border-ink bg-surface-raised p-3 text-[14px] leading-[1.5] font-semibold">
          <Icon icon={Wallet} size={18} className="mt-0.5" />
          <span>{format(t.new.topUp, { amount: formatBaht(topUp.shortfallSatang) })}</span>
        </p>
      ) : null}

      {topUp ? null : (
        // Native radios in the look of RadioChoices' segmented layout: the Radix radio group would add about
        // 9 KB to this page's first load (scripts/route-js-budget.json), for two choices.
        <fieldset className="m-0 mt-3 flex min-w-0 gap-2 border-0 p-0">
          <legend className="sr-only">{t.new.repeat.label}</legend>
          {(["once", "weekly", "monthly"] as const).map((value) => (
            <label key={value} className={segmentClass}>
              <input
                type="radio"
                name="repeat"
                value={value}
                checked={repeat === value}
                onChange={() => setRepeat(value)}
                className="sr-only"
              />
              {t.new.repeat[value]}
            </label>
          ))}
        </fieldset>
      )}

      <AmountField
        label={isWeekly ? plans.weeklyAmountLabel : isMonthly ? plans.amountLabel : t.new.amountLabel}
        name="amount"
        value={amount}
        onValueChange={setAmount}
        error={errors.fields.get("amount")}
        help={preview ? format(t.new.total, { amount: formatBaht(preview.total), count: preview.count }) : t.new.amountHelp}
      />

      <div className="mt-3 border-y border-line">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="flex min-h-12 w-full cursor-pointer items-center gap-2 bg-transparent py-2 text-left text-[15px] leading-[1.3] font-semibold text-ink"
        >
          <span className="flex-1">{t.new.perMember}</span>
          {changedCount > 0 ? (
            <span className="text-small text-ink-muted">{format(t.new.perMemberChanged, { count: changedCount })}</span>
          ) : null}
          <Icon icon={ChevronDown} className={cn("transition-transform duration-160", open && "rotate-180")} />
        </button>
        {/* Hidden, not unmounted: typed amounts survive a collapse and still submit. */}
        <div id={panelId} hidden={!open} className="pb-3">
          <p className="m-0 text-small text-ink-muted">{t.new.perMemberHelp}</p>
          <ul className="m-0 mt-1 list-none p-0">
            {members.map((member) => {
              const value = overrides[member.memberId] ?? "";
              return (
                <li key={member.memberId}>
                  <AmountField
                    className="mt-0 grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-3 border-b border-line py-2 last:border-b-0 [&>p]:col-span-2"
                    label={
                      <span className="flex min-w-0 items-center gap-2 text-[15px]">
                        <Avatar name={member.displayName} size="sm" still />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="sr-only">{t.new.memberAmountLabel}</span>
                          {member.displayName}
                        </span>
                      </span>
                    }
                    // Sent only when changed: an empty box means "same as everyone".
                    name={value.trim() ? `amount.${member.memberId}` : undefined}
                    placeholder={amount.trim() || "0"}
                    value={value}
                    onValueChange={(text) => setOverrides({ ...overrides, [member.memberId]: text })}
                    error={errors.fields.get(`amount.${member.memberId}`)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {leftMembers.length > 0 ? (
        <p className="m-0 mt-2 text-small text-ink-muted">
          {format(strings.leftMember.newCollectionNote, { names: joinNames(leftMembers.map((m) => m.displayName), strings.leftMember) })}
        </p>
      ) : null}

      <Field
        label={isMonthly ? plans.dueLabel : t.new.dueLabel}
        name="dueDate"
        type="date"
        min={today}
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
        error={errors.fields.get("dueDate")}
        help={<DueHelp date={dueDate} help={isWeekly ? plans.weeklyDueHelp : isMonthly ? plans.dueHelp : t.new.dueHelp} />}
      />

      {isMonthly ? (
        <>
          <Field
            label={plans.untilLabel}
            name="untilDate"
            type="date"
            min={dueDate || today}
            value={untilDate}
            onChange={(event) => setUntilDate(event.target.value)}
            error={errors.fields.get("untilDate") ?? errors.fields.get("stop")}
            help={<DueHelp date={untilDate} help={plans.stopHelp} />}
          />
          <AmountField
            label={plans.targetLabel}
            name="target"
            value={target}
            onValueChange={setTarget}
            error={errors.fields.get("target")}
          />
          {planLine ? (
            <p role="status" className="m-0 mt-2 border-l-4 border-ink bg-surface-raised p-3 text-[14px] leading-[1.5] font-semibold">
              {planLine}
            </p>
          ) : null}
        </>
      ) : null}

      <Field
        label={t.new.nameLabel}
        name="name"
        autoComplete="off"
        placeholder={isMonthly ? planName : defaultName}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={errors.fields.get("name")}
        help={plan ? format(plans.nameHelp, { name: planName, count: plan.count }) : format(t.new.nameHelp, { name: defaultName })}
      />

      <Button type="submit" block busy={isPending} busyLabel={t.new.saving} className="mt-6">
        {isWeekly ? plans.weeklySubmit : isMonthly ? plans.submit : t.new.submit}
      </Button>
    </form>
  );
}
