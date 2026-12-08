import Link from "next/link";
import { Plus } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { formatBaht, type Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { useStrings } from "@/strings/use-strings";

export type ShortfallBannerProps = {
  shortfallSatang: Satang;
  /** The Money holder's name; the body says they covered it with their own money for now. */
  moneyHolderName: string;
  /** Trip creator and Money holder only: "เก็บเงินเพิ่ม" opens a new Collection prefilled with the Shortfall (`?topUp=1`). Leave out for everyone else. */
  topUpHref?: string;
  className?: string;
};

/**
 * The Shortfall: more was spent than collected. The action sits on the Banner's tomato, outside its
 * status region. Shared by the Trip home and the กองกลาง tab (SUC-102 slice 3 takes it off the home).
 */
export function ShortfallBanner({ shortfallSatang, moneyHolderName, topUpHref, className }: ShortfallBannerProps) {
  const t = useStrings().tripHome;
  return (
    <div className={cn("bg-tomato text-on-tomato", className)}>
      <Banner
        title={format(t.banner.shortfallTitle, { amount: formatBaht(shortfallSatang) })}
        body={format(t.banner.shortfallBody, { holder: moneyHolderName })}
      />
      {topUpHref ? (
        <div className="px-4 pb-3.5 pl-12">
          <Link href={topUpHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={Plus} size={18} />
            <span>{t.banner.topUp}</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
