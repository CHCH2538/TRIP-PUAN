import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useStrings } from "@/strings/use-strings";

export type SkeletonProps = {
  /** block: a square-cornered bone (text lines, covers, cards). round: avatars and chips. */
  shape?: "block" | "round";
  /** Size and spacing: the bone takes the shape of what will arrive (h-3 w-[70%], size-11...). */
  className?: string;
};

/**
 * One grey bone standing in for content that is still loading. Hidden from screen readers (the
 * SkeletonStatus around it speaks once for the whole screen). Pulses only when motion is allowed.
 */
export function Skeleton({ shape = "block", className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "block bg-[color-mix(in_srgb,var(--ink)_10%,transparent)] motion-safe:animate-pulse",
        shape === "round" && "rounded-full",
        className,
      )}
    />
  );
}

export type SkeletonStatusProps = {
  /** What screen readers hear. Default: "กำลังโหลด…". */
  label?: string;
  className?: string;
  /** The bones. All of it is hidden from screen readers. */
  children: ReactNode;
};

/**
 * Wraps a loading screen's bones in one polite status. Screen readers hear the label once; the bones
 * themselves are hidden. Real text that is already known (a TopBar title) stays outside it.
 */
export function SkeletonStatus({ label, className, children }: SkeletonStatusProps) {
  const id = useId();
  const loading = useStrings().errors.loading;
  const text = label ?? loading;
  return (
    <div role="status" aria-labelledby={id} className={className}>
      <div aria-hidden="true">{children}</div>
      <span id={id} className="sr-only">
        {text}
      </span>
    </div>
  );
}

export type SkeletonTopBarProps = {
  /** The screen's real title when it doesn't depend on data; otherwise a title bone shows. */
  title?: ReactNode;
  /** Keep the back button's place, so the title doesn't jump when the screen arrives. */
  back?: boolean;
};

/**
 * TopBar while loading: the same height and title position. A loading screen has no route params, so
 * the back button shows as a faint chevron in its place, not a link.
 */
export function SkeletonTopBar({ title, back = true }: SkeletonTopBarProps) {
  return (
    <div className={cn("flex min-h-[52px] items-center gap-2", back && "-ml-0.5 py-1.5")}>
      {/* SUC-66: the back disc's place (TopBar's solid 40px disc in a 44px target), so nothing jumps. */}
      {back ? (
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center">
          <span className="size-10 rounded-full bg-line" />
        </span>
      ) : null}
      {title ? (
        <h1 className="m-0 min-w-0 flex-1 text-heading">{title}</h1>
      ) : (
        <Skeleton className="h-6 w-[45%]" />
      )}
    </div>
  );
}
