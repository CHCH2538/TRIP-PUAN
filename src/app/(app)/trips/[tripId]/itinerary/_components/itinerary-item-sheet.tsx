"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Link2, Trash2, Users } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field, SelectField, TextAreaField } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { formErrors } from "../../collections/_components/issues";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { MAP_URL_MAX, NOTE_MAX, TITLE_MAX, dayLabel, dayNumber, isMapUrl, tripDays, type ItineraryEntry } from "./itinerary-order";
import { useLocale, useText } from "@/strings/text";
import { itinerary as thItinerary } from "@/strings/th/itinerary";
import { limits as thLimits } from "@/strings/th/limits";

export type ItineraryItemSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /** The Trip's dates, "YYYY-MM-DD": the day picker offers only these. */
  startDate: string;
  endDate: string;
  /** Add only: the day it starts on (a day's own add link, else today during the Trip, else day 1). */
  defaultDate?: string;
  /** Edit: the item as saved. Its date stays pickable even if it is now outside the Trip. */
  initial?: ItineraryEntry;
  /**
   * The Server Action (Trip creator only). FormData: `tripId`, `itemId` (edit only), `date`
   * ("YYYY-MM-DD"), `time` ("HH:mm" or "" for none), `title`, `note`, `mapUrl` ("" for none). The
   * server checks everything again. Issues by path: date (required, out_of_range), time (invalid),
   * title (required, too_long), note (too_long), mapUrl (invalid, too_long). `forbidden` for anyone
   * but the Trip creator. On success it redirects to `closeHref`.
   */
  action: FormAction;
  /** Where closing goes (the Itinerary). */
  closeHref: string;
  /** Edit only: the delete step (`?item=<id>&delete=1`). */
  deleteHref?: string;
  /** What opened the sheet (itineraryOpenerId), for focus on close. */
  openerId?: string;
};

/** What the browser can say before the server does: a title, and a map link that is http(s). */
function localIssues(title: string, mapUrl: string, t: Strings["itinerary"]["form"]["issues"]): Map<string, string> {
  const issues = new Map<string, string>();
  if (!title.trim()) issues.set("title", t.title.required);
  if (mapUrl.trim()) {
    if (mapUrl.trim().length > MAP_URL_MAX) issues.set("mapUrl", t.mapUrl.too_long);
    else if (!isMapUrl(mapUrl)) issues.set("mapUrl", t.mapUrl.invalid);
  }
  return issues;
}

