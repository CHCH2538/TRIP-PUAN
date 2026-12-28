import type { Satang } from "@/domain/money";

/** A Member as the Pool log names them: their name now (a Left member keeps theirs). */
export type PoolLogMemberRef = {
  memberId: string;
  displayName: string;
  /** The signed-in person: "(ฉัน)" after the name. */
  isViewer?: boolean;
  /** SUC-26: a Left member. The Member filter says so after the name. */
  isLeft?: boolean;
};

export type PoolLogCollectionRef = {
  collectionId: string;
  collectionNumber: number;
  /** "เก็บเงินรอบที่ 1" or a custom name. */
  name: string;
};

type PoolLogEntryBase = {
  /** Unique in the Trip; the React key. */
  entryId: string;
  /** ISO timestamp the money moved (a payment: confirmedAt). Edits keep it. Groups the list by Bangkok day. */
  at: string;
  /** Always more than 0; the direction comes from `kind`. */
  satang: Satang;
  /** Where the row opens (a payment: its Collection detail). Leave out for a plain row. */
  href?: string;
  /** The record has an edit in change history: "แก้ไขแล้ว". Always false for payments in Stage 1. */
  isEdited?: boolean;
};

/** Stage 1: one confirmed Collection payment, by Slip or recorded by hand. Money in. */
export type CollectionPaymentEntry = PoolLogEntryBase & {
  kind: "collectionPayment";
  /** Who paid. */
  member: PoolLogMemberRef;
  collection: PoolLogCollectionRef;
  via: "slip" | "manual";
  /** Manual only. */
  method?: "transfer" | "cash";
  /** Slip: the Money holder who confirmed it. Manual: who recorded it. */
  confirmedByName: string;
  /** SUC-56 M5: the Money holder voided it. The amount is struck through, "ยกเลิกแล้ว"; no total counts it. */
  isVoided?: boolean;
  /** SUC-117: the Slip's image route, only when the viewer may open it (its sender or the Money holder): the row gets an eye. */
  slipSrc?: string;
};

/** A category as the Pool log names it ("อาหาร"). */
export type PoolLogCategoryRef = { categoryId: string; name: string };

/** Stage 2 (SUC-20): a Pool expense paid from the Pool wallet. Money out. */
export type PoolExpenseEntry = PoolLogEntryBase & {
  kind: "poolExpense";
  /** Where the page points the row: the Expense detail. */
  expenseId: string;
  /** "ราเมนอิจิรัน". */
  title: string;
  category: PoolLogCategoryRef;
  /** How many Members it is split across: "หาร 6 คน". */
  shareCount: number;
  /** Always false: an Advance is never a Pool expense row. Only its early pay-back moves money (AdvancePaybackEntry). */
  isAdvance: false;
  /** SUC-21: neither a Receipt nor a waiver. The row says "ขาดใบเสร็จ" after the title. */
  isIncomplete?: boolean;
};

/**
 * SUC-22: the Money holder paid an approved Advance back before the Settlement. Money out, the day it
 * was paid. An approved Advance on its own is not a row: no money moved in the Money holder's
 * account until this pay-back (it is cleared at the Settlement otherwise).
 */
export type AdvancePaybackEntry = PoolLogEntryBase & {
  kind: "advancePayback";
  /** Where the page points the row: the Advance detail. */
  advanceId: string;
  /** Who got their money back: the Advance's payer. */
  member: PoolLogMemberRef;
  /** The Advance's title, "ค่าน้ำแข็ง", so the row says what the money was for. */
  title: string;
  /** Not stored yet (advance_repayments has no column for it): left out until it is. */
  method?: "transfer" | "cash";
};

/**
 * SUC-84 (ADR 0009 section 4): the Money holder took money back from the Pool wallet for their own-money
 * costs. Money out. One row per take-back, however many costs it covers; it opens nothing.
 */
export type TakeBackEntry = PoolLogEntryBase & {
  kind: "takeBack";
  /** Who took it back: the Money holder, who paid those costs. */
  member: PoolLogMemberRef;
};

/** Every movement into or out of the Pool wallet. Renderers switch on `kind` exhaustively. */
export type PoolLogEntry = CollectionPaymentEntry | PoolExpenseEntry | AdvancePaybackEntry | TakeBackEntry;

/**
 * SUC-84 (ADR 0009): a cost the Money holder paid with their own money. It is no money moving in or out
 * of the Pool wallet, so it is in no total and no direction: a row every Member sees, with a "no Receipt"
 * pill while it has none.
 */
