// A server component (client leaves only: Avatar). The record link takes a function prop, so keep
// it out of "use client" files; a client parent would need a plain href base instead.
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownToLine, CalendarX2, Check, Lock, Pencil, Trash2 } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { PoolHero } from "@/components/tp/pool-hero";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import type { TripThemeProp } from "@/components/tp/trip-style";
import { formatBaht, type Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";
import { bangkokDay } from "@/domain/thai-date";
import { formatDate } from "@/domain/dates";
import { SlipEye } from "../../../_components/slip-eye";
import { LeftPill } from "../../../../_components/left-pill";
import { SavedToast } from "./saved-toast";
import type { CollectionMemberRow, CollectionSummary, PaymentStatus } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";
import type { Locale } from "@/strings/locale";

export type CollectionDetailProps = {
  summary: CollectionSummary;
  /**
   * The Trip's stored colour key, for the Pool hero. The real page has no Trip-colour wrapper, so
   * it must pass this; leave it out only inside a wrapper that already set tripStyle().
   */
  theme?: TripThemeProp;
  /** In Trip order. Shown grouped: unpaid, partial, waiting, paid, then exempt. */
  members: CollectionMemberRow[];
  /** Trip creator or Money holder: shows "บันทึกเอง" on unpaid and partial rows. */
  canRecord: boolean;
  /** S08 created: shows the share prompt around `shareSlot`. */
  justCreated?: boolean;
  /** Dev's client share button (LIFF shareTargetPicker). Without it there is no share UI. */
  shareSlot?: ReactNode;
  /** Opens the record sheet for a Member (a route or a query). */
  recordHref?: (memberId: string) => string;
  /**
   * Trip creator or Money holder only (canManage). `lowerHref` only for the Trip creator before the
   * Settlement (SUC-106): without it there is no row. `deleteHref` only while delete is allowed
   * (canDelete: nobody has paid or sent a Slip); without it the delete row shows, disabled, with why.
   */
  manage?: {
    editHref: string;
    lowerHref?: string;
    deleteHref?: string;
    /** SUC-109: the Trip creator, on a month of a monthly plan with months still to come. Without it there is no row. */
    stopPlan?: { href: string; futureMonths: number };
  };
  /**
   * After a payment is recorded by hand (`?recorded=<memberId>`): that Member's name, the amount
   * just recorded and what they still owe. Shows the "saved" toast once, then clears the query.
   */
  recordedToast?: { displayName: string; amountSatang: Satang; remainingSatang: Satang };
  /** After the Trip creator lowers an amount (`?lowered=`, SUC-106): the one line, already worded. Shows once. */
  loweredToast?: string;
  /** The page pins the viewer's PayBar to the bottom: the toast then sits above it, not over it. */
  hasPayBar?: boolean;
};

/** Element IDs of the links that open S08's sheets, so closing a sheet can hand focus back. */
export const openerId = {
  record: (memberId: string) => `record-${memberId}`,
  edit: "collection-edit",
  lower: "collection-lower",
  delete: "collection-delete",
  stopPlan: "collection-stop-plan",
};

/** Unpaid Members first: that is what people open this screen to check. */
const GROUP_ORDER: readonly PaymentStatus[] = ["unpaid", "partial", "waiting", "paid", "exempt"];

type Strings = ReturnType<typeof getStrings>["collections"]["detail"];

/** How a payment was confirmed: "ยืนยันสลิปแล้ว 3 ม.ค." or "แพรบันทึกเอง 16 ม.ค. · เงินสด". */
function confirmedLine(member: CollectionMemberRow, t: Strings, locale: Locale): string | null {
  const date = member.confirmedAt ? formatDate(bangkokDay(member.confirmedAt), locale) : "";
  if (member.paidVia === "slip") return format(t.sub.slip, { date }).trim();
  if (member.paidVia === "manual") {
    const who = format(t.sub.manual, { name: member.recordedByName ?? "", date }).trim();
    return member.method ? `${who} · ${t.method[member.method]}` : who;
  }
  return null;
}

/** "นุ่น (ฉัน)", "แพร · คนถือเงิน", as in ui-v1 S08. */
function rowTitle(member: CollectionMemberRow, t: Strings): string {
  let title = member.displayName;
  if (member.isViewer) title = format(t.viewer, { name: title });
  if (member.isMoneyHolder) title = format(t.moneyHolder, { name: title });
  return title;
}

const join = (...parts: Array<string | null | false>) => parts.filter(Boolean).join(" · ");

/** SUC-117: only on a paid row. A part-paid Member's Slips open from the Pool log, one per payment. */
const hasEye = (member: CollectionMemberRow) => member.status === "paid" && Boolean(member.slipSrcs?.length);

function MemberRow({
  member,
  isOverdue,
  recordHref,
  hasEyes,
  t,
}: {
  member: CollectionMemberRow;
  isOverdue: boolean;
  recordHref?: (memberId: string) => string;
  /** SUC-117: a row of this section has a Slip's eye, so every row keeps its slot and the pills line up. */
  hasEyes: boolean;
  t: Strings;
}) {
  const locale = useLocale();
  const owes = formatBaht(member.remainingSatang);
  let sub: string | null = null;
  let end: ReactNode = null;
  // "บันทึกเอง": only on rows that still owe and have no Slip waiting (unpaid, partial).
  const record = recordHref ? (
    <Link
      id={openerId.record(member.memberId)}
      href={recordHref(member.memberId)}
      aria-label={format(t.recordFor, { name: member.displayName })}
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
    >
      {t.record}
    </Link>
  ) : null;

  switch (member.status) {
    case "unpaid":
      if (record) {
        sub = format(isOverdue ? t.sub.overdueOwes : t.sub.unpaidOwes, { amount: owes });
        end = record;
      } else {
        sub = isOverdue ? t.sub.overdue : t.sub.unpaid;
        end = <Pill variant={isOverdue ? "alert" : "unpaid"}>{format(t.pill.owes, { amount: owes })}</Pill>;
      }
      break;
    case "partial":
      sub = join(format(t.sub.received, { amount: formatBaht(member.paidSatang) }), confirmedLine(member, t, locale));
      // The pill stays, with the button under it: the Money holder records the rest.
      end = (
        <>
          <Pill variant="unpaid">{format(t.pill.left, { amount: owes })}</Pill>
          {record}
        </>
      );
      break;
    case "waiting":
      sub = join(member.paidSatang > 0 && format(t.sub.received, { amount: formatBaht(member.paidSatang) }), t.sub.waiting);
      end = <Pill variant="wait">{t.pill.waiting}</Pill>;
      break;
    case "paid": {
      const over = member.paidSatang - member.owedSatang;
      sub = join(confirmedLine(member, t, locale), over > 0 && format(t.sub.over, { amount: formatBaht(over) }));
      end = <Pill variant="paid">{t.pill.paid}</Pill>;
      break;
    }
    case "exempt":
      // The section heading says it: "ไม่ต้องจ่ายรอบนี้". Only money already paid (lowered to ฿0 after, SUC-106) adds a line.
      if (member.paidSatang > 0) sub = format(t.sub.over, { amount: formatBaht(member.paidSatang) });
      break;
  }

  return (
    <ListRow
      lead={
        <Avatar
          name={member.displayName}
          status={member.status === "paid" ? "paid" : member.status === "exempt" ? undefined : "unpaid"}
        />
      }
      title={
        member.isLeft ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {rowTitle(member, t)}
            {/* A space so a screen reader says the name and the pill as two words; flex hides it. */}{" "}
            <LeftPill />
          </span>
        ) : (
          rowTitle(member, t)
        )
      }
      sub={sub || undefined}
      end={end}
      trail={hasEyes ? hasEye(member) ? <SlipEye srcs={member.slipSrcs!} name={member.displayName} /> : "empty" : undefined}
    />
  );
}