/** Add or edit one Itinerary item: day, time, what, details, map link. A sheet over the Itinerary. */
export function ItineraryItemSheet({
  tripId,
  startDate,
  endDate,
  defaultDate,
  initial,
  action,
  closeHref,
  deleteHref,
  openerId,
}: ItineraryItemSheetProps) {
  const strings = { itinerary: useText("itinerary", thItinerary), limits: useText("limits", thLimits) };
  const t = strings.itinerary;
  const tryLater = strings.limits.tryLater;
  const locale = useLocale();
  const f = t.form;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const isEdit = initial !== undefined;
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const days = tripDays(startDate, endDate);
  const firstDate = initial?.date ?? (defaultDate && days.includes(defaultDate) ? defaultDate : days[0] ?? startDate);
  // Controlled fields: React resets uncontrolled ones after every submit, and an error must keep them.
  const [date, setDate] = useState(firstDate);
  const [time, setTime] = useState(initial?.time ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [mapUrl, setMapUrl] = useState(initial?.mapUrl ?? "");
  // Local checks show after a submit, or after leaving the map link field.
  const [checked, setChecked] = useState<{ all: boolean; map: boolean }>({ all: false, map: false });

  const server = formErrors(state, f.issues, t.failed, undefined, tryLater);
  const forbidden = state?.ok === false && state.error === "forbidden";
  const local = localIssues(title, mapUrl, f.issues);
  const fieldError = (path: string) => {
    const mine = checked.all || (path === "mapUrl" && checked.map) ? local.get(path) : undefined;
    return mine ?? server.fields.get(path);
  };
  const paths = ["date", "time", "title", "note", "mapUrl"];
  const errorCount = paths.filter((path) => fieldError(path)).length;

  // Success: back to the Itinerary (the action redirects too; this covers a client-only close).
  useEffect(() => {
    if (state?.ok) router.replace(closeHref, { scroll: false });
  }, [state, closeHref, router]);

  // After a refused submit, the first field to fix takes focus.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick === 0 && !(state && !state.ok)) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusTick, state]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (local.size === 0) return;
    event.preventDefault();
    setChecked({ all: true, map: true });
    setFocusTick((n) => n + 1);
  };

  // An item already outside the Trip keeps its date as the first choice, marked.
  const offTrip = initial && dayNumber(initial.date, startDate, endDate) === null ? initial.date : null;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={isEdit ? f.titleEdit : f.titleNew}
      footer={
        forbidden ? (
          <Link href={closeHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
            {f.close}
          </Link>
        ) : (
          <>
            <Button type="submit" form={formId} block busy={isPending} busyLabel={f.saving}>
              {isEdit ? f.submitEdit : f.submitNew}
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="m-0 flex items-center gap-2 text-small text-ink-muted">
                <Icon icon={Users} size={16} />
                {f.footnote}
              </p>
              {isEdit && deleteHref ? (
                <Link
                  href={deleteHref}
                  replace
                  scroll={false}
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-mx-1.5 gap-1.5")}
                >
                  <Icon icon={Trash2} size={18} />
                  {f.delete}
                </Link>
              ) : null}
            </div>
          </>
        )
      }
    >
      <form id={formId} ref={formRef} action={formAction} noValidate onSubmit={onSubmit}>
        <input type="hidden" name="tripId" value={tripId} />
        {initial ? <input type="hidden" name="itemId" value={initial.itemId} /> : null}

        {forbidden ? (
          <Banner live="alert" title={t.forbidden} className="mt-2" />
        ) : errorCount > 0 && (checked.all || server.fields.size > 0) ? (
          <Banner live="alert" title={format(f.errorSummary, { count: errorCount })} className="mt-2" />
        ) : server.form ? (
          <Banner live="alert" title={server.form} className="mt-2" />
        ) : null}

        <SelectField
          label={f.dateLabel}
          name="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          error={fieldError("date")}
        >
          {offTrip ? <option value={offTrip}>{dayLabel(offTrip, null, t, locale)}</option> : null}
          {days.map((day, i) => (
            <option key={day} value={day}>
              {dayLabel(day, i + 1, t, locale)}
            </option>
          ))}
        </SelectField>

        <Field
          label={f.timeLabel}
          name="time"
          type="time"
          value={time}
          onChange={(event) => setTime(event.target.value)}
          help={f.timeHelp}
          error={fieldError("time")}
        />
        {time ? (
          // iOS's time wheel has no way back to "no time".
          <Button variant="ghost" size="sm" onClick={() => setTime("")} className="mt-1 -ml-1.5">
            {f.clearTime}
          </Button>
        ) : null}

        <Field
          label={f.titleLabel}
          name="title"
          autoComplete="off"
          maxLength={TITLE_MAX}
          placeholder={f.titlePlaceholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={fieldError("title")}
        />

        <TextAreaField
          label={f.noteLabel}
          name="note"
          rows={3}
          maxLength={NOTE_MAX}
          placeholder={f.notePlaceholder}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={fieldError("note")}
        />

        <Field
          label={f.mapLabel}
          name="mapUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          leadIcon={Link2}
          placeholder="https://"
          value={mapUrl}
          onChange={(event) => setMapUrl(event.target.value)}
          onBlur={() => setChecked((c) => ({ ...c, map: true }))}
          help={f.mapHelp}
          error={fieldError("mapUrl")}
        />
      </form>
    </Sheet>
  );
}
