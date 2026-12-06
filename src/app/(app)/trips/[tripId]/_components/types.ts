import type { ReactNode } from "react";
import type { TripThemeProp } from "@/components/tp";
import type { Satang } from "@/domain/money";
import type { StickerId } from "@/domain/stickers";
import type { PaymentStatus } from "@/domain/collections";

export type { PaymentStatus };

/** TripView.phase with Closed folded in: `trip.closed ? "closed" : trip.phase`. */
export type HomePhase = "pre-trip" | "trip" | "settling" | "closed";

export type HomeTrip = {
  tripId: string;
  name: string;
  destination: string;
  /** "YYYY-MM-DD". */
  startDate: string;
  endDate: string;
  /** theme: the stored key ("mint", "mix-200-sod"), as TripTile takes it. */
  look: { code: string; theme: TripThemeProp; sticker: StickerId };
  /** Every Member, Name-only Members included. */
  memberCount: number;
  /** SUC-46: an Archived Trip (read-only). Absent: not archived. */
  archived?: boolean;
};

/** Numbers for the phase chip, all from the server: "ก่อนเดินทาง · อีก 120 วัน", "ระหว่างทริป · วันที่ 2 จาก 5". */
export type PhaseInfo =
  | { phase: "pre-trip"; daysToStart: number }
  | { phase: "trip"; day: number; days: number }
  | { phase: "settling" }
  | { phase: "closed"; closedOn: string };

export type HomeViewer = {
  memberId: string;
  displayName: string;
  /** Shows the gear (Trip settings) while the Trip is not Closed. */
  isCreator: boolean;
  /** Shows the "คนถือเงิน" badge in the hero. */
  isMoneyHolder: boolean;
  /** Trip creator or Money holder: "เริ่มเก็บเงิน" in the no-Collection state. */
  canCreateCollection: boolean;
  /** SUC-26: a Left member. The Trip is view-only for them: no pay or new-Slip actions. */
  isLeft?: boolean;
};

/** Pool wallet figures. Every Member gets the same numbers. */
export type HomePool = {
  /** The Pool wallet now: the sum of the Pool log. Never negative (0 during a Shortfall). */
  walletSatang: Satang;
  /** Confirmed money in, every Collection. */
  collectedSatang: Satang;
  /** The sum of every Collection's total; 0 with no Collection. */
  targetSatang: Satang;
  /** Approved Pool expenses; always 0 in Stage 1. */
  spentSatang: Satang;
  /** More than 0 only when spent > collected (Stage 2). */
  shortfallSatang: Satang;
};

export type HomeCollectionViewer = {
  status: PaymentStatus;
  owedSatang: Satang;
  paidSatang: Satang;
  remainingSatang: Satang;
  /** paid: the Bangkok day it was confirmed ("YYYY-MM-DD"). */
  confirmedOn?: string;
  paidVia?: "slip" | "manual";
  /** Who confirmed the Slip or recorded the payment by hand. */
  confirmedByName?: string;
  /** waiting: the Bangkok day the Slip was sent. */
  slipSentOn?: string;
  /** The viewer's latest Slip for this Collection was rejected and nothing newer exists (status is back to unpaid). */
  rejection?: { byName: string; reason: string };
};

export type WhoPaidMember = {
  memberId: string;
  displayName: string;
  status: PaymentStatus;
  isViewer: boolean;
};

export type HomeCollection = {
  collectionId: string;
  collectionNumber: number;
  /** "เก็บเงินรอบที่ 1" or a custom name. */
  name: string;
  dueDate: string;
  isOverdue: boolean;
  /** Not the earliest-due Collection the viewer still owes (as SUC-11's isEarly). */
  isEarly: boolean;
  /** As CollectionSummary: exempt Members are left out of both. */
  paidCount: number;
  memberCount: number;
  viewer: HomeCollectionViewer;
  /** Who has paid, for the grid. In Trip order; exempt Members left out. */
  members: WhoPaidMember[];
  /** S08. */
  detailHref: string;
  /** S09 pay sheet. */
  payHref: string;
  /** SUC-12 Slip upload ("ส่งสลิปใหม่" after a rejection). Falls back to payHref. */
  slipHref?: string;
};

export type HomeBalance = {
  /** + is owed money, − owes (GLOSSARY Balance). */
  satang: Satang;
  /** False until any Pool expense is shared to this Member (SUC-24). */
  hasShares: boolean;
};

export type ItineraryItem = {
  itemId: string;
  /** "YYYY-MM-DD". */
  date: string;
  /** "HH:mm", 24-hour. */
  time?: string;
  title: string;
  note?: string;
  isToday: boolean;
};

export type HomeMoneyHolderRequest = {
  /** Display name of the Trip creator who asked. */
  requestedBy: string;
  /** "/trips/<tripId>/members#holder-request". */
  href: string;
};

