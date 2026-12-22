// No state or effects: the Trip home, a Member's list and S14 render these on the server. `useText` is the
// session's language on either side (SUC-98, SUC-108); a page awaits getLocale() before it renders them.
import Link from "next/link";
import { Check, HandCoins } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { ADVANCE_PILL, payerLabel } from "./advance-format";
import type { AdvanceRowData, AdvanceState } from "./types";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

/** The state in a pill: "รออนุมัติ", "อนุมัติแล้ว", "คืนแล้วบางส่วน", "คืนเงินแล้ว", "ไม่อนุมัติ". */
export function AdvanceStatusPill({ state, className, ownMoney }: { state: AdvanceState; className?: string; ownMoney?: boolean }) {
  const t = useText("advances", thAdvances);
  const { variant, icon } = ADVANCE_PILL[state];
  // SUC-84: nobody approved an own-money cost, so no pill says "approved". It counts at once: "จ่ายเงินตัวเอง".
  if (ownMoney && state === "approved") {
    return (
      <Pill variant={variant} icon={HandCoins} className={className}>
        {t.detail.ownMoneyPill}
      </Pill>
    );
  }
  return (
    <Pill variant={variant} icon={icon} className={className}>
      {t.status[state]}
    </Pill>
  );
}

export type AdvanceRowProps = {
  advance: AdvanceRowData;
  /** The Advance detail. Leave out for a plain row. */
  href?: string;
  /** Lets a sheet this row opened hand focus back to it. */
  id?: string;
};

/**
 * One Advance in a list: the payer's avatar (it is their money, not the Pool wallet's), the title,
 * "สำรองจ่าย · บีม · หาร 6 คน", the amount and its state in words. A rejected one has its amount struck,
 * because it counts for nobody.
 */
export function AdvanceRow({ advance, href, id }: AdvanceRowProps) {
  const t = useText("advances", thAdvances);
  const rejected = advance.state === "rejected";
  return (
    <ListRow
      id={id}
      href={href}
      chevron={Boolean(href)}
      lead={<Avatar name={advance.paidBy.displayName} still />}
      title={advance.title}
      sub={
        <>
          {format(t.row.paidBy, { name: payerLabel(t, advance.paidBy) })} · {format(t.row.split, { count: advance.shareCount })}
          {/* The state on its own line under the words, not beside the amount: at 375px a pill there
              squeezes the title into three lines. Ink, so the pill keeps its own colours. */}
          <span className="mt-1 block text-ink">
            <AdvanceStatusPill state={advance.state} ownMoney={advance.ownMoney} />
          </span>
        </>
      }
      end={<Amount satang={advance.satang} size="sm" className={cn(rejected && "text-ink-muted line-through decoration-2")} />}
    />
  );
}

/**
 * The "who paid" switch, first in the S11 sheet and in the Advance sheet, for the Trip creator and the
 * Money holder (anyone else records only Advances). Two links, because each choice is its own sheet:
 * the current one is filled ink with a tick and `aria-current`, so it is never colour alone.
 */
export function PaidBySwitch({
  current,
  otherHref,
  holder,
}: {
  current: "pool" | "own";
  otherHref: string;
  /**
   * SUC-84: the viewer is the Money holder, whose own costs count at once. The choice reads "จ่ายจาก:
   * กองกลาง / เงินตัวเอง", and the own choice says what taking it back looks like for now.
   */
  holder?: { settlementStarted: boolean };
}) {
  const s = useText("advances", thAdvances);
  const t = holder ? s.paidFrom : s.paidBySwitch;
  const chip =
    "inline-flex min-h-[52px] items-center justify-center gap-1.5 border-2 border-ink px-3 py-1.5 text-center text-balance text-[14px] leading-[1.25] font-semibold no-underline";
  const option = (value: "pool" | "own") => {
    const label = value === "pool" ? t.pool : t.own;
    return value === current ? (
      <span aria-current="true" className={cn(chip, "bg-ink text-surface")}>
        <Icon icon={Check} size={16} strokeWidth={3} />
        {label}
      </span>
    ) : (
      <Link href={otherHref} replace scroll={false} className={cn(chip, "text-ink hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)]")}>
        {label}
      </Link>
    );
  };
  return (
    <div className="mt-2 grid gap-1.5">
      {/* The group carries the same words as its name: no fixed ID, so two switches never collide. */}
      <p aria-hidden="true" className="m-0 text-label">
        {t.label}
      </p>
      <div role="group" aria-label={t.label} className="grid grid-cols-2 gap-2">
        {option("pool")}
        {option("own")}
      </div>
      {holder ? (
        <p className="m-0 text-small text-ink-muted">
          {current === "pool" ? s.paidFrom.poolSub : holder.settlementStarted ? s.paidFrom.ownSubAfter : s.paidFrom.ownSubBefore}
        </p>
      ) : null}
    </div>
  );
}
