import type { ActionResult } from "@/lib/action-result";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";

/**
 * One side of a Settlement transfer. A Member, or the Pool wallet: money left in it is paid out by the
 * Money holder in the same set (and, after a Shortfall, money owed to it is paid to them).
 */
export type SettlementParty =
  | { kind: "member"; memberId: string; displayName: string; isMe: boolean }
  | { kind: "pool"; holderName: string; holderIsMe: boolean };

/** todo: nothing yet. sent: the payer tapped โอนแล้ว (it doesn't count). received: the receiver confirmed: done. */
export type SettlementStatus = "todo" | "sent" | "received";

export type SettlementTransfer = {
  transferId: string;
  from: SettlementParty;
  to: SettlementParty;
  satang: Satang;
  status: SettlementStatus;
  /** ISO time the payer tapped โอนแล้ว. With status sent or received. */
  sentAt?: string;
  /** ISO time the receiver confirmed. With status received. */
  receivedAt?: string;
  /**
   * SUC-82, not yet received, the receiver is a Name-only Member: who confirms on their behalf, and
   * whether the viewer may. The server works both out with the rule its permission check uses.
   * `confirmerName` when it is one named person (the Trip creator); `payer`: nobody else can.
   */
  onBehalf?: { by: "creator" | "member" | "payer"; mayConfirm: boolean; confirmerName?: string };
  /** SUC-82, received: confirmed by `by`, not the receiver. `sole`: by its payer, as nobody else could. */
  receivedOnBehalf?: { by: string; sole: boolean };
  /** The receiver has a PromptPay on file (SUC-38), so the payer gets a QR. Always true for the Pool wallet's. */
  receiverHasPromptPay: boolean;
  /** Opens this transfer's sheet (S15). */
  href: string;
};

/** As the Advance actions: `changed` means the transfer was worked out again after the sheet opened. */
/** `received` (undo only, SUC-82): the transfer was confirmed received first, so "sent" stays. */
export type SettlementActionResult = ActionResult | { ok: false; error: "closed" | "changed" | "received" };
export type SettlementAction = (state: SettlementActionResult | null, formData: FormData) => Promise<SettlementActionResult>;

/** The receiver's PromptPay for the payer's QR: the server makes the SVG with the exact amount. */
export type SettlementQr = { svg: string; masked: MaskedPromptPayId };

/** Who does what on a transfer, from where the viewer stands. */
export type TransferRole = "payer" | "receiver" | "viewer";

export const isMine = (party: SettlementParty) => (party.kind === "member" ? party.isMe : party.holderIsMe);

export const roleOf = (t: Pick<SettlementTransfer, "from" | "to">): TransferRole =>
  isMine(t.from) ? "payer" : isMine(t.to) ? "receiver" : "viewer";

/**
 * SUC-82: who confirms for a Name-only receiver, in words: the Trip creator by name, the payer by name
 * when nobody else can, else "สมาชิกคนอื่น" (any other Member with an account may).
 */
export const confirmerName = (x: Pick<SettlementTransfer, "onBehalf" | "from">, t: { onBehalf: { anotherMember: string } }): string =>
  x.onBehalf?.confirmerName ?? (x.onBehalf?.by === "payer" ? (x.from.kind === "member" ? x.from.displayName : x.from.holderName) : t.onBehalf.anotherMember);
