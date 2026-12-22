import type { ComponentProps, ReactNode } from "react";
import type { Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { Amount } from "./amount";
import { ProgressBar } from "./progress-bar";
import { tripStyle, type TripThemeProp } from "./trip-style";

export type PoolHeroProps = Omit<ComponentProps<"section">, "children"> & {
  /**
   * The Trip's stored colour key: "mint" or "mix-200-sod". Leave out to take the Trip colours that
   * tripStyle() already set on an ancestor (a Trip screen's wrapper).
   */
  theme?: TripThemeProp;
  /** "เงินกองกลาง" (the Pool wallet). */
  label: ReactNode;
  /**
   * The Pool wallet total: what the Pool wallet holds now, in integer satang. Not a Balance
   * (a Balance is one Member's position). The dev data layer computes it.
   */
  satang: Satang;
  /**
   * A progress bar at 72% width, e.g. a Collection's progress. `label` is the bar's short name
   * ("เก็บเงินเข้ากองกลาง"), not the `sub` line: the bar reads its own percentage (C-24).
   */
  progress?: { value: number; label: string };
  /** "เก็บแล้ว 4 จาก 6 คน" */
  sub?: ReactNode;
  /** Shows a + on a positive amount (a Member's Balance: "+฿1,080"). */
  plus?: boolean;
  /** Replaces the big amount with words ("ทุกคนเหลือ ฿0"). `satang` is then unused. */
  value?: ReactNode;
  /** One round secondary button under the figures, e.g. the Trip home's "เพิ่มรายจ่าย". */
  action?: ReactNode;
};

/**
 * The Pool wallet's one big number, on the Trip's own colour. One per screen.
 * Decor: an accent disc rising from the bottom-right and one outlined square (curve and straight).
 */
export function PoolHero({ theme, label, satang, progress, sub, plus, value, action, className, style, ...props }: PoolHeroProps) {
  return (
    <section
      className={cn("tp-on-trip relative isolate overflow-hidden bg-trip px-5 pt-[18px] pb-5 text-on-trip", className)}
      style={{ ...(theme ? tripStyle(theme) : {}), ...style }}
      {...props}
    >
      <span aria-hidden="true" className="absolute -right-12 -bottom-[84px] -z-10 size-[180px] rounded-full bg-trip-accent" />
      <span aria-hidden="true" className="absolute top-9 -right-3 -z-10 rotate-12 size-[34px] border-2 border-current opacity-55" />
      <p className="m-0 text-label">{label}</p>
      <p className="m-0 mt-2">
        {value !== undefined ? (
          <span className="text-[30px] leading-[1.2] font-bold [&_.tp-amt]:text-[1.15em]">{value}</span>
        ) : (
          <Amount satang={satang} size="lg" plus={plus} />
        )}
      </p>
      {progress ? (
        <ProgressBar
          value={progress.value}
          label={progress.label}
          className="mt-3.5 max-w-[72%] [--track:color-mix(in_srgb,currentColor_22%,transparent)]"
        />
      ) : null}
      {/* Ends 112px short: the accent disc reaches that far in, and the words must stay on the Trip's own colour. */}
      {sub ? <p className="m-0 mt-2.5 max-w-[calc(100%-112px)] text-[14px] leading-[1.4] font-medium text-pretty">{sub}</p> : null}
      {action ? <div className="mt-3.5">{action}</div> : null}
    </section>
  );
}
