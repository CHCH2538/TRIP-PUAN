import type { ReactNode } from "react";
import { ArrowRight, Ban, Trash2 } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { Reason } from "@/components/tp/reason";
import { ViaAppLabel } from "@/components/tp/via-app-label";
import { formatBaht } from "@/domain/money";
import { bangkokDay } from "@/domain/thai-date";
import { dateLabel, formatDate, formatDateRange, formatTime } from "@/domain/dates";
import { format, getStrings, type Strings as AllStrings } from "@/strings";
import { customCollectionName, memberName } from "../../_components/pool-log-list";
import type { ChangeEntry, ChangeField, ChangeSubject } from "../../_components/types";
import { useLocale, useStrings } from "@/strings/use-strings";
import type { Locale } from "@/strings/locale";

type Strings = ReturnType<typeof getStrings>["poolLog"];

type CollectionSubject = Extract<ChangeSubject, { collection: unknown }>;

/** "เก็บเงินรอบที่ 2": the number names a Collection everywhere, its own name goes in the second line. */
const collectionLabel = (subject: CollectionSubject, t: Strings) =>
  format(t.history.collection, { number: subject.collection.collectionNumber });

type TripDatesChange = Extract<Extract<ChangeSubject, { kind: "tripDetails" }>["change"], { detail: "dates" }>;

/**
 * A Trip's old and new dates (SUC-79), as the Trip tiles show them: "3–7 เม.ย.". Once the change touches
 * more than one year, every day carries its year, so a move to next year doesn't read as no change.
 */
function tripDatesSides(change: TripDatesChange, locale: Locale): { old: string; new: string } {
  const days = [change.before.startDate, change.before.endDate, change.after.startDate, change.after.endDate];
  const oneYear = new Set(days.map((day) => day.slice(0, 4))).size === 1;
  const withYear = (day: string) => dateLabel(day, locale) ?? day;
  const text = ({ startDate, endDate }: TripDatesChange["before"]) =>
    oneYear ? formatDateRange(startDate, endDate, locale) : startDate === endDate ? withYear(startDate) : `${withYear(startDate)} – ${withYear(endDate)}`;
  return { old: text(change.before), new: text(change.after) };
}

/**
 * SUC-85: a Side payment's line. When the actor is the sender or the receiver, that Member is not named twice;
 * an actor who is neither is acting for a Name-only receiver (SUC-82), and the line says so.
 */
function sidePaymentTitle(subject: Extract<ChangeSubject, { kind: "sidePayment" }>, actor: string, actorId: string, t: Strings): string {
  const s = t.history.sidePayment;
  const sender = memberName(subject.sender, t);
  const receiver = memberName(subject.receiver, t);
  const amount = formatBaht(subject.satang);
  const values = { actor, sender, receiver, amount, n: subject.count };
  const forReceiver = actorId !== subject.sender.memberId && actorId !== subject.receiver.memberId;
  switch (subject.event) {
    case "created":
      return format(s.created, values);
    case "sent":
      return format(s.sent, values);
    case "sentUndone":
      return format(s.sentUndone, values);
    case "notReceived":
      return format(forReceiver ? s.notReceivedOnBehalf : s.notReceived, values);
    case "confirmed":
      if (!subject.onBehalf) return format(s.confirmed, values);
      return subject.sole
        ? format(t.history.transfer.soloClose, values)
        : format(t.history.transfer.receivedOnBehalf, { ...values, payer: sender });
    case "cancelled":
      return format(forReceiver ? s.cancelledOnBehalf : actorId === subject.sender.memberId ? s.cancelledBySender : s.cancelledByReceiver, values);
  }
}

