"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { maskPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { emptyPromptPayEntry, type AccountChoice, type PromptPayEntry, type ReadQr } from "./promptpay-entry";
import { receivingMethodText } from "./receiving-method-text";
import { promptPayIdOf, TripAccountChoice, TypedAccountReadBack } from "./trip-account-choice";
import { useText } from "@/strings/text";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { pay as thPay } from "@/strings/th/pay";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";
import { banks as thBanks } from "@/strings/th/banks";

export type ChangePromptPayFormProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /** The Trip account money goes to now, masked. null: none yet (a Trip created with "decide later"), so this sets the first. */
  current: MaskedReceivingMethod | null;
  /**
   * The Money holder's own Personal account in a few words, masked. Leave out when none is saved: "use my
   * Personal account" is not offered. Its number never comes here: the server copies it.
   */
  personalAccount?: string;
  /**
   * Money holder only (`forbidden` otherwise). The form sends `tripAccount` ("personal" or "separate")
   * and, for a separate account only, `promptPayId` (typed) or `promptPayQr` (the QR's text), which the
   * server parses itself. `invalid` with code "same" when it is the account in use or waiting,
   * "no_personal" when there is no Personal account to copy any more, "unavailable" when it can't be
   * saved now, any other code when the number does not read. On success it redirects with the toast.
   */
  action: FormAction;
  readQr: ReadQr;
  cancelHref: string;
  /** SUC-62: the new account would wait 12 hours (something was paid): the sheet says so. Never for a first set. */
  waits?: boolean;
  /** SUC-62: a change already waits; this line goes above the save button. */
  pendingNote?: string;
};

/**
 * The Money holder sets or replaces the Trip account (SUC-48, SUC-86): the account now (when there is
 * one), then which account takes its place, a copy of their own Personal account or a separate one,
 * typed or from a QR. A replace shows a sheet that names the Trip account and says what changes for
 * Members before anything is saved. A first set has nothing to replace: a typed number is read back in
 * full (SUC-87's sheet), a QR or a Personal account goes straight in. There is no way to remove a Trip
 * account here or anywhere (ADR 0008 section 5).
 */
