"use client";

import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Avatar, ChangedNotice, Icon, Reason } from "@/components/tp";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import { ExpenseSheetForm } from "../../expenses/_components/pool-expense-form";
import type { AddCategoryAction, ExpenseCategory, ExpenseMember } from "../../expenses/_components/types";
import { useStrings } from "@/strings/client";
import { approversLine, payerLabel } from "./advance-format";
import { PaidBySwitch } from "./advance-row";
import type { AdvanceFormAction } from "./types";
import type { Satang } from "@/domain/money";
import type { ApproversView } from "@/server/data/advances";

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
   * approved; `approved` (Trip creator or Money holder) says Balances change at once.
   */
  editing?: { status: "pending" } | { status: "rejected"; decidedByName: string; reason?: string } | { status: "approved" };
  /**
   * Who may approve it, for "นับเมื่อต้นหรือแพรอนุมัติ": the Trip creator and the Money holder,
   * never the payer; any other Member when the payer is both; nobody in a Trip of one Member, and
   * the form says so. Every Advance waits for approval, whoever records it.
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
  /** Trip creator and Money holder only: the S11 sheet, so the "who paid" switch shows first. */
  poolExpenseHref?: string;
  /** SUC-21: the Receipt photo control. */
  receiptSlot?: ReactNode;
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
  ...form
}: AdvanceFormProps) {
  const t = getStrings().advances;
  // SUC-76: the notice in the reader's language (the rest of this file waits for SUC-30).
  const changed = useStrings().advances.changed;
  const f = t.form;
  const isEdit = form.initial !== undefined;

  const submit = !isEdit
    ? f.submitNew
    : editing?.status === "rejected"
      ? f.submitResend
      : f.submitEdit;
  const footnote = isEdit ? f.footnoteEdit : f.footnoteNew;

  const payerBlock = (
    <>
      <input type="hidden" name="tripId" value={tripId} />
      {poolExpenseHref ? <PaidBySwitch current="own" otherHref={poolExpenseHref} /> : null}
      <div className="mt-4 grid gap-1.5">
        <p className="m-0 text-label">{f.paidBy}</p>
        <div className="flex items-center gap-3">
          <Avatar name={payer.displayName} size="sm" still />
          <p className="m-0 min-w-0 text-[16px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">
            {payerLabel(payer)} <span className="font-medium text-ink-muted">· {f.ownMoney}</span>
          </p>
        </div>
        {isEdit ? null : (
          <p className="m-0 text-small text-ink-muted">{approversLine(approvers, { form: true })}</p>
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
        title: isEdit ? f.titleEdit : f.titleNew,
        submit,
        footnote,
        titlePlaceholder: f.titlePlaceholder,
        forbidden: t.forbidden,
      }}
      changedSlot={<ChangedNotice {...changed} closeHref={form.closeHref} />}
      paidBySlot={payerBlock}
      receiptSlot={receiptSlot}
    />
  );
}
