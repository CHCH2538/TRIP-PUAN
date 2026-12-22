// No "use client": server components can render a Button with an `icon` (a component cannot cross
// into a client component). An inert (busy or disabled) button renders as type="button", so it never
// submits a form, even without JavaScript; the click guard only matters when there is an onClick.
import type { ComponentProps, MouseEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { buttonVariants, type ButtonVariants } from "./button-variants";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type ButtonProps = ComponentProps<"button"> &
  ButtonVariants & {
    /** Leading icon. */
    icon?: LucideIcon;
    /**
     * Pass `busy` (even `false`) on buttons that start work: it adds a polite status region that
     * announces `busyLabel` while busy. A busy button keeps focus but ignores presses.
     */
    busy?: boolean;
    /** Shown on the button and announced while busy. Defaults to "รอสักครู่…". */
    busyLabel?: string;
  };

export function Button({
  variant,
  size,
  block,
  icon,
  busy,
  busyLabel,
  disabled,
  className,
  children,
  onClick,
  type = "button",
  ...props
}: ButtonProps) {
  const inert = Boolean(busy || disabled);
  const busyDefault = useText("tp", thTp).busy;
  const label = busyLabel ?? busyDefault;

  // aria-disabled (not `disabled`) keeps a busy button focusable, so keyboard focus is not lost.
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (inert) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  const button = (
    <button
      type={inert ? "button" : type}
      aria-disabled={inert || undefined}
      aria-busy={busy || undefined}
      onClick={onClick ? handleClick : undefined}
      className={cn(buttonVariants({ variant, size, block }), disabled && !busy && "opacity-45", busy && "cursor-progress", className)}
      {...props}
    >
      {busy ? (
        <span
          aria-hidden="true"
          className="size-[18px] shrink-0 animate-spin rounded-full border-[2.5px] border-current border-r-transparent"
        />
      ) : null}
      {icon && !busy ? (
        // The icon sits in the label's own line, so a label on two lines keeps it next to its first word.
        <span className="text-center text-balance">
          <Icon icon={icon} className="mr-2 inline-block align-[calc(0.33em-10px)]" />
          {children}
        </span>
      ) : (
        <span className="text-center text-balance">{busy ? label : children}</span>
      )}
    </button>
  );

  if (busy === undefined) return button;
  return (
    <>
      {button}
      <span role="status" className="sr-only">
        {busy ? label : ""}
      </span>
    </>
  );
}
