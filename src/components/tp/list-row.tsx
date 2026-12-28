import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export function List({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("m-0 list-none p-0", className)} {...props} />;
}

export type ListRowProps = {
  /** A RowIcon or an Avatar. */
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** An Amount (size sm), a pill, or both. */
  end?: ReactNode;
  /** Rows that open something are links; the others are plain. */
  href?: string;
  /** Defaults to on for a row with `href` (a row that opens something shows it); pass false to drop it. */
  chevron?: boolean;
  /**
   * SUC-117: in a list where some rows carry a small round button at the very end (a Slip's eye), every row ends in
   * the same 36px slot, so amounts and pills line up. The button itself (it sits beside the link, never inside it),
   * or "empty" for a row without one: its chevron, if any, stands in the middle of the slot.
   */
  trail?: ReactNode | "empty";
  /** Title and second line stay on one line each and end in "…", so every row of the list is as tall as the next. */
  oneLine?: boolean;
  /** On the link (or plain row): lets a sheet this row opened hand focus back to it on close. */
  id?: string;
  className?: string;
};

/** A list row for expenses, Pool log entries, Members and approvals. 60px min, split by hairlines. */
export function ListRow({ lead, title, sub, end, href, chevron = Boolean(href), trail, oneLine = false, id, className }: ListRowProps) {
  const hasSlot = trail !== undefined;
  const button = hasSlot && trail !== "empty" ? trail : null;
  const arrow = chevron && !button ? <Icon icon={ChevronRight} size={18} className="text-ink-muted" /> : null;
  const inner = (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        {/* Long unbroken Latin names (LINE display names) wrap instead of running under `end` (B-4). */}
        <span
          className={cn(
            "block text-[16px] font-semibold group-hover/row:underline group-hover/row:underline-offset-3",
            // 1.5 leading, so truncate does not clip Thai marks above and below the line.
            oneLine ? "truncate leading-[1.5]" : "leading-[1.35] [overflow-wrap:anywhere]",
          )}
        >
          {title}
        </span>
        {sub ? <span className={cn("block text-small text-ink-muted", oneLine ? "truncate" : "[overflow-wrap:anywhere]")}>{sub}</span> : null}
      </span>
      {end ? <span className={cn("flex shrink-0 flex-col items-end gap-1 text-right", hasSlot && "-ml-1")}>{end}</span> : null}
      {hasSlot && !button ? <span className="-ml-1 grid w-9 shrink-0 place-items-center">{arrow}</span> : arrow}
      {/* A oneLine row that opens nothing keeps the arrow's space, so its amount ends where its neighbours' do. */}
      {!chevron && oneLine && !hasSlot ? <span aria-hidden="true" className="w-[18px] shrink-0" /> : null}
    </>
  );
  const rowClass = cn(
    "flex min-h-[60px] min-w-0 items-center gap-3 border-b border-line py-2 text-inherit no-underline",
    button && "min-h-[59px] flex-1 border-b-0",
    className,
  );
  // With a button beside it, the row's rule moves to the <li>, so it still runs the full width.
  return (
    <li className={button ? "flex items-center gap-2 border-b border-line" : undefined}>
      {href ? (
        <Link id={id} href={href} className={cn("group/row active:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]", rowClass)}>
          {inner}
        </Link>
      ) : (
        <div id={id} className={rowClass}>
          {inner}
        </div>
      )}
      {button}
    </li>
  );
}

/**
 * The second line of a `oneLine` row: a name that ends in "…" when there is no room, then the words that
 * must stay ("หาร 4 คน"). `extra` is the first to go.
 */
export function NamedSub({ name, rest, extra }: { name: string; rest?: string | false; extra?: string | false }) {
  return (
    <span className="flex whitespace-pre">
      {/* Never shrinks for `extra`: even a fraction of a pixel less would end the name in "…". */}
      <span className="flex max-w-full shrink-0">
        <span className="min-w-0 truncate">{name}</span>
        {rest ? <span className="shrink-0">{` · ${rest}`}</span> : null}
      </span>
      {extra ? <span className="min-w-0 truncate">{`\u00a0· ${extra}`}</span> : null}
    </span>
  );
}

/** The lead tile of a money row: a square sun tile for money out, a round ink one for money in. sm: beside small avatars. */
export function RowIcon({ icon, direction = "out", size = "md" }: { icon: LucideIcon; direction?: "in" | "out"; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center",
        size === "sm" ? "size-8" : "size-11",
        direction === "in" ? "rounded-full bg-ink text-surface" : "bg-sun text-on-sun",
      )}
    >
      <Icon icon={icon} />
    </span>
  );
}
