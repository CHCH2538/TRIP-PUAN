"use client";

import { useActionState, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, Lock, RefreshCw, Trash2, Wallet } from "lucide-react";
import { Banner, Button, Icon, List, ListRow, Sheet, buttonVariants } from "@/components/tp";
import { maskPromptPayId, parsePromptPayId, type MaskedPromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { emptyPromptPayEntry, type PromptPayEntry, type ReadQr } from "./promptpay-entry";
import { PromptPayField } from "./promptpay-field";
import { useStrings } from "@/strings/client";

/** The account on file now: masked only, with its last 4 digits for screen readers and the "same" check. */
export type MyPromptPayCurrent = { kind: PromptPayId["kind"]; masked: MaskedPromptPayId; last4: string };

export type MyPromptPayRowProps = {
  /** null: nothing on file yet. */
  current: MyPromptPayCurrent | null;
  /** The my-PromptPay screen. */
  href: string;
  className?: string;
};

/**
 * The way in to the Member's own PromptPay (SUC-38): on Members (S16), on the Settlement for someone who
 * is owed money, and on the website Account (S18). Says what is on file, or why to add one.
 */
export function MyPromptPayRow({ current, href, className }: MyPromptPayRowProps) {
  const t = useStrings();
  const r = t.myPromptPay.row;
  return (
    <List className={className}>
      <ListRow
        href={href}
        lead={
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
        }
        title={r.title}
        sub={current ? format(r.set, { kind: t.receivingAccount.kind[current.kind], masked: current.masked }) : r.none}
        chevron
      />
    </List>
  );
}

export type MyPromptPayFormProps = {
  /** null: nothing on file, so the screen opens on the field. */
  current: MyPromptPayCurrent | null;
  /**
   * The Member's own only. Sends `promptPayId` (typed digits) or `promptPayQr` (the QR's text), which the
   * server parses itself. `invalid` with path "promptPayId": code "same" when it is the account on file,
   * any other code when it doesn't read as a PromptPay ID. On success it redirects with the toast
   * (`toast.saved` when there was none, `toast.changed` otherwise).
   */
  saveAction: FormAction;
  /** Removes the account on file. Only with `current`. On success it redirects with `toast.removed`. */
  removeAction?: FormAction;
  readQr: ReadQr;
  /** Where Cancel goes, with nothing saved: the screen the Member came from. */
  cancelHref: string;
};

const idOf = (entry: PromptPayEntry): PromptPayId | null => (entry.kind === "qr" ? entry.id : parsePromptPayId(entry.text));

function errorOf(state: ActionResult | null, t: ReturnType<typeof getStrings>["myPromptPay"]) {
  if (!state || state.ok) return null;
  if (state.error === "invalid") {
    const issue = state.issues.find((i) => i.path === "promptPayId");
    if (issue?.code === "unavailable") return { field: getStrings().receivingAccount.unavailable };
    return { field: issue?.code === "same" ? t.same : t.invalid };
  }
  // forbidden only if someone else's: never reachable from the UI, so it reads as a failure.
  return { form: t.failed };
}

/**
 * A Member's own PromptPay (SUC-38). Who sees it comes first, before anything is typed. With nothing on
 * file: the field (typed, or their own bank QR, read and confirmed on the phone) and save. With one on
 * file: the masked account, then เปลี่ยน (the field again, and a sheet saying what changes) or ลบ (a
 * sheet saying payers will get no QR). Removing loses no money, so it is the normal button style.
 */
export function MyPromptPayForm({ current, saveAction, removeAction, readQr, cancelHref }: MyPromptPayFormProps) {
  const strings = useStrings();
  const t = strings.myPromptPay;
  const [editing, setEditing] = useState(current === null);
  const [entry, setEntry] = useState<PromptPayEntry>(emptyPromptPayEntry);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saveState, save, saving] = useActionState(saveAction, null);
  const [removeState, remove, removing] = useActionState(removeAction ?? (async () => ({ ok: false, error: "failed" }) as const), null);
  // A sheet remembers the answers it opened over. A new answer means it was sent and failed (success
  // redirects), so the sheet steps aside and the message under the field or on top is seen.
  const [opened, setOpened] = useState<{ kind: "change" | "remove"; save: typeof saveState; remove: typeof removeState } | null>(null);
  const sheet = opened && opened.save === saveState && opened.remove === removeState ? opened.kind : null;
  const setSheet = (kind: "change" | "remove" | null) => setOpened(kind ? { kind, save: saveState, remove: removeState } : null);
  const ids = { save: useId(), remove: useId(), who: useId() };
  const changeRef = useRef<HTMLButtonElement>(null);

  const saveError = errorOf(saveState, t);
  const removeError = errorOf(removeState, t);
  const fieldError = localError ?? saveError?.field;
  const formError = saveError?.form ?? removeError?.form ?? removeError?.field;

  const next = idOf(entry);
  const review = () => {
    if (!next) return setLocalError(t.invalid);
    if (current && next.value.slice(-4) === current.last4 && maskPromptPayId(next).length === current.masked.length) return setLocalError(t.same);
    setLocalError(null);
    // A first account goes straight in: the QR was confirmed already and a typed one shows masked.
    if (current) setSheet("change");
    else (document.getElementById(ids.save) as HTMLFormElement | null)?.requestSubmit();
  };

  return (
    <div className="pb-6">
      {/* Why add one: only while nothing is on file. */}
      {current ? null : <p className="m-0 mt-2 text-body text-pretty">{t.lead}</p>}

      <section aria-labelledby={ids.who} className="mt-4 border-2 border-ink px-4 py-3.5">
        <h2 id={ids.who} className="m-0 flex items-center gap-2 text-[15px] leading-[1.35] font-bold">
          <Icon icon={Eye} size={18} />
          {t.who.title}
        </h2>
        <ul className="m-0 mt-2 grid list-none gap-1.5 p-0 text-[14px] leading-[1.45] font-medium">
          {t.who.points.map((point, i) => (
            <li key={point} className="flex items-start gap-2">
              <Icon icon={i === 2 ? RefreshCw : Lock} size={16} className="mt-0.5 shrink-0" />
              <span className="text-pretty">{point}</span>
            </li>
          ))}
        </ul>
      </section>

      {formError ? <Banner live="alert" title={formError} className="mt-4" /> : null}

      {current ? (
        <div className="mt-space-5 grid gap-1.5">
          <span className="text-label">{t.current}</span>
          <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 border-l-4 border-ink bg-surface-raised px-3.5 py-2">
            <span className="min-w-0 flex-1">
              <span aria-hidden="true" className="block font-display text-[19px] leading-[1.3] font-bold whitespace-nowrap">
                {current.masked}
              </span>
              <span className="block text-small text-ink-muted">{strings.receivingAccount.kind[current.kind]}</span>
              <span className="sr-only">
                {format(strings.receivingAccount.confirm.toSr, { kind: strings.receivingAccount.kind[current.kind], digits: current.last4 })}
              </span>
            </span>
            {!editing ? (
              <Button ref={changeRef} variant="secondary" size="sm" onClick={() => setEditing(true)}>
                {t.change}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {editing ? (
        <form id={ids.save} action={save}>
          <PromptPayField
            value={entry}
            onChange={(value) => {
              setEntry(value);
              setLocalError(null);
            }}
            readQr={readQr}
            label={current ? t.newLabel : t.label}
            help={t.help}
            error={fieldError}
            hadAmountText={t.hadAmount}
            names={{ typed: "promptPayId", qr: "promptPayQr" }}
            className="mt-space-5"
          />
          <div className="mt-space-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            {current ? (
              <Button
                variant="secondary"
                className="px-4"
                onClick={() => {
                  setEditing(false);
                  setEntry(emptyPromptPayEntry);
                  setLocalError(null);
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
            <Button onClick={review} busy={saving && !current} busyLabel={t.saving} className="px-4">
              {current ? t.changeSheet.confirm : t.save}
            </Button>
          </div>
        </form>
      ) : null}

      {current && removeAction && !editing ? (
        <form id={ids.remove} action={remove} className="mt-space-6">
          <Button variant="ghost" icon={Trash2} onClick={() => setSheet("remove")}>
            {t.remove}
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
            <span className="text-ink-muted">{format(t.changeSheet.from, { masked: current.masked })}</span>
            <Icon icon={ArrowRight} size={18} />
            <span className="font-display text-[19px] font-bold">{format(t.changeSheet.to, { masked: maskPromptPayId(next) })}</span>
          </p>
          <Points points={t.changeSheet.points} />
        </Sheet>
      ) : null}

      {sheet === "remove" && current ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setSheet(null)}
          title={t.removeSheet.title}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setSheet(null)} className="px-4">
                {t.cancel}
              </Button>
              <Button type="submit" form={ids.remove} icon={Trash2} busy={removing} busyLabel={t.removeSheet.pending} className="px-4">
                {t.removeSheet.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 font-display text-[19px] leading-[1.3] font-bold" aria-hidden="true">
            {current.masked}
          </p>
          <Points points={t.removeSheet.points} />
        </Sheet>
      ) : null}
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
