"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, Lock, RefreshCw, Trash2, Wallet } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field, SelectField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { RadioChoices } from "@/components/tp/choice";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatDayTime } from "@/domain/dates";
import { BANK_CODES, isBankCode, parseBankAccountName, parseBankAccountNumber } from "@/domain/bank-account";
import { maskPromptPayId, parsePromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod, ReceivingMethodKind } from "@/domain/receiving-method";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import type { Strings } from "@/strings";
import { format } from "@/strings/format";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { emptyPromptPayEntry, type PromptPayEntry, type ReadQr } from "./promptpay-entry";
import { PromptPayField } from "./promptpay-field";
import { accountRowText, receivingMethodText } from "./receiving-method-text";
import { useLocale, useStrings } from "@/strings/client";

export type MyPromptPayRowProps = {
  /** The Receiving method on file, masked. null: nothing on file yet. */
  current: MaskedReceivingMethod | null;
  /** The Personal account's screen. */
  href: string;
  /** The person's own name: with an account on file, their avatar leads the row (designer 12326). */
  name?: string;
  /**
   * SUC-95: a replaced account still waiting (getMyPersonalAccountFor), masked. The sub line names it and
   * when it starts, with a wait pill under it. Only the person's own screen passes it.
   */
  waiting?: { method: MaskedReceivingMethod; effectiveAt: string } | null;
  className?: string;
};

/**
 * The way in to the Member's own Personal account (SUC-38): on Members (S16), on the Settlement for
 * someone who is owed money, and on the website Account (S18). Says what is on file, or why to add one.
 */
export function MyPromptPayRow({ current, href, name, waiting, className }: MyPromptPayRowProps) {
  const t = useStrings();
  const locale = useLocale();
  const r = t.myPromptPay.row;
  const line = current ? format(r.set, { account: accountRowText(current, t) }) : r.none;
  const sub = waiting ? (
    <>
      {format(r.waiting, { newMasked: receivingMethodText(waiting.method, t), when: formatDayTime(waiting.effectiveAt, locale) })}
      <Pill variant="wait" className="mt-1.5 flex w-fit">
        {r.waitingPill}
      </Pill>
    </>
  ) : (
    line
  );
  return (
    <List className={className}>
      <ListRow
        href={href}
        lead={
          current && name ? (
            <Avatar name={name} still className="size-10" />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink",
                // Nothing on file: the outline goes dashed, like anything still missing.
                !current && "border-dashed",
              )}
            >
              <Icon icon={Wallet} size={20} />
            </span>
          )
        }
        title={r.title}
        sub={sub}
        chevron
      />
    </List>
  );
}

/** The account on file as one line: a PromptPay in its own masked form, a bank account as bank and last 4. */
const lineOf = (method: MaskedReceivingMethod, strings: Strings) => (method.kind === "bank" ? receivingMethodText(method, strings) : method.masked);

/**
 * "ตอนนี้รับเงินเข้า": the Receiving method in use, masked, as a ruled note (SUC-74). A bank account adds
 * its shortened account name. `action`: the เปลี่ยน button, on the form.
 */
export function PersonalAccountOnFile({ method, action }: { method: MaskedReceivingMethod; action?: ReactNode }) {
  const strings = useStrings();
  const t = strings.myPromptPay;
  const bank = method.kind === "bank";
  return (
    <div className="mt-space-5 grid gap-1.5">
      <span className="text-label">{t.current}</span>
      <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 border-l-4 border-ink bg-surface-raised px-3.5 py-2">
        <span className="min-w-0 flex-1">
          <span aria-hidden="true" className="block font-display text-[19px] leading-[1.3] font-bold whitespace-nowrap">
            {lineOf(method, strings)}
          </span>
          <span className="block text-small text-ink-muted [overflow-wrap:anywhere]">
            {bank ? method.account.shortName : strings.receivingAccount.kind[method.idKind]}
          </span>
          <span className="sr-only">
            {bank
              ? format(t.method.bankSavedSr, { bank: strings.banks[method.account.bankCode], last4: method.account.last4 })
              : format(strings.receivingAccount.confirm.toSr, { kind: strings.receivingAccount.kind[method.idKind], digits: method.last4 })}
          </span>
        </span>
        {action}
      </div>
    </div>
  );
}