/** The delete row's tile: tomato, so it reads as the destructive one next to the edit row (icon and words say it too). */
function DangerIcon() {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-tomato text-on-tomato">
      <Icon icon={Trash2} />
    </span>
  );
}

/** S08 manage: edit the name and due date, or delete while nothing is paid. */
function ManageSection({ manage, t }: { manage: NonNullable<CollectionDetailProps["manage"]>; t: Strings["manage"] }) {
  return (
    <Section title={t.title}>
      <List>
        <ListRow id={openerId.edit} lead={<RowIcon icon={Pencil} />} title={t.edit} href={manage.editHref} chevron />
        {manage.lowerHref ? (
          <ListRow id={openerId.lower} lead={<RowIcon icon={ArrowDownToLine} />} title={t.lower} sub={t.lowerSub} href={manage.lowerHref} chevron />
        ) : null}
        {manage.deleteHref ? (
          <ListRow id={openerId.delete} lead={<DangerIcon />} title={t.delete} sub={t.deleteOk} href={manage.deleteHref} chevron />
        ) : (
          // Not a link: says why, with a lock (as S16 does for a Member who can't be removed).
          <ListRow
            lead={<RowIcon icon={Lock} />}
            title={<span className="text-ink-muted">{t.delete}</span>}
            sub={t.deleteBlocked}
          />
        )}
        {manage.stopPlan ? (
          <ListRow
            id={openerId.stopPlan}
            lead={<RowIcon icon={CalendarX2} />}
            title={t.stopPlan}
            sub={format(t.stopPlanSub, { count: manage.stopPlan.futureMonths })}
            href={manage.stopPlan.href}
            chevron
          />
        ) : null}
      </List>
    </Section>
  );
}

