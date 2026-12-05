import Link from "next/link";
import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";
import { LinkPendingTurn, type LinkTurn } from "./link-pending-turn";

const base =
  "inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-inherit no-underline disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45";
/** The plain variant tints the 44px target on hover, and while pressed (a phone never hovers: SUC-74). */
const plainHover =
  "hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)] active:bg-[color-mix(in_srgb,currentColor_10%,transparent)] disabled:hover:bg-transparent disabled:active:bg-transparent aria-disabled:hover:bg-transparent aria-disabled:active:bg-transparent";
/**
 * SUC-66 (owner's pick B): a 40px solid ink disc inside the 44px target, so "back" reads as a button
 * and differs from LINE's own chevron above it. The tokens swap ink/surface in dark mode.
 */
const solidDisc =
  "grid size-10 place-items-center rounded-full bg-ink text-surface transition-transform duration-120 ease-out group-active/ib:scale-[0.92] motion-reduce:transition-none motion-reduce:group-active/ib:scale-100 motion-reduce:group-active/ib:opacity-80";

/**
 * The solid disc darkens on hover only while the button is enabled (set on the button, so no stacked groups),
 * and only on devices that really hover, so iOS doesn't leave the disc dark after a tap.
 */
const solidHover =
  "[@media(hover:hover)]:[&:not(:disabled):not([aria-disabled=true]):hover>span]:bg-[color-mix(in_srgb,var(--ink)_85%,var(--surface))]";

export type IconButtonVariant = "plain" | "solid";

type Common = {
  icon: LucideIcon;
  /** The accessible name: what the button does ("ย้อนกลับ", "ปิด"). */
  label: string;
  /** "plain" (default): a bare glyph. "solid": the disc used for back in TopBar (SUC-66). */
  variant?: IconButtonVariant;
};

function Glyph({ icon, variant }: { icon: LucideIcon; variant: IconButtonVariant }) {
  if (variant === "solid") {
    return (
      <span className={solidDisc}>
        <Icon icon={icon} strokeWidth={2.5} />
      </span>
    );
  }
  return <Icon icon={icon} />;
}

const classes = (variant: IconButtonVariant, ...extra: Array<string | false | undefined>) =>
  cn(base, variant === "solid" ? cn("group/ib", solidHover) : plainHover, ...extra);

export type IconButtonProps =
  | (Common & {
      href: string;
      /** Turn the icon while pressed and while the next screen loads (the settings gear: "notch"). */
      pendingTurn?: LinkTurn;
    } & Omit<ComponentProps<typeof Link>, "href" | "children">)
  | (Common & { href?: undefined } & Omit<ComponentProps<"button">, "children">);

/** A 44px round icon button. Always has an accessible name. */
export function IconButton(props: IconButtonProps) {
  if (props.href !== undefined) {
    const { icon, label, className, pendingTurn, variant = "plain", ...rest } = props;
    return (
      <Link aria-label={label} className={classes(variant, pendingTurn && "group", className)} {...rest}>
        {pendingTurn ? (
          <LinkPendingTurn turn={pendingTurn}>
            <Glyph icon={icon} variant={variant} />
          </LinkPendingTurn>
        ) : (
          <Glyph icon={icon} variant={variant} />
        )}
      </Link>
    );
  }
  const { icon, label, className, type = "button", variant = "plain", ...rest } = props;
  return (
    <button type={type} aria-label={label} className={classes(variant, className)} {...rest}>
      <Glyph icon={icon} variant={variant} />
    </button>
  );
}
