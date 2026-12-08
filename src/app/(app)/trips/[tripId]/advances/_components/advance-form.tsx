"use client";

import type { ReactNode } from "react";
import { Pencil, Wallet } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { Reason } from "@/components/tp/reason";
import { format } from "@/strings/format";
import { ExpenseSheetForm } from "../../expenses/_components/pool-expense-form";
import type { AddCategoryAction, ExpenseCategory, ExpenseMember } from "../../expenses/_components/types";
import { approversLine, payerLabel } from "./advance-format";
import { PaidBySwitch } from "./advance-row";
import type { AdvanceFormAction } from "./types";
import { formatBaht, type Satang } from "@/domain/money";
import type { ApproversView } from "@/server/data/advances";
import { useText } from "@/strings/text";
import { advances as thAdvances } from "@/strings/th/advances";

export type AdvanceFormProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /** Create: the viewer, who is always the payer. Edit: the Advance's payer (the viewer, or someone the approver is correcting). */
  payer: ExpenseMember;
  /** As S11: every Member who can be charged, in Trip order (edit adds the Left members in the stored split). */
  members: ExpenseMember[];
  /** As S11: the six defaults, then the ones the Trip creator added. */
  categories: ExpenseCategory[];
  /** Create: the viewer's last-used category in this Trip, else food. Edit: the Advance's own. */
  defaultCategoryId: string;
  /** "YYYY-MM-DD" (Bangkok): the default and latest spending date. */
  today: string;
  /** Edit only: as S11's `initial`. */
  initial?: {
    title: string;
    satang: Satang;
    spentOn: string;
    categoryId: string;
    note?: string;
    chargedTo: "all" | string[];
  };
  /**
   * Edit only: where it stands now. `rejected` shows the reason and says saving sends it back to be
   * approved; `approved` (Money holder) says Balances change at once.
   */
  editing?: { status: "pending" } | { status: "rejected"; decidedByName: string; reason?: string } | { status: "approved" };
  /**
   * Who approves it, for "นับเมื่อแพร (คนถือเงิน) อนุมัติ": the Money holder, never the payer (ADR
   * 0009 section 5). When the payer holds the money nobody can, and the form says so.
   */
  approvers: ApproversView;
  /** Trip creator only: the dashed "เพิ่มหมวด" chip, as S11. */
  addCategory?: AddCategoryAction;
  /**
   * The Server Action. FormData as S11's (`title`, `amount`, `spentOn`, `categoryId`, `note`,
   * `chargedTo`, `member`…) plus `tripId`. The payer is never sent: the server takes the signed-in
   * Member on create and keeps the stored payer on edit. Edit: `invalid` / `version` / `changed` when
   * it changed after the sheet opened (dev binds the version).
   */
  action: AdvanceFormAction;
  closeHref: string;
  /** SUC-104: as S11's `openerId`. */
  openerId?: string;
  /** Trip creator and Money holder only: the S11 sheet, so the "who paid" switch shows first. */
  poolExpenseHref?: string;
  /** SUC-21: the Receipt photo control. */
  receiptSlot?: ReactNode;
  /**
   * SUC-84: the payer is the Money holder, so this sheet records an own-money cost (ADR 0009): it counts
   * at once, nobody approves it, and the note says what taking it back looks like for now.
   * `settlementStarted`: the Settlement has begun, so it is paid back in the Settlement, not taken back.
   */
  ownMoney?: { settlementStarted: boolean };
};

/**
 * SUC-22: record an Advance, or edit one. The S11 sheet with the same fields, checks and order; the
 * payer is the person recording it, shown first and never chosen, with one line on what happens next.
 */
export function AdvanceForm({
  tripId,
  payer,
  editing,
  approvers,
  poolExpenseHref,
  receiptSlot,
  ownMoney,
  ...form
}: AdvanceFormProps) {
  const t = useText("advances", thAdvances);
  const changed = t.changed;
  const f = t.form;
  const isEdit = form.initial !== undefined;

  const submit = !isEdit
    ? ownMoney
      ? f.submitOwn
      : f.submitNew
    : editing?.status === "rejected"
      ? f.submitResend
      : f.submitEdit;
  const footnote = isEdit ? f.footnoteEdit : ownMoney ? f.footnoteOwn : f.footnoteNew;
  const note = f.ownNote;
  const ownNote = ownMoney
    ? (satang: Satang | null) => (
        <span className="mt-1.5 flex items-start gap-1.5 border-l-4 border-sun pl-2 text-[14px] leading-[1.45] font-semibold text-ink">
          <Icon icon={Wallet} size={16} className="mt-0.5" />
          <span>
            {note.title}
            <span className="block font-medium text-ink-muted">
              {satang === null ? note.bodyNoAmount : format(ownMoney.settlementStarted ? note.bodyAfter : note.bodyBefore, { amount: formatBaht(satang) })}
            </span>
          </span>
        </span>
      )
    : undefined;

  const payerBlock = (
    <>
      <input type="hidden" name="tripId" value={tripId} />
      {poolExpenseHref ? <PaidBySwitch current="own" otherHref={poolExpenseHref} holder={ownMoney} /> : null}
      <div className="mt-4 grid gap-1.5">
        <p className="m-0 text-label">{f.paidBy}</p>
        <div className="flex items-center gap-3">
          <Avatar name={payer.displayName} size="sm" still />
          <p className="m-0 min-w-0 text-[16px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">
            {payerLabel(t, payer)} <span className="font-medium text-ink-muted">· {f.ownMoney}</span>
          </p>
        </div>
        {isEdit || ownMoney ? null : (
          <p className="m-0 text-small text-ink-muted">{approversLine(t, approvers, { form: true })}</p>
        )}
      </div>
      {editing?.status === "rejected" ? (
        <>
          {editing.reason ? (
            <Reason name={editing.decidedByName} text={editing.reason} heading={format(t.detail.reasonFrom, { name: editing.decidedByName })} />
          ) : null}
          <p className="m-0 mt-2 flex items-start gap-1.5 border-l-4 border-sun pl-2 text-[14px] leading-[1.45] font-semibold">
            <Icon icon={Pencil} size={16} className="mt-0.5" />
            {f.editRejected}
          </p>
        </>
      ) : editing?.status === "approved" ? (
        <p className="m-0 mt-3 flex items-start gap-1.5 border-l-4 border-sun pl-2 text-[14px] leading-[1.45] font-semibold">
          <Icon icon={Pencil} size={16} className="mt-0.5" />
          {format(f.editApproved, { name: payer.displayName })}
        </p>
      ) : null}
    </>
  );

  return (
    <ExpenseSheetForm
      kind="advance"
      {...form}
      copy={{
        title: isEdit ? f.titleEdit : ownMoney ? f.titleOwn : f.titleNew,
        submit,
        footnote,
        titlePlaceholder: f.titlePlaceholder,
        forbidden: t.forbidden,
        amountNote: ownNote,
      }}
      changedSlot={<ChangedNotice {...changed} closeHref={form.closeHref} />}
      paidBySlot={payerBlock}
      receiptSlot={receiptSlot}
    />
  );
}