/** "แพร ยืนยันสลิปของนุ่น", "ต้น แก้ไขเก็บเงินรอบที่ 2": who, the verb, and what. */
export function changeTitle(change: ChangeEntry, t: Strings, v: AllStrings["voidPayment"], locale: Locale): string {
  const actor = memberName(change.actor, t);
  const { subject } = change;
  // Only a payment is ever voided (SUC-56 M5); anything else would read as removed.
  const action = change.action === "void" ? "delete" : change.action;
  switch (subject.kind) {
    case "collectionPayment": {
      const member = memberName(subject.member, t);
      const template =
        change.action === "void"
          ? v.history.title
          : action === "create"
            ? subject.via === "slip"
              ? t.history.payment.createSlip
              : t.history.payment.createManual
            : t.history.payment[action];
      return format(template, { actor, member });
    }
    case "collection": {
      // SUC-106: an edit that changed only amounts is the Trip creator lowering them. A new Collection is a
      // "create" (its fields are the same shape), so it is never titled "lowered".
      const lowered =
        change.action === "edit" && change.fields.length > 0 && change.fields.every((f) => f.field === "amount" || f.field === "memberAmount");
      return format(t.history.collectionChange[lowered ? "lower" : action], { actor, collection: collectionLabel(subject, t) });
    }
    case "poolExpense":
      return format(t.history.expense[action], { actor, title: subject.title });
    case "ownMoneyCost": {
      const o = t.history.ownMoneyCost;
      const template = subject.payer ? o[`${action}For`] : o[action];
      return format(template, { actor, title: subject.title, payer: subject.payer ? memberName(subject.payer, t) : "" });
    }
    case "takeBack":
      return format(t.history.takeBack.create, { actor, amount: formatBaht(subject.satang) });
    case "member":
      return format(t.history.member[action === "delete" ? "delete" : "create"], { actor, member: memberName(subject.member, t) });
    case "memberJoined":
      return format(t.history.member.joined, { member: memberName(subject.member, t) });
    case "holderRequest":
      return format(t.history.holderRequest.cancelled, { member: memberName(subject.member, t) });
    case "inviteLink":
      return format(action === "create" ? t.history.inviteLink.create : t.history.inviteLink.turnOff, { actor });
    case "slip":
      return format(t.history.slip.reject, { actor, member: memberName(subject.member, t) });
    case "settlementTransfer":
      return action === "create"
        ? format(t.history.transfer.sent, { actor, member: memberName(subject.member, t) })
        : format(t.history.transfer.sentUndone, { actor, receiver: memberName(subject.member, t) });
    case "settlementReceivedOnBehalf": {
      const receiver = memberName(subject.member, t);
      return subject.sole
        ? format(t.history.transfer.soloClose, { actor, receiver })
        : format(t.history.transfer.receivedOnBehalf, { actor, receiver, payer: memberName(subject.payer, t), amount: formatBaht(subject.satang) });
    }
    case "sidePayment":
      return sidePaymentTitle(subject, actor, change.actor.memberId, t);
    case "sidePaymentsCancelled":
      return format(t.history.sidePayment.allCancelled, { count: subject.count });
    case "tripDetails": {
      const { change: changed } = subject;
      if (changed.detail === "dates") return format(t.history.tripDetails.dates, { actor, ...tripDatesSides(changed, locale) });
      return format(t.history.tripDetails[changed.detail], { actor, old: changed.before, new: changed.after });
    }
    case "itineraryItem":
      return format(action === "edit" ? t.history.itineraryItem.edit : t.history.itineraryItem.delete, { actor, title: subject.title });
  }
}

/** "การจ่ายของกาย · เก็บเงินรอบที่ 1" or "เก็บเงินรอบที่ 2": what one record's history is about. */
export function subjectLabel(subject: ChangeSubject, t: Strings): string {
  switch (subject.kind) {
    case "collectionPayment":
      return format(t.history.payment.subject, { member: memberName(subject.member, t), collection: collectionLabel(subject, t) });
    case "collection":
      return collectionLabel(subject, t);
    case "poolExpense":
      return format(t.history.expense.subject, { title: subject.title });
    case "member":
    case "memberJoined":
      return memberName(subject.member, t);
    case "ownMoneyCost":
      return format(t.history.ownMoneyCost.subject, { title: subject.title });
    case "takeBack":
      return format(t.history.takeBack.subject, { amount: formatBaht(subject.satang) });
    case "holderRequest":
      return t.history.holderRequest.subject;
    case "inviteLink":
      return t.history.inviteLink.subject;
    case "slip":
      return format(t.history.slip.subject, { member: memberName(subject.member, t) });
    case "settlementTransfer":
    case "settlementReceivedOnBehalf":
      return format(t.history.transfer.subject, { member: memberName(subject.member, t) });
    case "sidePayment":
      return format(t.history.sidePayment.subject, { sender: memberName(subject.sender, t), receiver: memberName(subject.receiver, t) });
    case "sidePaymentsCancelled":
      return format(t.history.sidePayment.allCancelled, { count: subject.count });
    case "tripDetails":
      return t.history.tripDetails.subject;
    case "itineraryItem":
      return format(t.history.itineraryItem.subject, { title: subject.title });
  }
}

function fieldLabel(field: ChangeField, subject: ChangeSubject, t: Strings): string {
  switch (field.field) {
    case "amount":
      return subject.kind === "collection" ? t.history.fields.amountPerMember : t.history.fields.amount;
    case "memberAmount":
      return format(t.history.fields.memberAmount, { name: memberName(field.member, t) });
    default:
      return t.history.fields[field.field];
  }
}

