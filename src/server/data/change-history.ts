import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { listEvery } from "./account-rows";
import { FORMER_MEMBER } from "./member-name";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * The change history (design S08 record): who changed which Collection or payment, and how. One row
 * per change, written in the same transaction as the change. When: the row's $createdAt. Payments are
 * never edited or deleted: a payment has payment_recorded or payment_confirmed, then maybe payment_voided.
 */

export type ChangeAction =
  | "collection_created"
  | "collection_updated"
  | "collection_deleted"
  | "payment_recorded"
  | "payment_confirmed"
  | "pool_expense_created"
  | "pool_expense_updated"
  | "pool_expense_deleted"
  | "trip_archived"
  | "trip_unarchived"
  /** SUC-48: the Money holder's receiving account, set at create-Trip and changed later. Masked values only. */
  | "promptpay_set"
  | "promptpay_changed"
  /** SUC-22: an Advance's life. targetId is the Advance, also for a repayment. A reject keeps its reason. */
  | "advance_recorded"
  | "advance_updated"
  | "advance_deleted"
  | "advance_approved"
  | "advance_rejected"
  | "advance_repaid"
  /**
   * SUC-84: an own-money cost's life (ADR 0009 section 3). targetId is the cost. Every row keeps a field
   * `payer` with the payer's Member ID, so a screen can name the payer when someone else edited or deleted it.
   */
  | "own_money_cost_added"
  | "own_money_cost_edited"
  | "own_money_cost_deleted"
  /**
   * SUC-84: the Money holder took money back from the Pool wallet for their own-money costs (ADR 0009
   * section 4). targetId: the take-back's ID (shared by its advance_repayments rows). Fields: `amountSatang`
   * after (memberId: the payer) and `covered`, the cost IDs it covered, oldest first.
   */
  | "pool_take_back"
  /** SUC-21: a Pool expense's Receipt attached (or replaced), or waived. No fields; the target is the expense. */
  /** SUC-86: a hand-over request cancelled because money moved through the Pool wallet. targetId and memberId: the asked Member. No fields. */
  | "holder_request_cancelled"
  | "receipt_attached"
  | "receipt_waived"
  /** SUC-23: Side expenses, written like a Pool expense's rows. The Pool log does not show them. */
  | "side_expense_created"
  | "side_expense_updated"
  | "side_expense_deleted"
  /** SUC-26: the Trip creator marks a Member as a Left member, or brings them back. targetId: that Member. No fields. */
  | "member_left"
  | "member_brought_back"
  /** SUC-27: the Settlement started or settled (targetId: the Trip), or one transfer marked received (targetId: its row). */
  | "settlement_started"
  | "settlement_transfer_received"
  | "settlement_settled"
  /** SUC-28: the Trip creator closed the Trip (targetId: the Trip). Field `openTransfers`: how many were still open. */
  | "trip_closed"
  /** SUC-56 M5: the Money holder voided a payment recorded by hand (targetId: the payment). Field `amountSatang` before; reason optional. */
  | "payment_voided"
  /**
   * SUC-54: a Member deleted their account; they are now a Left member under the neutral name.
   * targetId and memberId: that Member. No fields, no reason: nothing personal.
   */
  | "account_deleted"
  /** SUC-61: the Trip creator added a Name-only Member (targetId: that Member). No fields. */
  | "member_added"
  /** SUC-61: the Trip creator removed a Member with nothing recorded (targetId: that Member). Field `memberName` before. */
  | "member_removed"
  /** SUC-61: the Trip creator made a new Invite link, or turned it off. targetId: the Trip. Never the token. */
  | "invite_link_created"
  | "invite_link_turned_off"
  /**
   * SUC-61: the Money holder rejected a Slip. targetId: the sender. Never the Slip's ID (its image's file
   * ID) and never the reason, which only the sender sees.
   */
  | "slip_rejected"
  /** SUC-61: the payer marked a Settlement transfer sent (targetId: the sent row). Field `amountSatang` after, memberId the receiver. */
  | "settlement_transfer_sent"
  /**
   * SUC-82: a Settlement transfer to a Name-only Member, marked received on their behalf (targetId: its
   * row; memberId: who confirmed). Fields: `amountSatang` after with memberId the receiver, `payer`
   * (memberId), and `soleConfirmer` when the payer closed their own because nobody else could confirm.
   */
  | "settlement_transfer_received_on_behalf"
  /** SUC-82: the payer took back "sent" (targetId: the sent row, now gone). Field `amountSatang` before, memberId the receiver. */
  | "settlement_transfer_sent_undone"
  /**
   * SUC-61: someone joined by the Invite link, as a new Member or by claiming a Name-only Member (at once,
   * or when the Trip creator approves). targetId and memberId: that Member. No fields, never the token.
   */
  | "member_joined"
  /**
   * SUC-62: a replaced receiving account waits before it takes effect. Requested (fields: `promptPayId`
   * masked before/after, `effectiveAt`) or cancelled (memberId: who cancelled; field `pendingPromptPayId`
   * masked before). targetId: the Trip. When it takes effect, promptpay_changed as before.
   */
  | "promptpay_change_requested"
  | "promptpay_change_cancelled"
  /**
   * SUC-79: the Trip creator changed the Trip's name, destination or dates. targetId: the Trip. Fields:
   * `name`, `destination`, or `startDate` and `endDate`, each before and after.
   */
  | "trip_renamed"
  | "trip_destination_changed"
  | "trip_dates_changed"
  /**
   * SUC-89: the Trip creator deleted an Itinerary item through an AI app (targetId: the item, now gone).
   * Fields: `date`, `time`, `title`, `note` and `mapUrl` before, each when it was filled in. A delete
   * in the app writes no row.
   */
  | "itinerary_item_deleted"
  /**
   * SUC-89: the Trip creator edited an Itinerary item through an AI app (targetId: the item). Fields:
   * `itemTitle` before (the title it had, which names the row), then `date`, `time`, `title` and
   * `note`, each before and after, only when it changed. Never `mapUrl`: an AI app can't change it.
   * An edit in the app writes no row, and neither does an add.
   */
  | "itinerary_item_edited"
  /**
   * SUC-85 (ADR 0010): a Side payment's life. targetId: the Side payment (`side_payments_cancelled`: the
   * Trip, and the field `count` only). memberId: who acted. Fields: `amountSatang` after, `itemCount` after,
   * and the Members `sender` and `receiver` (memberId each), so a screen can tell who acted for whom.
   * `side_payment_confirmed_on_behalf` adds `soleConfirmer` when the sender closed their own. Never a Side
   * expense's title or an account detail.
   */
  | "side_payment_created"
  | "side_payment_sent"
  | "side_payment_sent_undone"
  | "side_payment_not_received"
  | "side_payment_confirmed"
  | "side_payment_confirmed_on_behalf"
  | "side_payment_cancelled"
  | "side_payments_cancelled";