export function ChangePromptPayForm({ tripId, current, personalAccount, action, readQr, cancelHref, waits = false, pendingNote }: ChangePromptPayFormProps) {
  const strings = {
    receivingAccount: useText("receivingAccount", thReceivingAccount),
    pay: useText("pay", thPay),
    myPromptPay: useText("myPromptPay", thMyPromptPay),
    banks: useText("banks", thBanks),
  };
  const t = strings.receivingAccount;
  const c = t.change;
  // A replace opens on today's field; a first set on the Personal account when one is saved, as Create Trip does.
  const [picked, setPicked] = useState<AccountChoice>(!current && personalAccount ? "personal" : "separate");
  const [entry, setEntry] = useState<PromptPayEntry>(emptyPromptPayEntry);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, formAction, isPending] = useActionState(action, null);
  // A sheet remembers the answer it opened over: a new answer means it was sent and refused (success
  // redirects), so the sheet steps aside and the message is seen.
  const [opened, setOpened] = useState<{ kind: "change" | "read"; state: typeof state } | null>(null);
  const sheet = opened && opened.state === state ? opened.kind : null;
  const formId = useId();

  const issue = (code: string) => state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.code === code);
  // The Personal account was removed since this screen loaded: the option goes, and a separate account is asked for.
  const personal = issue("no_personal") ? undefined : personalAccount;
  const account: AccountChoice = personal ? picked : "separate";
  const next = promptPayIdOf(entry);
  const forbidden = state?.ok === false && state.error === "forbidden";
  const failed = state?.ok === false && state.error === "failed";
  const serverInvalid = state?.ok === false && state.error === "invalid";
  // SUC-53 `unavailable`: the server can't save a PromptPay right now: try later, not "wrong number".
  const refused = issue("unavailable") ? t.unavailable : issue("same") ? c.same : serverInvalid ? c.invalid : undefined;
  // The field is on the screen only for a separate account; "use my Personal account" has no number to be wrong.
  const fieldError = localError ?? (account === "separate" ? refused : undefined);
  const choiceError = account === "personal" && serverInvalid ? (issue("unavailable") ? t.unavailable : issue("same") ? c.same : c.failed) : null;

  const currentLine = current ? (current.kind === "bank" ? receivingMethodText(current, strings) : current.masked) : null;

  const review = () => {
    if (account === "separate") {
      if (!next) return setLocalError(c.invalid);
      // Same last 4 and same kind is almost surely the same account; the server checks the whole ID.
      if (current?.kind === "promptpay" && next.value.slice(-4) === current.last4 && maskPromptPayId(next).length === current.masked.length) {
        return setLocalError(c.same);
      }
    }
    setLocalError(null);
    if (current) setOpened({ kind: "change", state });
    // A QR was confirmed when it was read, and a Personal account shows masked: only typed digits are read back.
    else if (account === "separate" && entry.kind === "typed") setOpened({ kind: "read", state });
    else (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit();
  };

  return (
    <form id={formId} action={formAction} className="pb-6">
      <input type="hidden" name="tripId" value={tripId} />
      {forbidden ? <Banner live="alert" title={c.forbidden} className="mt-3" /> : null}
      {failed ? <Banner live="alert" title={c.failed} className="mt-3" /> : null}
      {choiceError ? <Banner live="alert" title={choiceError} className="mt-3" /> : null}

      {current && currentLine ? (
        <div className="mt-4 grid gap-1.5">
          <span className="text-label">{c.current}</span>
          <p className="m-0 flex min-h-[52px] items-center border-l-4 border-ink-muted px-3.5 text-body text-ink-muted">
            {current.kind === "promptpay" ? (
              <>
                <span aria-hidden="true">{currentLine}</span>
                <span className="sr-only">{format(strings.pay.promptPayEnds, { digits: current.last4 })}</span>
              </>
            ) : (
              currentLine
            )}
          </p>
        </div>
      ) : null}

      <TripAccountChoice
        className="mt-space-5"
        account={account}
        onAccountChange={(value) => {
          setPicked(value);
          setLocalError(null);
        }}
        personalAccount={personal}
        promptPay={entry}
        onPromptPayChange={(value) => {
          setEntry(value);
          setLocalError(null);
        }}
        readQr={readQr}
        error={fieldError}
        // A replace keeps its own words for the new account; a first set uses the choice's.
        fieldLabel={current ? c.lead : undefined}
        fieldHelp={current ? c.help : undefined}
        names={{ account: "tripAccount", typed: "promptPayId", qr: "promptPayQr" }}
      />

      {pendingNote ? <p className="m-0 mt-space-5 text-body text-ink-muted text-pretty">{pendingNote}</p> : null}

      <div className="mt-space-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Link href={cancelHref} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
          {c.cancel}
        </Link>
        <Button onClick={review} disabled={forbidden} busy={isPending && sheet === null} busyLabel={c.pending} className="px-4">
          {current ? c.submit : c.save}
        </Button>
      </div>

      {sheet === "change" && currentLine && (account === "personal" ? personal : next) ? (
        <Sheet
          open
          onOpenChange={(open) => !open && setOpened(null)}
          title={c.sheetTitle}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setOpened(null)} className="px-4">
                {c.cancel}
              </Button>
              <Button type="submit" form={formId} icon={Check} busy={isPending} busyLabel={c.pending} className="px-4">
                {c.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body">
            <span className="text-ink-muted">{format(c.from, { masked: currentLine })}</span>
            <Icon icon={ArrowRight} size={18} />
            <span className="font-display text-[19px] font-bold">
              {format(c.to, { masked: account === "personal" ? (personal ?? "") : next ? maskPromptPayId(next) : "" })}
            </span>
          </p>
          <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
            {(waits ? c.waitPoints : c.points).map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Icon icon={Check} size={18} className="mt-1 shrink-0" />
                <span className="text-pretty">{point}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}

      {sheet === "read" && next ? (
        <TypedAccountReadBack
          id={next}
          onClose={() => setOpened(null)}
          confirm={
            <Button type="submit" form={formId} icon={Check} busy={isPending} busyLabel={strings.myPromptPay.saving} className="px-4">
              {strings.myPromptPay.confirm.ok}
            </Button>
          }
        />
      ) : null}
    </form>
  );
}