export type TripHomeHrefs = {
  /** My Trips ("/"): the switcher. */
  trips: string;
  settings: string;
  /** The สมาชิก tab (S16 shows every Balance). */
  members: string;
  /** SUC-86: "เลือกคนถือเงิน", for the Trip creator while the Trip has no Trip account. Falls back to `members`. */
  pickHolder?: string;
  /** The "ยอดของฉัน" row: the viewer's own Balance breakdown, trips/[tripId]/balance/[memberId] (SUC-24). */
  balance: string;
  /** The กองกลาง tab and "ดูทั้งหมด": trips/[tripId]/pool-log. */
  poolLog: string;
  /** S07. The Shortfall Banner's "เก็บเงินเพิ่ม" adds `?topUp=1`. */
  newCollection: string;
  /** S04. */
  invite: string;
  /** S11 on the Pool log (`pool-log?expense=new`). The hero shows it to the Trip creator and Money holder only. */
  newExpense?: string;
  /** With `itinerary` only. */
  itinerary?: string;
  /** SUC-19, Trip creator only: the Itinerary's add sheet (`itinerary?item=new`), shown while nothing is planned. */
  newItinerary?: string;
};

export type TripHomeProps = {
  trip: HomeTrip;
  /** The phase comes from the server, never from dates in the browser. */
  phaseInfo: PhaseInfo;
  viewer: HomeViewer;
  /** "แพรจะเช็กยอด…", "แพร (คนถือเงิน) ออกเงินตัวเองไปก่อน". */
  moneyHolderName: string;
  pool: HomePool;
  /** Sorted by dueDate, then collectionNumber. */
  collections: HomeCollection[];
  /** null: not computed yet (Stage 1). The row is hidden; Settling falls back to the Pool wallet hero. */
  balance: HomeBalance | null;
  /** Up to 3, already chosen by the server. undefined: no Itinerary data (the section is hidden). */
  itinerary?: ItineraryItem[];
  /** SUC-14's RecentPoolLog, rendered by the page. null/undefined: the Pool log is empty. */
  recentPoolLog?: ReactNode;
  /** Stage 2 (SUC-25): the "ใช้ไปกับอะไร" section, with its own heading. Trip phase only. */
  spendingSlot?: ReactNode;
  /** Stage 3 (SUC-27): Settlement transfers. Settling phase only. */
  settlementSlot?: ReactNode;
  /**
   * SUC-28, Closed phase: the row into every Settlement transfer (read-only), and how many were received
   * when it closed. Fewer than total: the hero says what was left open instead of "ทุกคนเหลือ ฿0".
   */
  closedSettlement?: { href: string; received: number; total: number };
  /** SUC-42, Closed phase: "แชร์ในกลุ่ม" for the C7 card (ShareToGroupButton), rendered by the page. */
  closedShareSlot?: ReactNode;
  /**
   * SUC-23: the "จ่ายแยก" section (SideExpensesSection), with its own heading. Every phase, right
   * after the Pool log: Side expenses are never part of it. Closed: read-only (no add link).
   */
  sideExpensesSlot?: ReactNode;
  /**
   * SUC-85: "จ่ายแยกที่ฉันต้องคืน", the row into the choose screen. Before the Settlement starts only (Pre-trip
   * and Trip phases), right after "ยอดของฉัน". Leave out when the viewer owes no Side expense.
   */
  sidePaymentsOweSlot?: ReactNode;
  /**
   * SUC-85: "รอคุณยืนยัน" (and "รอคุณยืนยันแทน" for a Name-only receiver): sent Side payments waiting on the
   * viewer, under the approvals. Open phases only; empty once the Settlement starts.
   */
  sidePaymentsAwaitingSlot?: ReactNode;
  /**
   * SUC-22: the "สำรองจ่ายของฉัน" section (MyAdvancesSection), with its own heading. Every phase, right
   * after the Pool log: an Advance is a Trip cost, paid outside the Pool wallet. It is every Member's
   * way in to record one. Closed: no add link, and nothing at all when the viewer has none.
   */
  myAdvancesSlot?: ReactNode;
  /**
   * The Trip creator asked the viewer to become Money holder: a sun Banner under the hero that links to
   * the request (Members screen). It takes the place of the waiting-Slip Banner; a Shortfall still wins.
   */
  moneyHolderRequest?: HomeMoneyHolderRequest;
  /**
   * SUC-86: the Trip has no Trip account yet (TripHomeView.noTripAccount). The Trip creator holds the
   * Money holder role meanwhile. One sun Banner says so, by reader, and the Money holder row stands
   * where the Collections would be; nobody is offered a Collection, a payment or a QR. `askedName`: a
   * Member asked to be Money holder who has not answered.
   */
  noTripAccount?: { creatorName: string; askedName?: string | null; locked?: boolean };
  /** SUC-13: the Money holder's "รออนุมัติ" block. Top of every phase but Closed. */
  approvalsSlot?: ReactNode;
  /** The number on the หน้าทริป tab. */
  approvalsCount?: number;
  /**
   * SUC-62 §4: the receiving account is changing, or just changed (ReceivingAccountStatus). Shown above
   * the screen's one banner: where Pool money goes matters more than any of those.
   */
  receivingAccountSlot?: ReactNode;
  hrefs: TripHomeHrefs;
};