export type OwnMoneyCostEntry = PoolLogEntryBase & {
  kind: "ownMoneyCost";
  /** Where the page points the row: the Advance detail. */
  expenseId: string;
  title: string;
  category: PoolLogCategoryRef;
  shareCount: number;
  /** Who paid: the Money holder when it was recorded. */
  payer: PoolLogMemberRef;
  /** No Receipt photo: the row says so plainly. */
  hasNoReceipt: boolean;
};

/** What the Pool log screen lists: money moving, and an own-money cost, which moves none. */
export type PoolLogRowEntry = PoolLogEntry | OwnMoneyCostEntry;

/**
 * What the Pool wallet owes one Member for their own-money costs: the "กองกลางติดเงิน{name}" box. For the
 * Money holder's own box, `PoolOwed` also gets `takeBack` (the way into the take-back sheet).
 */
export type PoolOwedBox = {
  member: PoolLogMemberRef;
  /** Still owed, above 0. */
  satang: Satang;
  costCount: number;
  /** Of those costs, how many have no Receipt. */
  noReceiptCount: number;
  /** They hold the money now. False: the role has moved on, and the debt stays theirs. */
  isHolder: boolean;
};

export type PoolLogDirection = "in" | "out";

/** Direction per kind, so totals and rows never read a flag. */
export const ENTRY_DIRECTION = {
  collectionPayment: "in",
  poolExpense: "out",
  advancePayback: "out",
  takeBack: "out",
} as const satisfies Record<PoolLogEntry["kind"], PoolLogDirection>;

/** The whole Trip, never filtered. The data layer keeps poolSatang = inSatang − outSatang, floored at 0. */
export type PoolLogTotals = {
  inSatang: Satang;
  outSatang: Satang;
  /** The Pool wallet amount. Never negative. */
  poolSatang: Satang;
  /** Spending beyond what was collected (Stage 2). 0 in Stage 1. Above 0, the third cell reads "ขาด ฿X". */
  shortfallSatang: Satang;
};

/** URL search params, applied by the server. Absent means no filter. Read with `readPoolLogFilters`. */
export type PoolLogFilters = {
  /** Search text, trimmed, 1–50 characters. */
  q?: string;
  /** A memberId: payments by this Member (Stage 1: the Member who paid). */
  member?: string;
  /** A collectionId. */
  collection?: string;
  /** "YYYY-MM-DD", one Bangkok day. */
  date?: string;
  /** SUC-84: "YYYY-MM-DD", the digest window ending 20:00 Bangkok that day, starting 20:00 the day before. */
  window?: string;
  /** Money in or money out only. */
  dir?: PoolLogDirection;
  /** A categoryId: Pool expenses in that category (so money out only). */
  category?: string;
  /** Entries shown: 30, plus 30 per "ดูเพิ่ม", up to 300. Absent means 30. */
  limit?: number;
};

export type PoolLogFilterOptions = {
  /** Every Member in Trip order, name-only and Left members included. */
  members: PoolLogMemberRef[];
  /** Every Collection, newest first. */
  collections: PoolLogCollectionRef[];
  /** Bangkok days that have at least one entry, newest first. */
  days: string[];
  /** Directions that have at least one entry. The เงินเข้า / เงินออก chips show only when both do. Stage 2. */
  directions?: PoolLogDirection[];
  /** Categories with at least one Pool expense, in Trip order. Stage 2. */
  categories?: PoolLogCategoryRef[];
};

/** Only when a filter or search is on: every match, not just this page. */
export type PoolLogMatch = { count: number; inSatang: Satang; outSatang: Satang };

// ---------- Change history ----------

/** void (SUC-56 M5): a payment the Money holder voided. Its record stays, so it is not a delete. */
export type ChangeAction = "create" | "edit" | "delete" | "void";

