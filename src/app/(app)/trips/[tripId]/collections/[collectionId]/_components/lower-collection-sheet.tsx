"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { History, Undo2 } from "lucide-react";
import { AmountField } from "@/components/tp/amount-field";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { RadioChoices } from "@/components/tp/choice";
import { Sheet } from "@/components/tp/sheet";
import { FieldMessage } from "@/components/tp/field";
import { lowerAllSummary, lowerOneExtra } from "@/domain/lower-collection";
import { formatBaht, type Satang } from "@/domain/money";
import { parsePartAmount } from "@/domain/part-pay";
import { format } from "@/strings/format";
import { LeftPill } from "../../../../_components/left-pill";
import { useReturnFocus } from "../../_components/return-focus";
import type { LowerCollectionState } from "../../actions";
import { useText } from "@/strings/text";
import { collections as thCollections } from "@/strings/th/collections";
import { limits as thLimits } from "@/strings/th/limits";

/** A Member's row as the sheet needs it: what they owe now and what they have paid. Exempt Members owe 0. */
export type LowerSheetMember = {
  memberId: string;
  displayName: string;
  owedSatang: Satang;
  paidSatang: Satang;
  isLeft?: boolean;
};

/** The Server Action, bound on the server to this Trip and Collection. FormData: `amount`, `expected`, and `memberId` for one Member. */
export type LowerAction = (state: LowerCollectionState | null, formData: FormData) => Promise<LowerCollectionState>;

export type LowerCollectionSheetProps = {
  collection: {
    /** "เก็บเงินรอบที่ 1" or its custom name. */
    name: string;
    /** The Collection's own amount per person: what "for everyone" compares with. */
    amountSatang: Satang;
  };
  /** Every Member of the Trip, in Trip order. */
  members: LowerSheetMember[];
  action: LowerAction;
  /** Where closing the sheet goes (the Collection). */
  closeHref: string;
  /** The ID of the row that opens this sheet: focus goes back to it after closing. */
  openerId?: string;
};

/** What the sheet holds after a tap: the server's answer, or the one the browser gives faster. */
type SheetState = LowerCollectionState | { ok: false; error: "no_member" };
type Scope = "all" | "member";

/** The amount's own error codes: they show on the field. The rest show in the Banner. */
const FIELD_ERRORS = new Set(["empty", "not_number", "too_small", "not_lower", "amount_changed"]);

/**
 * S08 lower (SUC-106, ADR 0011): the Trip creator lowers what a Collection asks, for everyone or one Member.
 * Never raises it. The browser answers the typed amount and works out the live summary from the rows it
 * has; the server checks everything again and decides. The amount shown is sent as `expected`, so a
 * Collection that changed meanwhile is refused and the screen reloads.
 */
