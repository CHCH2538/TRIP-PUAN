import "server-only";
import { isLeftMember } from "./collections";
import type { MemberRow } from "./pool-expenses";

/**
 * The Trip's roles, as `getTripRecord` and `poolWalletRoles` give them. `hasTripAccount` is false on a
 * Trip created with no Trip account yet (ADR 0008 section 5; SUC-86 adds it to `poolWalletRoles`). The
 * rule never reads it: it only chooses the words that name the approver (`creatorForNow` below).
 */
export type ApproverRoles = { creatorUserId: string | null | undefined; holderId: string | null; hasTripAccount?: boolean };

export type AdvanceApprovers = {
  /** Who may approve or reject it, by Member ID: the Money holder, or nobody. */
  memberIds: string[];
  /** The payer is the Money holder now, so nobody can approve it. */
  payerHoldsMoney: boolean;
  /** The approver is the Trip creator of a Trip with no Trip account yet: they hold the money for now. */
  creatorForNow: boolean;
};

/**
 * Who approves or rejects an Advance this payer records (ADR 0009 section 5). The one rule: the
 * mutations, the Advance screens, S14, the Trip home count and the Receipt photo all read it.
 *
 * - The current Money holder, and nobody else. Nothing on an Advance names its approver, so a waiting
 *   Advance moves with the role. On a Trip with no Trip account yet the Trip creator holds the role in
 *   the data (ADR 0008 section 5), so they approve through this same line.
 * - Never the payer: nobody approves money owed to themselves. This wins over every other line, so an
 *   Advance whose payer holds the money can't be approved by anyone.
 * - Only a Member who can act: never a Left member (SUC-26), never a Name-only Member (no LINE account).
 */
export function advanceApproversOf(payerId: string, members: readonly MemberRow[], roles: ApproverRoles): AdvanceApprovers {
  const holder = members.find((m) => m.$id === roles.holderId);
  const payerHoldsMoney = roles.holderId === payerId;
  const approver = holder && !payerHoldsMoney && holder.userId !== null && !isLeftMember(holder) ? holder : null;
  return {
    memberIds: approver ? [approver.$id] : [],
    payerHoldsMoney,
    creatorForNow: approver !== null && roles.hasTripAccount === false && approver.userId === roles.creatorUserId,
  };
}

/**
 * Who sees an Advance that is not approved yet (ADR 0009 section 5): its payer, the Money holder, and
 * the Trip creator, who reads it and may waive its Receipt but doesn't decide it (PM, Jira SUC-84
 * 12352 point 13). Every other Member sees it once it is approved.
 */
export function seesUnapprovedAdvance(viewer: MemberRow, payerId: string, roles: ApproverRoles): boolean {
  if (viewer.$id === payerId) return true;
  if (isLeftMember(viewer)) return false;
  return viewer.$id === roles.holderId || (viewer.userId !== null && viewer.userId === roles.creatorUserId);
}
