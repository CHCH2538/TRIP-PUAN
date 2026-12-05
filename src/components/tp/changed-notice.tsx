"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Banner } from "./banner";
import { Button } from "./button";

export type ChangedNoticeProps = {
  /** What happened, and who did it. */
  title: string;
  /** What happened to the person's own action, then the one thing to do. */
  body: string;
  /** The button, which does that thing. Leave out where the sheet's footer already carries the way on. */
  action?: string;
  /** In a sheet: close it onto this page, which loads the latest. Leave out to reload where it is. */
  closeHref?: string;
  /** Before reloading: an inline control clears its answer, so the fresh record shows without it. */
  onReload?: () => void;
  /** Instead of reloading the page: try again in place (the Receipt viewer loads the photo again). */
  onRetry?: () => void;
  /** Move focus to the button when it shows (default). False where it can show on page load, so the page doesn't jump. */
  autoFocus?: boolean;
  className?: string;
};

/**
 * Someone changed this before the person's action landed, or it couldn't be done: nothing of theirs
 * was saved. The alert Banner says so, and one button under it reloads the latest (SUC-76). Focus moves
 * to that button, so the way on is where the person already is. Never "close and open again".
 */
export function ChangedNotice({ title, body, action, closeHref, onReload, onRetry, autoFocus = true, className }: ChangedNoticeProps) {
  const router = useRouter();
  const actionRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) actionRef.current?.focus();
  }, [autoFocus]);
  return (
    <div className={cn("mt-2", className)}>
      <Banner live="alert" title={title} body={body} />
      {action ? (
        <Button
          ref={actionRef}
          variant="secondary"
          size="sm"
          icon={RotateCw}
          className="mt-2"
          onClick={() => {
            if (onRetry) return onRetry();
            onReload?.();
            // Closing onto the page loads the latest (a dynamic page is fetched again on navigation).
            // A refresh() right after would cancel that navigation, so it is only for reloading in place.
            if (closeHref) router.replace(closeHref, { scroll: false });
            else router.refresh();
          }}
        >
          {action}
        </Button>
      ) : null}
    </div>
  );
}
