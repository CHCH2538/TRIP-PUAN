"use client";

import { useEffect, useId, useRef } from "react";
import { Landmark, Plus, UserRound, UsersRound, Wallet, X } from "lucide-react";
import { Amount, AmountField, Avatar, Button, Field, Icon, IconButton, RadioChoices } from "@/components/tp";
import { parseBaht } from "@/domain/money";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { dateLabel } from "@/domain/dates";
import { format } from "@/strings/format";
import type { PromptPayEntry, ReadQr } from "../../_components/promptpay-entry";
import { PromptPayField } from "../../_components/promptpay-field";
import type { AccountChoice, CollectionDraft, HolderChoice } from "./create-trip-steps";
import { useLocale, useStrings } from "@/strings/client";

/** Where focus goes once the Collections list has re-rendered after an add or a remove. */
type FocusAfter = { kind: "amount" | "remove"; key: number } | { kind: "add" };

type Props = {
  creatorName: string;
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
  collectionError: (index: number, field: "amount" | "dueDate") => string | undefined;
};

/**
 * What every Member pays across the planned Collections: a preview only, the server parses again.
 * A Collection still blank (just added) doesn't hide the line; one that doesn't read as baht does.
 */
function perPersonTotal(collections: CollectionDraft[]) {
  let total = 0;
  let counted = 0;
  for (const collection of collections) {
    if (!collection.amount.trim()) continue;
    const satang = parseBaht(collection.amount);
    if (satang === null) return null;
    total += satang;
    counted += 1;
  }
  return counted > 0 ? total : null;
}

/**
 * S03 money step (SUC-86, designer 12288). First, who holds the Pool money: the creator, or someone else
 * / not sure yet. For the creator, which account is the Trip account: a copy of their Personal account
 * (offered only when one is saved; the form never holds its number) or a separate one for this Trip,
 * typed (masked to the last 4 digits whenever the field isn't being edited) or read from their own bank
 * QR and confirmed (SUC-48). Collections (amount per person and a due date) are optional; each becomes
 * "เก็บเงินรอบที่ N" (SUC-10). With "someone else" there is no account yet, so no Collection can be
 * planned: a note says what happens instead.
 */
export function MoneyStep({
  creatorName,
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
}: Props) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.createTrip.money;
  const none = strings.noTripAccount.create;
  const ids = { holder: useId(), account: useId(), accountHelp: useId(), note: useId() };
  const typedId = promptPay.kind === "typed" ? parsePromptPayId(promptPay.text) : null;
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
    onCollectionsChange([...collections, { key, amount: "", dueDate: "" }]);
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

  if (holder === "later") {
    return (
      <>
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
      {holderChoice}
      <div className="mt-6 grid gap-1.5">
        <span id={ids.account} className="text-label">
          {t.account.label}
        </span>
        <RadioChoices
          layout="list"
          labelledBy={ids.account}
          describedBy={ids.accountHelp}
          value={account}
          onValueChange={(value) => onAccountChange(value as AccountChoice)}
          options={[
            // Offered only when a Personal account is saved; its second line is the masked account.
            ...(personalAccount ? [{ value: "personal", label: t.account.personal, sub: personalAccount, lead: <Icon icon={UserRound} /> }] : []),
            { value: "separate", label: t.account.separate, sub: t.account.separateSub, lead: <Icon icon={Landmark} /> },
          ]}
        />
        <p id={ids.accountHelp} className="m-0 text-small text-ink-muted">
          {t.account.help}
        </p>
      </div>
      {account === "separate" ? (
        <PromptPayField
          value={promptPay}
          onChange={onPromptPayChange}
          readQr={readQr}
          label={t.promptPay}
          placeholder={t.promptPayPlaceholder}
          help={typedId?.kind === "national-id" ? t.promptPayNationalId : t.promptPayHelp}
          error={error}
        />
      ) : null}

      <fieldset ref={listRef} className="m-0 mt-6 min-w-0 border-0 p-0">
        <legend className="p-0 text-label">{t.collections}</legend>
        {collections.map((collection, index) => {
          const title = format(t.collection, { number: index + 1 });
          return (
            <div
              key={collection.key}
              role="group"
              aria-label={title}
              data-collection-key={collection.key}
              className="@container mt-2.5 border-2 border-ink bg-surface-raised px-3 pt-1 pb-3.5"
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
              {/* One column on phones: a native date input needs about 170px to show a whole date. Two
                  columns once the row is wide enough for both. */}
              <div className="grid grid-cols-1 gap-x-2.5 @min-[22rem]:grid-cols-2 [&>*]:mt-1.5 [&>*]:min-w-0 [&>*]:grid-cols-[minmax(0,1fr)] [&>*>span]:px-2.5">
                <AmountField
                  label={t.collectionAmount}
                  value={collection.amount}
                  data-focus="amount"
                  onValueChange={(amount) => change(collection.key, { amount })}
                  error={collectionError(index, "amount")}
                />
                <Field
                  label={t.collectionDue}
                  type="date"
                  value={collection.dueDate}
                  onChange={(e) => change(collection.key, { dueDate: e.target.value })}
                  help={dateLabel(collection.dueDate, locale)}
                  error={collectionError(index, "dueDate")}
                />
              </div>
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