/** S08: one Collection. Who has paid, who has not, and (for the Trip creator or Money holder) recording by hand. */
export function CollectionDetail({
  summary,
  theme,
  members,
  canRecord,
  justCreated,
  shareSlot,
  recordHref,
  manage,
  recordedToast,
  loweredToast,
  hasPayBar,
}: CollectionDetailProps) {
  const locale = useLocale();
  const t = useStrings().collections.detail;
  const recordT = useStrings().collections.record;
  const due = formatDate(summary.dueDate, locale);
  const unpaidCount = summary.memberCount - summary.paidCount;

  // "฿10,000 ต่อคน" only when everyone who pays owes the same.
  const owing = members.filter((m) => m.status !== "exempt").map((m) => m.owedSatang);
  const same = owing.length > 0 && owing.every((satang) => satang === owing[0]) ? owing[0] : undefined;
  const label = join(same !== undefined && format(t.perMember, { amount: formatBaht(same) }), format(t.due, { date: due }));
  const progressText = format(t.progress, {
    amount: formatBaht(summary.collectedSatang),
    total: formatBaht(summary.totalSatang),
  });
  const overdueDays = summary.overdueDays ?? 0;

  return (
    <div>
      {summary.isOverdue && unpaidCount > 0 ? (
        <Banner
          title={overdueDays > 0 ? format(t.overdueTitle, { days: overdueDays }) : t.overdueTitleToday}
          body={format(t.overdueBody, { date: due, count: unpaidCount })}
          className="mb-4"
        />
      ) : null}

      <PoolHero
        theme={theme}
        label={label}
        satang={summary.collectedSatang}
        progress={{
          value: summary.totalSatang > 0 ? (summary.collectedSatang / summary.totalSatang) * 100 : 0,
          label: progressText,
        }}
        sub={format(t.collected, {
          total: formatBaht(summary.totalSatang),
          paid: summary.paidCount,
          count: summary.memberCount,
        })}
      />

      {justCreated && shareSlot ? (
        <div className="mt-4 grid gap-3">
          <Banner
            variant="info"
            icon={Check}
            title={format(t.createdTitle, { number: summary.collectionNumber })}
            body={t.createdBody}
          />
          {shareSlot}
        </div>
      ) : null}

      {GROUP_ORDER.map((status) => {
        const rows = members.filter((m) => m.status === status);
        if (rows.length === 0) return null;
        return (
          <Section key={status} title={format(t.sections[status], { count: rows.length })}>
            <List>
              {rows.map((member) => (
                <MemberRow
                  key={member.memberId}
                  member={member}
                  isOverdue={summary.isOverdue}
                  recordHref={canRecord ? recordHref : undefined}
                  hasEyes={rows.some(hasEye)}
                  t={t}
                />
              ))}
            </List>
          </Section>
        );
      })}

      {manage ? <ManageSection manage={manage} t={t.manage} /> : null}

      {recordedToast ? (
        <SavedToast
          abovePayBar={hasPayBar}
          message={format(recordedToast.remainingSatang > 0 ? recordT.doneLeft : recordT.done, {
            name: recordedToast.displayName,
            amount: formatBaht(recordedToast.amountSatang),
            left: formatBaht(recordedToast.remainingSatang),
          })}
        />
      ) : loweredToast ? (
        <SavedToast abovePayBar={hasPayBar} message={loweredToast} />
      ) : null}
    </div>
  );
}
