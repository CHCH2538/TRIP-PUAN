"use client";

import { useId, type ReactNode } from "react";
import { Landmark, UserRound } from "lucide-react";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { RadioChoices } from "@/components/tp/choice";
import { Sheet } from "@/components/tp/sheet";
import { parsePromptPayId, type PromptPayId } from "@/domain/promptpay-id";
import { cn } from "@/lib/utils";
import type { AccountChoice, PromptPayEntry, ReadQr } from "./promptpay-entry";
import { PromptPayField } from "./promptpay-field";
import { useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";

export type TripAccountChoiceProps = {
  account: AccountChoice;
  onAccountChange: (account: AccountChoice) => void;
  /** The person's own Personal account in a few words, masked. Leave out when none is saved: the option is not offered. */
  personalAccount?: string;
  promptPay: PromptPayEntry;
  onPromptPayChange: (value: PromptPayEntry) => void;
  /** Reads a picked QR picture in the browser (SUC-48). */
  readQr: ReadQr;
  /** The message under the separate account's field. */
  error?: ReactNode;
  /** In place of the separate account field's own label and help: the change screen's "บัญชีใหม่". */
  fieldLabel?: ReactNode;
  fieldHelp?: ReactNode;
  /**
   * For a form that posts FormData: the choice goes as `account`, a separate account's typed text as
   * `typed` or its QR's text as `qr`. With "personal" the field is not on the screen, so the form sends the
   * choice alone. Leave out when the form sends its own state (tripAccountSent).
   */
  names?: { account: string; typed: string; qr: string };
  className?: string;
};

/** The PromptPay ID an entry stands for, or null while what is typed doesn't read as one. */
export const promptPayIdOf = (entry: PromptPayEntry): PromptPayId | null => (entry.kind === "qr" ? entry.id : parsePromptPayId(entry.text));

/**
 * Which account is the Trip account (SUC-86, designer 12288): a copy of the person's own Personal account
 * (offered only when one is saved; this screen never holds its number, the server copies it) or a
 * separate one for this Trip, typed (masked to the last 4 digits whenever the field isn't being edited)
 * or read from their own bank QR and confirmed (SUC-48). The same choice on Create Trip, on accepting
 * the Money holder role and on the Trip account's own screen.
 */
export function TripAccountChoice({
  account,
  onAccountChange,
  personalAccount,
  promptPay,
  onPromptPayChange,
  readQr,
  error,
  fieldLabel,
  fieldHelp,
  names,
  className,
}: TripAccountChoiceProps) {
  const t = useText("createTrip", thCreateTrip).money;
  const ids = { label: useId(), help: useId() };
  const typedId = promptPay.kind === "typed" ? parsePromptPayId(promptPay.text) : null;
  return (
    <>
      <div className={cn("grid gap-1.5", className)}>
        <span id={ids.label} className="text-label">
          {t.account.label}
        </span>
        <RadioChoices
          layout="list"
          labelledBy={ids.label}
          describedBy={ids.help}
          value={account}
          onValueChange={(value) => onAccountChange(value as AccountChoice)}
          options={[
            // Offered only when a Personal account is saved; its second line is the masked account.
            ...(personalAccount ? [{ value: "personal", label: t.account.personal, sub: personalAccount, lead: <Icon icon={UserRound} /> }] : []),
            { value: "separate", label: t.account.separate, sub: t.account.separateSub, lead: <Icon icon={Landmark} /> },
          ]}
        />
        <p id={ids.help} className="m-0 text-small text-ink-muted">
          {t.account.help}
        </p>
      </div>
      {names ? <input type="hidden" name={names.account} value={account} /> : null}
      {account === "separate" ? (
        <PromptPayField
          value={promptPay}
          onChange={onPromptPayChange}
          readQr={readQr}
          label={fieldLabel ?? t.promptPay}
          placeholder={t.promptPayPlaceholder}
          help={fieldHelp ?? (typedId?.kind === "national-id" ? t.promptPayNationalId : t.promptPayHelp)}
          error={error}
          names={names ? { typed: names.typed, qr: names.qr } : undefined}
        />
      ) : null}
    </>
  );
}

/**
 * SUC-87's read-back sheet ("เช็กบัญชีก่อนบันทึก") for a separate account that was typed (designer 12288):
 * the whole number the person just typed, from this screen's own state, before it is saved as the
 * Trip's first account. Nothing here comes from the server. `confirm`: the save button.
 */
export function TypedAccountReadBack({ id, onClose, confirm }: { id: PromptPayId; onClose: () => void; confirm: ReactNode }) {
  const strings = { myPromptPay: useText("myPromptPay", thMyPromptPay), receivingAccount: useText("receivingAccount", thReceivingAccount) };
  const t = strings.myPromptPay.confirm;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t.title}
      description={t.body}
      footer={
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Button variant="secondary" onClick={onClose} className="px-4">
            {t.back}
          </Button>
          {confirm}
        </div>
      }
    >
      <dl className="m-0 mt-4 grid gap-3.5">
        <div>
          <dt className="text-small text-ink-muted">{strings.receivingAccount.kind[id.kind]}</dt>
          <dd className="m-0 font-mono text-[22px] leading-[1.3] font-bold tracking-[0.12em] [overflow-wrap:anywhere]">{id.value}</dd>
        </div>
      </dl>
    </Sheet>
  );
}
