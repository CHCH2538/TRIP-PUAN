"use client";

import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { IconButton } from "./icon-button";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type SheetProps = {
  /** Controlled open state. Leave out (with `trigger`) to let the sheet manage itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  /** The element that opens the sheet (a Button). */
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** The sheet's action, usually one full-width primary Button. Stays visible while the body scrolls. */
  footer?: ReactNode;
  className?: string;
};

/**
 * A bottom sheet over the screen it came from (New Collection, Pay, Add expense, Reject).
 * Focus moves in (to the close button, the first control) and is trapped; Escape, the close button,
 * the scrim or a drag down closes it, and focus goes back to what opened it.
 */
export function Sheet({
  open,
  onOpenChange,
  defaultOpen,
  trigger,
  title,
  description,
  children,
  footer,
  className,
}: SheetProps) {
  const t = useText("tp", thTp);
  // A controlled sheet with no `trigger` (opened from a row, a step in the URL) has nothing for Radix to
  // return focus to, so remember what had focus when it opened.
  const opener = useRef<HTMLElement | null>(null);
  return (
    // vaul 1.1.2 cancels Radix's open auto-focus unless autoFocus is set, and then never traps focus (C-1).
    <Drawer open={open} onOpenChange={onOpenChange} defaultOpen={defaultOpen} autoFocus>
      {trigger ? <DrawerTrigger asChild>{trigger}</DrawerTrigger> : null}
      <DrawerContent
        className={cn("rounded-t-lg bg-surface-raised text-ink shadow-sheet", className)}
        // Radix links the description itself; without one, opt out explicitly.
        {...(description ? {} : { "aria-describedby": undefined })}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          const target = opener.current;
          opener.current = null;
          // With a trigger, Radix focuses it. Without one, go back to the opener if it is still on screen.
          if (trigger || !target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-2.5 mb-1 h-[5px] w-11 shrink-0 rounded-full bg-line" />
        <div className="flex shrink-0 items-center gap-2 pr-2 pl-5">
          <DrawerTitle className="m-0 flex-1 text-[20px] leading-[1.3] font-bold">{title}</DrawerTitle>
          <DrawerClose asChild>
            <IconButton icon={X} label={t.close} />
          </DrawerClose>
        </div>
        {description ? (
          <DrawerDescription className="m-0 px-5 text-small">{description}</DrawerDescription>
        ) : null}
        <div className="min-h-0 flex-1 overflow-auto px-5 pt-1 pb-5">{children}</div>
        {footer ? (
          <div className="grid shrink-0 gap-2.5 border-t border-line px-5 pt-3 pb-[max(18px,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
