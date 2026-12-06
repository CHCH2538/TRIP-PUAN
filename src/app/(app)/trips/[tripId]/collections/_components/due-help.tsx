import { dateLabel } from "@/domain/dates";
import { useLocale } from "@/strings/use-strings";

/**
 * Under a native date input, which writes the date in the phone's own format: the chosen date in
 * the reader's language ("3 เม.ย. 2570" / "3 Apr 2027", PM decision 10, SUC-30), then what the date is for.
 */
export function DueHelp({ date, help }: { date: string; help: string }) {
  const locale = useLocale();
  const label = dateLabel(date, locale);
  return (
    <>
      {label ? <span className="block font-semibold text-ink">{label}</span> : null}
      {help}
    </>
  );
}
