import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import type { Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { balanceWord } from "../[tripId]/balance/[memberId]/_components/balance-word";
import { useStrings } from "@/strings/use-strings";

export type LeftMemberBannerProps = {
  /**
   * The viewer's own Balance (+ owed, − owes), or null when nothing is recorded for them. Only shown
   * with `balanceHref`: their Balance screen shows it already.
   */
  balanceSatang?: Satang | null;
  /** As BalanceSummaryRow.hasShares: false shows the amount alone, with no sign and no word. */
  hasShares?: boolean;
  /** Their Balance breakdown. Leave out on that screen itself: the banner then has no Balance row. */
  balanceHref?: string;
  className?: string;
};

/**
 * SUC-26: the top of every Trip screen for a Left member. Says the Trip is view-only for them and
 * that their money still counts, then their own Balance one tap away. Sun, like the Archived banner:
 * nothing is wrong and nothing is lost. Square, like every Banner. Not a live region: it is the
 * screen's state on arrival, not news. On their Balance screen (no `balanceHref`) the hero under it is
 * sun already, so the banner is an ink outline instead: two sun blocks stacked read as one heavy slab.
 */
export function LeftMemberBanner({ balanceSatang = null, hasShares = true, balanceHref, className }: LeftMemberBannerProps) {
  const b = useStrings().leftMember.banner;
  return (
    <div
      className={cn(
        "flex items-start gap-3 px-4 py-3.5",
        balanceHref ? "bg-sun text-on-sun" : "border-2 border-ink bg-surface-raised text-ink",
        className,
      )}
    >
      <Icon icon={LogOut} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[15px] leading-[1.35] font-bold">{b.title}</p>
        <p className="m-0 text-[14px] leading-[1.45] font-medium text-pretty">{b.body}</p>
        {balanceHref ? (
          <Link
            href={balanceHref}
            className="group/bal mt-2.5 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 border-2 border-current px-3 py-1.5 text-inherit no-underline"
          >
            <span className="min-w-0 flex-1 text-[15px] leading-[1.3] font-bold group-hover/bal:underline group-hover/bal:underline-offset-3">
              {b.balance}
            </span>
            <span className="flex items-center gap-1">
              <BalanceValue satang={balanceSatang} hasShares={hasShares} />
              <Icon icon={ChevronRight} size={18} className="shrink-0" />
            </span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** The figure with its word, as on the Members list: never the sign or colour alone. */
function BalanceValue({ satang, hasShares }: { satang: Satang | null; hasShares: boolean }) {
  const t = useStrings();
  if (satang === null) return <span className="text-small font-semibold">{t.leftMember.banner.nothingRecorded}</span>;
  if (!hasShares && satang >= 0) return <Amount satang={satang} size="inline" className="text-[15px] font-bold" />;
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <Amount satang={satang} size="inline" plus className="text-[15px] font-bold" />
      <span className="text-[13px] font-semibold">{t.balance.word[balanceWord(satang)]}</span>
    </span>
  );
}