/** One side of a field, for the eye (node) and for screen readers (text). */
function side(field: ChangeField, value: "before" | "after", t: Strings, locale: Locale): { node: ReactNode; text: string } | null {
  switch (field.field) {
    case "amount":
    case "memberAmount": {
      const satang = field[value];
      if (satang === undefined) return null;
      // SUC-106: lowered to ฿0, a Member has nothing to pay: "฿0 (ไม่ต้องจ่าย)", for the eye and for screen readers.
      if (field.field === "memberAmount" && value === "after" && satang === 0) {
        return {
          node: (
            <>
              <Amount satang={satang} size="inline" /> {t.history.nothingToPay}
            </>
          ),
          text: `${formatBaht(satang)} ${t.history.nothingToPay}`,
        };
      }
      return { node: <Amount satang={satang} size="inline" />, text: formatBaht(satang) };
    }
    case "receivedDate":
    case "dueDate":
    case "spentOn":
    case "itemDate": {
      const day = field[value];
      if (!day) return null;
      const text = formatDate(day, locale);
      return { node: text, text };
    }
    case "method": {
      const method = field[value];
      if (!method) return null;
      const text = t.method[method];
      return { node: text, text };
    }
    case "name":
    case "note":
    case "title":
    case "itemTime":
    case "mapUrl":
    case "category": {
      const text = field[value];
      if (!text) return null;
      return { node: text, text };
    }
    case "chargedTo": {
      const names = field[value];
      if (!names || names.length === 0) return null;
      const text = names === "all" ? t.history.chargedAll : names.join(t.history.nameSeparator);
      return { node: text, text };
    }
  }
}

function FieldLine({ change, field, t }: { change: ChangeEntry; field: ChangeField; t: Strings }) {
  const v = useStrings().voidPayment;
  const label = fieldLabel(field, change.subject, t);
  const blank = { node: t.history.blank, text: t.history.blank };
  const locale = useLocale();
  const before = side(field, "before", t, locale);
  const after = side(field, "after", t, locale);
  let shown: ReactNode;
  let spoken: string;

  if (change.action === "edit") {
    const b = before ?? blank;
    const a = after ?? blank;
    shown = (
      <>
        <del className="text-ink-muted decoration-2">{b.node}</del>
        <Icon icon={ArrowRight} size={16} className="mx-1.5 inline align-[-3px]" />
        <ins className="font-semibold no-underline">{a.node}</ins>
      </>
    );
    spoken = format(t.history.sr.edit, { field: label, before: b.text, after: a.text });
  } else if (change.action === "delete" || change.action === "void") {
    const b = before ?? blank;
    shown = <del className="text-ink-muted decoration-2">{b.node}</del>;
    spoken = format(change.action === "void" ? v.history.sr : t.history.sr.delete, { field: label, value: b.text });
  } else {
    const a = after ?? blank;
    shown = <span className="font-semibold">{a.node}</span>;
    spoken = `${label} ${a.text}`;
  }

  return (
    <li>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="flex flex-wrap gap-x-2">
        <span className="text-ink-muted">{label}</span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{shown}</span>
      </span>
    </li>
  );
}

export type ChangeRowProps = {
  change: ChangeEntry;
  /** The Bangkok day of the group heading above it: the row then shows only the time. */
  day?: string;
};

/**
 * One change: the actor's blobatar, who did what, when, and each field before → after. A delete
 * carries a "ลบแล้ว" pill; create and edit say it in the verb. Nothing here can be pressed.
 */
export function ChangeRow({ change, day }: ChangeRowProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.poolLog;
  const custom = "collection" in change.subject ? customCollectionName(change.subject.collection) : null;
  const sub = [custom, formatTime(change.at, day ?? bangkokDay(change.at), locale)].filter(Boolean).join(" · ");

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
      <Avatar name={change.actor.displayName} size="md" />
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="m-0 min-w-0 text-[16px] leading-[1.35] font-semibold">{changeTitle(change, t, strings.voidPayment, locale)}</p>
          {change.action === "delete" ? (
            <Pill variant="line" icon={Trash2} className="shrink-0">
              {t.history.deleted}
            </Pill>
          ) : change.action === "void" ? (
            <Pill variant="line" icon={Ban} className="shrink-0">
              {strings.voidPayment.voided}
            </Pill>
          ) : null}
        </div>
        {/* SUC-90: "ผ่าน {host}" after the time when the change came through a connected AI app. */}
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-ink-muted">
          <span>{sub}</span>
          {change.via ? <ViaAppLabel host={change.via} /> : null}
        </p>
        {change.fields.length > 0 ? (
          <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-[14px] leading-[1.45]">
            {change.fields.map((field, i) => (
              <FieldLine key={`${field.field}-${i}`} change={change} field={field} t={t} />
            ))}
          </ul>
        ) : null}
        {change.reason ? (
          <Reason
            name={change.actor.displayName}
            text={change.reason}
            heading={format(t.history.reasonFrom, { name: change.actor.displayName })}
            className="mt-2.5"
          />
        ) : null}
      </div>
    </li>
  );
}
