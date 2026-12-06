import "server-only";
import { Query, type Models } from "node-appwrite";
import { addChange } from "./change-history";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * SUC-86 (PM's ruling): the Money holder role locks with the first money through the Pool wallet, and a
 * hand-over request still waiting at that moment is cancelled. The ONE place that does it. Called inside
 * the transaction of each write that moves money (a payment, a Pool expense, a pay-back), after the money
 * row, so the cancel and the lock commit or roll back together. Nothing is sent to LINE.
 *
 * The asked Member can no longer accept it: acceptMoneyHolder refuses once money has moved, and finds no
 * request left. One Change history row (`holder_request_cancelled`, memberId and targetId: the asked
 * Member, no fields) is what their next visit reads (getHolderRequestCancelledFor).
 */
export async function cancelHolderRequestOnLock(db: MutationContext["db"], tripId: string, transactionId: string): Promise<void> {
  const { rows } = await db.listRows<Models.Row & { pendingHolderMemberId?: string | null }>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolWallets,
    queries: [Query.equal("tripId", tripId), Query.limit(1)],
    total: false,
  });
  const wallet = rows[0];
  const askedId = wallet?.pendingHolderMemberId;
  if (!wallet || !askedId) return;
  await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.poolWallets, rowId: wallet.$id, data: { pendingHolderMemberId: null }, transactionId });
  await addChange(db, { tripId, memberId: askedId, action: "holder_request_cancelled", targetId: askedId }, transactionId);
}
