"use client";

import { useId, useState, type ChangeEvent, type ComponentProps, type ReactNode } from "react";
import { ChevronDown, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Locale } from "@/strings/locale";
import { useLocale } from "@/strings/use-strings";
import { Icon } from "./icon";

type ShellProps = {
  label: ReactNode;
  /** Help in small ink-muted under the input. Replaced by the error while there is one. */
  help?: ReactNode;
  /** States the fix. Sets aria-invalid, a 3px border and a tomato strip with an icon (not colour alone). */
  error?: ReactNode;
  className?: string;
};

export function useFieldIds(id?: string) {
  const auto = useId();
  const base = id ?? auto;
  return { input: base, help: `${base}-help`, error: `${base}-error` };
}

export function FieldMessage({ id, error, help, count }: { id: { help: string; error: string }; error?: ReactNode; help?: ReactNode; count?: string }) {
  if (error) {
    return (
      <p id={id.error} className="m-0 flex items-center gap-1.5 bg-tomato px-2.5 py-1.5 text-small leading-[1.4] font-semibold text-on-tomato">
        <Icon icon={TriangleAlert} size={16} />
        {error}
      </p>
    );
  }
  if (!help && !count) return null;
  return (
    <p id={id.help} className="m-0 flex justify-between gap-3 text-small text-ink-muted">
      <span>{help}</span>
      {count ? <span className="shrink-0 tabular-nums">{count}</span> : null}
    </p>
  );
}

export const boxClass = (error: boolean, code = false) =>
  cn(
    "flex items-center gap-2 border-ink bg-surface-raised px-3.5 text-body text-ink",
    code ? "min-h-16" : "min-h-[52px]",
    "focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-focus",
    // Disabled: dashed muted border on the page colour, so it reads as "not now" in shape too (C-22).
    "has-[:disabled]:cursor-not-allowed has-[:disabled]:border-dashed has-[:disabled]:border-ink-muted has-[:disabled]:bg-surface has-[:disabled]:text-ink-muted",
    error ? "border-3" : "border-2",
  );

export const controlClass =
  "min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 font-[inherit] text-inherit outline-none placeholder:text-ink-muted focus-visible:outline-none disabled:cursor-not-allowed";

export type FieldProps = ShellProps &
  Omit<ComponentProps<"input">, "prefix"> & {
    /** A prefix such as ฿. */
    prefix?: string;
    /** A leading icon (link). */
    leadIcon?: LucideIcon;
    /** A trailing icon (calendar, chevron). */
    icon?: LucideIcon;
    /** code: the big 3-letter Trip code (S03 look, S17): 64px tall, display face, spaced capitals. */
    variant?: "default" | "code";
  };

const PICKER_TYPES = new Set(["date", "time", "datetime-local", "month"]);
/** Day-month order in both, like the app's own dates. */
const PICKER_LANG: Record<Locale, string> = { th: "th-TH", en: "en-GB" };

/** A labelled text, money or date input: 52px, square, 2px ink border, 16px text so iOS doesn't zoom. */
export function Field({ label, help, error, prefix, leadIcon, icon, variant = "default", className, id, ...input }: FieldProps) {
  const code = variant === "code";
  const ids = useFieldIds(id);
  const locale = useLocale();
  // SUC-63: a native date or time picker draws its value in the phone's region, not the app's language.
  // lang asks the browser for the app's language where it listens (Chrome, Android); iOS may still use the
  // device setting, so the help line under the field keeps the date in words.
  const lang = input.lang ?? (input.type && PICKER_TYPES.has(input.type) ? PICKER_LANG[locale] : undefined);
  const describedBy = error ? ids.error : help ? ids.help : undefined;
  return (
    <div className={cn("mt-4 grid gap-1.5", className)}>
      <label htmlFor={ids.input} className="text-label">
        {label}
      </label>
      <span className={boxClass(Boolean(error), code)}>
        {prefix ? (
          <span aria-hidden="true" className="font-bold">
            {prefix}
          </span>
        ) : null}
        {leadIcon ? <Icon icon={leadIcon} /> : null}
        <input
          id={ids.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          // The big letters would otherwise size the box from the default 20-character width and overflow.
          size={code ? 3 : undefined}
          className={cn(
            controlClass,
            code ? "min-h-14 font-display text-[34px] leading-none font-extrabold tracking-[0.14em] uppercase" : "min-h-12",
          )}
          {...input}
          lang={lang}
        />
        {icon ? <Icon icon={icon} /> : null}
      </span>
      <FieldMessage id={ids} error={error} help={help} />
    </div>
  );
}

export type TextAreaFieldProps = ShellProps &
  ComponentProps<"textarea"> & {
    /** Show "12/200" under the field. Needs maxLength. Defaults to true when maxLength is set. */
    showCount?: boolean;
  };

/** A multi-line field (a reject reason) with an optional character counter. */
export function TextAreaField({
  label,
  help,
  error,
  className,
  id,
  maxLength,
  showCount,
  rows = 3,
  value,
  defaultValue,
  onChange,
  ...textarea
}: TextAreaFieldProps) {
  const ids = useFieldIds(id);
  const [ownLength, setOwnLength] = useState(String(defaultValue ?? "").length);
  const length = value !== undefined ? String(value).length : ownLength;
  const count = maxLength && showCount !== false ? `${length}/${maxLength}` : undefined;
  const describedBy = error ? ids.error : help || count ? ids.help : undefined;

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setOwnLength(event.target.value.length);
    onChange?.(event);
  };

  return (
    <div className={cn("mt-4 grid gap-1.5", className)}>
      <label htmlFor={ids.input} className="text-label">
        {label}
      </label>
      <span className={cn(boxClass(Boolean(error)), "items-start py-3")}>
        <textarea
          id={ids.input}
          rows={rows}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          onChange={handleChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(controlClass, "min-h-[72px] resize-none leading-[1.5] [overflow-wrap:anywhere]")}
          {...textarea}
        />
      </span>
      <FieldMessage id={ids} error={error} help={help} count={count} />
    </div>
  );
}

export type SelectFieldProps = ShellProps & ComponentProps<"select">;

/**
 * A labelled native select in the Field box (a Trip day). The phone's own picker opens; options use
 * the surface colours so the list stays readable in dark mode.
 */
export function SelectField({ label, help, error, className, id, children, ...select }: SelectFieldProps) {
  const ids = useFieldIds(id);
  const describedBy = error ? ids.error : help ? ids.help : undefined;
  return (
    <div className={cn("mt-4 grid gap-1.5", className)}>
      <label htmlFor={ids.input} className="text-label">
        {label}
      </label>
      <span className={cn(boxClass(Boolean(error)), "relative")}>
        <select
          id={ids.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(controlClass, "min-h-12 cursor-pointer pr-8 [&>option]:bg-surface-raised [&>option]:text-ink")}
          {...select}
        >
          {children}
        </select>
        <Icon icon={ChevronDown} className="pointer-events-none absolute right-3.5" />
      </span>
      <FieldMessage id={ids} error={error} help={help} />
    </div>
  );
}
