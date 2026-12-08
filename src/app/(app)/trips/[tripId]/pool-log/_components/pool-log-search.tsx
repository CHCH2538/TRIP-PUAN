import Form from "next/form";
import Link from "next/link";
import { useId } from "react";
import { Search, X } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { poolLogHref } from "./pool-log-href";
import type { PoolLogFilters } from "./types";
import { useStrings } from "@/strings/use-strings";

export type PoolLogSearchProps = {
  /** "/trips/<tripId>/pool-log". */
  basePath: string;
  /** The filters now on: kept as hidden fields, so a search narrows them. Paging starts over. */
  filters: PoolLogFilters;
  className?: string;
};

/**
 * A GET form (next/form): with JavaScript it navigates on the client, so the screen's result-count
 * live region stays and announces the new count (C-26); with none, it is a plain GET in LINE's browser.
 * The server does the matching. The input has a label for screen readers and a placeholder that says
 * what it matches.
 */
export function PoolLogSearch({ basePath, filters, className }: PoolLogSearchProps) {
  const t = useStrings().poolLog.search;
  const id = useId();
  return (
    <Form action={basePath} scroll={false} role="search" className={cn("flex items-stretch gap-2", className)}>
      <label className="sr-only" htmlFor={id}>
        {t.label}
      </label>
      <span className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2 border-2 border-ink bg-surface-raised pl-3.5 text-[16px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus">
        <Icon icon={Search} size={18} className="text-ink-muted" />
        <input
          id={id}
          type="search"
          name="q"
          defaultValue={filters.q ?? ""}
          placeholder={t.placeholder}
          maxLength={50}
          enterKeyHint="search"
          autoComplete="off"
          className="min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 font-[inherit] text-inherit outline-none placeholder:text-ink-muted [&::-webkit-search-cancel-button]:appearance-none"
        />
        {filters.q ? (
          <Link
            href={poolLogHref(basePath, filters, { q: undefined, limit: undefined })}
            aria-label={t.clear}
            className="grid size-11 shrink-0 place-items-center rounded-full text-inherit hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)]"
          >
            <Icon icon={X} size={18} />
          </Link>
        ) : (
          <span className="w-1.5" aria-hidden="true" />
        )}
      </span>
      {filters.member ? <input type="hidden" name="member" value={filters.member} /> : null}
      {filters.collection ? <input type="hidden" name="collection" value={filters.collection} /> : null}
      {filters.date ? <input type="hidden" name="date" value={filters.date} /> : null}
      {filters.window ? <input type="hidden" name="window" value={filters.window} /> : null}
      <button type="submit" className={cn(buttonVariants({ variant: "secondary" }), "min-h-[52px] shrink-0 px-4")}>
        {t.submit}
      </button>
    </Form>
  );
}
