import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, HandCoins } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { bangkokDay } from "@/domain/thai-date";
import { formatDate } from "@/domain/dates";
import { hasOwnCollectionName } from "@/domain/collection-name";
import { format, getStrings } from "@/strings";
import { ReceiptMarkedTitle } from "../../expenses/_components/receipt-mark";
import { DayHeading, groupByDay } from "./day-group";
import { ENTRY_DIRECTION, type PoolLogMemberRef, type PoolLogRowEntry } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

type Strings = ReturnType<typeof getStrings>;

/** "นุ่น" or "นุ่น (ฉัน)". */
export function memberName(member: PoolLogMemberRef, t: Strings["poolLog"]): string {
  return member.isViewer ? format(t.viewer, { name: member.displayName }) : member.displayName;
}

/** A Collection's own name, only when it is not the default "เก็บเงินรอบที่ n" (SUC-30: in any language). */
export function customCollectionName(collection: { collectionNumber: number; name: string }): string | null {
  return hasOwnCollectionName(collection.name, collection.collectionNumber) ? collection.name : null;
}

const join = (...parts: Array<string | null | false | undefined>) => parts.filter(Boolean).join(" · ");

export type PoolLogRowProps = {
  entry: PoolLogRowEntry;
  /** Compact lists have no day headings, so the day leads the second line. */
  showDay?: boolean;
};

/** One movement: tile (round in, square out), who and what, the signed amount and its direction in words. */
export function PoolLogRow({ entry, showDay }: PoolLogRowProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.poolLog;
  // SUC-84: an own-money cost moves no money, so it has no direction.
  const direction = entry.kind === "ownMoneyCost" ? null : ENTRY_DIRECTION[entry.kind];
  const day = showDay ? formatDate(bangkokDay(entry.at), locale) : null;

  let title: ReactNode;
  let sub: string;
  switch (entry.kind) {
    case "collectionPayment": {
      title = format(t.row.payment, { name: memberName(entry.member, t), number: entry.collection.collectionNumber });
      const by =
        entry.via === "slip"
          ? format(t.row.slip, { name: entry.confirmedByName })
          : join(format(t.row.manual, { name: entry.confirmedByName }), entry.method && t.method[entry.method]);
      sub = join(day, customCollectionName(entry.collection), by, entry.isEdited && t.row.edited, entry.isVoided && strings.voidPayment.voided);
      break;
    }
    case "poolExpense": {
      // "อาหาร · หาร 6 คน".
      title = <ReceiptMarkedTitle missing={Boolean(entry.isIncomplete)}>{entry.title}</ReceiptMarkedTitle>;
      sub = join(day, entry.category.name, format(t.row.split, { count: entry.shareCount }), entry.isEdited && t.row.edited);
      break;
    }
    case "advancePayback": {
      // "คืนเงินสำรองจ่ายให้บีม" / "“ค่าน้ำแข็ง” · โอน": who got it back, then what it was for and how.
      title = format(t.row.advancePayback, { name: memberName(entry.member, t) });
      sub = join(day, format(t.row.advancePaybackFor, { title: entry.title }), entry.method && t.method[entry.method], entry.isEdited && t.row.edited);
      break;
    }
    case "takeBack": {
      // "แพร เอาเงินคืนจากกองกลาง": one row per take-back, however many costs it covers (SUC-84).
      title = format(t.row.takeBack, { name: memberName(entry.member, t) });
      sub = join(day);
      break;
    }
    case "ownMoneyCost": {
      // "รายจ่ายเงินตัวเอง": the title, then "อาหาร · แพร จ่ายเงินตัวเอง · หาร 6 คน". The pill says there is no Receipt.
      title = <ReceiptMarkedTitle missing={entry.hasNoReceipt} label={t.row.noReceipt}>{entry.title}</ReceiptMarkedTitle>;
      sub = join(day, entry.category.name, format(t.row.ownMoneyBy, { name: memberName(entry.payer, t) }), format(t.row.split, { count: entry.shareCount }), entry.isEdited && t.row.edited);
      break;
    }
    default: {
      // A new kind (SUC-23) must be rendered here before it compiles.
      const unhandled: never = entry;
      throw new Error(`Unknown Pool log entry: ${String((unhandled as { kind: unknown }).kind)}`);
    }
  }

  // An own-money cost is shown plain, with no sign: it is neither money in nor money out.
  const amount =
    direction === null ? (
      <Amount satang={entry.satang} size="sm" />
    ) : (
      <Amount satang={direction === "in" ? entry.satang : -entry.satang} plus={direction === "in"} size="sm" />
    );
  // SUC-56 M5: a voided payment stays in the list, its amount struck through; the second line says why.
  const isVoided = entry.kind === "collectionPayment" && entry.isVoided;

  return (
    <ListRow
      href={entry.href}
      chevron={Boolean(entry.href)}
      lead={<RowIcon icon={direction === null ? HandCoins : direction === "in" ? ArrowDownLeft : ArrowUpRight} direction={direction ?? "out"} />}
      title={title}
      sub={sub}
      end={
        <>
          {isVoided ? <del className="text-ink-muted decoration-2">{amount}</del> : amount}
          <span className="text-small text-ink-muted">{direction === null ? t.row.ownMoneyEnd : direction === "in" ? t.row.in : t.row.out}</span>
        </>
      }
    />
  );
}

export type PoolLogListProps = {
  /** Newest first, as the server sorted them. */
  entries: PoolLogRowEntry[];
  /** "day": a heading per Bangkok day (the Pool log). "none": one list, the day in each row (compact). */
  grouping?: "day" | "none";
};

/** The Pool log's rows. Renders nothing when there are none: the screen shows the empty state. */
export function PoolLogList({ entries, grouping = "day" }: PoolLogListProps) {
  if (entries.length === 0) return null;
  if (grouping === "none") {
    return (
      <List>
        {entries.map((entry) => (
          <PoolLogRow key={entry.entryId} entry={entry} showDay />
        ))}
      </List>
    );
  }
  return (
    <div>
      {groupByDay(entries).map((group) => (
        <section key={group.day}>
          <DayHeading day={group.day} />
          <List>
            {group.items.map((entry) => (
              <PoolLogRow key={entry.entryId} entry={entry} />
            ))}
          </List>
        </section>
      ))}
    </div>
  );
}
