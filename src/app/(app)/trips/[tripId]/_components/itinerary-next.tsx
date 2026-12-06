import Link from "next/link";
import { Plus } from "lucide-react";
import { Icon, List, ListRow, Section, buttonVariants } from "@/components/tp";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import type { ItineraryItem } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

export type ItineraryNextProps = {
  /** Up to 3, chosen by the server. Empty shows "ยังไม่มีกำหนดการ". */
  items: ItineraryItem[];
  /** The full Itinerary. Without it there is no "ดูทั้งหมด". */
  href?: string;
  /** Trip creator only: the Itinerary's add sheet (`…/itinerary?item=new`), offered while nothing is planned. */
  addHref?: string;
};

/** The next few Itinerary items: day ("วันนี้" or "3 เม.ย."), time, title and note. */
export function ItineraryNext({ items, href, addHref }: ItineraryNextProps) {
  const locale = useLocale();
  const t = useStrings().tripHome.itinerary;
  const empty = items.length === 0;
  return (
    <Section title={t.title} link={href && !(empty && addHref) ? { href, label: t.all } : undefined}>
      {empty ? (
        <>
          <p className="m-0 mt-3 text-[15px] leading-[1.5] text-ink-muted">{addHref ? t.emptyCreator : t.empty}</p>
          {addHref ? (
            <Link href={addHref} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
              <Icon icon={Plus} size={18} />
              {t.add}
            </Link>
          ) : null}
        </>
      ) : (
        <List>
          {items.slice(0, 3).map((item) => (
            <ListRow
              key={item.itemId}
              lead={
                <span className="grid w-16 shrink-0 border-r-2 border-ink pr-2 text-left">
                  <span className="text-[13px] leading-[1.3] font-semibold">
                    {item.isToday ? t.today : formatDate(item.date, locale)}
                  </span>
                  {item.time ? <span className="font-display text-[15px] leading-[1.3] font-bold tabular-nums">{item.time}</span> : null}
                </span>
              }
              title={<span className="[overflow-wrap:anywhere]">{item.title}</span>}
              sub={item.note ? <span className="line-clamp-1 [overflow-wrap:anywhere]">{item.note}</span> : undefined}
            />
          ))}
        </List>
      )}
    </Section>
  );
}
