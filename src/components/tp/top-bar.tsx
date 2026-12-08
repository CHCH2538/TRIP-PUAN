import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { format } from "@/strings/format";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type TopBarProps = {
  title: ReactNode;
  /** Where back goes. Omit on a flow's first screen. */
  backHref?: string;
  /** Back inside one screen, such as the previous step of a multi-step form. Used when there is no backHref. */
  onBack?: () => void;
  /** A trailing icon button. */
  trailing?: ReactNode;
  /** Multi-step flows: square segments plus "ขั้นที่ 2 จาก 3 · <label>". */
  steps?: { current: number; total: number; label?: string };
  /** The screen title is the page's h1. */
  as?: "h1" | "h2";
  className?: string;
};

/** The header of every screen that isn't the Trip home: back, title, optional trailing action. */
export function TopBar({ title, backHref, onBack, trailing, steps, as: Heading = "h1", className }: TopBarProps) {
  const t = useText("tp", thTp);
  const hasBack = Boolean(backHref || onBack);
  return (
    <div className={className}>
      <div className={cn("flex min-h-[52px] items-center gap-2", hasBack && "-ml-0.5 py-1.5")}>
        {backHref ? (
          <IconButton href={backHref} icon={ArrowLeft} label={t.back} variant="solid" />
        ) : onBack ? (
          <IconButton icon={ArrowLeft} label={t.back} onClick={onBack} variant="solid" />
        ) : null}
        <Heading className="m-0 min-w-0 flex-1 text-heading">{title}</Heading>
        {trailing}
      </div>
      {steps ? (
        <>
          <div aria-hidden="true" className="flex gap-1.5">
            {Array.from({ length: steps.total }, (_, i) => (
              <i key={i} className={cn("h-1.5 flex-1", i < steps.current ? "bg-ink" : "bg-line")} />
            ))}
          </div>
          <p className="m-0 mt-2 text-small text-ink-muted">
            {format(t.steps, { current: steps.current, total: steps.total })}
            {steps.label ? ` · ${steps.label}` : null}
          </p>
        </>
      ) : null}
    </div>
  );
}
