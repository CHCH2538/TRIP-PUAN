import Link from "next/link";
import { ArrowUpRight, ReceiptText } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { memberName } from "./pool-log-list";
import type { PoolOwedBox } from "./types";
import { useStrings } from "@/strings/use-strings";

/**
 * SUC-84: the way into the take-back, for the Money holder's own box only. `ready`: the link opens the
 * sheet. `empty`: the Pool wallet holds nothing to take, so the button is off and says why. `started`: the
 * Settlement has begun, so there is no button, only the line saying the rest is in the settle-up transfers.
 */
export type TakeBackBox = { state: "ready"; href: string } | { state: "empty" } | { state: "started" };

/**
 * SUC-84 (ADR 0009 sections 2 and 4): "กองกลางติดเงิน{name}", one box per Member the Pool wallet owes for
 * their own-money costs. It names the Member who paid, never the role, so it still names them after the
 * role has moved on. A second line says plainly how many of those costs have no Receipt. Every Member sees
 * it; only the Money holder's own box has the take-back button (`takeBack`), and no one else's.
 */
export function PoolOwed({ owed, takeBack, className }: { owed: PoolOwedBox[]; takeBack?: TakeBackBox; className?: string }) {
  const t = useStrings().poolLog;
  if (owed.length === 0) return null;
  return (
    <ul className={cn("m-0 grid list-none gap-2 p-0", className)}>
      {owed.map((box) => {
        // The button is only in the box of the Money holder who is looking at it.
        const mine = takeBack && box.isHolder && box.member.isViewer ? takeBack : null;
        return (
          <li key={box.member.memberId} className="border-l-4 border-sun bg-surface px-3 py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="m-0 text-[15px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">
                  {format(t.owed.title, { name: memberName(box.member, t) })}
                </p>
                <p className="m-0 text-small text-ink-muted">
                  {format(mine ? t.owed.holderCosts : t.owed.costs, { count: box.costCount })}
                  {box.isHolder ? "" : ` · ${t.owed.notHolder}`}
                </p>
                {box.noReceiptCount > 0 ? (
                  <p className="m-0 mt-1 flex items-center gap-1.5 text-[14px] leading-[1.35] font-semibold">
                    <Icon icon={ReceiptText} size={16} />
                    {format(t.owed.noReceipt, { count: box.noReceiptCount })}
                  </p>
                ) : null}
              </div>
              <Amount satang={box.satang} size="sm" />
            </div>
            {mine?.state === "ready" ? (
              <Link href={mine.href} scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }), "mt-2")}>
                <Icon icon={ArrowUpRight} />
                {t.owed.takeBack}
              </Link>
            ) : null}
            {mine?.state === "empty" ? (
              <>
                <Button type="button" variant="secondary" block disabled icon={ArrowUpRight} className="mt-2">
                  {t.owed.takeBack}
                </Button>
                <p className="m-0 mt-1 text-small text-ink-muted">{t.owed.takeBackNone}</p>
              </>
            ) : null}
            {mine?.state === "started" ? <p className="m-0 mt-2 text-small font-semibold">{t.owed.settlementStarted}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