export function LowerCollectionSheet({ collection, members, action, closeHref, openerId }: LowerCollectionSheetProps) {
  const strings = { collections: useText("collections", thCollections), limits: useText("limits", thLimits) };
  const t = strings.collections.lower;
  const router = useRouter();
  useReturnFocus(openerId);

  const [scope, setScope] = useState<Scope>("all");
  const [memberId, setMemberId] = useState("");
  const [text, setText] = useState("");

  // Members who can go lower: owing more than ฿0 (Left members too; exempt ones can't).
  const owing = members.filter((m) => m.owedSatang > 0);
  const chosen = scope === "member" ? owing.find((m) => m.memberId === memberId) : undefined;
  const expectedSatang = chosen ? chosen.owedSatang : collection.amountSatang;

  const [state, formAction, isPending] = useActionState<SheetState | null, FormData>(async (_previous, formData) => {
    if (scope === "member" && !chosen) return { ok: false, error: "no_member" };
    const typed = String(formData.get("amount") ?? "");
    const checked = parsePartAmount(typed, { allowZero: scope === "member" });
    if (!checked.ok) return { ok: false, error: checked.error };
    if (checked.satang >= expectedSatang) return { ok: false, error: "not_lower" };
    const answer = await action(null, formData);
    // Saved: back to the Collection, which says it once in a toast (the page reads the new amounts itself).
    if (answer.ok) router.replace(`${closeHref}?lowered=${scope === "all" ? "all" : encodeURIComponent(chosen!.memberId)}`, { scroll: false });
    // The amount the screen showed is not the live one: read the page again, so the sheet shows what is now.
    else if (answer.error === "amount_changed") router.refresh();
    return answer;
  }, null);
  // An error stays until the person changes something; then it is theirs to fix and the old line goes.
  const [clearedAt, setClearedAt] = useState<SheetState | null>(null);
  const failure = state && state !== clearedAt && !state.ok ? state.error : null;
  const edited = () => setClearedAt(state);

  const e = t.errors;
  const tryLater = strings.limits.tryLater;
  const amountError =
    failure === "empty"
      ? e.empty
      : failure === "not_number"
        ? e.notNumber
        : failure === "too_small"
          ? scope === "all"
            ? e.tooSmallAll
            : e.tooSmallOne
          : failure === "not_lower"
            ? format(e.notLower, { old: formatBaht(expectedSatang) })
            : failure === "amount_changed"
              ? e.amountChanged
              : undefined;
  const memberError = failure === "no_member" ? e.noMember : undefined;
  const formError =
    failure === "settlement_started"
      ? e.settlementStarted
      : failure === "rate_limited"
        ? tryLater
        : failure && !FIELD_ERRORS.has(failure) && failure !== "no_member"
          ? strings.collections.failed
          : undefined;
  const fieldErrorCount = (amountError ? 1 : 0) + (memberError ? 1 : 0);

  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!failure) return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    // A group of choices takes focus on its first choice.
    (invalid?.matches('[role="radiogroup"]') ? invalid.querySelector<HTMLElement>('[role="radio"]') : invalid)?.focus();
  }, [failure]);

  // The live summary: only for an amount that can be saved (a number, above ฿0 for everyone, below what is asked now).
  const parsed = parsePartAmount(text, { allowZero: scope === "member" });
  const newSatang = parsed.ok && parsed.satang < expectedSatang ? parsed.satang : null;
  let summary: Array<{ text: string; className: string }> = [];
  if (newSatang !== null && scope === "all") {
    const s = lowerAllSummary(members, newSatang);
    summary = [
      { text: format(t.summary.total, { old: formatBaht(s.oldTotalSatang), new: formatBaht(s.newTotalSatang) }), className: "font-bold" },
      ...(s.extraCount > 0
        ? [{ text: s.extraSatang !== null ? format(t.summary.extra, { count: s.extraCount, extra: formatBaht(s.extraSatang) }) : format(t.summary.extraVaries, { count: s.extraCount }), className: "" }]
        : []),
      ...(s.keptCount > 0 ? [{ text: format(t.summary.kept, { count: s.keptCount }), className: "text-ink-muted" }] : []),
    ];
  } else if (newSatang !== null && chosen) {
    const extra = lowerOneExtra(chosen.paidSatang, newSatang);
    if (extra !== null) {
      summary = [{ text: format(t.summary.member, { name: chosen.displayName, paid: formatBaht(chosen.paidSatang), extra: formatBaht(extra) }), className: "" }];
    }
  }

  const ids = { form: useId(), scope: useId(), pick: useId() };
  const uniform = owing.every((m) => m.owedSatang === collection.amountSatang);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // Replace, so Back does not reopen the sheet; keep the scroll, so the opener is still in view.
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={t.title}
      footer={
        <>
          <Button type="submit" form={ids.form} block busy={isPending} busyLabel={t.saving}>
            {t.submit}
          </Button>
          <p className="m-0 flex items-start gap-2 text-small text-ink-muted">
            <Icon icon={Undo2} size={16} className="mt-0.5" />
            {t.noRaise}
          </p>
          <p className="m-0 flex items-start gap-2 text-small text-ink-muted">
            <Icon icon={History} size={16} className="mt-0.5" />
            {t.history}
          </p>
        </>
      }
    >
      <form id={ids.form} ref={formRef} action={formAction} noValidate>
        {fieldErrorCount > 0 ? (
          <Banner live="alert" title={format(t.errorSummary, { count: fieldErrorCount })} className="mt-2" />
        ) : formError ? (
          <Banner live="alert" title={formError} className="mt-2" />
        ) : null}

        <p className="m-0 mt-2 text-label text-ink-muted">
          {uniform ? format(t.context, { collection: collection.name, old: formatBaht(collection.amountSatang) }) : format(t.contextPlain, { collection: collection.name })}
        </p>

        <div className="mt-4 grid gap-1.5">
          <p id={ids.scope} className="m-0 text-label">
            {t.scopeLabel}
          </p>
          <RadioChoices
            labelledBy={ids.scope}
            value={scope}
            onValueChange={(value) => {
              setScope(value === "member" ? "member" : "all");
              setMemberId("");
              setText("");
              edited();
            }}
            options={[
              { value: "all", label: t.scopeAll },
              { value: "member", label: t.scopeOne, disabled: owing.length === 0 },
            ]}
          />
        </div>

        {scope === "member" ? (
          <div className="mt-4 grid gap-1.5">
            <p id={ids.pick} className="m-0 text-label">
              {t.pickLabel}
            </p>
            <RadioChoices
              layout="list"
              labelledBy={ids.pick}
              value={memberId}
              invalid={Boolean(memberError)}
              describedBy={memberError ? `${ids.pick}-error` : undefined}
              onValueChange={(value) => {
                setMemberId(value);
                setText("");
                edited();
              }}
              options={owing.map((m) => ({
                value: m.memberId,
                lead: <Avatar name={m.displayName} size="sm" />,
                label: (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {m.displayName}
                    {/* A space so a screen reader says the name and the pill as two words; flex hides it. */}{" "}
                    {m.isLeft ? <LeftPill /> : null}
                  </span>
                ),
                sub:
                  m.paidSatang === 0
                    ? format(t.memberOwes, { amount: formatBaht(m.owedSatang) })
                    : m.paidSatang >= m.owedSatang
                      ? format(t.memberPaid, { amount: formatBaht(m.paidSatang) })
                      : format(t.memberPaidLeft, { paid: formatBaht(m.paidSatang), left: formatBaht(m.owedSatang - m.paidSatang) }),
              }))}
            />
            <FieldMessage id={{ help: `${ids.pick}-help`, error: `${ids.pick}-error` }} error={memberError} />
          </div>
        ) : null}

        {scope === "all" || chosen ? (
          <AmountField
            name="amount"
            label={chosen ? format(t.memberLabel, { name: chosen.displayName }) : t.allLabel}
            help={chosen ? format(t.memberHelp, { owed: formatBaht(chosen.owedSatang) }) : format(t.allHelp, { old: formatBaht(collection.amountSatang) })}
            error={amountError}
            value={text}
            onValueChange={(next) => {
              setText(next);
              edited();
            }}
          />
        ) : null}

        <input type="hidden" name="expected" value={expectedSatang} />
        {chosen ? <input type="hidden" name="memberId" value={chosen.memberId} /> : null}

        <div role="status">
          {summary.length > 0 ? (
            <div className="mt-3 grid gap-1 border-l-4 border-ink pl-3 text-small leading-[1.45]">
              {summary.map((line) => (
                <p key={line.text} className={`m-0 ${line.className}`.trim()}>
                  {line.text}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </form>
    </Sheet>
  );
}
