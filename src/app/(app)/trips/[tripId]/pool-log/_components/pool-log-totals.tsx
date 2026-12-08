import { TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { formatBaht, type Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import type { PoolLogTotals as Totals } from "./types";
import { useStrings } from "@/strings/use-strings";

export type PoolLogTotalsProps = { totals: Totals; className?: string };

/** Seven or more digits get a smaller size so three cells still fit side by side at 375px. */
const amountSize = (satang: Satang) => (formatBaht(satang).length > 8 ? "text-[13px]" : "text-[15px]");

function Cell({ label, satang, tone }: { label: string; satang: Satang; tone?: "pool" | "shortfall" }) {
  return (
    <div
      className={cn(
        "min-w-0 border-l-4 px-2 pt-2 pb-2.5",
        tone === "pool" ? "border-sun bg-sun text-on-sun" : tone === "shortfall" ? "border-tomato bg-tomato text-on-tomato" : "border-ink",
      )}
    >
      <dt className="m-0 mb-1 flex items-center gap-1 text-[13px] leading-[1.3] font-semibold">
        {tone === "shortfall" ? <Icon icon={TriangleAlert} size={14} strokeWidth={2.5} /> : null}
        {label}
      </dt>
      <dd className="m-0">
        <Amount satang={satang} size="sm" className={amountSize(satang)} />
      </dd>
    </div>
  );
}

/**
 * S12 sum3: money in, money out, and what the Pool wallet holds (sun). With a Shortfall the last cell
 * says "ขาด" with the amount, an alert icon and tomato fill, never colour alone. Straight boxes.
 */
export function PoolLogTotals({ totals, className }: PoolLogTotalsProps) {
  const t = useStrings().poolLog.totals;
  const short = totals.shortfallSatang > 0;
  return (
    <dl className={cn("m-0 grid grid-cols-3 gap-2", className)}>
      <Cell label={t.in} satang={totals.inSatang} />
      <Cell label={t.out} satang={totals.outSatang} />
      {short ? (
        <Cell label={t.shortfall} satang={totals.shortfallSatang} tone="shortfall" />
      ) : (
        <Cell label={t.left} satang={totals.poolSatang} tone="pool" />
      )}
    </dl>
  );
}
