// A server component (client leaves: Avatar, AdvanceDecision). The Advance detail for every state:
// pending, approved, paid back in part or in full, rejected with a reason. Modelled on S13.
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, History, Pencil, ReceiptText, Trash2, Wallet } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { Reason } from "@/components/tp/reason";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { formatDate, formatDayTime } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";
import { categoryIcon, memberLabel, perPersonText } from "../../expenses/_components/expense-format";
import { LeftPill } from "../../../_components/left-pill";
import { AdvanceDecision } from "./advance-decision";
import type { ApproversView } from "@/server/data/advances";
import { ADVANCE_PILL, advancePaidBack, advanceState, approversLine, cantBeApproved } from "./advance-format";
import { AdvanceStatusPill } from "./advance-row";
import type { Advance, AdvanceFormAction } from "./types";

export type AdvanceDetailProps = {
  tripId: string;
  advance: Advance;
  /**
   * Who approves it, for "รอแพร (คนถือเงิน) อนุมัติ": the Money holder, never the payer (ADR 0009
   * section 5). When the payer holds the money nobody can, and the pill and the line say so.
   */
  approvers: ApproversView;
  /**
   * Its approver (the Money holder), while it is pending and the Trip isn't Closed, and never on their
   * own Advance. `hasReceiptOrWaiver` false: approve gives way to what it needs; reject still works.
   */
  decide?: { approveAction: AdvanceFormAction; rejectHref: string; hasReceiptOrWaiver: boolean };
  /**
   * Money holder only, while approved and something is still owed, and never on their own Advance
   * (`canRepay` false): opens the pay-back sheet.
   */
  payBackHref?: string;
  /**
   * The payer while pending or rejected; the Money holder once it is approved, while the
   * Trip is open. Leave `deleteHref` out once it is paid back (money has moved: see the report).
   */
  manage?: { editHref?: string; deleteHref?: string };
  /** This Advance's Change history (`?record=<advanceId>`). */
  historyHref: string;
  backHref: string;
  /**
   * SUC-21: the Receipt photo (ExpenseReceipt). Once approved, its Receipt is fixed: pass it without
   * `attachHref`, `waive` or `undo`.
   */
  receiptSlot?: ReactNode;
  /** SUC-84: why an own-money cost can't be edited or deleted by this viewer, when it can't. */
  lockedLine?: string;
};

/** IDs the sheets hand focus back to. */
export const advanceOpenerId = {
  reject: (advanceId: string) => `reject-advance-${advanceId}`,
  payBack: (advanceId: string) => `pay-back-${advanceId}`,
};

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

