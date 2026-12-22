"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { DateRangeField } from "@/components/tp/date-range-field";
import { Field } from "@/components/tp/field";
import { TopBar } from "@/components/tp/top-bar";
import type { DateRange } from "@/domain/date-range";
import { formatDateRange } from "@/domain/dates";
import { followDestination } from "@/domain/trip-code";
import { useSkewDraft } from "@/lib/skew-draft";
import { format } from "@/strings/format";
import { LookPicker } from "../../_components/look-picker";
import { toTripLook } from "../../_components/look-draft";
import { emptyPromptPayEntry, type ReadQr } from "../../_components/promptpay-entry";
import { readQrInBrowser } from "../../_components/read-qr";
import { NO_BUDGET } from "../../_components/budget-choice";
import { createTripAction } from "../../actions";
import type { PlaceMatch } from "@/domain/place-search";
import {
  checkStep,
  errorsFromIssues,
  isCollectionField,
  moneySent,
  STEPS,
  type CreateTripDraft,
  type FieldErrors,
  type FieldName,
  type CollectionDraft,
  type TripRefusal,
} from "./create-trip-steps";
import { DestinationField, placeAirport } from "./destination-field";
import { fieldErrorText } from "./field-error-text";
import { MoneyStep } from "./money-step";
import { stepsBack, useStepHistory } from "./step-history";
import { useLocale, useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { errors as thErrors } from "@/strings/th/errors";
import { tp as thTp } from "@/strings/th/tp";

const EMPTY: CreateTripDraft = {
  details: { name: "", destination: "", startDate: "", endDate: "" },
  look: { code: "", typed: false, theme: { kind: "preset", id: "tomato" }, sticker: "airplane" },
  moneyMode: "pool",
  budget: NO_BUDGET,
  holder: "me",
  account: "separate",
  promptPay: emptyPromptPayEntry,
  collections: [],
};

/** SUC-78: what is kept across a deploy, by name. Details only: never the receiving account or the Collections. */
const DRAFT_FIELDS = ["name", "destination", "startDate", "endDate"] as const;

/** "fields" counts the field errors still showing, so the Banner keeps up as they are fixed. */
type Problem = { kind: "fields" } | { kind: "failed" } | { kind: TripRefusal };

/**
 * S03 Create trip: details, look, money. Saves once, at the end, through createTripAction. `readQr`
 * reads a QR picture on the device; only the design preview swaps it for a stand-in, and only it sets
 * `initialDates`, to walk to a later step without opening the date range sheet.
 *
 * `personalAccount` (SUC-86): the creator's own Personal account in a few words, masked ("พร้อมเพย์ ····
 * 5678"), when they have one in use. Only then is "use my Personal account" offered, and chosen first.
 * The form never holds its number: choosing it sends the choice, and the server copies the account.
 */
export function CreateTripForm({
  creatorName,
  maxOpenTrips,
  personalAccount,
  readQr = readQrInBrowser,
  initialDates,
}: {
  creatorName: string;
  maxOpenTrips: number;
  personalAccount?: string;
  readQr?: ReadQr;
  initialDates?: DateRange;
}) {
  const locale = useLocale();
  const strings = { createTrip: useText("createTrip", thCreateTrip), errors: useText("errors", thErrors), tp: useText("tp", thTp) };
  const t = strings.createTrip;
  const [draft, setDraft] = useState((): CreateTripDraft => ({
    ...EMPTY,
    account: personalAccount ? "personal" : "separate",
    ...(initialDates && { details: { ...EMPTY.details, startDate: initialDates.start, endDate: initialDates.end } }),
  }));
  // Gone once the server says there is none to copy any more (removed since this page loaded).
  const [personal, setPersonal] = useState(personalAccount);
  const [stepIndex, setStepIndex] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  // The airport row picked in the destination search (SUC-68), until the destination is typed again.
  const [picked, setPicked] = useState<{ code: string; airport: string } | null>(null);
  const [saving, startSaving] = useTransition();
  // SUC-78: a new version went live while the form was open. The reload puts back the details, once.
  // Never the money step: the receiving account is typed again.
  const skewDraft = useSkewDraft("create-trip", DRAFT_FIELDS, (saved) => {
    const text = (name: string) => (typeof saved[name] === "string" ? (saved[name] as string) : undefined);
    setDraft((d) => {
      const details = {
        name: text("name") ?? d.details.name,
        destination: text("destination") ?? d.details.destination,
        startDate: text("startDate") ?? d.details.startDate,
        endDate: text("endDate") ?? d.details.endDate,
      };
      return { ...d, details, look: { ...d.look, ...followDestination(d.look, details.destination) } };
    });
  });
  const topRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const step = STEPS[stepIndex]!;
  const isLast = stepIndex === STEPS.length - 1;
  const errorFor = (field: FieldName) => fieldErrorText(t.errors, errors, field);

  const errorCount = Object.values(errors).filter(Boolean).length;

  // Focus goes to the new step's heading, so a screen reader says which step this is; the screen
  // scrolls back to the top bar.
  const show = (index: number) => {
    flushSync(() => setStepIndex(index));
    stepHeadingRef.current?.focus({ preventScroll: true });
    topRef.current?.scrollIntoView?.({ block: "start" });
  };

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const count = Object.keys(found).length;
    setProblem(count > 0 ? { kind: "fields" } : null);
    return count === 0;
  };

  // Collections move up when one is removed, so their errors (kept by position) are cleared on any change.
  const setCollections = (collections: CollectionDraft[]) => {
    setDraft((d) => ({ ...d, collections }));
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !isCollectionField(field as FieldName))));
  };

  // Every step is a history entry: the phone's back goes back one step, and so does the top bar's.
  const stepHistory = useStepHistory((index) => {
    if (index > stepIndex) {
      // Browser forward skips ต่อไป, so check the steps it jumps over and stop at the first problem.
      const stuck = STEPS.findIndex((s, i) => i < index && Object.keys(checkStep(s, draft)).length > 0);
      if (stuck >= 0) {
        showErrors(checkStep(STEPS[stuck]!, draft));
        return stepsBack(index - stuck);
      }
    }
    show(index);
  });
  const forward = (index: number) => {
    stepHistory.forward(index);
    show(index);
  };

  const update = (field: FieldName, change: (d: CreateTripDraft) => CreateTripDraft) => {
    setDraft(change);
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const setDetail = (field: "name" | "destination", value: string) =>
    update(field, (d) => {
      const details = { ...d.details, [field]: value };
      return field === "destination" ? { ...d, details, look: { ...d.look, ...followDestination(d.look, value) } } : { ...d, details };
    });

  const setDates = (range: DateRange) => update("dates", (d) => ({ ...d, details: { ...d.details, startDate: range.start, endDate: range.end } }));
  const pickPlace = (row: PlaceMatch) => {
    const destination = row.label.slice(0, 60);
    setPicked({ code: row.code, airport: placeAirport(row, t.look) });
    // A code typed by hand sticks, as when the destination is typed.
    update("destination", (d) => ({
      ...d,
      details: { ...d.details, destination },
      look: d.look.typed ? d.look : { ...d.look, code: row.code, typed: false },
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const found = checkStep(step, draft);
    if (Object.keys(found).length > 0) {
      flushSync(() => showErrors(found));
      // data-invalid: the dates field is a button, which can't carry aria-invalid.
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus();
      return;
    }
    showErrors(found);
    if (!isLast) return forward(stepIndex + 1);
    startSaving(async () => {
      // Written before the call, so it is there when the call throws.
      const result = await skewDraft.run(draft.details, () =>
        createTripAction({
          details: draft.details,
          look: toTripLook(draft.look),
          ...moneySent(draft),
        }),
      );
      if (result.ok) return; // createTripAction redirects to the new Trip.
      if (result.error !== "invalid") return setProblem({ kind: "failed" });
      const found = errorsFromIssues(result.issues);
      showErrors(found.errors);
      // The server would not read the QR: the picture is gone, so the typed field comes back with the message.
      if (found.errors.promptPayId === "qr") setDraft((d) => ({ ...d, promptPay: emptyPromptPayEntry }));
      // No Personal account to copy any more: the option goes, and the separate account's field asks for a number.
      if (found.noPersonal) {
        setPersonal(undefined);
        setDraft((d) => ({ ...d, account: "separate" }));
      }
      if (found.tripRefusal) setProblem({ kind: found.tripRefusal });
      else if (Object.keys(found.errors).length === 0) setProblem({ kind: "failed" });
      stepHistory.back(stepIndex - STEPS.indexOf(found.step));
    });
  };

  const { name, destination, startDate, endDate } = draft.details;
  const dates = startDate && endDate ? `${formatDateRange(startDate, endDate, locale)} · ` : "";

  return (
    <div ref={topRef} className="scroll-mt-4 pb-2">
      {/* Back steps back through the form (S03), the same as the phone's back; on the first step it leaves for My Trips. */}
      <TopBar
        title={t.title}
        backHref={stepIndex === 0 ? "/" : undefined}
        onBack={() => {
          if (!saving) stepHistory.back();
        }}
        steps={{ current: stepIndex + 1, total: STEPS.length, label: t.steps[step] }}
      />
      {problem && (problem.kind !== "fields" || errorCount > 0) ? (
        <Banner
          live="alert"
          className="mt-4"
          title={
            problem.kind === "fields"
              ? format(t.fix, { count: errorCount })
              : problem.kind === "tooManyTrips"
                ? format(t.tooManyTrips, { max: maxOpenTrips })
                : problem.kind === "rateLimited"
                  ? t.rateLimited
                  : t.failed
          }
          body={
            problem.kind === "fields"
              ? t.fixBody
              : problem.kind === "tooManyTrips"
                ? t.tooManyTripsBody
                : problem.kind === "rateLimited"
                  ? t.rateLimitedBody
                  : t.failedBody
          }
        />
      ) : skewDraft.restored && stepIndex === 0 ? (
        <Banner variant="info" className="mt-4" title={strings.errors.draftRestored} />
      ) : null}

      <form ref={formRef} method="post" noValidate onSubmit={submit} className="pb-8">
        {/* Where focus lands on each step change. The top bar shows the same words. */}
        <h2 ref={stepHeadingRef} tabIndex={-1} className="sr-only">
          {format(strings.tp.steps, { current: stepIndex + 1, total: STEPS.length })} · {t.steps[step]}
        </h2>
        {step === "details" ? (
          <>
            <Field label={t.details.name} value={name} maxLength={60} placeholder={t.details.namePlaceholder} onChange={(e) => setDetail("name", e.target.value)} help={t.details.nameHelp} error={errorFor("name")} />
            <DestinationField
              value={destination}
              onChange={(value) => {
                setPicked(null);
                setDetail("destination", value);
              }}
              onPick={pickPlace}
              help={picked && !draft.look.typed ? format(t.details.codePicked, picked) : undefined}
              error={errorFor("destination")}
            />
            <DateRangeField label={t.details.dates} start={startDate} end={endDate} onChange={setDates} error={errorFor("dates")} />
          </>
        ) : step === "look" ? (
          <>
            <LookPicker
              value={draft.look}
              onChange={(look) => update("code", (d) => ({ ...d, look }))}
              destination={destination}
              picked={picked ?? undefined}
              preview={{ name: name.trim() || t.look.previewName, meta: `${dates}${t.look.previewMembers}` }}
              codeError={errorFor("code")}
            />
            <p className="m-0 mt-2.5 text-small text-ink-muted">{t.look.later}</p>
          </>
        ) : (
          <MoneyStep
            creatorName={creatorName}
            moneyMode={draft.moneyMode}
            onMoneyModeChange={(moneyMode) => {
              setDraft((d) => ({ ...d, moneyMode }));
              // The errors shown are the other choice's fields, which are gone from the screen.
              showErrors({});
            }}
            budget={draft.budget}
            onBudgetChange={(budget) => update("budget", (d) => ({ ...d, budget }))}
            budgetError={errorFor("budget")}
            holder={draft.holder}
            onHolderChange={(holder) => setDraft((d) => ({ ...d, holder }))}
            account={draft.account}
            onAccountChange={(account) => setDraft((d) => ({ ...d, account }))}
            personalAccount={personal}
            promptPay={draft.promptPay}
            onPromptPayChange={(value) => update("promptPayId", (d) => ({ ...d, promptPay: value }))}
            readQr={readQr}
            error={errorFor("promptPayId")}
            collections={draft.collections}
            onCollectionsChange={setCollections}
            collectionError={(index, field) => errorFor(`collections.${index}.${field}`)}
            startDate={draft.details.startDate}
          />
        )}

        <Button type="submit" block busy={isLast ? saving : undefined} busyLabel={t.submitting} className="mt-8">
          {isLast ? t.submit : t.next}
        </Button>
      </form>
    </div>
  );
}
