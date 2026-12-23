import type { Satang } from "@/domain/money";
import type { ExpenseCategory, ExpenseFormAction, ExpenseMember } from "../../expenses/_components/types";

export type { ExpenseCategory, ExpenseMember };

/**
 * A Server Action passed to the Side expense form or the delete sheet, through useActionState.
 * The same shape as a Pool expense's: ActionResult, plus `closed` when the Trip was Closed meanwhile.
 * `forbidden`: the viewer is not the Member who recorded it (or no longer a Member).
 */
export type SideExpenseFormAction = ExpenseFormAction;

/** What one Side expense means for the signed-in Member, from its stored shares (the server works it out). */
export type SideExpenseForViewer =
  /** The viewer paid: what the others' shares add up to (the total, less the viewer's own share if any). */
  | { role: "paid"; owedBackSatang: Satang }
  /** The viewer is in the split: their share. */
  | { role: "share"; satang: Satang }
  /** Neither. */
  | { role: "none" };

/** SUC-113, a no-pool Trip only. Each is there only when it is so; `hidden` (what the others see of it) only for its payer. */
export type NoPoolBillFlags = { isTreat?: boolean; isForPayerOnly?: boolean; hidden?: "amount" | "owner" };

/** One row in the list (and on the Trip home). */
export type SideExpenseRowData = NoPoolBillFlags & {
  sideExpenseId: string;
  title: string;
  /** The whole amount the payer paid. */
  satang: Satang;
  /** "YYYY-MM-DD" (Bangkok): the list groups by it. */
  spentOn: string;
  category: ExpenseCategory;
  /** The Member who recorded it, who is always the one who paid. */
  paidBy: ExpenseMember;
  /** How many Members share it (the payer counts when ticked). */
  shareCount: number;
  forViewer: SideExpenseForViewer;
  isEdited: boolean;
  /** Its detail screen. */
  href: string;
};

/** Everything the detail screen shows. Every Member of the Trip may see all of it, but a hidden one only its payer. */
export type SideExpenseDetailData = NoPoolBillFlags & {
  sideExpenseId: string;
  title: string;
  satang: Satang;
  /** "YYYY-MM-DD". */
  spentOn: string;
  category: ExpenseCategory;
  note?: string;
  /** Recorder and payer: the same Member. */
  paidBy: ExpenseMember;
  /** ISO timestamp. */
  recordedAt: string;
  /** "แก้ไขแล้ว", linking to the Change history. */
  isEdited: boolean;
  /** Trip order, from splitEqually. The payer's own share is in here when they ticked themselves. */
  shares: { member: ExpenseMember; satang: Satang }[];
};