/**
 * One field's change. Money is integer satang, dates YYYY-MM-DD; memberId when it is one Member's value.
 * A list of memberIds (a Pool expense's `chargedTo`, in Trip order) is stored as an array.
 */
export type FieldChange = {
  field: string;
  before?: string | number | string[] | null;
  after?: string | number | string[] | null;
  memberId?: string;
};

/** The `fields` column's size (about 50 Members' own amounts). */
const FIELDS_MAX = 4000;

/**
 * True when a row's fields fit the column whole. addChange cuts fields off the end when they don't; a
 * change that must keep every field (SUC-89: an Itinerary item changed through an AI app) asks first
 * and refuses instead.
 */
export const fieldsFit = (fields: readonly FieldChange[]): boolean => JSON.stringify(fields).length <= FIELDS_MAX;

/** The `memberName` column's size: a Member's name. */
const NAME_MAX = 80;

/**
 * `memberName` is the actor's name as it is now, kept so the change still names them after they are
 * removed from the Trip (Members are deleted). Read from their row when the caller doesn't pass it.
 */
export async function addChange(
  db: MutationContext["db"],
  change: {
    tripId: string;
    memberId: string;
    memberName?: string;
    /**
     * A fixed row ID makes the change a one-time event: a second write of it fails with 409 and rolls
     * back its transaction (a double-submitted Slip confirm). Default: a new ID.
     */
    rowId?: string;
    action: ChangeAction;
    targetId: string;
    fields?: FieldChange[];
    reason?: string;
    /** SUC-54: the removed Member's account reference, on their member_removed row (account-ref.ts). */
    accountRef?: string | null;
  },
  transactionId: string,
): Promise<void> {
  const { fields = [], reason, memberName, rowId = ID.unique(), accountRef, ...rest } = change;
  const name = memberName ?? (await memberNameOf(db, change.memberId));
  let kept = fields;
  let json = JSON.stringify(kept);
  // A Collection with many Members' own amounts: keep what fits and say the rest was cut.
  while (json.length > FIELDS_MAX && kept.length > 0) {
    kept = kept.slice(0, -1);
    json = JSON.stringify([...kept, { field: "truncated" }]);
  }
  await db.createRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.changeHistory,
    rowId,
    data: {
      ...rest,
      memberName: name ? name.slice(0, NAME_MAX) : null,
      fields: fields.length > 0 ? json : null,
      reason: reason ?? null,
      // Only when set: rows of a Name-only Member, and of anyone not removed, never carry the column.
      ...(accountRef && { accountRef }),
    },
    transactionId,
  });
}

