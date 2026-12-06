// Server-safe (no "use client"). The Side expense rows, the list screen and the Trip home section.
import Link from "next/link";
import { HandCoins, Lock, Plus } from "lucide-react";
import { Amount, Icon, List, ListRow, Section, TopBar, buttonVariants } from "@/components/tp";
import { formatBaht } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";
import { memberLabel } from "../../expenses/_components/expense-format";
import { DayHeading, ResultBlock } from "../../pool-log/_components/day-group";
import { SideNote, SideTile } from "./side-mark";
import type { SideExpenseRowData } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

type Strings = ReturnType<typeof getStrings>["sideExpenses"];

const join = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" · ");

/** What the row means for the viewer, in words: ได้คืน ฿1,600, ส่วนของฉัน ฿400 or ไม่ได้หาร. */
function viewerLine(row: SideExpenseRowData, t: Strings["list"]["row"]): { text: string; strong: boolean } {
  switch (row.forViewer.role) {
    case "paid":
      return { text: format(t.owedToMe, { amount: formatBaht(row.forViewer.owedBackSatang) }), strong: true };
    case "share":
      return { text: format(t.mine, { amount: formatBaht(row.forViewer.satang) }), strong: true };
    case "none":
      return { text: t.notIn, strong: false };
  }
}

export type SideExpenseRowProps = {
  row: SideExpenseRowData;
  /** Compact lists (the Trip home) have no day headings, so the day leads the second line. */
  showDay?: boolean;
  /** On the link: a sheet it opens hands focus back. */
  id?: string;
};

/**
 * One Side expense: the outlined quarter-circle tile (Pool money has solid tiles), what it was, who
 * paid and how many share it, then the whole amount and what it means for the viewer in words.
 */
export function SideExpenseRow({ row, showDay, id }: SideExpenseRowProps) {
  const locale = useLocale();
  const t = useStrings().sideExpenses.list.row;
  const mine = viewerLine(row, t);
  const day = showDay ? formatDate(row.spentOn, locale) : null;
  return (
    <ListRow
      id={id}
      href={row.href}
      chevron
      lead={<SideTile />}
      title={row.title}
      sub={join(
        day,
        format(t.paidBy, { name: memberLabel(row.paidBy) }),
        format(t.split, { count: row.shareCount }),
        row.isEdited && t.edited,
      )}
      end={
        <>
          <Amount satang={row.satang} size="sm" />
          <span className={cn("text-small", mine.strong ? "font-semibold text-ink" : "text-ink-muted")}>{mine.text}</span>
        </>
      }
    />
  );
}

/** Splits rows (already newest first) by their spentOn day, keeping their order. */
function groupBySpentOn(rows: SideExpenseRowData[]): Array<{ day: string; rows: SideExpenseRowData[] }> {
  const groups: Array<{ day: string; rows: SideExpenseRowData[] }> = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.day === row.spentOn) last.rows.push(row);
    else groups.push({ day: row.spentOn, rows: [row] });
  }
  return groups;
}

export type SideExpensesScreenProps = {
  /** Newest first (spentOn, then recorded time), this page only. */
  rows: SideExpenseRowData[];
  /** "/trips/<tripId>". */
  backHref: string;
  /** Any Member, while the Trip isn't Closed: opens the form sheet (`?side=new`). Leave out when Closed. */
  addHref?: string;
  /** The Trip is Closed: read-only, with a lock line. */
  closed?: boolean;
  /** "ดูเพิ่ม" for the next page. Leave out on the last page. */
  moreHref?: string;
};

/** The id on the add link, for the form sheet's `openerId`. */
export const SIDE_ADD_ID = "side-expense-add";

/**
 * SUC-23: every Side expense of the Trip, for every Member. Its own screen, reached from the Trip
 * home's "จ่ายแยก" section; never part of the Pool log. Grouped by the day it was paid.
 */
export function SideExpensesScreen({ rows, backHref, addHref, closed, moreHref }: SideExpensesScreenProps) {
  const t = useStrings().sideExpenses.list;
  const canAdd = Boolean(addHref) && !closed;
  const add = canAdd ? (
    <Link id={SIDE_ADD_ID} href={addHref!} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
      <Icon icon={Plus} />
      <span>{t.add}</span>
    </Link>
  ) : null;

  return (
    <div>
      <TopBar title={t.title} backHref={backHref} />
      <SideNote className="mt-2" />
      {closed ? (
        <p className="m-0 mt-3 flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={Lock} size={16} />
          {t.locked}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <ResultBlock
          icon={HandCoins}
          title={closed ? t.emptyClosed.title : t.empty.title}
          body={closed ? t.emptyClosed.body : t.empty.body}
          action={add}
        />
      ) : (
        <>
          {add ? <p className="m-0 mt-space-4">{add}</p> : null}
          {groupBySpentOn(rows).map((group) => (
            <section key={group.day}>
              <DayHeading day={group.day} />
              <List>
                {group.rows.map((row) => (
                  <SideExpenseRow key={row.sideExpenseId} row={row} />
                ))}
              </List>
            </section>
          ))}
          {moreHref ? (
            <Link href={moreHref} scroll={false} className={cn(buttonVariants({ variant: "secondary", block: true }), "mt-space-5")}>
              {t.more}
            </Link>
          ) : null}
        </>
      )}
    </div>
  );
}

export type SideExpensesSectionProps = {
  /** Up to 3, newest first, chosen by the server. */
  rows: SideExpenseRowData[];
  /** The list screen. */
  listHref: string;
  /** Any Member, while the Trip isn't Closed: the list screen with the form open (`?side=new`). */
  addHref?: string;
};

/**
 * The Trip home's "จ่ายแยก" section (pass it as TripHome's `sideExpensesSlot`). The head links to the
 * list; the latest rows carry their day; one round "บันทึกจ่ายแยก" under them while the Trip is open.
 */
export function SideExpensesSection({ rows, listHref, addHref }: SideExpensesSectionProps) {
  const t = useStrings().sideExpenses.section;
  return (
    <Section title={t.title} link={{ href: listHref, label: t.all }}>
      {rows.length === 0 ? (
        <p className="m-0 mt-3 text-[15px] leading-[1.5] text-ink-muted">{t.empty}</p>
      ) : (
        <List>
          {rows.map((row) => (
            <SideExpenseRow key={row.sideExpenseId} row={row} showDay />
          ))}
        </List>
      )}
      {addHref ? (
        <p className="m-0 mt-3">
          <Link href={addHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={Plus} />
            <span>{t.add}</span>
          </Link>
        </p>
      ) : null}
    </Section>
  );
}