export type MyPromptPayFormProps = {
  /** The Receiving method in use, masked. null: nothing on file, so the screen opens on the fields. */
  current: MaskedReceivingMethod | null;
  /**
   * The Member's own only. Sends `receivingMethod` ("promptpay" or "bank") and that method's fields:
   * `promptPayId` (typed digits) or `promptPayQr` (the QR's text); or `bankCode`, `bankAccountNumber` and
   * `bankAccountName`. The server parses them itself. `invalid` issues come back by those paths: code
   * "same" when it is the account on file, "unavailable" when it can't be saved now, any other code when
   * the field doesn't read. On success it redirects with the toast.
   */
  saveAction: FormAction;
  /** Removes the account on file. Only with `current`. On success it redirects with `toast.removed`. */
  removeAction?: FormAction;
  readQr: ReadQr;
  /** Where Cancel goes, with nothing saved: the screen the Member came from. */
  cancelHref: string;
  /** How long a replaced Personal account can wait, in hours (receiving-account-delay.ts), for the change sheet's words. */
  waitHours: number;
  /**
   * With no `current`: the person removed their account, so the one saved now will wait all the same
   * (getMyPersonalAccountFor's `rowWithNoMethodInUse`). Only for the read-back sheet's words: the server
   * decides the wait when the save runs.
   */
  waitsAfterRemove?: boolean;
};

const idOf = (entry: PromptPayEntry): PromptPayId | null => (entry.kind === "qr" ? entry.id : parsePromptPayId(entry.text));

type FieldPath = "promptPayId" | "bankCode" | "bankAccountNumber" | "bankAccountName";
type FieldErrors = Partial<Record<FieldPath, string>>;

/** The server's answer as messages: under the field an issue names, else one line on top. */
function errorsOf(state: ActionResult | null, strings: Strings): { fields: FieldErrors; form?: string } {
  const t = strings.myPromptPay;
  if (!state || state.ok) return { fields: {} };
  // forbidden only if someone else's: never reachable from the UI, so it reads as a failure.
  if (state.error !== "invalid") return { fields: {}, form: t.failed };
  const fields: FieldErrors = {};
  for (const { path, code } of state.issues) {
    const whole = code === "unavailable" ? strings.receivingAccount.unavailable : code === "same" ? t.same : null;
    if (path === "promptPayId") fields.promptPayId = whole ?? t.invalid;
    else if (path === "bankCode") fields.bankCode = t.bank.bankMissing;
    else if (path === "bankAccountNumber") fields.bankAccountNumber = whole ?? t.bank.invalid;
    else if (path === "bankAccountName") fields.bankAccountName = code === "required" ? t.bank.nameMissing : t.bank.nameInvalid;
  }
  return Object.keys(fields).length > 0 ? { fields } : { fields: {}, form: t.failed };
}

const emptyBank = { code: "", number: "", name: "" };

/**
 * A Member's own Personal account (SUC-38, SUC-87). Who sees it comes first, before anything is typed.
 * Then one Receiving method: PromptPay (typed, or their own bank QR, read and confirmed on the phone) or
 * a bank account (bank, number, name). A bank account is read back in full before it is saved, from what
 * was just typed (the confirm sheet); changing to a PromptPay shows what changes. With one on file: the
 * masked account, then เปลี่ยน or ลบ (a sheet saying payers will get nothing to pay with). Removing
 * loses no money, so it is the normal button style.
 */