/** What was changed. */
export type ChangeSubject =
  | {
      kind: "collectionPayment";
      recordId: string;
      /** Whose payment. */
      member: PoolLogMemberRef;
      collection: PoolLogCollectionRef;
      /** A Slip-confirmed create reads "ยืนยันสลิปของนุ่น". */
      via: "slip" | "manual";
    }
  | { kind: "collection"; recordId: string; collection: PoolLogCollectionRef }
  /** A Pool expense, by its title now (a deleted one: its title when deleted). */
  | { kind: "poolExpense"; recordId: string; title: string }
  /**
   * SUC-84: an own-money cost, by its title and amount now (a deleted one: when deleted). `payer` only
   * when someone other than the payer added, edited or deleted it, so a reader never takes them for it.
   */
  | { kind: "ownMoneyCost"; recordId: string; title: string; satang: Satang; was?: Satang; payer?: PoolLogMemberRef }
  /** SUC-84: money taken back from the Pool wallet (create), by the amount at that row. The title says all; no fields. */
  | { kind: "takeBack"; recordId: string; satang: Satang }
  /** SUC-61: a Member added (create) or removed (delete). */
  | { kind: "member"; recordId: string; member: PoolLogMemberRef }
  /** SUC-61: someone joined by the Invite link (create). No actor in the title: they are the subject. */
  | { kind: "memberJoined"; recordId: string; member: PoolLogMemberRef }
  /** SUC-86: a Money holder request cancelled by the lock (create). No actor: the app did it. */
  | { kind: "holderRequest"; recordId: string; member: PoolLogMemberRef }
  /** SUC-61: the Invite link made (create) or turned off (edit). Never its token. */
  | { kind: "inviteLink"; recordId: string }
  /** SUC-61: a Slip the Money holder rejected (edit), by whose it was. Never the reason. */
  | { kind: "slip"; recordId: string; member: PoolLogMemberRef }
  /**
   * SUC-61: a Settlement transfer the payer marked sent (create), by who gets it; its amount is a field.
   * SUC-82: or took that back (edit, no fields).
   */
  | { kind: "settlementTransfer"; recordId: string; member: PoolLogMemberRef }
  /**
   * SUC-82: a Settlement transfer to a Name-only Member (`member`), marked received on their behalf by the
   * row's actor (create). `sole`: its payer closed it, as nobody else could confirm. The title names the
   * payer and the amount, so the row has no fields.
   */
  | { kind: "settlementReceivedOnBehalf"; recordId: string; member: PoolLogMemberRef; payer: PoolLogMemberRef; satang: Satang; sole: boolean }
  /**
   * SUC-85: one move of a Side payment, by its sender and receiver, the amount and the number of bills (never a
   * Side expense title or an account). `onBehalf`: a confirm for a Name-only receiver; `sole`: by the sender, as
   * nobody else could. The title says it all, so the row has no fields.
   */
  | {
      kind: "sidePayment";
      recordId: string;
      event: "created" | "sent" | "sentUndone" | "notReceived" | "confirmed" | "cancelled";
      sender: PoolLogMemberRef;
      receiver: PoolLogMemberRef;
      satang: Satang;
      count: number;
      onBehalf: boolean;
      sole: boolean;
    }
  /** SUC-85: the Settlement started and `count` unconfirmed Side payments were cancelled. No actor line. */
  | { kind: "sidePaymentsCancelled"; recordId: string; count: number }
  /** SUC-79: the Trip's name, destination or dates changed (edit). The title says old and new; no fields. */
  | { kind: "tripDetails"; recordId: string; change: TripDetailsChange }
  /** SUC-89: an Itinerary item deleted (delete) or edited (edit) through an AI app, by the title it had before; its fields keep the rest. */
  | { kind: "itineraryItem"; recordId: string; title: string };

type TripDates = { startDate: string; endDate: string };

/** One changed detail of the Trip, from what to what. Dates are YYYY-MM-DD. */
export type TripDetailsChange =
  | { detail: "name" | "destination"; before: string; after: string }
  | { detail: "dates"; before: TripDates; after: TripDates };

/**
 * One changed field. create: `after` only. delete: `before` only. edit: changed fields only, both
 * sides (a side left out reads "ว่าง"). Money fields come with every change; others when present.
 */
export type ChangeField =
  /** A payment's amount, or a Collection's per-Member default. */
  | { field: "amount"; before?: Satang; after?: Satang }
  /** A Collection: one Member's owed amount. */
  | { field: "memberAmount"; member: PoolLogMemberRef; before?: Satang; after?: Satang }
  /** "YYYY-MM-DD". itemDate: a deleted Itinerary item's day (SUC-89). */
  | { field: "receivedDate" | "dueDate" | "spentOn" | "itemDate"; before?: string; after?: string }
  | { field: "method"; before?: "transfer" | "cash"; after?: "transfer" | "cash" }
  /** itemTime ("HH:MM") and mapUrl: a deleted Itinerary item's (SUC-89). The link is text here, never pressable. */
  | { field: "name" | "note" | "title" | "itemTime" | "mapUrl"; before?: string; after?: string }
  /** A Pool expense's category, by name. */
  | { field: "category"; before?: string; after?: string }
  /**
   * Who a Pool expense is split with: display names in Trip order, or "all" while the stored list
   * equals every Member ("ทุกคน").
   */
  | { field: "chargedTo"; before?: string[] | "all"; after?: string[] | "all" };

export type ChangeEntry = {
  changeId: string;
  /** ISO timestamp. */
  at: string;
  /** Who did it: always a Member, by their name now. */
  actor: PoolLogMemberRef;
  action: ChangeAction;
  subject: ChangeSubject;
  fields: ChangeField[];
  /** The actor's reason, in their words. */
  reason?: string;
  /** SUC-90: the host of the AI app the change was made through. Absent: the app or the bot. */
  via?: string;
};
