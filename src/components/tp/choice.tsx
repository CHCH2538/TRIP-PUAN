"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Checkbox, RadioGroup } from "radix-ui";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export type ChoiceOption = {
  value: string;
  label: ReactNode;
  /** A second line (list layout). */
  sub?: ReactNode;
  /** An avatar or icon before the label (list layout). */
  lead?: ReactNode;
  disabled?: boolean;
};

type GroupLabel = { label: string; labelledBy?: undefined } | { label?: undefined; labelledBy: string };

type Layout = {
  /** grid: two per row (one of two; Members to include). list: one per row with a second line. */
  layout?: "grid" | "list";
  className?: string;
};

const groupClass = (layout: "grid" | "list") => cn("grid gap-2", layout === "grid" ? "grid-cols-2" : "grid-cols-1");

const choiceClass = cn(
  "group/choice flex min-h-[52px] w-full cursor-pointer items-center gap-2.5 border-2 border-ink bg-surface-raised px-3 py-2.5",
  "text-left text-[15px] leading-[1.3] font-semibold text-ink",
  "disabled:cursor-not-allowed disabled:opacity-45",
);

// The square tick box: empty outline, or sun-filled with a tick when chosen.
function CheckSquare() {
  return (
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center border-2 border-current group-data-[state=checked]/choice:border-sun group-data-[state=checked]/choice:bg-sun group-data-[state=checked]/choice:text-on-sun"
    >
      <Icon icon={Check} size={16} strokeWidth={3} className="invisible group-data-[state=checked]/choice:visible" />
    </span>
  );
}

function OptionText({ option, layout }: { option: ChoiceOption; layout: "grid" | "list" }) {
  return (
    <span className="min-w-0 flex-1">
      {option.label}
      {layout === "list" && option.sub ? (
        <span className="block text-small text-pretty opacity-85">{option.sub}</span>
      ) : null}
    </span>
  );
}

// The lead's own column, as wide as the small avatar: an option with an icon and one with an avatar start
// their words on one line.
function Lead({ children }: { children?: ReactNode }) {
  return children ? <span className="grid min-w-8 shrink-0 place-items-center">{children}</span> : null;
}

// segmented: short words in one row of round pills (a tone: สด, พาสเทล, เข้ม). Words never wrap.
const segmentClass = cn(
  "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-surface-raised px-1.5",
  "text-[14px] leading-none font-semibold whitespace-nowrap text-ink",
  "data-[state=checked]:bg-ink data-[state=checked]:text-surface disabled:cursor-not-allowed disabled:opacity-45",
);

export type RadioChoicesProps = GroupLabel &
  Omit<Layout, "layout"> & {
    /** grid: two per row. list: one per row with a second line. segmented: one row of round pills, label only. */
    layout?: "grid" | "list" | "segmented";
    options: ChoiceOption[];
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    name?: string;
    required?: boolean;
    /** The ID of the help or error text; `invalid` marks the group for an error (as CheckChoices). */
    describedBy?: string;
    invalid?: boolean;
  };

/**
 * React resets a form after every action, even one that returned errors, and a Radix radio group
 * answers the reset event by setting its first value again. A controlled group ignores that one
 * change, so the person's choice stays after an error. True only for the moment of a reset.
 */
function useFormResetGuard(root: RefObject<HTMLDivElement | null>) {
  const resetting = useRef(false);
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    // The document's capture phase runs before Radix's listener on the form itself.
    const onReset = (event: Event) => {
      if (event.target !== form) return;
      resetting.current = true;
      queueMicrotask(() => (resetting.current = false));
    };
    const doc = form.ownerDocument;
    doc.addEventListener("reset", onReset, { capture: true });
    return () => doc.removeEventListener("reset", onReset, { capture: true });
  }, [root]);
  return resetting;
}

/** Pick one. The chosen option fills with ink. Arrow keys move between options. */
export function RadioChoices({
  options,
  layout = "grid",
  label,
  labelledBy,
  className,
  describedBy,
  invalid,
  onValueChange,
  ...root
}: RadioChoicesProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const resetting = useFormResetGuard(rootRef);
  const isControlled = root.value !== undefined;
  const group = {
    ref: rootRef,
    "aria-label": label,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    "aria-invalid": invalid || undefined,
    onValueChange: (value: string) => {
      if (isControlled && resetting.current) return;
      onValueChange?.(value);
    },
    ...root,
  };
  if (layout === "segmented") {
    return (
      <RadioGroup.Root {...group} orientation="horizontal" className={cn("flex gap-2", className)}>
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            aria-describedby={describedBy}
            className={segmentClass}
          >
            {option.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    );
  }
  return (
    <RadioGroup.Root {...group} className={cn(groupClass(layout), className)}>
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          // On each radio too: focus lands on a radio, and the group's description is not always read.
          aria-describedby={describedBy}
          className={cn(choiceClass, "data-[state=checked]:bg-ink data-[state=checked]:text-surface")}
        >
          {layout === "list" ? <Lead>{option.lead}</Lead> : <CheckSquare />}
          <OptionText option={option} layout={layout} />
          {layout === "list" ? <CheckSquare /> : null}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export type CheckChoicesProps = GroupLabel &
  Layout & {
    options: ChoiceOption[];
    value: string[];
    onValueChange: (value: string[]) => void;
    /** The ID of the help or error text for every box; `invalid` marks them for an error. */
    describedBy?: string;
    invalid?: boolean;
  };

/** Pick any (Members to split with). Ticked options keep the surface and fill the square with sun. */
export function CheckChoices({ options, value, onValueChange, layout = "grid", label, labelledBy, className, describedBy, invalid }: CheckChoicesProps) {
  const toggle = (key: string, checked: boolean) =>
    onValueChange(checked ? [...value, key] : value.filter((v) => v !== key));
  return (
    <div role="group" aria-label={label} aria-labelledby={labelledBy} className={cn(groupClass(layout), className)}>
      {options.map((option) => (
        <Checkbox.Root
          key={option.value}
          checked={value.includes(option.value)}
          onCheckedChange={(checked) => toggle(option.value, checked === true)}
          disabled={option.disabled}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={choiceClass}
        >
          {layout === "list" ? <Lead>{option.lead}</Lead> : <CheckSquare />}
          <OptionText option={option} layout={layout} />
          {layout === "list" ? <CheckSquare /> : null}
        </Checkbox.Root>
      ))}
    </div>
  );
}
