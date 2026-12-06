import type { Satang } from "@/domain/money";
import type { ExpenseActionResult, ExpenseCategory, ExpenseMember } from "../../expenses/_components/types";

/**
 * A Server Action passed to an Advance form or sheet, through useActionState. The ActionResult shape
 * plus `closed` (the Trip was Closed while it was open). `forbidden` gets its own line: approved
 * meanwhile, so the payer can no longer change it, or the viewer lost the role.
 */
export type AdvanceFormAction = (state: ExpenseActionResult | null, formData: FormData) => Promise<ExpenseActionResult>;

/** One early pay-back the Money holder recorded. It is a Pool log row, money out. */
export type AdvancePayback = {
  paybackId: string;
  satang: Satang;
  /** "YYYY-MM-DD". */
  paidOn: string;
  /** Missing on a pay-back recorded before it was stored. */
  method?: "transfer" | "cash";
  /** The Money holder who recorded it. */
  recordedBy: ExpenseMember;
  note?: string;
  /** SUC-84: money the Money holder took back from the Pool wallet for this own-money cost, not paid to a payer. */
  takeBack?: true;
};

/** Where an Advance stands. Paid back (in part or in full) is derived from `paybacks`, never stored twice. */
export type AdvanceDecision =
  | { status: "pending" }
  | {
      status: "approved";
      decidedBy: ExpenseMember;
      /** ISO timestamp. */
      decidedAt: string;
      /** Oldest first. Empty until the Money holder pays some back before the Settlement. */
      paybacks: AdvancePayback[];
    }
  | {
      status: "rejected";
      decidedBy: ExpenseMember;
      decidedAt: string;
      /** Only for the payer, the Trip creator and the Money holder; leave out for anyone else. */
      reason?: string;
    };

/** One Advance as the detail shows it. */
export type Advance = {
  advanceId: string;
  title: string;
  satang: Satang;
  /** "YYYY-MM-DD". */
  spentOn: string;
  category: ExpenseCategory;
  note?: string;
  /** Who paid with their own money: always the Member who recorded it. */
  paidBy: ExpenseMember;
  /** ISO timestamp. */
  recordedAt: string;
  /** "แก้ไขแล้ว", linking to the Change history. */
  isEdited: boolean;
  /** Trip order. Pending or rejected: what each share will be, shown as not counted yet. */
  shares: { member: ExpenseMember; satang: Satang }[];
  /** True only while the stored list still equals the Trip's Members now: "ทุกคน (6)". */
  chargedToAll: boolean;
  decision: AdvanceDecision;
  /** SUC-84: the Money holder's own-money cost. It counts at once, so the detail shows no approval. */
  ownMoney?: boolean;
  /** An own-money cost with no Receipt photo: the detail says so plainly, to everyone, until one is attached. */
  hasNoReceipt?: boolean;
};

/** What a list row shows (Trip home, a Member's list, the Trip home's "รออนุมัติ" block). */
export type AdvanceRowData = Pick<Advance, "advanceId" | "title" | "satang" | "paidBy" | "category"> & {
  shareCount: number;
  state: AdvanceState;
  /** SUC-84: the Money holder's own-money cost: its pill says "จ่ายเงินตัวเอง", not "อนุมัติแล้ว". */
  ownMoney?: boolean;
};

/** The five ways an Advance can read. */
export type AdvanceState = "pending" | "approved" | "partlyPaidBack" | "paidBack" | "rejected";
