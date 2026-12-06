import "server-only";
import { onBehalfConfirmers } from "@/domain/settlement";
import { isLeftMember } from "./collections";
import type { TripRecord } from "./trips";

type MemberRow = { $id: string; userId: string | null; leftAt?: string | null };

/**
 * SUC-82: who confirms a payment on behalf of its receiver, when that receiver is a Name-only Member (no
 * account on their Member row, as it is now, so a Member who deleted their account too); null for any
 * other receiver. The one place the rule is applied: a Settlement transfer (settlement.ts) and a Side
 * payment (side-payments.ts, ADR 0010) both call it, for the permission check and for the screens.
 */
export function onBehalfOf(trip: Pick<TripRecord, "creatorUserId">, members: readonly MemberRow[], t: { fromMemberId: string; toMemberId: string }) {
  const receiver = members.find((m) => m.$id === t.toMemberId);
  if (!receiver || receiver.userId) return null;
  return onBehalfConfirmers({
    members: members.map((m) => ({ memberId: m.$id, hasAccount: Boolean(m.userId), left: isLeftMember(m) })),
    creatorMemberId: members.find((m) => m.userId === trip.creatorUserId)?.$id ?? null,
    payerMemberId: t.fromMemberId,
  });
}