// ---------------------------------------------------------------- SUC-54: names of removed Members

/**
 * Which name a row's `accountRef` stands for: a member_removed row's is the removed Member, kept in its
 * fields; any other row's is who made the change (`memberName`). The one rule for the functions below.
 */
const namesRemovedMember = (action: string) => action === "member_removed";

type RefRow = Models.Row & { action: string; fields: string | null; accountRef?: string | null };

/**
 * Marks every row of the Trip made by this Member with their account reference, as they are removed
 * (their member_removed row gets it from addChange). Their name in those rows can then be found once
 * their account is deleted, when no Member row of theirs is left to find them by.
 */
export async function stampAccountRef(db: MutationContext["db"], tripId: string, memberId: string, accountRef: string): Promise<void> {
  const rows = await listEvery<RefRow>(db, TABLES.changeHistory, [Query.equal("tripId", tripId), Query.equal("memberId", memberId)]);
  for (const row of rows) {
    if (namesRemovedMember(row.action) || row.accountRef === accountRef) continue;
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.changeHistory, rowId: row.$id, data: { accountRef } });
  }
}

/**
 * Once the account is deleted: every row carrying its reference keeps the FORMER_MEMBER marker in
 * place of the name, and loses the reference, so nothing links those rows any more. `extra` adds what
 * else a row of that action drops (account-delete.ts: a receiving account's masked number).
 */
export async function forgetAccountRef(
  db: MutationContext["db"],
  accountRef: string,
  extra: (row: RefRow) => Record<string, unknown>,
): Promise<void> {
  for (const row of await listEvery<RefRow>(db, TABLES.changeHistory, [Query.equal("accountRef", accountRef)])) {
    const data = namesRemovedMember(row.action) ? { fields: withRemovedNameForgotten(row.fields) } : { memberName: FORMER_MEMBER, ...extra(row) };
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.changeHistory, rowId: row.$id, data: { ...data, accountRef: null } });
  }
}

/** A member_removed row's fields with the removed Member's name replaced by the marker. */
function withRemovedNameForgotten(json: string | null): string {
  let fields: unknown;
  try {
    fields = JSON.parse(json ?? "[]");
  } catch {
    fields = [];
  }
  const kept = (Array.isArray(fields) ? (fields as FieldChange[]) : []).filter((f) => f.field !== "memberName");
  return JSON.stringify([...kept, { field: "memberName", before: FORMER_MEMBER }]);
}

async function memberNameOf(db: MutationContext["db"], memberId: string): Promise<string | null> {
  try {
    const row = await db.getRow<Models.Row & { name: string }>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.name;
  } catch (error) {
    // The name is only for after they leave; the change itself must still be written.
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/**
 * The host a row made through Claude before SUC-90 is shown with. Those rows hold `via: "claude"` and
 * no host; every one of them came from a client ID on claude.ai (the only client IDs then in use).
 */
const CLAUDE_HOST_BEFORE_SUC_90 = "claude.ai";

/**
 * The AI app's host a Change history row was made through, or null (the app or the bot). The one rule
 * for reading it: `viaHost` (SUC-90), or for an older row made through Claude, claude.ai.
 */
export function changeViaHost(row: { via?: string | null; viaHost?: string | null }): string | null {
  return row.viaHost || (row.via === "claude" ? CLAUDE_HOST_BEFORE_SUC_90 : null);
}

/**
 * The database as an AI connection's tools get it (SUC-29, SUC-90): every Change history row it writes
 * carries `viaHost`, the host of the connected app's client ID, inside a transaction too, whatever the
 * data said. Every other table and call passes through untouched, so no mutation needs a `viaHost`
 * argument and none can be given one.
 */
export function withChangeSource(db: MutationContext["db"], viaHost: string): MutationContext["db"] {
  return new Proxy(db, {
    get(target, key) {
      if (key === "createRow") {
        // The object form, the only one the data layer uses (the positional form is deprecated).
        type Params = { databaseId: string; tableId: string; rowId: string; data: Record<string, unknown>; permissions?: string[]; transactionId?: string };
        return (params: Params) => target.createRow(params.tableId === TABLES.changeHistory ? { ...params, data: { ...params.data, viaHost } } : params);
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
