import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export type ResultStateProps = {
  /** The glyph's icon (Link, Lock, Check). Decorative: the title carries the meaning. */
  icon: LucideIcon;
  title: ReactNode;
  /** What happened, and what to do next. */
  body?: ReactNode;
  /** error: a tomato disc behind the square (a dead link, a failed load). Default: a sun disc. */
  tone?: "default" | "error";
  /**
   * line: an outlined square (default). solid: an ink square, for something done (Trip created).
   * dash: a dashed round shape with a square behind it, for waiting on someone.
   */
  glyph?: "line" | "solid" | "dash";
  /** Heading level: h1 when the result is the whole screen. */
  as?: "h1" | "h2";
  /**
   * The one way on: a Button, or a Link styled with buttonVariants. When the result is given flex-1
   * (a whole screen), the action sits at the bottom, in thumb reach.
   */
  action?: ReactNode;
  className?: string;
};

/**
 * A full-screen outcome with one way on (S05 invite invalid or Trip closed, S19, S20): the glyph,
 * a title, a short body and one action. The glyph mixes shapes: a round disc behind a square.
 */
export function ResultState({
  icon,
  title,
  body,
  tone = "default",
  glyph = "line",
  as: Heading = "h2",
  action,
  className,
}: ResultStateProps) {
  const dash = glyph === "dash";
  return (
    <div className={cn("flex flex-col items-center gap-1.5 px-2 pt-9 pb-2 text-center", className)}>
      <span aria-hidden="true" className="relative block h-[100px] w-28">
        <i
          className={cn(
            "absolute",
            dash ? "top-1.5 right-1 size-11" : "top-0 right-1 size-[60px] rounded-full",
            tone === "error" ? "bg-tomato" : "bg-sun",
          )}
        />
        <b
          className={cn(
            "absolute bottom-0 left-2.5 grid size-[76px] place-items-center border-ink",
            glyph === "solid" ? "border-2 bg-ink text-surface" : "bg-surface",
            glyph === "line" && "border-2",
            dash && "rounded-full border-[2.5px] border-dashed",
          )}
        >
          <Icon icon={icon} size={36} strokeWidth={2.5} />
        </b>
      </span>
      <Heading className="m-0 mt-2.5 text-[22px] leading-[1.3] font-bold">{title}</Heading>
      {/* text-pretty: no word left alone on the last line (A-41). Thai has no spaces, so a string can also
          hold a word joiner (U+2060) where a line must not break inside a compound word. */}
      {body ? <p className="m-0 max-w-[30ch] text-body text-pretty text-ink-muted">{body}</p> : null}
      {/* -mx-2: out of the words' own side padding, so the button lines up with every other screen's. */}
      {action ? <div className="-mx-2 mt-auto grid self-stretch pt-space-6">{action}</div> : null}
    </div>
  );
}
