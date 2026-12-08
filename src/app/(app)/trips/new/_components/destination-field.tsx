"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { controlClass, FieldMessage } from "@/components/tp/field";
import { highlightMatch, loadPlaceIndex, searchKey, searchPlaces, type PlaceIndex, type PlaceMatch } from "@/domain/place-search";
import { cn } from "@/lib/utils";
import type { Strings } from "@/strings";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";

/** A row's line 2: "สนามบินคันไซ" on a Thai row, the airport's English name on an English one. */
export function placeAirport(row: PlaceMatch, look: Strings["createTrip"]["look"]): string {
  return row.thai ? format(look.airport, { airport: row.airport }) : row.airport;
}

/**
 * S03's "ไปที่ไหน" (SUC-68): a combobox over the bundled airport list, which loads the first time the
 * field is focused. Results show inline in the field's own box, at most 5. Picking one is a help, not a
 * must: any typed text stays a valid destination.
 */
export function DestinationField({
  value,
  onChange,
  onPick,
  help,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  onPick: (row: PlaceMatch) => void;
  help?: ReactNode;
  error?: ReactNode;
}) {
  const t = useText("createTrip", thCreateTrip);
  const base = useId();
  const ids = { help: `${base}-help`, error: `${base}-error`, list: `${base}-list` };
  const rootRef = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const [index, setIndex] = useState<PlaceIndex | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const searched = index !== null && open && searchKey(query) !== "";
  const rows = useMemo(() => (searched ? searchPlaces(index, query) : []), [searched, index, query]);
  const expanded = rows.length > 0;
  const rowId = (i: number) => `${ids.list}-${i}`;

  const search = (text: string) => {
    setQuery(text);
    setOpen(true);
    setActive(-1);
  };
  const pick = (row: PlaceMatch) => {
    setOpen(false);
    setActive(-1);
    onPick(row);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
    if (!expanded) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? rows.length - 1 : (i + step + rows.length) % rows.length));
    } else if (event.key === "Enter" && active >= 0) {
      // Picks the row instead of submitting the step.
      event.preventDefault();
      pick(rows[active]!);
    }
  };

  return (
    // scroll-mt: on focus the field moves near the top, so 5 rows fit above the phone's keyboard.
    <div ref={rootRef} className="mt-4 grid scroll-mt-4 gap-1.5">
      <label htmlFor={base} className="text-label">
        {t.details.destination}
      </label>
      <div
        className={cn(
          "border-ink bg-surface-raised text-body text-ink focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-focus",
          error ? "border-3" : "border-2",
        )}
      >
        <div className="flex min-h-[52px] items-center px-3.5">
          <input
            id={base}
            role="combobox"
            aria-expanded={expanded}
            aria-controls={ids.list}
            aria-autocomplete="list"
            aria-activedescendant={expanded && active >= 0 ? rowId(active) : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ids.error : help ? ids.help : undefined}
            autoComplete="off"
            value={value}
            maxLength={60}
            placeholder={t.details.destinationPlaceholder}
            className={cn(controlClass, "min-h-12")}
            onFocus={() => {
              rootRef.current?.scrollIntoView?.({ block: "start" });
              // Offline the list can't load: the field stays plain text, tried again on the next focus.
              if (!index) loadPlaceIndex().then(setIndex, () => {});
            }}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              onChange(event.target.value);
              if (!composing.current) search(event.target.value);
            }}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              search(event.currentTarget.value);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <ul id={ids.list} role="listbox" hidden={!expanded} className="m-0 list-none border-t-2 border-ink p-0">
          {rows.map((row, i) => {
            const parts = highlightMatch(row.label, query);
            return (
              <li
                key={row.code}
                id={rowId(i)}
                role="option"
                aria-selected={i === active}
                // Keeps the focus (and the phone's keyboard) in the field while a row is tapped.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(row)}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 border-t border-line px-3.5 py-2 first:border-t-0",
                  // The highlighted row: a 7% ink tint.
                  i === active
                    ? "bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]"
                    : "hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)]",
                )}
              >
                <span className="grid min-w-0 flex-1">
                  <span className="truncate">
                    {parts ? (
                      <>
                        {parts[0]}
                        <b className="font-bold">{parts[1]}</b>
                        {parts[2]}
                      </>
                    ) : (
                      row.label
                    )}
                  </span>
                  <span className="truncate text-small text-ink-muted">{placeAirport(row, t.look)}</span>
                </span>
                <span className="shrink-0 rounded-full border-2 border-ink px-3 py-0.5 font-mono font-bold tracking-[0.14em]">{row.code}</span>
              </li>
            );
          })}
        </ul>
        {/* Polite: the count as the rows change, or the no-match row itself. */}
        <div aria-live="polite">
          {searched && !expanded ? (
            <p className="m-0 flex gap-3 border-t-2 border-ink px-3.5 py-3 text-small text-ink-muted">
              <Icon icon={Search} />
              <span>
                <span className="block">{format(t.details.placeNotFound, { typed: query.trim() })}</span>
                <span className="block">{t.details.placeNotFoundBody}</span>
              </span>
            </p>
          ) : expanded ? (
            <span className="sr-only">{format(t.details.placesFound, { count: rows.length })}</span>
          ) : null}
        </div>
      </div>
      <FieldMessage id={ids} error={error} help={help} />
    </div>
  );
}
