"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RadioGroup } from "radix-ui";
import { Check, History, LogOut, TriangleAlert, Users } from "lucide-react";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices } from "@/components/tp/choice";
import { Field, TextAreaField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { Sheet } from "@/components/tp/sheet";
import { SwitchRow } from "@/components/tp/switch-row";
import { formatBaht, parseBaht, type Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import type { ActionResult } from "@/lib/action-result";
import { useSkewDraft } from "@/lib/skew-draft";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { getStrings } from "@/strings";
import { formErrors, type FormErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import { bahtText, memberLabel, splitLine } from "../../expenses/_components/expense-format";
import type { ExpenseActionResult } from "../../expenses/_components/types";
import { SideNote } from "./side-mark";
import type { ExpenseCategory, ExpenseMember, SideExpenseFormAction } from "./types";
import { useText } from "@/strings/text";
import { errors as thErrors } from "@/strings/th/errors";
import { expenses as thExpenses } from "@/strings/th/expenses";
import { limits as thLimits } from "@/strings/th/limits";
import { noPool as thNoPool } from "@/strings/th/no-pool";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";

const TITLE_MAX = 80;
const NOTE_MAX = 200;

/** SUC-78: what is kept across a deploy, by name. The form's text and choices only: no tripId, no payer. */
const DRAFT_FIELDS = ["amount", "title", "categoryId", "member", "spentOn", "note"] as const;
const NO_POOL_DRAFT_FIELDS = [...DRAFT_FIELDS, "payBack", "hide"] as const;

export type SideExpenseFormProps = {
  /** Sent as the hidden `tripId`. */
  tripId: string;
  /**
   * Every Member who can share it, in Trip order, Name-only Members included. Exactly one is
   * `isViewer`: the person recording it, who is the payer. Create: Left members out. Edit: also the
   * Left members in the stored split, marked `isLeft`.
   */
  members: ExpenseMember[];
  /** The Trip's categories, as S11 gets them. */
  categories: ExpenseCategory[];
  /** Create: the viewer's last-used category, else food. Edit: its own. */
  defaultCategoryId: string;
  /** "YYYY-MM-DD" (Bangkok): the default and latest date. */
  today: string;
  /** Edit only. */
  initial?: {
    title: string;
    satang: Satang;
    spentOn: string;
    categoryId: string;
    note?: string;
    /** The stored split, any order (the form keeps Trip order). */
    memberIds: string[];
    /** SUC-113, with `noPool`: how its two switches stand. */
    payBack?: boolean;
    hidden?: boolean;
  };
  /**
   * SUC-113, a no-pool Trip: the form also takes a bill for the payer alone, a treat and a hidden bill. A
   * new one starts with everyone ticked. `hidePromise`: what the others will see of a hidden bill, sent back
   * so the server can refuse a save whose text went out of date (the Trip's budget changed meanwhile).
   */
  noPool?: { payBack: boolean; hidePromise: "amount" | "owner"; isGuessable: boolean } | null;
  /**
   * The Server Action. FormData: `tripId`, `amount` (baht text), `title`, `categoryId`, `spentOn`
   * ("YYYY-MM-DD"), `note`, and one `member` per chosen memberId in Trip order; with `noPool` also
   * `payBack` ("1" or "0", others in the split) and `hide` (what the others will see, "none" when all of it). No payer field: the
   * server takes the signed-in Member. It parses and splits everything again.
   */
  action: SideExpenseFormAction;
  /** Where closing the sheet goes (router.replace). */
  closeHref: string;
  /** The id of what opened the sheet, so focus goes back to it on close. */
  openerId?: string;
};

type Strings = ReturnType<typeof getStrings>["sideExpenses"];

function sideErrors(state: ExpenseActionResult | null, t: Strings, tryLater: string): FormErrors {
  if (state && !state.ok && state.error === "closed") return { fields: new Map(), form: t.closed };
  if (state && !state.ok && state.error === "forbidden") return { fields: new Map(), form: t.forbidden };
  return formErrors(state as ActionResult | null, t.form.issues, t.failed, undefined, tryLater);
}

/** SUC-113: the refusals about the two switches, in the form's own banner: they are not one field to fix. */
function switchError(state: ExpenseActionResult | null, t: ReturnType<typeof getStrings>["noPool"]["form"]): string | null {
  if (!state || state.ok || state.error !== "invalid") return null;
  if (state.issues.some((i) => i.path === "hide" && i.code === "changed")) return t.hideChanged;
  if (state.issues.some((i) => i.path === "sideExpense" && i.code === "in_payment")) return t.lockedTreat;
  return null;
}

function focusFirstInvalid(root: HTMLElement | null) {
  const invalid = root?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
  if (!invalid) return;
  const target = invalid.matches("input, textarea, button")
    ? invalid
    : invalid.querySelector<HTMLElement>('[role="radio"][tabindex="0"], [role="checkbox"], button, input');
  target?.focus();
}

function ErrorLine({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato">
      <Icon icon={TriangleAlert} size={16} />
      {children}
    </p>
  );
}

/**
 * React resets a form after every action, even one that returned errors, and a Radix radio group or
 * checkbox answers a reset by jumping back to its first value. True for the moment of a reset (as S11).
 */
function useFormResetting(form: HTMLFormElement | null) {
  const resetting = useRef(false);
  useEffect(() => {
    if (!form) return;
    const onReset = (event: Event) => {
      if (event.target !== form) return;
      resetting.current = true;
      queueMicrotask(() => (resetting.current = false));
    };
    const doc = form.ownerDocument;
    doc.addEventListener("reset", onReset, { capture: true });
    return () => doc.removeEventListener("reset", onReset, { capture: true });
  }, [form]);
  return resetting;
}

// The S11 category chips: the chosen one fills ink and gains a tick, never colour alone.
const chipClass = cn(
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink bg-transparent px-4",
  "text-[14px] leading-[1.2] font-semibold text-ink",
  "data-[state=checked]:bg-ink data-[state=checked]:text-surface",
);

/**
 * SUC-23: record a Side expense, or edit one. A sheet over the screen it came from. The payer is
 * fixed to the person recording it; the split preview and the satang rounding are S11's.
 */
export function SideExpenseForm({
  tripId,
  members,
  categories,
  defaultCategoryId,
  today,
  initial,
  noPool,
  action,
  closeHref,
  openerId,
}: SideExpenseFormProps) {
  const strings = {
    sideExpenses: useText("sideExpenses", thSideExpenses),
    limits: useText("limits", thLimits),
    expenses: useText("expenses", thExpenses),
    errors: useText("errors", thErrors),
    noPool: useText("noPool", thNoPool),
  };
  const np = strings.noPool.form;
  const t = strings.sideExpenses;
  const router = useRouter();
  useReturnFocus(openerId);
  const isEdit = initial !== undefined;
  const payer = members.find((m) => m.isViewer);

  const [amount, setAmount] = useState(initial ? bahtText(initial.satang) : "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [spentOn, setSpentOn] = useState(initial?.spentOn ?? today);
  const [note, setNote] = useState(initial?.note ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? defaultCategoryId);
  // New: only the payer is ticked; everyone else is a choice. On a no-pool Trip every bill of the Trip goes
  // here, so everyone is. Edit: the stored split.
  const [chosen, setChosen] = useState<string[]>(() =>
    initial
      ? initial.memberIds.filter((id) => members.some((m) => m.memberId === id))
      : noPool
        ? members.filter((m) => !m.isLeft).map((m) => m.memberId)
        : payer
          ? [payer.memberId]
          : [],
  );
  const [payBack, setPayBack] = useState(initial?.payBack ?? noPool?.payBack ?? true);
  const [hidden, setHidden] = useState(initial?.hidden ?? false);
  /** The split that would stop hiding the bill, while the form asks about it. */
  const [unhideTo, setUnhideTo] = useState<string[] | null>(null);
  // SUC-78: a new version went live while the sheet was open. The reload puts back what was typed, once.
  const draft = useSkewDraft("side-expense", noPool ? NO_POOL_DRAFT_FIELDS : DRAFT_FIELDS, (saved) => {
    const text = (name: string) => (typeof saved[name] === "string" ? (saved[name] as string) : undefined);
    const category = text("categoryId");
    if (text("amount") !== undefined) setAmount(text("amount")!);
    if (text("title") !== undefined) setTitle(text("title")!);
    if (text("spentOn")) setSpentOn(text("spentOn")!);
    if (text("note") !== undefined) setNote(text("note")!);
    if (category && categories.some((c) => c.categoryId === category)) setCategoryId(category);
    if (Array.isArray(saved.member)) setChosen(saved.member.filter((id) => members.some((m) => m.memberId === id)));
    if (text("payBack")) setPayBack(text("payBack") === "1");
    if (text("hide")) setHidden(text("hide") !== "none");
  });
  // Written before the call, so it is there when the call throws; once the server has answered it isn't needed.
  const [state, formAction, isPending] = useActionState<ExpenseActionResult | null, FormData>(async (previous, formData) => {
    const text = (name: string) => String(formData.get(name) ?? "");
    return draft.run(
      {
      amount: text("amount"),
      title: text("title"),
      categoryId: text("categoryId"),
      member: formData.getAll("member").map(String),
      spentOn: text("spentOn"),
      note: text("note"),
      ...(noPool && { payBack: text("payBack"), hide: text("hide") }),
      },
      () => action(previous, formData),
    );
  }, null);
  // A Left member shows only while ticked: once taken out, they can't be ticked again (as S11).
  const pickable = members.filter((m) => !m.isLeft || chosen.includes(m.memberId));
  const current = members.filter((m) => !m.isLeft);
  const allCurrentChosen = current.every((m) => chosen.includes(m.memberId));

  const pickRef = useRef<HTMLDivElement>(null);
  const [refocus, setRefocus] = useState<{ index: number } | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const boxes = pickRef.current?.querySelectorAll<HTMLElement>('[role="checkbox"]');
    if (boxes?.length) boxes[Math.min(refocus.index, boxes.length - 1)]!.focus();
  }, [refocus]);
  const changeChosen = (next: string[]) => {
    // A Radix checkbox answers the reset after a refused save by going back to how it started (useFormResetting).
    if (resetting.current) return;
    // SUC-113: a bill for others too can't stay hidden, so ask before it shows.
    if (hidden && next.some((id) => id !== payer?.memberId)) {
      setUnhideTo(next);
      return;
    }
    const removed = pickable.findIndex((m) => m.isLeft && !next.includes(m.memberId));
    setChosen(next);
    if (removed >= 0) setRefocus({ index: removed });
  };
  const toggleAll = () => {
    // "ล้างที่เลือก" keeps any ticked Left member out of it: they would vanish for good. On a no-pool Trip
    // the other end of the button is "แค่ฉัน".
    const none = noPool && payer ? [payer.memberId] : [];
    changeChosen(allCurrentChosen ? none : Array.from(new Set([...chosen, ...current.map((m) => m.memberId)])));
  };
  const unhideRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (unhideTo) unhideRef.current?.querySelector("button")?.focus();
  }, [unhideTo]);
  const answerUnhide = (show: boolean) => {
    if (show) {
      setHidden(false);
      setChosen(unhideTo!);
    }
    setUnhideTo(null);
    setRefocus({ index: 0 });
  };

  const refusedSwitch = noPool ? switchError(state, np) : null;
  const errors = refusedSwitch ? { fields: new Map<string, string>(), form: refusedSwitch } : sideErrors(state, t, strings.limits.tryLater);
  // A state as well as a ref: the sheet mounts the form after this component's first effects run.
  const formRef = useRef<HTMLFormElement>(null);
  const [formElement, setFormElement] = useState<HTMLFormElement | null>(null);
  const setForm = useCallback((element: HTMLFormElement | null) => {
    formRef.current = element;
    setFormElement(element);
  }, []);
  const resetting = useFormResetting(formElement);
  const touched = useRef(false);
  useEffect(() => {
    if (!state || state.ok || !touched.current) return;
    focusFirstInvalid(formRef.current);
  }, [state]);
  // The budget changed while the sheet was open: get the new promise, so the switch says what is true now.
  const promiseChanged = refusedSwitch === np.hideChanged;
  useEffect(() => {
    if (promiseChanged) router.refresh();
  }, [promiseChanged, state, router]);

  const formId = useId();
  const categoryLabelId = useId();
  const categoryErrorId = useId();
  const splitLabelId = useId();
  const splitHelpId = useId();
  const memberErrorId = useId();

  // Trip order, so the preview gives the leftover satang to the same people the server does.
  const chargedIds = pickable.filter((m) => chosen.includes(m.memberId)).map((m) => m.memberId);
  const satang = amount.trim() ? parseBaht(amount) : null;
  const shares = satang && satang > 0 && chargedIds.length > 0 ? splitEqually(satang, chargedIds) : null;
  const others = shares ? shares.filter((s) => s.memberId !== payer?.memberId) : [];
  const owedBack = others.reduce((sum, s) => sum + s.satang, 0);

  // SUC-113: for the payer alone (nobody to pay it back, so it can be hidden) or for others too (a treat or not).
  const isAlone = noPool != null && chargedIds.length === 1 && chargedIds[0] === payer?.memberId;
  const hasOthers = noPool != null && chargedIds.some((id) => id !== payer?.memberId);
  const isTreat = hasOthers && !payBack;
  const isHidden = isAlone && hidden;

  const amountHelp = shares && isAlone ? (
    strings.noPool.detail.onlyMine
  ) : shares ? (
    <>
      <span className="block text-[14px] leading-[1.45] font-semibold text-ink">{splitLine(shares, strings.expenses)}</span>
      <span className="mt-0.5 block">
        {isTreat
          ? np.payBackOff
          : others.length > 0
            ? format(t.form.owedBack, { count: others.length, amount: formatBaht(owedBack) })
            : t.form.owedBackNone}
      </span>
    </>
  ) : (
    t.form.amountHelp
  );

  const categoryError = errors.fields.get("categoryId");
  const memberError = errors.fields.get("member");

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={noPool ? (isEdit ? np.editTitle : np.newTitle) : isEdit ? t.form.titleEdit : t.form.titleNew}
      footer={
        <>
          <Button type="submit" form={formId} block busy={isPending} busyLabel={t.form.saving}>
            {isEdit ? t.form.submitEdit : noPool ? np.save : t.form.submitNew}
          </Button>
          <p className="m-0 flex items-start gap-2 text-small text-ink-muted">
            <Icon icon={noPool ? Users : History} size={16} className="mt-0.5" />
            {noPool ? (isHidden ? np.footnoteHidden : np.footnote) : isEdit ? t.form.footnoteEdit : t.form.footnoteNew}
          </p>
        </>
      }
    >
      <form
        id={formId}
        ref={setForm}
        action={formAction}
        noValidate
        onPointerDown={() => (touched.current = true)}
        onKeyDown={() => (touched.current = true)}
      >
        <input type="hidden" name="tripId" value={tripId} />
        {errors.fields.size > 0 ? (
          <Banner live="alert" title={format(t.form.errorSummary, { count: errors.fields.size })} className="mt-2" />
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        {draft.restored && !state ? <Banner variant="info" title={strings.errors.draftRestored} className="mt-2" /> : null}

        {noPool ? null : <SideNote className="mt-2" />}

        {payer ? (
          <div className="mt-4 grid gap-1.5">
            <p className="m-0 text-label">{t.form.paidBy}</p>
            <p className="m-0 flex min-h-11 items-center gap-3 text-[15px] leading-[1.35] font-semibold">
              <Avatar name={payer.displayName} size="sm" still />
              {format(t.form.paidByValue, { name: memberLabel(payer, strings.expenses) })}
            </p>
          </div>
        ) : null}

        <AmountField
          label={t.form.amountLabel}
          name="amount"
          placeholder="0"
          value={amount}
          onValueChange={setAmount}
          error={errors.fields.get("amount")}
          help={amountHelp}
        />

        <Field
          label={t.form.titleLabel}
          name="title"
          autoComplete="off"
          maxLength={TITLE_MAX}
          placeholder={t.form.titlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={errors.fields.get("title")}
        />

        <div className="mt-4 grid gap-1.5" data-invalid={memberError ? "" : undefined}>
          <div className="flex items-center justify-between gap-3">
            <p id={splitLabelId} className="m-0 text-label">
              {noPool ? np.who : t.form.splitLabel}
            </p>
            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex min-h-11 items-center text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4"
            >
              {allCurrentChosen ? (noPool ? np.justMe : t.form.pickClear) : t.form.pickAll}
            </button>
          </div>
          <p id={splitHelpId} className="m-0 text-small text-ink-muted">
            {t.form.splitHelp}
          </p>
          <div ref={pickRef}>
            <CheckChoices
              labelledBy={splitLabelId}
              describedBy={memberError ? memberErrorId : splitHelpId}
              invalid={Boolean(memberError)}
              value={chosen}
              onValueChange={changeChosen}
              layout={pickable.some((m) => m.isLeft) ? "list" : "grid"}
              options={pickable.map((m) => ({
                value: m.memberId,
                label: m.isLeft ? (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {memberLabel(m, strings.expenses)}{" "}
                    <Pill icon={LogOut}>{t.form.left}</Pill>
                  </span>
                ) : (
                  memberLabel(m, strings.expenses)
                ),
              }))}
            />
          </div>
          {pickable.some((m) => m.isLeft) ? <p className="m-0 text-small text-ink-muted">{t.form.leftHelp}</p> : null}
          {unhideTo ? (
            <div ref={unhideRef} role="group" aria-label={np.unhideTitle} className="my-2 grid gap-2 bg-sun px-4 py-3.5 text-on-sun">
              <p className="m-0 text-[15px] leading-[1.35] font-bold">{np.unhideTitle}</p>
              <p className="m-0 text-[14px] leading-[1.45] font-medium">{np.unhideBody}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => answerUnhide(false)}>
                  {np.unhideCancel}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => answerUnhide(true)}>
                  {np.unhideConfirm}
                </Button>
              </div>
            </div>
          ) : null}
          {chargedIds.map((memberId) => (
            <input key={memberId} type="hidden" name="member" value={memberId} />
          ))}
          {memberError ? (
            <ErrorLine id={memberErrorId}>{memberError}</ErrorLine>
          ) : (
            <p className="m-0 text-small text-ink-muted" aria-live="polite">
              {format(t.form.picked, { count: chargedIds.length, total: pickable.length })}
            </p>
          )}
        </div>

        {noPool ? <input type="hidden" name="hide" value={isHidden ? noPool.hidePromise : "none"} /> : null}
        {hasOthers ? (
          <>
            <input type="hidden" name="payBack" value={payBack ? "1" : "0"} />
            <SwitchRow
              className="mt-4 border-y-2 border-ink py-2.5"
              label={np.payBack}
              help={payBack ? np.payBackOn : np.payBackOff}
              checked={payBack}
              onCheckedChange={setPayBack}
            />
          </>
        ) : null}
        {isAlone ? (
          <SwitchRow
            className="mt-4 border-y-2 border-ink py-2.5"
            label={np.hide}
            help={
              hidden ? (
                <>
                  <span className="block">{noPool.hidePromise === "owner" ? np.hideOwner : np.hideAmount}</span>
                  {noPool.isGuessable ? <span className="mt-1 block">{np.guessable}</span> : null}
                </>
              ) : (
                np.hideOff
              )
            }
            checked={hidden}
            onCheckedChange={setHidden}
          />
        ) : null}

        <div className="mt-4 grid gap-1.5">
          <p id={categoryLabelId} className="m-0 text-label">
            {t.form.categoryLabel}
          </p>
          <input type="hidden" name="categoryId" value={categoryId} />
          <RadioGroup.Root
            aria-labelledby={categoryLabelId}
            aria-invalid={categoryError ? true : undefined}
            aria-describedby={categoryError ? categoryErrorId : undefined}
            value={categoryId}
            onValueChange={(value) => {
              if (!resetting.current) setCategoryId(value);
            }}
            className="flex flex-wrap gap-2"
          >
            {categories.map((category) => (
              <RadioGroup.Item key={category.categoryId} value={category.categoryId} className={chipClass}>
                {category.categoryId === categoryId ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
                {category.name}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
          {categoryError ? <ErrorLine id={categoryErrorId}>{categoryError}</ErrorLine> : null}
        </div>

        <Field
          label={t.form.dateLabel}
          name="spentOn"
          type="date"
          max={today}
          value={spentOn}
          onChange={(event) => setSpentOn(event.target.value)}
          error={errors.fields.get("spentOn")}
        />

        <TextAreaField
          label={t.form.noteLabel}
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={errors.fields.get("note")}
        />
      </form>
    </Sheet>
  );
}
