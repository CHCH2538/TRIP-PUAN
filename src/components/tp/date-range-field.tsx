"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DateRange } from "@/domain/date-range";
import { DateRangeSheet, rangeWithDays } from "./date-range-sheet";
import { boxClass, FieldMessage, useFieldIds } from "./field";
import { Icon } from "./icon";
import { useLocale, useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type DateRangeFieldProps = {
  /** Also the sheet's title. */
  label: string;
  /** YYYY-MM-DD, or "" until a range is picked. */
  start: string;
  end: string;
  /** Called once, with both days, when the person uses a range in the sheet. */
  onChange: (range: DateRange) => void;
  help?: ReactNode;
  error?: ReactNode;
  /**
   * The range can't change now (SUC-79): a lock in place of the calendar, dashed and muted as a disabled Field, and
   * the sheet never opens. Say why in `help`. It keeps its place in the tab order, so the reason is heard.
   */
  locked?: boolean;
  /** Bangkok's calendar day, YYYY-MM-DD. Defaults to now. */
  today?: string;
  id?: string;
  className?: string;
};

/**
 * One field for a range of days (a Trip's dates): the Field's look, a calendar icon and the range in
 * words. It is a button that opens the DateRangeSheet, where the person taps the start, then the end
 * (SUC-88). Single dates (a Collection's due date) stay a Field with type="date".
 */
export function DateRangeField({ label, start, end, onChange, help, error, locked, today, id, className }: DateRangeFieldProps) {
  const t = useText("tp", thTp).dateRange;
  const locale = useLocale();
  const ids = useFieldIds(id);
  const [open, setOpen] = useState(false);
  // What the sheet is picking. It starts from the field's value on every open, so ✕ keeps the old value.
  const [draft, setDraft] = useState<DateRange>({ start, end });
  const picked = Boolean(start && end);
  const labelId = `${ids.input}-label`;
  const valueId = `${ids.input}-value`;
  return (
    <div className={cn("mt-4 grid gap-1.5", className)}>
      <label id={labelId} htmlFor={ids.input} className="text-label">
        {label}
      </label>
      <button
        id={ids.input}
        type="button"
        aria-haspopup={locked ? undefined : "dialog"}
        aria-disabled={locked || undefined}
        // The label, then the range: a button's own label would hide what is picked.
        aria-labelledby={`${labelId} ${valueId}`}
        // A button can't carry aria-invalid: the error is its description, and data-invalid lets a form find it.
        data-invalid={error ? true : undefined}
        aria-describedby={error ? ids.error : help ? ids.help : undefined}
        onClick={() => {
          if (locked) return;
          setDraft({ start, end });
          setOpen(true);
        }}
        className={cn(
          boxClass(Boolean(error)),
          "w-full cursor-pointer gap-3 text-left font-[inherit]",
          locked && "cursor-not-allowed border-dashed border-ink-muted bg-surface text-ink-muted",
        )}
      >
        <Icon icon={locked ? Lock : CalendarDays} />
        <span id={valueId} className={cn("min-w-0 flex-1", !picked && "text-ink-muted")}>
          {picked ? rangeWithDays(t.value, { start, end }, locale) : t.placeholder}
        </span>
      </button>
      <FieldMessage id={ids} error={error} help={help} />
      <DateRangeSheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        value={draft}
        onValueChange={setDraft}
        onUse={(range) => {
          onChange(range);
          setOpen(false);
        }}
        today={today}
      />
    </div>
  );
}
