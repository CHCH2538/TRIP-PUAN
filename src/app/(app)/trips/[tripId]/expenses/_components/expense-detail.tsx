// A server component (client leaves only: Avatar). S13 Expense detail, approved state only: in
// Stage 2 a Pool expense needs no approval. Waiting and rejected arrive with Advances (SUC-22).
import Link from "next/link";
import type { ReactNode } from "react";
import { Check, History, Pencil, Trash2 } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import type { Satang } from "@/domain/money";
import { formatDate, formatTime } from "@/domain/dates";
import { format } from "@/strings";
import { LeftPill } from "../../../_components/left-pill";
import { categoryIcon, memberLabel, perPersonText } from "./expense-format";
import type { ExpenseCategory, ExpenseMember } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

export type ExpenseDetailProps = {
  expense: {
    expenseId: string;
    title: string;
    satang: Satang;
    /** "YYYY-MM-DD". */
    spentOn: string;
    category: ExpenseCategory;
    note?: string;
    recordedBy: ExpenseMember;
    /** ISO timestamp. */
    recordedAt: string;
    /** Shows the "แก้ไขแล้ว" pill. */
    isEdited: boolean;
    /** Trip order. Each Member's share is a record fact, shown to every Member. */
    shares: { member: ExpenseMember; satang: Satang }[];
    /** True only while the stored list still equals the Trip's Members now: "ทุกคน (6)". */
    chargedToAll: boolean;
  };
  /** Trip creator or Money holder, while the Trip isn't Closed. */
  manage?: { editHref: string; deleteHref: string };
  /** This expense's Change history (`?record=<expenseId>`). */
  historyHref: string;
  backHref: string;
  /** Reserved for SUC-21: the Receipt photo. */
  receiptSlot?: ReactNode;
};

const linkClass =
  "inline-flex min-h-11 items-center gap-1.5 text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4";

/** One label and value line, as ui-v1's kv rows: label muted on the left, value on the right. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-[11px] text-[15px] leading-[1.4] font-medium">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The delete row's tile: tomato, so it reads as the destructive one (icon and words say it too). */
function DangerIcon() {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-tomato text-on-tomato">
      <Icon icon={Trash2} />
    </span>
  );
}

/** S13: one Pool expense. What it was, how it was split and each Member's share; manage links for the creator or holder. */
export function ExpenseDetail({ expense, manage, historyHref, backHref, receiptSlot }: ExpenseDetailProps) {
  const locale = useLocale();
  const t = useStrings().expenses.detail;
  const count = expense.shares.length;
  const perPerson = count > 0 ? perPersonText(expense.shares.map((s) => ({ memberId: s.member.memberId, satang: s.satang }))) : null;
  // "" never matches a day, so the time always carries its day: "4 เม.ย. 12:40 น.".
  const recordedAt = formatTime(expense.recordedAt, "", locale);

  return (
    <div>
      <TopBar title={t.title} backHref={backHref} />

      <div className="mt-2 flex items-center gap-3">
        <RowIcon icon={categoryIcon(expense.category)} />
        <p className="m-0 text-[14px] leading-[1.4] font-semibold text-ink-muted">
          {t.fromPool} · {expense.category.name}
        </p>
      </div>
      <h2 className="m-0 mt-3 text-[24px] leading-[1.25] font-bold [overflow-wrap:anywhere]">{expense.title}</h2>
      <p className="m-0 mt-1.5">
        <Amount satang={expense.satang} size="lg" />
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Pill variant="paid" icon={Check}>
          {t.counted}
        </Pill>
        {/* Plain, like the status pill beside it: the History link below is the way in (SUC-73). */}
        {expense.isEdited ? <Pill icon={Pencil}>{t.edited}</Pill> : null}
      </div>

      <dl className="m-0 mt-4 border-t-2 border-ink">
        <Fact label={t.recordedBy}>{format(t.recordedByValue, { name: memberLabel(expense.recordedBy), time: recordedAt })}</Fact>
        <Fact label={t.spentOn}>{formatDate(expense.spentOn, locale)}</Fact>
        <Fact label={t.category}>{expense.category.name}</Fact>
        <Fact label={t.paidFrom}>{t.pool}</Fact>
        <Fact label={t.split}>{expense.chargedToAll
            ? format(t.splitAll, { count })
            : expense.shares.map((s) => s.member.displayName).join(t.nameSeparator)}</Fact>
        {perPerson ? <Fact label={t.perPerson}>{perPerson}</Fact> : null}
        {expense.note ? <Fact label={t.note}>{expense.note}</Fact> : null}
      </dl>

      {receiptSlot}

      <Section title={t.shares}>
        <List>
          {expense.shares.map(({ member, satang }) => (
            <ListRow
              key={member.memberId}
              lead={<Avatar name={member.displayName} still />}
              title={
                member.isLeft ? (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {memberLabel(member)}
                    {/* A space so a screen reader says the name and the pill as two words; flex hides it. */}{" "}
                    <LeftPill />
                  </span>
                ) : (
                  memberLabel(member)
                )
              }
              end={<Amount satang={satang} size="sm" />}
            />
          ))}
        </List>
      </Section>

      <p className="m-0 mt-2">
        <Link href={historyHref} className={linkClass}>
          <Icon icon={History} size={18} />
          {t.history}
        </Link>
      </p>

      {manage ? (
        <Section title={t.manage.title}>
          <List>
            <ListRow lead={<RowIcon icon={Pencil} />} title={t.manage.edit} href={manage.editHref} chevron />
            <ListRow lead={<DangerIcon />} title={t.manage.delete} sub={t.manage.deleteSub} href={manage.deleteHref} chevron />
          </List>
        </Section>
      ) : null}
    </div>
  );
}
