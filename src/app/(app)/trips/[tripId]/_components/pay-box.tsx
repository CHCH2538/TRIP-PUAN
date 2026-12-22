import Link from "next/link";
import { Check } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { useStrings } from "@/strings/use-strings";
import { payPath, type PayItems } from "./pay-items";
import { PayRowList } from "./pay-rows";
import type { HomePhase } from "./types";

// SUC-102 B1: "ที่ต้องจ่าย" on ของฉัน. What the viewer owes now, from payItems (the same model as the pay screen),
// with one button: one row opens that item's own screen, two or more open the pay screen.

export type PayBoxProps = {
  items: PayItems;
  phase: HomePhase;
  tripId: string;
  moneyHolderName: string;
  /** No Collection yet, for a viewer who cannot start one: the box says whom it waits for. */
  waitForCollection?: boolean;
};

export function PayBox({ items, phase, tripId, moneyHolderName, waitForCollection = false }: PayBoxProps) {
  const strings = useStrings();
  const t = strings.payScreen;
  const settling = phase === "settling";
  const { rows, primary, target, later, totalSatang, holderChanging } = items;
  const empty = rows.length === 0 && !holderChanging && !waitForCollection;
  const amount = formatBaht(totalSatang);
  // The only thing to pay is a rejected Slip: the action is to send a new one.
  const resend = primary?.kind === "collection" && primary.state === "rejected" && target === primary.href;
  const label = resend ? strings.tripHome.collections.resend : format(settling ? t.box.transfer : t.box.pay, { amount });

  return (
    <section
      aria-labelledby="pay-box-title"
      // Settling: the Settlement's own section follows with its ink rule, so the box leaves its bottom one out.
      className={cn("mt-space-5 border-ink bg-surface-raised px-4 py-4", settling ? "border-t-2" : "border-y-2")}
    >
      <h2 id="pay-box-title" className="m-0 text-[16px] leading-[1.35] font-bold">
        {settling ? t.box.titleSettling : t.box.title}
      </h2>
      {totalSatang > 0 ? <Amount satang={totalSatang} size="lg" className="mt-1 block" /> : null}

      {empty ? (
        <div className="mt-3 flex items-center gap-3">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-sun text-on-sun">
            <Icon icon={Check} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] leading-[1.35] font-semibold">{t.empty.title}</span>
            {settling ? null : <span className="block text-small text-ink-muted">{t.empty.body}</span>}
          </span>
        </div>
      ) : null}

      {waitForCollection ? <p className="m-0 mt-2 text-[15px] leading-[1.5] text-ink-muted">{strings.tripHome.collections.empty.wait}</p> : null}

      {holderChanging ? (
        <Banner variant="info" title={strings.pay.holderChangingTitle} body={strings.pay.holderChangingBody} className="mt-3" />
      ) : null}

      {rows.length > 0 ? (
        <div className="mt-2">
          <PayRowList rows={rows} moneyHolderName={moneyHolderName} viewOnly={items.viewOnly} />
        </div>
      ) : null}

      {primary && target ? (
        <Link href={target} className={`${buttonVariants({ block: true })} mt-space-4`}>
          {label}
        </Link>
      ) : null}

      {later.rows.length > 0 ? (
        <Link href={payPath(tripId)} className="mt-space-4 block text-small text-ink-muted underline underline-offset-3">
          {format(t.box.later, { amount: formatBaht(later.satang) })}
        </Link>
      ) : null}
    </section>
  );
}
