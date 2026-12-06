/**
 * Side payments (SUC-85, ADR 0010): one transfer, during the Trip, from a Member to the Member who paid
 * some Side expenses, covering the ones the sender chose. Pure rules; the rows are in
 * server/data/side-payment-rows.ts.
 */

/** `to_pay` ยังไม่โอน, `sent` แจ้งว่าโอนแล้ว, `confirmed` จ่ายแล้ว, `cancelled` released before it counted. */
export const SIDE_PAYMENT_STATUSES = ["to_pay", "sent", "confirmed", "cancelled"] as const;
export type SidePaymentStatus = (typeof SIDE_PAYMENT_STATUSES)[number];

/** One create is 1 payment row, n items, n staged updates and 1 Change history row: 2n + 2 is at most 100. */
export const MAX_SIDE_PAYMENT_ITEMS = 49;

/**
 * THE one function that says what a Side payment is now (ADR 0010 section 2, security L3): its stored
 * status, except that once the Settlement row exists an unconfirmed one (`to_pay` or `sent`) reads as
 * cancelled, everywhere. The lock on a Side expense, the gate to the receiver's Personal account and the
 * Balances all ask it, and nothing else decides it.
 */
export function effectiveStatusOf(status: SidePaymentStatus, settlementStarted: boolean): SidePaymentStatus {
  return settlementStarted && (status === "to_pay" || status === "sent") ? "cancelled" : status;
}

/** An item (and its Side expense) is live while its Side payment's effective status is not cancelled. */
export const isLiveStatus = (effective: SidePaymentStatus): boolean => effective !== "cancelled";

/** Money still to be sent or confirmed: the receiver's Personal account may be shown to the sender. */
export const isAwaitingMoneyStatus = (effective: SidePaymentStatus): boolean => effective === "to_pay" || effective === "sent";
