"use client";

import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export type SwitchRowProps = {
  label: ReactNode;
  /** What the switch means as it stands now, read out when it changes. */
  help?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
};

/**
 * One on/off choice: its words on the left, a round switch on the right. The whole row is the button. On is
 * an ink track with a sun knob and a tick, off an outline with a plain knob, so the state never rests on colour alone.
 */
export function SwitchRow({ label, help, checked, onCheckedChange, className }: SwitchRowProps) {
  const helpId = useId();
  return (
    <div className={className}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={help ? helpId : undefined}
        onClick={() => onCheckedChange(!checked)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-left font-[inherit] text-inherit"
      >
        <span className="text-label">{label}</span>
        <span
          aria-hidden="true"
          className={cn("flex h-8 w-14 shrink-0 items-center rounded-full border-2 border-ink p-0.5 transition-colors", checked ? "bg-ink" : "bg-transparent")}
        >
          <span
            className={cn(
              "grid size-6 place-items-center rounded-full transition-transform motion-reduce:transition-none",
              checked ? "translate-x-6 bg-sun text-on-sun" : "bg-ink-muted",
            )}
          >
            {checked ? <Icon icon={Check} size={16} strokeWidth={3} /> : null}
          </span>
        </span>
      </button>
      {help ? (
        <p id={helpId} aria-live="polite" className="m-0 text-small text-pretty text-ink-muted">
          {help}
        </p>
      ) : null}
    </div>
  );
}
