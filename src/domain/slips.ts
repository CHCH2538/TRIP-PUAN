/**
 * Slip rules (SUC-13). Money moves when a Member pays the QR, not when they send the Slip, and the
 * in-app check (ADR 0001) knows neither when the transfer happened nor who received it. So a Slip for a
 * Collection made before the current Money holder took over may have paid an earlier holder's QR: it is
 * flagged, and the holder must say they found the transfer in their bank app before confirming it.
 */

export type HolderChangeFacts = {
  /** When the current Money holder took over (ISO). Null on older wallets: since the Trip began. */
  holderSince: string | null;
  /** The Collection's $createdAt (ISO): no Pay QR for it existed before this. */
  collectionCreatedAt: string;
  /** From a future bank-verified check only: when the transfer happened (ISO). */
  verifiedTransferAt?: string;
  /** From a future bank-verified check only: whether the receiving account is the current holder's. */
  receiver?: { matchesHolder: boolean };
};

export function isHolderChangeFlagged({ holderSince, collectionCreatedAt, verifiedTransferAt, receiver }: HolderChangeFacts): boolean {
  if (!holderSince) return false;
  const since = Date.parse(holderSince);
  if (since <= Date.parse(collectionCreatedAt)) return false;
  const verified = verifiedTransferAt !== undefined && receiver?.matchesHolder === true && Date.parse(verifiedTransferAt) >= since;
  return !verified;
}

/**
 * Who may open the picture of a sent Slip (SUC-117, the owner: "Only sender and money holder"): the Member who
 * sent it and the Trip's current Money holder. The Trip creator has no access of their own. The one place the rule
 * lives: the image route, the Pool log, a Collection and a Balance all ask it. A draft is its sender's alone.
 */
export function mayOpenSlip({ viewerMemberId, senderMemberId, holderMemberId }: { viewerMemberId: string; senderMemberId: string; holderMemberId: string | null }): boolean {
  return viewerMemberId === senderMemberId || viewerMemberId === holderMemberId;
}
