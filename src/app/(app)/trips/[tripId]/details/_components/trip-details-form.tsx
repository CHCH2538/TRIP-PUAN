"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { errorsFromIssues, type FieldErrors } from "@/app/(app)/trips/new/_components/create-trip-steps";
import { fieldErrorText } from "@/app/(app)/trips/new/_components/field-error-text";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { DateRangeField } from "@/components/tp/date-range-field";
import { Field } from "@/components/tp/field";
import type { DateRange } from "@/domain/date-range";
import { formatDate } from "@/domain/dates";
import type { ActionIssue } from "@/lib/action-result";
import type { ItineraryItemsOutside, TripDatesLock, TripDetailsView } from "@/server/data/trip-details";
import type { Strings } from "@/strings";
import { format } from "@/strings/format";
import type { Locale } from "@/strings/locale";
import { updateTripDetailsAction } from "../actions";
import { useLocale, useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { limits as thLimits } from "@/strings/th/limits";
import { trip as thTrip } from "@/strings/th/trip";

/** What shows above the fields: a Banner, or for `locked` a ChangedNotice. */
type Notice =
  | ({ kind: "itinerary" } & ItineraryItemsOutside)
  /** The Trip changed while the form was open: the Settlement started, or the Trip was Closed or archived. */
  | { kind: "locked"; lock: TripDatesLock }
  | { kind: "notCreator" | "failed" | "tryLater" };

/** The server's refusals for the state the Trip is in now, as "path/code". */
const LOCK_ISSUES: Readonly<Record<string, TripDatesLock>> = {
  "dates/settlement_started": "settlement",
  "trip/closed": "closed",
  "trip/archived": "archived",
};

const lockOf = (issues: ReadonlyArray<ActionIssue>) => issues.flatMap((i) => LOCK_ISSUES[`${i.path}/${i.code}`] ?? [])[0];

/** "ดอยสุเทพ (3 ม.ค.) และ ตลาดวโรรส (4 ม.ค.)", or three names "และอีก 2 รายการ". */
function itemsLine({ count, items }: ItineraryItemsOutside, t: Strings["trip"]["details"]["itineraryOutside"], locale: Locale): string {
  const names = items.map((item) => format(t.item, { title: item.title, date: formatDate(item.date, locale) }));
  const rest = count - names.length;
  if (rest > 0) return names.join(t.separator) + format(t.more, { count: rest });
  return names.length > 1 ? names.slice(0, -1).join(t.separator) + t.and + names.at(-1) : (names[0] ?? "");
}

/**
 * SUC-79: the Trip creator edits the Trip's name, destination and dates, in Create trip's order. The
 * server decides everything (updateTripDetails); the checks here only save a round trip. Dates that
 * can't change show a lock and the reason; on a Closed or archived Trip nothing can, so there is no Save.
 *
 * The server's field refusals, the Trip input limits (SUC-93) among them, are read and worded by
 * Create trip's own modules: the same paths and codes, the same lines under the same fields.
 */
export function TripDetailsForm({ details }: { details: TripDetailsView }) {
  const strings = { trip: useText("trip", thTrip), createTrip: useText("createTrip", thCreateTrip), limits: useText("limits", thLimits) };
  const locale = useLocale();
  const t = strings.trip.details;
  const labels = strings.createTrip.details;
  const router = useRouter();
  const [name, setName] = useState(details.name);
  const [destination, setDestination] = useState(details.destination);
  const [picked, setPicked] = useState<DateRange>({ start: details.startDate, end: details.endDate });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, startSaving] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const lock = details.datesLock;
  // Locked dates are the saved ones, whatever was picked before the lock arrived.
  const dates = lock ? { start: details.startDate, end: details.endDate } : picked;

  /** Shows the field errors and moves focus to the first one, so the fix is heard where it is (C-22). */
  const showErrors = (found: FieldErrors) => {
    flushSync(() => setErrors(found));
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus();
  };
  /** Shows the notice and brings it into view: it sits above the fields. */
  const showNotice = (next: Notice) => {
    flushSync(() => setNotice(next));
    formRef.current?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView?.({ block: "nearest" });
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setNotice(null);
    const found: FieldErrors = { ...(!name.trim() && { name: "required" }), ...(!destination.trim() && { destination: "required" }) };
    if (Object.keys(found).length > 0) return showErrors(found);
    setErrors({});
    startSaving(async () => {
      const result = await updateTripDetailsAction(details.tripId, { name, destination, startDate: dates.start, endDate: dates.end });
      // A save that went through never answers: the server redirects to Trip settings.
      if (result.ok) return showNotice({ kind: "itinerary", ...result.data });
      if (result.error !== "invalid") {
        return showNotice({ kind: result.error === "forbidden" ? "notCreator" : result.error === "rate_limited" ? "tryLater" : "failed" });
      }
      const nowLocked = lockOf(result.issues);
      if (nowLocked) {
        showNotice({ kind: "locked", lock: nowLocked });
        // The page reads the Trip again: the dates lock, or the whole form turns read-only.
        return router.refresh();
      }
      const fields = errorsFromIssues(result.issues).errors;
      if (Object.keys(fields).length > 0) return showErrors(fields);
      showNotice({ kind: "failed" });
    });
  };

  const errorText = (field: "name" | "destination" | "dates") => fieldErrorText(strings.createTrip.errors, errors, field);

  return (
    <form ref={formRef} method="post" noValidate onSubmit={save} className="pb-8">
      {notice?.kind === "locked" ? (
        // No button: the form has already reloaded the Trip, and the line under the dates keeps the reason.
        <ChangedNotice
          className="mt-4"
          title={t.changedWhileEditing.title[notice.lock]}
          body={notice.lock === "settlement" ? `${t.changedWhileEditing.body} ${t.changedWhileEditing.stillEditable}` : t.changedWhileEditing.body}
        />
      ) : notice ? (
        <Banner live="alert" className="mt-4" {...bannerText(notice, strings, locale)} />
      ) : null}
      <Field
        label={labels.name}
        value={name}
        maxLength={60}
        disabled={details.readOnly}
        onChange={(e) => setName(e.target.value)}
        // How to name a Trip is no help on a Trip whose name can't change.
        help={details.readOnly ? undefined : t.nameHelp}
        error={errorText("name")}
      />
      <Field
        label={labels.destination}
        value={destination}
        maxLength={60}
        disabled={details.readOnly}
        onChange={(e) => setDestination(e.target.value)}
        error={errorText("destination")}
      />
      <DateRangeField
        label={labels.dates}
        start={dates.start}
        end={dates.end}
        onChange={setPicked}
        locked={lock !== null}
        help={lock ? t.datesLocked[lock] : t.datesHelp}
        error={errorText("dates")}
      />
      {details.readOnly ? null : (
        <>
          <p className="mt-6 mb-0 text-small text-ink-muted">{t.lookHint}</p>
          <Button type="submit" block className="mt-6" busy={saving} busyLabel={strings.trip.settings.saving}>
            {strings.trip.settings.save}
          </Button>
        </>
      )}
    </form>
  );
}

function bannerText(notice: Exclude<Notice, { kind: "locked" }>, strings: Pick<Strings, "trip" | "limits" | "createTrip">, locale: Locale): { title: string; body?: string } {
  const t = strings.trip.details;
  switch (notice.kind) {
    case "itinerary":
      return {
        title: format(t.itineraryOutside.title, { count: notice.count }),
        body: format(t.itineraryOutside.body, { items: itemsLine(notice, t.itineraryOutside, locale), count: notice.count }),
      };
    case "notCreator":
      return { title: t.notCreator };
    case "tryLater":
      return { title: strings.limits.tryLater };
    case "failed":
      // "ที่กรอกไว้ยังอยู่ครบ": the typed words stay, as on Create trip.
      return { title: strings.trip.settings.failed, body: strings.createTrip.failedBody };
  }
}
