"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Glass } from "./glass";
import { Icon } from "./icon";

export type ToastProps = {
  /** The one line to show. Nothing renders while empty, but the live region stays ready to announce. */
  message?: ReactNode;
  icon?: LucideIcon;
  /** Milliseconds before onDismiss. 3 seconds by default. */
  duration?: number;
  onDismiss?: () => void;
  /**
   * Fixed to the bottom of the screen, clear of the Trip's TabBar and the safe area (Trip home).
   * Without it the region sits where it is placed: position it with className.
   */
  aboveTabBar?: boolean;
  /**
   * Fixed 24px above the bottom edge and the safe area, clear of the iPhone home indicator (A-30).
   * The default when `aboveTabBar` is off. Pass `atBottom={false}` to place the region yourself
   * (inside a sheet, inline in a demo) with className.
   */
  atBottom?: boolean;
  /** Extra classes, or with `atBottom={false}`, the region's own position. */
  className?: string;
};

/** The TabBar's gap and height (globals.css), plus one more gap between the toast and the bar. */
const ABOVE_TAB_BAR =
  "fixed inset-x-0 z-50 bottom-[calc(var(--tab-bar-gap)*2+var(--tab-bar-height)+env(safe-area-inset-bottom))]";

const AT_BOTTOM = "fixed inset-x-0 z-50 bottom-[calc(24px+env(safe-area-inset-bottom))]";

/**
 * How long the live region stays empty after it mounts. Screen readers only announce changes to a
 * region they already know, so a toast that arrives with the page (a `?deleted=` redirect) must not
 * be in the first render.
 */
export const TOAST_ANNOUNCE_DELAY = 150;

/** A short confirmation on round glass that leaves after 3 seconds. Keep the region mounted. */
export function Toast({
  message,
  icon = Check,
  duration = 3000,
  onDismiss,
  aboveTabBar = false,
  atBottom = !aboveTabBar,
  className,
}: ToastProps) {
  // A message that comes with the mount waits: the region goes in empty and the words follow (C-6).
  // One that arrives later shows at once, into a region that is already there.
  const [holding, setHolding] = useState(() => Boolean(message));
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setHolding(false), TOAST_ANNOUNCE_DELAY);
    return () => clearTimeout(timer);
  }, [holding]);
  const shown = holding ? undefined : message;

  useEffect(() => {
    if (!shown || !onDismiss) return;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [shown, duration, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        "pointer-events-none flex justify-center px-4",
        aboveTabBar && ABOVE_TAB_BAR,
        atBottom && !aboveTabBar && AT_BOTTOM,
        className,
      )}
    >
      {shown ? (
        // No action on it, so it takes no taps (SUC-75): what is under it, such as a footer, still works.
        <Glass
          dense
          className="inline-flex max-w-full animate-in items-center gap-2 px-[18px] py-2.5 text-[14px] leading-[1.3] font-semibold fade-in-0 slide-in-from-bottom-2 duration-300"
        >
          <Icon icon={icon} />
          <span>{shown}</span>
        </Glass>
      ) : null}
    </div>
  );
}
