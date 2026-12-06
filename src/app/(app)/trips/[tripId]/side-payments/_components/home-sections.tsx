import { Wallet } from "lucide-react";
import { Amount, Avatar, List, ListRow, RowIcon, Section } from "@/components/tp";
import { formatBaht, type Satang } from "@/domain/money";
import { format } from "@/strings";
import { useStrings } from "@/strings/use-strings";

/**
 * SUC-85 on the Trip home (before the Settlement starts): the row into the choose screen, and the sections
 * for payments waiting on the viewer's confirm. Both are plain links; the screens do the moves.
 */

/** "จ่ายแยกที่ฉันต้องคืน": how many bills the viewer owes and the total. */
export function SidePaymentsOweRow({ count, satang, href }: { count: number; satang: Satang; href: string }) {
  const t = useStrings().sidePayments;
  return (
    <List className="mt-space-4">
      <ListRow
        href={href}
        chevron
        lead={<RowIcon icon={Wallet} />}
        title={t.title}
        sub={format(t.rowSub, { n: count, amount: formatBaht(satang) })}
      />
    </List>
  );
}

export type AwaitingRow = {
  paymentId: string;
  href: string;
  senderName: string;
  /** Set when the viewer confirms for a Name-only receiver: the receiver's name. */
  receiverName?: string;
  itemCount: number;
  satang: Satang;
};

/**
 * "รอคุณยืนยัน": sent payments the viewer receives. Another section, "รอคุณยืนยันแทน", for the ones they
 * confirm for a Name-only receiver (the Settlement's words and row title).
 */
export function SidePaymentsAwaiting({ mine, onBehalf }: { mine: AwaitingRow[]; onBehalf: AwaitingRow[] }) {
  const strings = useStrings();
  const t = strings.sidePayments.confirm;
  const row = (x: AwaitingRow) => (
    <ListRow
      key={x.paymentId}
      href={x.href}
      chevron
      lead={<Avatar name={x.senderName} />}
      title={x.receiverName ? format(strings.settlement.list.from, { from: x.senderName, to: x.receiverName }) : format(t.rowTitle, { name: x.senderName })}
      sub={format(t.rowSub, { n: x.itemCount })}
      end={<Amount satang={x.satang} size="sm" />}
    />
  );
  return (
    <>
      {mine.length > 0 ? (
        <Section title={t.section}>
          <List>{mine.map(row)}</List>
        </Section>
      ) : null}
      {onBehalf.length > 0 ? (
        <Section title={strings.settlement.section.waitingForYou}>
          <List>{onBehalf.map(row)}</List>
        </Section>
      ) : null}
    </>
  );
}
