import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { format } from "@/strings/format";
import { cn } from "@/lib/utils";
import { Glass } from "./glass";
import { Icon } from "./icon";
import { useStrings } from "@/strings/use-strings";

export type TabItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  current?: boolean;
  /** Items waiting for the viewer. Shown as a square sun badge. */
  count?: number;
  /** What a screen reader says for the badge, with the count in it. Defaults to the approvals wording. */
  countLabel?: string;
};

export type TabBarProps = {
  items: TabItem[];
  /** Accessible name of the nav. Defaults to "เมนูทริป". */
  label?: string;
  className?: string;
};

/**
 * The Trip's bottom navigation: a round glass bar floating above the safe area. Position it yourself.
 * The dense lens keeps the 13px labels at least 4.5:1 whatever scrolls under the bar (C-7).
 */
export function TabBar({ items, label, className }: TabBarProps) {
  const t = useStrings().tp;
  return (
    <Glass as="nav" dense aria-label={label ?? t.tripMenu} className={cn("flex max-w-full gap-2 p-1.5", className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          className={cn(
            "relative grid min-h-[52px] flex-1 content-center justify-items-center gap-0.5 rounded-full text-[13px] leading-[1.2] font-semibold text-inherit no-underline",
            item.current && "bg-ink text-surface",
          )}
        >
          <Icon icon={item.icon} />
          <span>{item.label}</span>
          {item.count ? (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-[5px] left-[calc(50%+8px)] h-5 min-w-5 bg-sun px-[5px] text-center font-display text-[13px] leading-5 font-extrabold text-on-sun",
                  item.current && "shadow-[0_0_0_2px_var(--ink)]",
                )}
              >
                {item.count}
              </span>
              <span className="sr-only">, {item.countLabel ?? format(t.pendingCount, { count: item.count })}</span>
            </>
          ) : null}
        </Link>
      ))}
    </Glass>
  );
}
