"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RadioGroup } from "radix-ui";
import { Check, History, Plus, TriangleAlert, Wallet, X } from "lucide-react";
import { AmountField } from "@/components/tp/amount-field";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { CheckChoices, RadioChoices } from "@/components/tp/choice";
import { Field, TextAreaField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { formatBaht, parseBaht, type Satang } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import type { ActionResult } from "@/lib/action-result";
import { useSkewDraft } from "@/lib/skew-draft";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { getStrings } from "@/strings";
import { joinNames, LeftPill } from "../../../_components/left-pill";
import { formErrors, type FormErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import { bahtText, categoryKey, memberLabel, splitLine } from "./expense-format";
import type { AddCategoryAction, ExpenseActionResult, ExpenseCategory, ExpenseFormAction, ExpenseMember } from "./types";
import { useText } from "@/strings/text";
import { errors as thErrors } from "@/strings/th/errors";
import { expenses as thExpenses } from "@/strings/th/expenses";
import { leftMember as thLeftMember } from "@/strings/th/left-member";
import { limits as thLimits } from "@/strings/th/limits";
import { noTripAccount as thNoTripAccount } from "@/strings/th/no-trip-account";

const TITLE_MAX = 80;
const NOTE_MAX = 200;
const CATEGORY_MAX = 40;

/**
 * SUC-78: what is kept across a deploy, by name. The form's text and choices only: no Receipt photo,
 * no payer (the server takes it), no tripId.
 */
const DRAFT_FIELDS = ["amount", "title", "categoryId", "chargedTo", "member", "spentOn", "note"] as const;

export type PoolExpenseFormProps = {
  /**
   * Every Member, in Trip order, Name-only Members included, and every Left member marked `isLeft`
   * (SUC-26). ทุกคน is the Members who are not Left; a Left member is only charged when ticked by
   * hand in เลือกคน. Edit: also anyone in the stored split who is no longer in the Trip, as `isLeft`,
   * so their shares don't quietly move onto everyone else.
   */
  members: ExpenseMember[];
  /** Trip order: the six defaults, then the ones the Trip creator added. */
  categories: ExpenseCategory[];
  /** Create: the viewer's last-used category in this Trip, else food. Edit: the expense's own. */
  defaultCategoryId: string;
  /** "YYYY-MM-DD" (Bangkok), from the server: the default and latest spending date. */
  today: string;
  /** Edit only. */
  initial?: {
    title: string;
    satang: Satang;
    /** "YYYY-MM-DD". */
    spentOn: string;
    categoryId: string;
    note?: string;
    /**
     * "all": exactly the Members now who are not Left (the label reads "ทุกคน (N)"). Otherwise the
     * chosen memberIds, which is how a stored split with a Left member in it comes back.
     */
    chargedTo: "all" | string[];
  };
  /** Trip creator only: shows the dashed "เพิ่มหมวด" chip. A Server Action called directly. */
  addCategory?: AddCategoryAction;
  /**
   * The Pool wallet now. Edit: as if this expense were not recorded. When the amount is over it,
   * a note under the amount says the Money holder covers the rest for now (allowed, not an error).
   */
  poolSatang: Satang;
  moneyHolderName: string;
  /**
   * The Server Action. FormData: `title`, `amount` (baht text), `spentOn` ("YYYY-MM-DD"),
   * `categoryId`, `note`, `chargedTo` ("all" or "some") and, only for "some", one `member` per
   * chosen memberId in Trip order. The server parses and splits everything again.
   */
  action: ExpenseFormAction;
  /** Where closing the sheet goes. */
  closeHref: string;
  /** SUC-104: the ID of the button that opened the sheet on another screen: focus goes back to it on close. */
  openerId?: string;
  /**
   * First in the form, because it changes what saving does: the "who paid" switch (SUC-22
   * `PaidBySwitch`, for the Trip creator and the Money holder). The Advance form puts its payer here.
   */
  paidBySlot?: ReactNode;
  /** Reserved for SUC-21: the Receipt photo. */
  receiptSlot?: ReactNode;
  /**
   * SUC-86 (designer 12322 point 4): the Trip creator on a Trip with no Trip account yet. Says, above the
   * save button, that the Money holder can't change once money moves, and links to `href`, where it is set.
   */
  setHolder?: { href: string };
};

type Strings = ReturnType<typeof getStrings>["expenses"];

/**
 * The words that differ when the same sheet records an Advance (SUC-22). The fields, their order,
 * their checks and their messages stay the Pool expense's.
 */
export type ExpenseSheetCopy = {
  title: string;
  submit: string;
  footnote: string;
  titlePlaceholder: string;
  /** The line for `forbidden`, instead of the generic failure. */
  forbidden?: string;
  /** SUC-84: a note under the amount that follows it, as an own-money cost's "กองกลางจะติดเงินคุณ {amount}". */
  amountNote?: (satang: Satang | null) => ReactNode;
};

/** The S11 sheet for a Pool expense, or (with `copy`) for an Advance, which has no Pool wallet note. */
export type ExpenseSheetFormProps = Omit<PoolExpenseFormProps, "poolSatang" | "moneyHolderName"> &
  (
    | { kind: "pool"; poolSatang: Satang; moneyHolderName: string }
    | {
        kind: "advance";
        copy: ExpenseSheetCopy;
        /** Shown instead of the field errors when the server says it changed meanwhile (`version` / `changed`). */
        changedSlot?: ReactNode;
      }
  );

/** Field messages by path; `closed` (and, when given, `forbidden`) get their own line instead of the generic one. */
function expenseErrors(state: ExpenseActionResult | null, t: Strings, tryLater: string, forbidden?: string): FormErrors {
  if (state && !state.ok && state.error === "closed") return { fields: new Map(), form: t.closed };
  if (forbidden && state && !state.ok && state.error === "forbidden") return { fields: new Map(), form: forbidden };
  return formErrors(state as ActionResult | null, t.form.issues, t.failed, undefined, tryLater);
}

/** The first field to fix, or the first control inside a group marked invalid. */
function focusFirstInvalid(root: HTMLElement | null) {
  const invalid = root?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
  if (!invalid) return;
  const target = invalid.matches("input, textarea, button")
    ? invalid
    : invalid.querySelector<HTMLElement>('[role="radio"][tabindex="0"], button, input');
  target?.focus();
}

/**
 * React resets a form after every action, even one that returned errors, and a Radix radio group
 * answers a reset by jumping back to its first value. True for the moment of a reset, so the
 * radio handlers can keep the person's choice (category, ทุกคน or เลือกคน).
 */
function useFormResetting(form: HTMLFormElement | null) {
  const resetting = useRef(false);
  useEffect(() => {
    if (!form) return;
    // The document's capture phase runs before Radix's listener on the form itself.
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

const errorLineClass =
  "m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato";

function ErrorLine({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className={errorLineClass}>
      <Icon icon={TriangleAlert} size={16} />
      {children}
    </p>
  );
}

// Round chips: the chosen one fills ink and gains a tick, so it is never colour alone.
const chipClass = cn(
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink bg-transparent px-4",
  "text-[14px] leading-[1.2] font-semibold text-ink",
  "data-[state=checked]:bg-ink data-[state=checked]:text-surface",
);

type Notice = { text: string; tone: "help" | "done" };

/** S11: record a Pool expense, or edit one. A sheet over the screen it came from. */
export function PoolExpenseForm(props: PoolExpenseFormProps) {
  return <ExpenseSheetForm kind="pool" {...props} />;
}

/** The S11 sheet itself. `PoolExpenseForm` and the Advance form (SUC-22) are its two uses. */
export function ExpenseSheetForm(props: ExpenseSheetFormProps) {
  const { members, categories, defaultCategoryId, today, initial, addCategory, action, closeHref, openerId, paidBySlot, receiptSlot, setHolder } = props;
  useReturnFocus(openerId);
  const copy = props.kind === "advance" ? props.copy : null;
  const strings = {
    expenses: useText("expenses", thExpenses),
    limits: useText("limits", thLimits),
    noTripAccount: useText("noTripAccount", thNoTripAccount),
    errors: useText("errors", thErrors),
    leftMember: useText("leftMember", thLeftMember),
  };
  const t = strings.expenses;
  const router = useRouter();
  const isEdit = initial !== undefined;

  // Controlled fields: React resets uncontrolled ones after every submit, and an error must keep them.
  const [amount, setAmount] = useState(initial ? bahtText(initial.satang) : "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [spentOn, setSpentOn] = useState(initial?.spentOn ?? today);
  const [note, setNote] = useState(initial?.note ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? defaultCategoryId);
  // ทุกคน means the Members now who are not Left (SUC-26). Left members are a second group in
  // เลือกคน: never ticked by ทุกคน, always there to tick by hand.
  const current = members.filter((m) => !m.isLeft);
  const left = members.filter((m) => m.isLeft);
  // A stored split with a Left member in it comes as a list, so it opens in เลือกคน and keeps them.
  const [mode, setMode] = useState<"all" | "some">(initial && initial.chargedTo !== "all" ? "some" : "all");
  // Switching to เลือกคน starts with ทุกคน ticked: untick whoever isn't in, tick a Left member by hand.
  const [chosen, setChosen] = useState<string[]>(() =>
    initial && initial.chargedTo !== "all"
      ? initial.chargedTo.filter((id) => members.some((m) => m.memberId === id))
      : current.map((m) => m.memberId),
  );
  // SUC-78: a new version went live while the sheet was open. The reload puts back what was typed, once.
  const draft = useSkewDraft(props.kind === "advance" ? "advance" : "pool-expense", DRAFT_FIELDS, (saved) => {
    const text = (name: string) => (typeof saved[name] === "string" ? (saved[name] as string) : undefined);
    const category = text("categoryId");
    if (text("amount") !== undefined) setAmount(text("amount")!);
    if (text("title") !== undefined) setTitle(text("title")!);
    if (text("spentOn")) setSpentOn(text("spentOn")!);
    if (text("note") !== undefined) setNote(text("note")!);
    if (category && categories.some((c) => c.categoryId === category)) setCategoryId(category);
    if (text("chargedTo") === "some") {
      setMode("some");
      setChosen(Array.isArray(saved.member) ? saved.member.filter((id) => members.some((m) => m.memberId === id)) : []);
    }
  });
  // The draft is written before the call, so it is there when the call throws; once the server has answered it isn't needed.
  const [state, formAction, isPending] = useActionState<ExpenseActionResult | null, FormData>(async (previous, formData) => {
    const text = (name: string) => String(formData.get(name) ?? "");
    return draft.run(
      {
      amount: text("amount"),
      title: text("title"),
      categoryId: text("categoryId"),
      chargedTo: text("chargedTo"),
      member: formData.getAll("member").map(String),
      spentOn: text("spentOn"),
      note: text("note"),
      },
      () => action(previous, formData),
    );
  }, null);
  const isLeftId = (id: string) => left.some((m) => m.memberId === id);
  /** One group's ticks change; the other group's stay. */
  const changeGroup = (ofLeft: boolean) => (next: string[]) => setChosen([...chosen.filter((id) => isLeftId(id) !== ofLeft), ...next]);

  // Categories the Trip creator added here, until the page's own list catches up.
  const [added, setAdded] = useState<ExpenseCategory[]>([]);
  const allCategories = [...categories, ...added.filter((a) => !categories.some((c) => c.categoryId === a.categoryId))];
  const [notice, setNotice] = useState<Notice | null>(isEdit ? null : { text: t.form.categoryRemembered, tone: "help" });

  // After adding or matching a category, focus follows the choice (the adder that had it closes).
  const categoryGroupRef = useRef<HTMLDivElement>(null);
  const [focusChosen, setFocusChosen] = useState(0);
  useEffect(() => {
    if (focusChosen === 0) return;
    categoryGroupRef.current?.querySelector<HTMLElement>('[role="radio"][data-state="checked"]')?.focus();
  }, [focusChosen]);

  // SUC-57 L5, SUC-76: someone saved this record after the sheet opened (`version` / `changed`). The
  // notice reloads in place; the page keys the form by version, so it fills again with the latest.
  const changedSlot = props.kind === "advance" ? props.changedSlot : <ChangedNotice {...t.changed} />;
  const changed = Boolean(changedSlot) && state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.path === "version");
  const errors = changed ? { fields: new Map<string, string>() } : expenseErrors(state, t, strings.limits.tryLater, copy?.forbidden);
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

  const formId = useId();
  const categoryLabelId = useId();
  const categoryErrorId = useId();
  const splitLabelId = useId();
  const pickLabelId = useId();
  const leftLabelId = useId();

  // Members in Trip order, so the preview gives the leftover satang to the same people the server does.
  const chargedIds = (mode === "all" ? current : members.filter((m) => chosen.includes(m.memberId))).map((m) => m.memberId);
  const satang = amount.trim() ? parseBaht(amount) : null;
  const shares = satang && satang > 0 && chargedIds.length > 0 ? splitEqually(satang, chargedIds) : null;
  // An Advance is paid with the Member's own money: the Pool wallet has nothing to run short of here.
  const pool = props.kind === "pool" ? props : null;
  const overSatang = pool && satang !== null && satang > pool.poolSatang ? satang - pool.poolSatang : 0;

  const amountHelp = (
    <>
      {/* The share is what people check: ink and semibold once there is one, muted help before. */}
      <span className={cn("block", shares && "text-[14px] leading-[1.45] font-semibold text-ink")}>
        {shares ? splitLine(shares, t) : t.form.amountHelp}
      </span>
      {copy?.amountNote ? copy.amountNote(satang !== null && satang > 0 ? satang : null) : null}
      {pool && overSatang > 0 ? (
        <span className="mt-1.5 flex items-start gap-1.5 border-l-4 border-sun pl-2 text-[14px] leading-[1.45] font-semibold text-ink">
          <Icon icon={Wallet} size={16} className="mt-0.5" />
          {format(t.form.overPool, { amount: formatBaht(overSatang), holder: pool.moneyHolderName })}
        </span>
      ) : null}
    </>
  );

  const categoryError = errors.fields.get("categoryId");
  const memberError = errors.fields.get("member");

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.push(closeHref);
      }}
      title={copy?.title ?? (isEdit ? t.form.titleEdit : t.form.titleNew)}
      footer={
        <>
          {setHolder ? (
            <p className="m-0 border-l-4 border-sun pl-3 text-small text-pretty">
              {strings.noTripAccount.poolExpense.note}{" "}
              <Link href={setHolder.href} className="font-semibold text-ink underline underline-offset-3">
                {strings.noTripAccount.poolExpense.link}
              </Link>
            </p>
          ) : null}
          <Button type="submit" form={formId} block busy={isPending} busyLabel={t.form.saving}>
            {copy?.submit ?? (isEdit ? t.form.submitEdit : t.form.submitNew)}
          </Button>
          <p className="m-0 flex items-start gap-2 text-small text-ink-muted">
            <Icon icon={History} size={16} className="mt-0.5" />
            {copy?.footnote ?? (isEdit ? t.form.footnoteEdit : t.form.footnoteNew)}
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
        {changed ? (
          changedSlot
        ) : errors.fields.size > 0 ? (
          <Banner live="alert" title={format(t.form.errorSummary, { count: errors.fields.size })} className="mt-2" />
        ) : errors.form ? (
          <Banner live="alert" title={errors.form} className="mt-2" />
        ) : null}

        {draft.restored && !state ? <Banner variant="info" title={strings.errors.draftRestored} className="mt-2" /> : null}

        {paidBySlot}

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
          placeholder={copy?.titlePlaceholder ?? t.form.titlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={errors.fields.get("title")}
        />

        <div className="mt-4 grid gap-1.5">
          <p id={categoryLabelId} className="m-0 text-label">
            {t.form.categoryLabel}
          </p>
          <input type="hidden" name="categoryId" value={categoryId} />
          <RadioGroup.Root
            ref={categoryGroupRef}
            aria-labelledby={categoryLabelId}
            aria-invalid={categoryError ? true : undefined}
            aria-describedby={categoryError ? categoryErrorId : undefined}
            value={categoryId}
            onValueChange={(value) => {
              if (resetting.current) return;
              setCategoryId(value);
              setNotice(null);
            }}
            className="flex flex-wrap gap-2"
          >
            {allCategories.map((category) => (
              <RadioGroup.Item key={category.categoryId} value={category.categoryId} className={chipClass}>
                {category.categoryId === categoryId ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
                {category.name}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
          {categoryError ? <ErrorLine id={categoryErrorId}>{categoryError}</ErrorLine> : null}
          <p aria-live="polite" className={cn("m-0 text-small", notice?.tone === "done" ? "font-semibold text-ink" : "text-ink-muted")}>
            {notice?.text}
          </p>
          {addCategory ? (
            <CategoryAdder
              addCategory={addCategory}
              categories={allCategories}
              onChosen={(category, text) => {
                setAdded((list) => (list.some((c) => c.categoryId === category.categoryId) ? list : [...list, category]));
                setCategoryId(category.categoryId);
                setNotice({ text, tone: "done" });
                setFocusChosen((n) => n + 1);
              }}
              onExisting={(categoryIdFound, text) => {
                setCategoryId(categoryIdFound);
                setNotice({ text, tone: "done" });
                setFocusChosen((n) => n + 1);
                // Someone else added it meanwhile: fetch the page's list again so the chip shows.
                if (!allCategories.some((c) => c.categoryId === categoryIdFound)) router.refresh();
              }}
              t={t.form}
              tryLater={strings.limits.tryLater}
            />
          ) : null}
        </div>

        <div className="mt-4 grid gap-1.5">
          <p id={splitLabelId} className="m-0 text-label">
            {t.form.splitLabel}
          </p>
          <RadioChoices
            labelledBy={splitLabelId}
            name="chargedTo"
            value={mode}
            onValueChange={(value) => {
              if (!resetting.current) setMode(value === "some" ? "some" : "all");
            }}
            options={[
              { value: "all", label: format(t.form.splitAll, { count: current.length }) },
              { value: "some", label: t.form.splitSome },
            ]}
          />
          {mode === "all" && left.length > 0 ? (
            // Says who ทุกคน leaves out, so the call is never a surprise (SUC-26).
            <p className="m-0 text-small text-ink-muted">
              {format(strings.leftMember.picker.allNote, { names: joinNames(left.map((m) => m.displayName), strings.leftMember) })}
            </p>
          ) : null}
          {mode === "some" ? (
            <div className="mt-1 grid gap-1.5" data-invalid={memberError ? "" : undefined}>
              <p id={pickLabelId} className="sr-only">
                {t.form.pickMembers}
              </p>
              <CheckChoices
                labelledBy={pickLabelId}
                value={chosen.filter((id) => !isLeftId(id))}
                onValueChange={changeGroup(false)}
                options={current.map((m) => ({ value: m.memberId, label: memberLabel(m, t) }))}
              />
              {left.length > 0 ? (
                <>
                  <p id={leftLabelId} className="m-0 mt-1.5 text-small text-ink-muted">
                    {strings.leftMember.picker.groupHelp}
                  </p>
                  <CheckChoices
                    labelledBy={leftLabelId}
                    value={chosen.filter(isLeftId)}
                    onValueChange={changeGroup(true)}
                    // One per row: the name and its pill need the width, and the tick box stays first like above.
                    className="grid-cols-1"
                    options={left.map((m) => ({
                      value: m.memberId,
                      label: (
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {memberLabel(m, t)}
                          {/* A space so a screen reader says the name and the pill as two words; flex hides it. */}{" "}
                          <LeftPill />
                        </span>
                      ),
                    }))}
                  />
                </>
              ) : null}
              {chargedIds.map((memberId) => (
                <input key={memberId} type="hidden" name="member" value={memberId} />
              ))}
              {memberError ? (
                <ErrorLine>{memberError}</ErrorLine>
              ) : (
                <p className="m-0 text-small text-ink-muted" aria-live="polite">
                  {format(t.form.picked, { count: chargedIds.length, total: members.length })}
                </p>
              )}
            </div>
          ) : null}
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

        {receiptSlot}
      </form>
    </Sheet>
  );
}

type CategoryAdderProps = {
  addCategory: AddCategoryAction;
  /** Every category shown, to catch a name the Trip already has without a round trip. */
  categories: ExpenseCategory[];
  /** A new category: add it to the row, choose it. */
  onChosen: (category: ExpenseCategory, notice: string) => void;
  /** The name was taken: choose the existing one instead. */
  onExisting: (categoryId: string, notice: string) => void;
  t: Strings["form"];
  tryLater: string;
};

/**
 * The Trip creator's dashed "เพิ่มหมวด" chip. It opens a name field in place (no second sheet).
 * Enter or "เพิ่ม" adds it; it never submits the expense form.
 */
function CategoryAdder({ addCategory, categories, onChosen, onExisting, t, tryLater }: CategoryAdderProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const finish = () => {
    setOpen(false);
    setName("");
    setError(null);
  };

  const submit = async () => {
    if (busy) return;
    const trimmed = name.normalize("NFC").trim();
    if (!trimmed) return setError(t.categoryIssues.required);
    if (Array.from(trimmed).length > CATEGORY_MAX) return setError(t.categoryIssues.too_long);
    const existing = categories.find((c) => categoryKey(c.name) === categoryKey(trimmed));
    if (existing) {
      onExisting(existing.categoryId, format(t.categoryDuplicate, { name: existing.name }));
      return finish();
    }

    setBusy(true);
    setError(null);
    const result = await addCategory(trimmed).catch(() => ({ ok: false, error: "failed" }) as const);
    setBusy(false);
    if (result.ok) {
      onChosen(result.data, format(t.categoryAdded, { name: result.data.name }));
      return finish();
    }
    switch (result.error) {
      case "duplicate": {
        const found = categories.find((c) => c.categoryId === result.existingId);
        onExisting(result.existingId, found ? format(t.categoryDuplicate, { name: found.name }) : t.categoryIssues.duplicate);
        return finish();
      }
      case "invalid": {
        const code = result.issues[0]?.code;
        return setError(code === "required" || code === "too_long" ? t.categoryIssues[code] : t.categoryIssues.other);
      }
      case "failed":
      case "forbidden":
        return setError(t.categoryIssues.failed);
      case "rate_limited":
        return setError(tryLater);
    }
  };

  return (
    <>
      <div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen(!open);
            setError(null);
          }}
          className={cn(chipClass, "border-dashed")}
        >
          <Icon icon={open ? X : Plus} size={16} strokeWidth={3} />
          {t.addCategory}
        </button>
      </div>
      <div id={panelId} hidden={!open} className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <Field
          ref={inputRef}
          className="mt-0"
          label={t.newCategoryLabel}
          autoComplete="off"
          enterKeyHint="done"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            // Enter adds the category; it must not submit the expense.
            event.preventDefault();
            void submit();
          }}
          error={error ?? undefined}
          help={t.newCategoryHelp}
        />
        <Button variant="secondary" busy={busy} busyLabel={t.newCategoryAdding} className="mt-[26px] px-4" onClick={() => void submit()}>
          {t.newCategorySubmit}
        </Button>
      </div>
    </>
  );
}