export function AdvanceDetail({ tripId, advance, approvers, decide, payBackHref, manage, historyHref, backHref, receiptSlot, lockedLine }: AdvanceDetailProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.advances;
  const d = t.detail;
  const state = advanceState(advance);
  const { paidSatang, owedSatang } = advancePaidBack(advance);
  const { decision } = advance;
  const payer = advance.paidBy;
  const counted = decision.status === "approved";
  const count = advance.shares.length;
  const perPerson = count > 0 ? perPersonText(advance.shares.map((s) => ({ memberId: s.member.memberId, satang: s.satang }))) : null;

  const explain = {
    pending: approversLine(t, approvers, { payerName: payer.displayName, mine: Boolean(payer.isViewer) }),
    approved: format(advance.ownMoney ? d.ownMoneyExplain : d.explain.approved, { name: payer.displayName, amount: formatBaht(advance.satang) }),
    // An own-money cost is taken back by its payer from the Pool wallet, not paid back to them (SUC-84).
    partlyPaidBack: format(advance.ownMoney ? d.ownMoneyTakenPart : d.explain.partlyPaidBack, { name: payer.displayName, paid: formatBaht(paidSatang), left: formatBaht(owedSatang) }),
    paidBack: format(advance.ownMoney ? d.ownMoneyTakenAll : d.explain.paidBack, { name: payer.displayName }),
    rejected: payer.isViewer ? d.explain.rejectedMine : d.explain.rejected,
  }[state];

  return (
    <div>
      <TopBar title={d.title} backHref={backHref} />

      <div className="mt-2 flex items-center gap-3">
        <RowIcon icon={categoryIcon(advance.category)} />
        <p className="m-0 text-[14px] leading-[1.4] font-semibold text-ink-muted">{format(d.kind, { category: advance.category.name })}</p>
      </div>
      <h2 className="m-0 mt-3 text-[24px] leading-[1.25] font-bold [overflow-wrap:anywhere]">{advance.title}</h2>
      <p className="m-0 mt-1.5">
        <Amount satang={advance.satang} size="lg" className={cn(state === "rejected" && "text-ink-muted line-through decoration-[3px]")} />
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {state === "pending" && cantBeApproved(approvers) ? (
          <Pill variant={ADVANCE_PILL.pending.variant} icon={ADVANCE_PILL.pending.icon}>
            {t.cantApprove}
          </Pill>
        ) : (
          <AdvanceStatusPill state={state} ownMoney={advance.ownMoney} />
        )}
        {/* Plain, like the status pill beside it: the History link below is the way in (SUC-73). */}
        {advance.isEdited ? <Pill icon={Pencil}>{strings.expenses.detail.edited}</Pill> : null}
      </div>
      {/* What the state means, in one line: the pill is the word, this is the consequence. */}
      <p className="m-0 mt-1 flex items-start gap-1.5 text-[15px] leading-[1.45] font-semibold">
        <Icon icon={Wallet} size={18} className="mt-0.5 shrink-0" />
        {explain}
      </p>

      {/* SUC-84: visibility is the only control on an own-money cost, so no Receipt is said plainly, to everyone. */}
      {advance.ownMoney && advance.hasNoReceipt ? (
        <p className="m-0 mt-2 flex items-start gap-1.5 border-l-4 border-sun pl-2 text-[14px] leading-[1.45] font-semibold">
          <Icon icon={ReceiptText} size={16} className="mt-0.5 shrink-0" />
          {format(payer.isViewer ? d.noReceipt.mine : d.noReceipt.others, { name: payer.displayName })}
        </p>
      ) : null}
      {lockedLine ? <p className="m-0 mt-2 text-small text-ink-muted">{lockedLine}</p> : null}
      {/* SUC-84: money taken back from the Pool wallet is a floor under this cost: it can't be deleted or lowered below it. */}
      {advance.ownMoney && paidSatang > 0 ? <p className="m-0 mt-2 text-small text-ink-muted">{format(d.takenLocked, { taken: formatBaht(paidSatang) })}</p> : null}

      {decision.status === "rejected" && decision.reason ? (
        <Reason
          name={decision.decidedBy.displayName}
          text={decision.reason}
          heading={format(d.reasonFrom, { name: decision.decidedBy.displayName })}
        />
      ) : null}

      {decide && decision.status === "pending" ? (
        <section className="mt-4 border-2 border-ink p-3.5">
          <h3 className="m-0 text-[16px] leading-[1.35] font-bold">{d.decide.title}</h3>
          <p className="m-0 mt-1 text-small text-ink-muted">
            {format(d.decide.help, { name: payer.displayName, amount: formatBaht(advance.satang) })}
          </p>
          <AdvanceDecision
            tripId={tripId}
            advanceId={advance.advanceId}
            approveAction={decide.approveAction}
            hasReceiptOrWaiver={decide.hasReceiptOrWaiver}
            rejectHref={decide.rejectHref}
            rejectId={advanceOpenerId.reject(advance.advanceId)}
            size="md"
          />
        </section>
      ) : null}

      {payBackHref && counted && owedSatang > 0 ? (
        <div className="mt-4">
          <Link
            id={advanceOpenerId.payBack(advance.advanceId)}
            href={payBackHref}
            scroll={false}
            className={buttonVariants({ variant: "secondary", block: true })}
          >
            <Icon icon={ArrowUpRight} />
            {format(d.payBack, { name: payer.displayName })}
          </Link>
          <p className="m-0 mt-1.5 text-small text-ink-muted">{d.payBackHelp}</p>
        </div>
      ) : null}

      <dl className="m-0 mt-4 border-t-2 border-ink">
        <Fact label={d.paidBy}>{format(d.paidByValue, { name: memberLabel(payer, strings.expenses) })}</Fact>
        <Fact label={d.recordedAt}>{formatDayTime(advance.recordedAt, locale)}</Fact>
        {/* Nobody approved an own-money cost, so there is no "approved by" row for it (ADR 0009 section 1). */}
        {decision.status !== "pending" && !advance.ownMoney ? (
          <Fact label={decision.status === "approved" ? d.approvedBy : d.rejectedBy}>
            {format(d.byValue, { name: memberLabel(decision.decidedBy, strings.expenses), time: formatDayTime(decision.decidedAt, locale) })}
          </Fact>
        ) : null}
        <Fact label={d.spentOn}>{formatDate(advance.spentOn, locale)}</Fact>
        <Fact label={d.category}>{advance.category.name}</Fact>
        <Fact label={d.split}>
          {advance.chargedToAll ? format(d.splitAll, { count }) : advance.shares.map((s) => s.member.displayName).join(d.nameSeparator)}
        </Fact>
        {perPerson ? <Fact label={d.perPerson}>{perPerson}</Fact> : null}
        {advance.note ? <Fact label={d.note}>{advance.note}</Fact> : null}
      </dl>

      {receiptSlot}

      {decision.status === "approved" && decision.paybacks.length > 0 ? (
        <Section title={d.paybacks}>
          <List>
            {decision.paybacks.map((p) => (
              <ListRow
                key={p.paybackId}
                lead={<RowIcon icon={ArrowUpRight} />}
                title={formatDate(p.paidOn, locale)}
                sub={[
                  p.takeBack
                    ? format(d.takeBackBy, { name: p.recordedBy.displayName })
                    : p.method
                      ? format(d.paybackBy, { name: p.recordedBy.displayName, method: t.payBack[p.method] })
                      : format(d.paybackByName, { name: p.recordedBy.displayName }),
                  p.note,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                end={<Amount satang={p.satang} size="sm" />}
              />
            ))}
          </List>
        </Section>
      ) : null}

      <Section title={d.shares}>
        {counted ? null : <p className="m-0 mt-1 text-small text-ink-muted">{d.sharesNotCounted}</p>}
        <List className={cn(!counted && "text-ink-muted")}>
          {advance.shares.map(({ member, satang }) => (
            <ListRow
              key={member.memberId}
              lead={<Avatar name={member.displayName} still />}
              title={
                member.isLeft ? (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {memberLabel(member, strings.expenses)}{" "}
                    <LeftPill />
                  </span>
                ) : (
                  memberLabel(member, strings.expenses)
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
          {d.history}
        </Link>
      </p>

      {manage && (manage.editHref || manage.deleteHref) ? (
        <Section title={d.manage.title}>
          <List>
            {manage.editHref ? <ListRow lead={<RowIcon icon={Pencil} />} title={d.manage.edit} href={manage.editHref} chevron /> : null}
            {manage.deleteHref ? (
              <ListRow lead={<DangerIcon />} title={d.manage.delete} sub={d.manage.deleteSub} href={manage.deleteHref} chevron />
            ) : null}
          </List>
        </Section>
      ) : null}
    </div>
  );
}
