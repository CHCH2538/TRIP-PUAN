// A server component (client leaves only: Avatar). SUC-23 Side expense detail: every Member sees it;
// only the Member who recorded it (the payer) gets edit and delete, and only while the Trip is open.
import Link from "next/link";
import type { ReactNode } from "react";
import { EyeOff, HandCoins, History, Lock, LogOut, Pencil, Trash2 } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { formatDate, formatTime } from "@/domain/dates";
import { format } from "@/strings";
import { memberLabel, perPersonText } from "../../expenses/_components/expense-format";
import { SideNote, SideTile } from "./side-mark";
import type { SideExpenseDetailData } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

export type SideExpenseDetailProps = {
  sideExpense: SideExpenseDetailData;
  /** The viewer recorded it and the Trip is open. `editHref` opens the form (`?edit=1`), `deleteHref` the confirm sheet (`?delete=1`). */
  manage?: { editHref: string; deleteHref: string };
  /** The Trip is Closed: no manage links, a lock line instead. */
  closed?: boolean;
  /** Its Change history. None yet (SUC-73): without it there is no history link and the pill is plain. */
  historyHref?: string;
  backHref: string;
  /**
   * SUC-85: where its shares stand in Side payments. A pill on a share whose payment is sent or confirmed; a lock
   * line while any share is in a payment (amount and split can't change); `cancelSlot`: the receiver's way to
   * cancel a payment that is not sent yet. Leave out when no payment has ever been chosen.
   */
  payments?: { lock: "pending" | "paid" | null; shares: Array<{ memberId: string; state: "to_pay" | "sent" | "confirmed" }> };
  cancelSlot?: ReactNode;
  /** SUC-113: on a no-pool Trip this is a รายจ่าย: nothing names the Pool wallet. */
  isNoPool?: boolean;
};

/** The ids on the manage links, for the sheets' `openerId`. */
export const SIDE_EDIT_ID = "side-expense-edit";
export const SIDE_DELETE_ID = "side-expense-delete";

const linkClass =
  "inline-flex min-h-11 items-center gap-1.5 text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-[11px] text-[15px] leading-[1.4] font-medium">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function DangerIcon() {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-tomato text-on-tomato">
      <Icon icon={Trash2} />
    </span>
  );
}

/** A Member's name, with the Left member pill when they have left. */
function MemberName({ member, left }: { member: SideExpenseDetailData["paidBy"]; left: string }) {
  const name = memberLabel(member, useStrings().expenses);
  if (!member.isLeft) return <>{name}</>;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {name}{" "}
      <Pill icon={LogOut}>{left}</Pill>
    </span>
  );
}

/**
 * SUC-23: one Side expense. Marked as outside the Pool wallet at the top (the outlined quarter-circle
 * tile and "ไม่ผ่านกองกลาง"), then who paid, what each Member owes them, and how it is settled.
 */
