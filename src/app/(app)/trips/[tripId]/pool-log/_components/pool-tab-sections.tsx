// SUC-102 slice 2: the sections the กองกลาง tab adds around the Pool log. Server-safe (no "use client").
import { HandCoins, Plus, Wallet } from "lucide-react";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings";
import { useLocale, useStrings } from "@/strings/use-strings";
import { SideTile } from "../../side-expenses/_components/side-mark";

export type PoolRound = {
  collectionId: string;
  /** "เก็บเงินรอบที่ 1", or the name the Trip creator gave it. */
  name: string;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** As the Trip home's Collection: exempt Members are left out of both. */
  paidCount: number;
  memberCount: number;
  /** The Collection page. */
  href: string;
};

/**
 * "รอบเก็บเงิน": one row per Collection, in due order, each opening its Collection. The head link to a
 * new Collection is for whoever the Trip home offers it to (`newHref` left out: nobody else gets it).
 */
export function PoolRounds({ rounds, newHref }: { rounds: PoolRound[]; newHref?: string }) {
  const t = useStrings().poolLog.rounds;
  const locale = useLocale();
  return (
    <Section title={t.title} link={newHref ? { href: newHref, label: t.newRound, icon: Plus, named: true } : undefined}>
      {rounds.length === 0 ? (
        <p className="m-0 mt-1 text-[15px] leading-[1.5] text-ink-muted">{t.empty}</p>
      ) : (
        <List>
          {rounds.map((round) => (
            <ListRow
              key={round.collectionId}
              href={round.href}
              lead={<RowIcon icon={Wallet} direction="in" />}
              title={format(t.row, { name: round.name, date: formatDate(round.dueDate, locale) })}
              sub={format(t.paid, { paid: round.paidCount, count: round.memberCount })}
            />
          ))}
        </List>
      )}
    </Section>
  );
}

/**
 * "นอกกองกลาง": the money that never touches the Pool wallet. Side expenses (จ่ายแยก) with their count,
 * and the viewer's own Advances (สำรองจ่าย), each opening its list.
 */
export function OutsidePool({ sideCount, sideHref, advancesHref }: { sideCount: number; sideHref: string; advancesHref: string }) {
  const t = useStrings().poolLog.outside;
  return (
    <Section title={t.title}>
      <List>
        <ListRow href={sideHref} lead={<SideTile />} title={t.side.title} sub={format(t.side.sub, { count: sideCount })} />
        <ListRow href={advancesHref} lead={<RowIcon icon={HandCoins} />} title={t.advances.title} sub={t.advances.sub} />
      </List>
    </Section>
  );
}