export function MyPromptPayForm({ current, saveAction, removeAction, readQr, cancelHref, waitHours, waitsAfterRemove = false }: MyPromptPayFormProps) {
  const strings = useStrings();
  const t = strings.myPromptPay;
  const [editing, setEditing] = useState(current === null);
  const [kind, setKind] = useState<ReceivingMethodKind>(current?.kind ?? "promptpay");
  const [entry, setEntry] = useState<PromptPayEntry>(emptyPromptPayEntry);
  const [bank, setBank] = useState(emptyBank);
  const [localErrors, setLocalErrors] = useState<FieldErrors>({});
  const [saveState, save, saving] = useActionState(saveAction, null);
  const [removeState, remove, removing] = useActionState(removeAction ?? (async () => ({ ok: false, error: "failed" }) as const), null);
  // A sheet remembers the answers it opened over. A new answer means it was sent and failed (success
  // redirects), so the sheet steps aside and the message under the field or on top is seen.
  type SheetKind = "change" | "confirm" | "remove";
  const [opened, setOpened] = useState<{ kind: SheetKind; save: typeof saveState; remove: typeof removeState } | null>(null);
  const sheet = opened && opened.save === saveState && opened.remove === removeState ? opened.kind : null;
  const setSheet = (next: SheetKind | null) => setOpened(next ? { kind: next, save: saveState, remove: removeState } : null);
  const ids = { save: useId(), remove: useId(), who: useId(), how: useId() };
  const changeRef = useRef<HTMLButtonElement>(null);
  // React resets a form after every action, even one that returned errors, and unlike an input a
  // controlled <select> is not put back to its value. Put it back after each render that follows.
  const bankSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (bankSelect.current && bankSelect.current.value !== bank.code) bankSelect.current.value = bank.code;
  });

  const saveErrors = errorsOf(saveState, strings);
  const fieldError = (path: FieldPath) => localErrors[path] ?? saveErrors.fields[path];
  const formError = saveErrors.form ?? errorsOf(removeState, strings).form;

  const next = idOf(entry);
  // What the confirm sheet reads back: the form's own state, as the server will keep it. Never from the server.
  const typedBank = { code: bank.code, number: parseBankAccountNumber(bank.number), name: parseBankAccountName(bank.name) };

  const review = () => {
    if (kind === "bank") {
      const errors: FieldErrors = {};
      if (!isBankCode(typedBank.code)) errors.bankCode = t.bank.bankMissing;
      if (!typedBank.number) errors.bankAccountNumber = t.bank.invalid;
      if (!bank.name.trim()) errors.bankAccountName = t.bank.nameMissing;
      else if (!typedBank.name) errors.bankAccountName = t.bank.nameInvalid;
      setLocalErrors(errors);
      if (Object.keys(errors).length === 0) setSheet("confirm");
      return;
    }
    if (!next) return setLocalErrors({ promptPayId: t.invalid });
    if (current?.kind === "promptpay" && next.value.slice(-4) === current.last4 && maskPromptPayId(next).length === current.masked.length) {
      return setLocalErrors({ promptPayId: t.same });
    }
    setLocalErrors({});
    // A first account goes straight in: the QR was confirmed already and a typed one shows masked.
    if (current) setSheet("change");
    else (document.getElementById(ids.save) as HTMLFormElement | null)?.requestSubmit();
  };

  const setBankField = (key: keyof typeof emptyBank, value: string) => {
    setBank((before) => ({ ...before, [key]: value }));
    setLocalErrors({});
  };

  const whoPoints = [t.who.points[0], kind === "bank" ? t.who.bankPoint : t.who.points[1], t.who.notInGroup, t.who.points[2]];
  const removingBank = current?.kind === "bank";

  return (
    <div className="pb-6">
      {/* Why add one: only while nothing is on file. */}
      {current ? null : <p className="m-0 mt-2 text-body text-pretty">{t.lead}</p>}

      <section aria-labelledby={ids.who} className="mt-4 border-l-4 border-ink px-4 py-3.5">
        <h2 id={ids.who} className="m-0 flex items-center gap-2 text-[15px] leading-[1.35] font-bold">
          <Icon icon={Eye} size={18} />
          {t.who.title}
        </h2>
        <ul className="m-0 mt-2 grid list-none gap-1.5 p-0 text-[14px] leading-[1.45] font-medium">
          {whoPoints.map((point, i) => (
            <li key={point} className="flex items-start gap-2">
              <Icon icon={i === whoPoints.length - 1 ? RefreshCw : Lock} size={16} className="mt-0.5 shrink-0" />
              <span className="text-pretty">{point}</span>
            </li>
          ))}
        </ul>
      </section>

      {formError ? <Banner live="alert" title={formError} className="mt-4" /> : null}

      {current ? (
        <PersonalAccountOnFile
          method={current}
          action={
            !editing ? (
              <Button ref={changeRef} variant="secondary" size="sm" onClick={() => setEditing(true)}>
                {t.change}
              </Button>
            ) : null
          }
        />
      ) : null}

      {editing ? (
        <form id={ids.save} action={save}>
          <p id={ids.how} className="m-0 mt-space-5 text-label">
            {t.method.how}
          </p>
          <RadioChoices
            labelledBy={ids.how}
            layout="list"
            className="mt-1.5"
            value={kind}
            onValueChange={(value) => {
              setKind(value === "bank" ? "bank" : "promptpay");
              setLocalErrors({});
            }}
            options={[
              { value: "promptpay", label: t.method.promptPay.label, sub: t.method.promptPay.sub },
              { value: "bank", label: t.method.bank.label, sub: t.method.bank.sub },
            ]}
          />
          <input type="hidden" name="receivingMethod" value={kind} />

          {kind === "bank" ? (
            <>
              <SelectField
                ref={bankSelect}
                label={t.bank.bankLabel}
                name="bankCode"
                value={bank.code}
                onChange={(event) => setBankField("code", event.target.value)}
                error={fieldError("bankCode")}
                className="mt-space-5"
              >
                <option value="">{t.bank.pick}</option>
                {BANK_CODES.map((code) => (
                  <option key={code} value={code}>
                    {strings.banks[code]}
                  </option>
                ))}
              </SelectField>
              <Field
                label={t.bank.numberLabel}
                name="bankAccountNumber"
                inputMode="numeric"
                autoComplete="off"
                maxLength={40}
                value={bank.number}
                onChange={(event) => setBankField("number", event.target.value)}
                help={t.bank.help}
                error={fieldError("bankAccountNumber")}
              />
              <Field
                label={t.bank.nameLabel}
                name="bankAccountName"
                autoComplete="off"
                maxLength={400}
                value={bank.name}
                onChange={(event) => setBankField("name", event.target.value)}
                help={t.bank.nameHelp}
                error={fieldError("bankAccountName")}
              />
            </>
          ) : (
            <PromptPayField
              value={entry}
              onChange={(value) => {
                setEntry(value);
                setLocalErrors({});
              }}
              readQr={readQr}
              label={current ? t.newLabel : t.label}
              help={t.help}
              error={fieldError("promptPayId")}
              hadAmountText={t.hadAmount}
              names={{ typed: "promptPayId", qr: "promptPayQr" }}
              className="mt-space-5"
            />
          )}

          <div className="mt-space-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            {current ? (
              <Button
                variant="secondary"
                className="px-4"
                onClick={() => {
                  setEditing(false);
                  setKind(current.kind);
                  setEntry(emptyPromptPayEntry);
                  setBank(emptyBank);
                  setLocalErrors({});
                  requestAnimationFrame(() => changeRef.current?.focus());
                }}
              >
                {t.cancel}
              </Button>
            ) : (
              <Link href={cancelHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
                {t.cancel}
              </Link>
            )}
            <Button onClick={review} busy={saving && sheet === null} busyLabel={t.saving} className="px-4">
              {current ? t.changeSheet.confirm : t.save}
            </Button>
          </div>
        </form>
      ) : null}

      {current && removeAction && !editing ? (
        <form id={ids.remove} action={remove} className="mt-space-6">
          <Button variant="ghost" icon={Trash2} onClick={() => setSheet("remove")}>
            {removingBank ? t.bank.remove : t.remove}
          </Button>
        </form>
      ) : null}

      {sheet === "change" && current && next ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setSheet(null)}
          title={t.changeSheet.title}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setSheet(null)} className="px-4">
                {t.cancel}
              </Button>
              <Button type="submit" form={ids.save} icon={Check} busy={saving} busyLabel={t.changeSheet.pending} className="px-4">
                {t.changeSheet.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body">
            <span className="text-ink-muted">{format(t.changeSheet.from, { masked: lineOf(current, strings) })}</span>
            <Icon icon={ArrowRight} size={18} />
            <span className="font-display text-[19px] font-bold">{format(t.changeSheet.to, { masked: maskPromptPayId(next) })}</span>
          </p>
          <Points points={t.changeSheet.points.map((point) => format(point, { hours: waitHours }))} />
        </Sheet>
      ) : null}

      {/* The person's own unsaved input, read back in full. Closing drops nothing: the fields keep it. */}
      {sheet === "confirm" && isBankCode(typedBank.code) && typedBank.number && typedBank.name ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setSheet(null)}
          title={t.confirm.title}
          description={t.confirm.body}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setSheet(null)} className="px-4">
                {t.confirm.back}
              </Button>
              <Button type="submit" form={ids.save} icon={Check} busy={saving} busyLabel={t.saving} className="px-4">
                {t.confirm.ok}
              </Button>
            </div>
          }
        >
          <dl className="m-0 mt-4 grid gap-3.5">
            <ReadBack label={t.bank.bankLabel}>{strings.banks[typedBank.code]}</ReadBack>
            <ReadBack label={t.bank.numberLabel} className="font-mono tracking-[0.12em]">
              {typedBank.number}
            </ReadBack>
            <ReadBack label={t.bank.nameLabel}>{typedBank.name}</ReadBack>
          </dl>
          {/* A replace waits (ADR 0008 §6), a set after a remove too, and this is the only sheet a bank account goes through. */}
          {current ? (
            <Points points={[format(t.changeSheet.points[0], { hours: waitHours })]} />
          ) : waitsAfterRemove ? (
            <Points points={[format(t.confirm.waitsAfterRemove, { hours: waitHours })]} />
          ) : null}
        </Sheet>
      ) : null}

      {sheet === "remove" && current ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setSheet(null)}
          title={removingBank ? t.bank.removeTitle : t.removeSheet.title}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setSheet(null)} className="px-4">
                {t.cancel}
              </Button>
              <Button type="submit" form={ids.remove} icon={Trash2} busy={removing} busyLabel={t.removeSheet.pending} className="px-4">
                {removingBank ? t.bank.remove : t.removeSheet.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 font-display text-[19px] leading-[1.3] font-bold" aria-hidden="true">
            {lineOf(current, strings)}
          </p>
          <Points points={[removingBank ? t.bank.removePoint : t.removeSheet.points[0], format(t.removeSheet.points[1], { hours: waitHours })]} />
        </Sheet>
      ) : null}
    </div>
  );
}

/** One line of the confirm sheet: a muted label above, the value large below. */
function ReadBack({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-small text-ink-muted">{label}</dt>
      <dd className={cn("m-0 text-[22px] leading-[1.3] font-bold [overflow-wrap:anywhere]", className)}>{children}</dd>
    </div>
  );
}

function Points({ points }: { points: readonly string[] }) {
  return (
    <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
      {points.map((point) => (
        <li key={point} className="flex items-start gap-2.5">
          <Icon icon={Check} size={18} className="mt-1 shrink-0" />
          <span className="text-pretty">{point}</span>
        </li>
      ))}
    </ul>
  );
}