export function SideExpenseDetail({ sideExpense: e, manage, closed, historyHref, backHref, payments, cancelSlot, isNoPool = false }: SideExpenseDetailProps) {
  const locale = useLocale();
  const strings = useStrings();
  const pay = strings.sidePayments;
  const t = strings.sideExpenses.detail;
  const np = strings.noPool.detail;
  const left = strings.sideExpenses.form.left;
  // SUC-113: nobody pays this one back, and why (what the others see of it, when it is hidden).
  const noPayBack = e.hidden
    ? { icon: EyeOff, text: e.hidden === "owner" ? np.hiddenOwner : np.hiddenAmount }
    : e.isTreat
      ? { icon: HandCoins, text: np.treat }
      : e.isForPayerOnly
        ? { icon: null, text: np.onlyMine }
        : null;
  const count = e.shares.length;
  const perPerson = count > 0 ? perPersonText(e.shares.map((s) => ({ memberId: s.member.memberId, satang: s.satang }))) : null;
  const recordedAt = formatTime(e.recordedAt, "", locale);
  const payerName = memberLabel(e.paidBy, strings.expenses);
  // The payer's own row first, then everyone who owes them, in Trip order.
  const payerShare = e.shares.find((s) => s.member.memberId === e.paidBy.memberId);
  const owing = e.shares.filter((s) => s.member.memberId !== e.paidBy.memberId);

  return (
    <div>
      <TopBar title={isNoPool ? np.title : t.title} backHref={backHref} />

      <div className="mt-2 flex items-center gap-3">
        <SideTile />
        <p className="m-0 text-[14px] leading-[1.4] font-semibold text-ink-muted">
          {isNoPool ? np.title : t.kind} · {e.category.name}
        </p>
      </div>
      <h2 className="m-0 mt-3 text-[24px] leading-[1.25] font-bold [overflow-wrap:anywhere]">{e.title}</h2>
      <p className="m-0 mt-1.5">
        <Amount satang={e.satang} size="lg" />
      </p>
      {e.isEdited ? (
        <p className="m-0 mt-2">
          {historyHref ? (
            <Link href={historyHref} className="group/edited inline-flex min-h-11 items-center text-inherit no-underline">
              <Pill icon={Pencil} className="group-hover/edited:underline group-hover/edited:underline-offset-3">
                {t.edited}
              </Pill>
            </Link>
          ) : (
            <Pill icon={Pencil}>{t.edited}</Pill>
          )}
        </p>
      ) : null}
      {noPayBack ? (
        <p className="m-0 mt-3 flex items-start gap-2 border-2 border-ink px-3 py-2.5 text-[15px] leading-[1.4] font-semibold text-pretty">
          {noPayBack.icon ? <Icon icon={noPayBack.icon} size={18} className="mt-0.5 shrink-0" /> : null}
          {noPayBack.text}
        </p>
      ) : null}
      {isNoPool ? null : <SideNote className="mt-3" />}

      <dl className="m-0 mt-4 border-t-2 border-ink">
        <Fact label={t.paidBy}>
          <MemberName member={e.paidBy} left={left} />
        </Fact>
        {isNoPool ? null : <Fact label={t.paidFrom}>{t.paidFromValue}</Fact>}
        <Fact label={t.spentOn}>{formatDate(e.spentOn, locale)}</Fact>
        <Fact label={t.category}>{e.category.name}</Fact>
        <Fact label={isNoPool ? strings.noPool.form.who : t.split}>{e.shares.map((s) => s.member.displayName).join(t.nameSeparator)}</Fact>
        {perPerson && !e.isForPayerOnly ? <Fact label={t.perPerson}>{perPerson}</Fact> : null}
        {e.note ? <Fact label={t.note}>{e.note}</Fact> : null}
        <Fact label={t.recordedAt}>{recordedAt}</Fact>
      </dl>

      {e.isForPayerOnly ? null : (
      <Section title={t.shares}>
        <List>
          {payerShare ? (
            <ListRow
              lead={<Avatar name={e.paidBy.displayName} still />}
              title={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MemberName member={e.paidBy} left={left} />{" "}
                  <Pill variant="paid">{t.payer}</Pill>
                </span>
              }
              end={
                <>
                  <Amount satang={payerShare.satang} size="sm" />
                  <span className="text-small text-ink-muted">{t.payerOwn}</span>
                </>
              }
            />
          ) : null}
          {owing.map(({ member, satang }) => (
            <ListRow
              key={member.memberId}
              lead={<Avatar name={member.displayName} still />}
              title={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MemberName member={member} left={left} />
                  {/* SUC-85: "จ่ายแล้ว" (confirmed) or "แจ้งว่าโอนแล้ว" (sent); a payment not sent yet has no pill. */}
                  {payments?.shares.some((s) => s.memberId === member.memberId && s.state === "confirmed") ? (
                    <Pill variant="paid">{pay.pay.confirmedPill}</Pill>
                  ) : payments?.shares.some((s) => s.memberId === member.memberId && s.state === "sent") ? (
                    <Pill>{pay.pay.sentPill}</Pill>
                  ) : null}
                </span>
              }
              end={
                <>
                  <Amount satang={satang} size="sm" />
                  {/* "ต้องคืนบีม": the direction in words, never colour alone. */}
                  {/* SUC-85: a confirmed share is paid back, so it no longer "owes". */}
                  <span className={e.isTreat ? "text-small text-ink-muted" : "text-small font-semibold text-ink"}>
                    {e.isTreat ? np.nothingOwed : payments?.shares.some((s) => s.memberId === member.memberId && s.state === "confirmed")
                      ? pay.sharePaid
                      : e.paidBy.isViewer
                        ? t.owesViewer
                        : format(t.owes, { name: payerName })}
                  </span>
                </>
              }
            />
          ))}
        </List>
        {e.isTreat ? null : <p className="m-0 mt-3 text-small text-ink-muted">{t.settle}</p>}
      </Section>
      )}

      {historyHref ? (
        <p className="m-0 mt-2">
          <Link href={historyHref} className={linkClass}>
            <Icon icon={History} size={18} />
            {t.history}
          </Link>
        </p>
      ) : null}

      {payments?.lock ? (
        <p className="m-0 mt-4 flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={Lock} size={16} className="shrink-0" />
          {pay.lock[payments.lock]}
        </p>
      ) : null}
      {cancelSlot}

      {closed ? (
        <p className="m-0 mt-4 flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={Lock} size={16} />
          {t.locked}
        </p>
      ) : manage ? (
        <Section title={isNoPool ? np.manage : t.manage.title}>
          <List>
            <ListRow id={SIDE_EDIT_ID} lead={<RowIcon icon={Pencil} />} title={isNoPool ? np.edit : t.manage.edit} href={manage.editHref} chevron />
            <ListRow
              id={SIDE_DELETE_ID}
              lead={<DangerIcon />}
              title={isNoPool ? np.delete : t.manage.delete}
              sub={isNoPool ? np.deleteSub : t.manage.deleteSub}
              href={manage.deleteHref}
              chevron
            />
          </List>
        </Section>
      ) : (
        <p className="m-0 mt-4 text-small text-ink-muted">{format(t.onlyRecorder, { name: payerName })}</p>
      )}
    </div>
  );
}
