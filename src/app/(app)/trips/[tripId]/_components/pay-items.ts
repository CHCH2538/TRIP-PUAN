import type { Satang } from "@/domain/money";
import { sidePaymentsPath, sidePaymentsPayeePath } from "../side-payments/paths";
import { isMine, type SettlementTransfer } from "../settlement/_components/types";
import type { HomeCollection, HomePhase } from "./types";

// SUC-102 B1: "what I owe now", one model for the pay box on ของฉัน and the /pay screen ("จ่ายให้ใคร"). It only
// arranges what the Trip home, the Side payment choices and the Settlement already read: no amount is worked
// out here that those loaders and screens do not already show.

/** `/trips/<id>/pay`. */
export const payPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/pay`;

/**
 * `?from=pay`, on the pay flows opened from /pay: their back link returns there. An allow-list of one word,
 * never a URL: anything else (an array, another word, a link) is "not from the pay screen".
 */
export const isFromPay = (from: unknown): boolean => from === "pay";

/** A flow's link with `from=pay` added, after any query it already has. */
export const fromPayHref = (href: string): string => `${href}${href.includes("?") ? "&" : "?"}from=pay`;

/** Where a pay flow's back link goes: the pay screen when it was opened from there, else its own `fallback`. */
export const backFromPay = (from: unknown, tripId: string, fallback: string): string => (isFromPay(from) ? payPath(tripId) : fallback);

/** What each row has, whatever it is. `waiting`: waits on someone else, so no link and not in the total. */
type RowBase = { id: string; satang: Satang; waiting: boolean; href: string | null };

export type CollectionPayRow = RowBase & {
  kind: "collection";
  collection: HomeCollection;
  /** rejected: the Slip was sent back, so the action is to send a new one. */
  state: "due" | "partial" | "rejected" | "waiting";
};
export type SidePayRow = RowBase & {
  kind: "side";
  /** Who is paid, straight to them. */
  payee: { memberId: string; displayName: string };
  /** How many bills, from the viewer's choose screen. */
  count: number;
};
export type TransferPayRow = RowBase & { kind: "transfer"; transfer: SettlementTransfer; state: "todo" | "sent" };
export type PayRow = CollectionPayRow | SidePayRow | TransferPayRow;

/** The Side expenses the viewer owes one payee, as getSidePaymentChoicesFor reads them. */
export type SideOwedGroup = { payee: { memberId: string; displayName: string }; bills: { satang: Satang; paymentId: string | null }[] };

export type PayItemsInput = {
  tripId: string;
  phase: HomePhase;
  /** A Left member: sees what they owe, with no way to pay it here. */
  viewOnly?: boolean;
  /** A new Money holder is asked and has not answered: no Collection can be paid (the pay screen says so). */
  holderChanging?: boolean;
  /** Every Collection of the Trip home, with a rejection added where the viewer's Slip was sent back. */
  collections: HomeCollection[];
  /** getSidePaymentChoicesFor's `groups` and `canPay`; null when there is none to read. */
  sidePayments: { groups: SideOwedGroup[]; canPay: boolean } | null;
  /** Every Settlement transfer (the model keeps the viewer's own). */
  transfers: SettlementTransfer[];
};

export type PayItems = {
  /** In order: the Collection, Side payments, then waiting rows (in Settling: transfers to make, then sent ones). */
  rows: PayRow[];
  /** Sum of the rows still to pay; waiting rows are left out. */
  totalSatang: Satang;
  /** The first row to pay. Null with none, and for a Left member (no button). */
  primary: PayRow | null;
  /**
   * Where the box's button goes: with one row to pay that item's own screen, with two or more the pay screen.
   * Null with none, and for a Left member.
   */
  target: string | null;
  /** "จ่ายล่วงหน้า": later Collections the viewer can pay now. */
  later: { rows: CollectionPayRow[]; satang: Satang };
  holderChanging: boolean;
  viewOnly: boolean;
};

/** What the viewer can do now: pay, pay the rest, or send a new Slip. Waiting, paid and exempt have no action. */
const canAct = (c: HomeCollection) => c.viewer.status === "unpaid" || c.viewer.status === "partial";

function collectionRow(c: HomeCollection): CollectionPayRow {
  const v = c.viewer;
  const state = v.status === "waiting" ? "waiting" : v.rejection ? "rejected" : v.status === "partial" ? "partial" : "due";
  return {
    kind: "collection",
    id: c.collectionId,
    collection: c,
    satang: v.remainingSatang,
    state,
    waiting: state === "waiting",
    href: state === "waiting" ? null : state === "rejected" ? (c.slipHref ?? c.payHref) : c.payHref,
  };
}

const sum = (rows: { satang: Satang }[]): Satang => rows.reduce((total, r) => total + r.satang, 0);

export function payItems(input: PayItemsInput): PayItems {
  const { tripId, phase } = input;
  const viewOnly = Boolean(input.viewOnly);
  const holderChanging = Boolean(input.holderChanging);
  const open = phase === "pre-trip" || phase === "trip";
  const rows: PayRow[] = [];
  const waiting: PayRow[] = [];
  let later: CollectionPayRow[] = [];

  if (open) {
    // As CollectionDues' primary: the first Collection due now that the viewer can act on (isEarly: not the
    // earliest one they still owe). The others they can act on are the later ones.
    if (!holderChanging) {
      const due = input.collections.find((c) => canAct(c) && !c.isEarly);
      if (due) rows.push(collectionRow(due));
      if (!viewOnly) later = input.collections.filter((c) => c !== due && canAct(c)).map(collectionRow);
    }
    if (input.sidePayments?.canPay) {
      for (const g of input.sidePayments.groups) {
        // Bills already in a Side payment on its way have no tick box on the choose screen: nothing to pay.
        const bills = g.bills.filter((b) => b.paymentId === null);
        if (bills.length === 0) continue;
        rows.push({ kind: "side", id: g.payee.memberId, payee: g.payee, count: bills.length, satang: sum(bills), waiting: false, href: sidePaymentsPayeePath(tripId, g.payee.memberId) });
      }
    }
    waiting.push(...input.collections.filter((c) => c.viewer.status === "waiting").map(collectionRow));
  } else if (phase === "settling") {
    // The viewer's own transfers: a Member's, or the Pool wallet's when they are its Money holder.
    for (const x of input.transfers) {
      if (!isMine(x.from) || x.status === "received") continue;
      const sent = x.status === "sent";
      (sent ? waiting : rows).push({ kind: "transfer", id: x.transferId, transfer: x, satang: x.satang, state: sent ? "sent" : "todo", waiting: sent, href: x.href });
    }
  }

  const all = [...rows, ...waiting];
  const toPay = all.filter((r) => !r.waiting);
  const primary = viewOnly ? null : (toPay[0] ?? null);
  return {
    rows: all,
    totalSatang: sum(toPay),
    primary,
    target: !primary ? null : toPay.length === 1 ? primary.href : payPath(tripId),
    later: { rows: later, satang: sum(later) },
    holderChanging,
    viewOnly,
  };
}
