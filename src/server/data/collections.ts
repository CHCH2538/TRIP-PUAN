import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { collectionTotals, nextCollectionNumber, standingOf, type CollectionTotals, type PaymentStatus } from "@/domain/collections";
import type { Satang } from "@/domain/money";
import { isCountedPayment } from "@/domain/payments";
import { bangkokToday } from "@/domain/trip-phase";
import { addChange, type FieldChange } from "./change-history";
import { bahtAmount, dueDate, memberBahtAmount, optionalName } from "./fields";
import { shownName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { hasTripAccount } from "./receiving-account";
import { mayEditRecord, originOf, type RecordOrigin } from "./record-origin";
import { DATABASE_ID, MAX_COLLECTION_NUMBER, MAX_SATANG, TABLES } from "./schema";
import { getSettlementRow } from "./settlement-row";
import { acceptsChanges, getTripRecord, rowId, type TripRecord } from "./trips";

/**
 * Collections (SUC-10): asking every Member to pay an amount into the Pool wallet by a due date. A
 * Member's amount is the Collection's, unless collection_amounts holds their own (0 = exempt), so a
 * Member who joins later owes the Collection's amount. Payments live in payments.ts.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type MemberRow = Models.Row & {
  tripId: string;
  userId: string | null;
  name: string;
  /** SUC-26: set while the Member is a Left member. Absent on rows written before the column existed. */
  leftAt?: string | null;
};
export type CollectionRow = Models.Row & {
  tripId: string;
  number: number;
  name: string | null;
  dueDate: string;
  amountSatang: number;
  /** SUC-109: the plan this Collection is a round of (ADR 0012; weekly or monthly, SUC-111). Absent or null: a one-off Collection. */
  planId?: string | null;
} & RecordOrigin;
type AmountRow = Models.Row & {
  tripId: string;
  collectionId: string;
  memberId: string;
  amountSatang: number;
  /** SUC-109: what the Member owed before leaving put this plan month at ฿0. Empty otherwise. */
  leftFromSatang?: number | null;
};
type PaymentRow = Models.Row & {
  tripId: string;
  collectionId: string;
  memberId: string;
  amountSatang: number;
  status: "waiting" | "confirmed";
  via: "manual" | "slip";
  method: "transfer" | "cash" | null;
  recordedByMemberId: string | null;
  confirmedAt: string | null;
  /** SUC-56 M5: voided by the Money holder; it counts nowhere. */
  voidedAt?: string | null;
};

/** Enough for any Trip in v1 (the same cap as the Members screen). */
const MEMBER_LIMIT = 200;
/** Every Collection a Trip can have, in one read (SUC-57 L8). */
const COLLECTION_LIMIT = MAX_COLLECTION_NUMBER;
const PAYMENT_LIMIT = 5000;

// ---------------------------------------------------------------- rows

/** A Trip's Member rows, each `name` as shown (a deleted account's reads as the former-member label). */
export async function listMemberRows(db: Ctx["db"], tripId: string): Promise<MemberRow[]> {
  const { rows } = await db.listRows<MemberRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.members,
    queries: [Query.equal("tripId", tripId), Query.limit(MEMBER_LIMIT)],
    total: false,
  });
  return rows.map((row) => ({ ...row, name: shownName(row.name) }));
}

export async function listCollectionRows(db: Ctx["db"], tripId: string): Promise<CollectionRow[]> {
  const { rows } = await db.listRows<CollectionRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.collections,
    queries: [Query.equal("tripId", tripId), Query.limit(COLLECTION_LIMIT)],
    total: false,
  });
  return rows.toSorted((a, b) => a.number - b.number);
}

/** Every Collection, of any Trip, due on one of `dates` (YYYY-MM-DD). For the reminder job (SUC-37) only. */
export async function listCollectionsDueOn(db: Ctx["db"], dates: string[]): Promise<CollectionRow[]> {
  const { rows } = await db.listRows<CollectionRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.collections,
    queries: [Query.equal("dueDate", dates), Query.limit(5000)],
    total: false,
  });
  return rows;
}

/** A Collection of this Trip, or null (also for a Collection of another Trip). */
export async function getCollectionRow(db: Ctx["db"], tripId: string, collectionId: string): Promise<CollectionRow | null> {
  try {
    const row = await db.getRow<CollectionRow>({ databaseId: DATABASE_ID, tableId: TABLES.collections, rowId: collectionId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export async function listAmountRows(db: Ctx["db"], collectionId: string): Promise<AmountRow[]> {
  const { rows } = await db.listRows<AmountRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.collectionAmounts,
    queries: [Query.equal("collectionId", collectionId), Query.limit(MEMBER_LIMIT)],
    total: false,
  });
  return rows;
}

/** Every Collection's own amounts in the Trip, in one read (SUC-65: not one read per Collection). */
export async function listAmountRowsOfTrip(db: Ctx["db"], tripId: string): Promise<AmountRow[]> {
  const { rows } = await db.listRows<AmountRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.collectionAmounts,
    queries: [Query.equal("tripId", tripId), Query.limit(PAYMENT_LIMIT)],
    total: false,
  });
  return rows;
}

export async function listPaymentRows(db: Ctx["db"], collectionId: string): Promise<PaymentRow[]> {
  const { rows } = await db.listRows<PaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.payments,
    queries: [Query.equal("collectionId", collectionId), Query.limit(PAYMENT_LIMIT)],
    total: false,
  });
  return rows;
}

/** What one Member owes in a Collection: their own amount, or the Collection's. */
export async function owedSatangOf(db: Ctx["db"], collection: CollectionRow, memberId: string): Promise<Satang> {
  const own = (await listAmountRows(db, collection.$id)).find((a) => a.memberId === memberId);
  return own?.amountSatang ?? collection.amountSatang;
}

// What a Member stands at in a Collection. Pure, in the domain, so trips.ts can use it without
// importing this module (which imports trips.ts).
export { standingOf };

// ---------------------------------------------------------------- who may change money

/** A Left member (SUC-26): their money stays in the Trip, but they no longer change its records. */
export const isLeftMember = (row: { leftAt?: string | null }): boolean => Boolean(row.leftAt);

/**
 * The actor's own Member row in a Trip, or null. For reads: a Left member still opens the Trip. Every
 * write gate uses `writerMemberRow` instead. Null too when the Trip is gone or being deleted
 * (getTripRecord), so no gated read shows a Trip its creator has deleted.
 */
export async function actorMemberRow(ctx: Ctx, tripId: string): Promise<MemberRow | null> {
  if (!ctx.actor) return null;
  const [{ rows }, trip] = await Promise.all([
    ctx.db.listRows<MemberRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.members,
      queries: [Query.equal("tripId", tripId), Query.equal("userId", ctx.actor.userId), Query.limit(1)],
      total: false,
    }),
    getTripRecord(ctx.db, tripId),
  ]);
  return trip ? (rows[0] ?? null) : null;
}

/**
 * The actor's own Member row when they may change the Trip's records: null for a Left member, who is
 * read-only on the server (SUC-26), as for anyone who isn't a Member.
 */
export async function writerMemberRow(ctx: Ctx, tripId: string): Promise<MemberRow | null> {
  const me = await actorMemberRow(ctx, tripId);
  return me && !isLeftMember(me) ? me : null;
}

type WalletRoles = {
  holderId: string | null;
  pendingHolderId: string | null;
  /**
   * SUC-86: the Trip has a Trip account to pay into (receiving-account.ts hasTripAccount: nothing is
   * opened). False on a Trip created with "decide later" until its Money holder sets one. While false,
   * the Trip creator holds the role in the data and the screens say no Money holder is chosen yet.
   */
  hasTripAccount: boolean;
};

/** The Money holder, the Member asked to take over while that request is open, and whether a Trip account is set. */
export async function poolWalletRoles(db: Ctx["db"], tripId: string): Promise<WalletRoles> {
  const { rows } = await db.listRows<Models.Row & { moneyHolderMemberId: string; pendingHolderMemberId?: string | null; promptPayId: string }>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolWallets,
    queries: [Query.equal("tripId", tripId), Query.limit(1)],
    total: false,
  });
  const wallet = rows[0];
  return {
    holderId: wallet?.moneyHolderMemberId ?? null,
    pendingHolderId: wallet?.pendingHolderMemberId ?? null,
    hasTripAccount: wallet !== undefined && hasTripAccount(wallet.promptPayId),
  };
}

const moneyHolderMemberId = async (db: Ctx["db"], tripId: string) => (await poolWalletRoles(db, tripId)).holderId;

/** True when the Member may run the Trip's money: they are the Trip creator or the Money holder. */
function canManageMoney(trip: TripRecord, me: MemberRow, holderId: string | null): boolean {
  return me.userId === trip.creatorUserId || me.$id === holderId;
}

/**
 * The actor's Member ID when they are the Trip creator or the Money holder of a Trip that is not
 * Closed. Null otherwise. Every Collection and manual payment change requires it.
 */
export async function creatorOrMoneyHolderOfOpenTrip(ctx: Ctx, tripId: string): Promise<string | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me, holderId] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    writerMemberRow(ctx, tripId),
    moneyHolderMemberId(ctx.db, tripId),
  ]);
  if (!trip || !acceptsChanges(trip) || !me) return null;
  return canManageMoney(trip, me, holderId) ? me.$id : null;
}

/**
 * creatorOrMoneyHolderOfOpenTrip, on a Trip with a pool (SUC-113, ADR 0014): whoever may start a Collection
 * or record a Pool expense. Null on a Trip with no pool, for everyone: nothing goes in or out of a pool there.
 */
export async function poolManagerOfOpenTrip(ctx: Ctx, tripId: string): Promise<string | null> {
  const managerId = await creatorOrMoneyHolderOfOpenTrip(ctx, tripId);
  return managerId !== null && !(await getTripRecord(ctx.db, tripId))?.noPool ? managerId : null;
}

/**
 * SUC-106 (ADR 0011 section 1): the actor's Member ID when they are the Trip creator, an active Member,
 * on a Trip that is not Closed or archived, before any Settlement row exists (settlement-row.ts: the
 * same test as acceptsSlips, which sits in settlement.ts and can't be imported here). The Money holder
 * is not enough: only the creator lowers what others owe. Null otherwise.
 */
export async function creatorOfOpenTrip(ctx: Ctx, tripId: string): Promise<string | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, me] = await Promise.all([getTripRecord(ctx.db, tripId), writerMemberRow(ctx, tripId)]);
  if (!trip || !me || !acceptsChanges(trip) || me.userId !== trip.creatorUserId) return null;
  return (await getSettlementRow(ctx.db, tripId)) === null ? me.$id : null;
}

/**
 * SUC-106: the Settlement has started, said only to an active Member of the Trip (they can see it on the
 * Trip anyway). False for a non-member, a signed-out caller or a Left member, so a refused lowering
 * never tells an outsider anything about the Trip.
 */
export async function settlementStartedForMember(ctx: Ctx, tripId: string): Promise<boolean> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !(await writerMemberRow(ctx, tripId))) return false;
  return (await getSettlementRow(ctx.db, tripId)) !== null;
}

// ---------------------------------------------------------------- reads

export type CollectionListItem = { id: string; number: number; name: string | null; dueDate: string };

/** A Trip's Collections in order, for its Members only (null otherwise), and whether the viewer can add one. */
export async function listCollectionsFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ collections: CollectionListItem[]; canManage: boolean } | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  if (!(await actorMemberRow(ctx, tripId))) return null;
  const [rows, managerId] = await Promise.all([listCollectionRows(ctx.db, tripId), poolManagerOfOpenTrip(ctx, tripId)]);
  return {
    collections: rows.map((r) => ({ id: r.$id, number: r.number, name: r.name, dueDate: r.dueDate })),
    canManage: managerId !== null,
  };
}

type NewCollectionMember = { memberId: string; displayName: string };

/**
 * S07: what the New Collection form needs. Only for the Trip creator or Money holder of an open Trip.
 * `members`: who is asked to pay; Left members (SUC-26) are apart in `leftMembers`, never asked.
 */
export async function getNewCollectionFor(
  ctx: Ctx,
  tripId: string,
): Promise<{ members: NewCollectionMember[]; leftMembers: NewCollectionMember[]; collectionNumber: number; tripStartDate: string | null } | null> {
  if (!(await poolManagerOfOpenTrip(ctx, tripId))) return null;
  // SUC-86: no form for a Collection that can't be started (createCollection's gate).
  if (!(await poolWalletRoles(ctx.db, tripId)).hasTripAccount) return null;
  const [members, collections, trip] = await Promise.all([listMemberRows(ctx.db, tripId), listCollectionRows(ctx.db, tripId), getTripRecord(ctx.db, tripId)]);
  const toView = (m: MemberRow): NewCollectionMember => ({ memberId: m.$id, displayName: m.name });
  return {
    members: members.filter((m) => !isLeftMember(m)).map(toView),
    leftMembers: members.filter(isLeftMember).map(toView),
    collectionNumber: nextCollectionNumber(collections.map((c) => c.number)),
    // SUC-111: a repeating plan's "until" date starts here.
    tripStartDate: trip?.startDate ?? null,
  };
}

/** One Member's row on S08. No LINE user IDs: the viewer and Money holder are flags. */
export type CollectionMemberView = {
  memberId: string;
  displayName: string;
  status: PaymentStatus;
  owedSatang: Satang;
  paidSatang: Satang;
  remainingSatang: Satang;
  /** From the latest confirmed payment. */
  paidVia?: "slip" | "manual";
  latestPaidSatang?: Satang;
  method?: "transfer" | "cash";
  recordedByName?: string;
  confirmedAt?: string;
  isViewer: boolean;
  isMoneyHolder: boolean;
  /** SUC-26: a Left member. Their row stays as it was. Always set by getCollectionFor. */
  isLeft?: boolean;
};

export type CollectionView = {
  id: string;
  number: number;
  /** Null: the default name, "เก็บเงินรอบที่ {number}". */
  name: string | null;
  dueDate: string;
  isOverdue: boolean;
  /** SUC-106: the Collection's own amount per person (the base: a Member's own amount can differ). */
  amountSatang: Satang;
  totals: CollectionTotals;
  members: CollectionMemberView[];
  /** The viewer is the Trip creator or Money holder and the Trip is not Closed. */
  canManage: boolean;
  /** Nothing is paid or waiting against it yet. */
  canDelete: boolean;
  /**
   * SUC-109 (ADR 0012): set when this Collection is a month of a monthly plan. `futureMonths`: the plan's
   * months due after today, the most that stopping the plan removes (months with a payment stay).
   */
  plan?: { futureMonths: number } | null;
  /** A new Money holder has been asked and hasn't answered: no payment can be confirmed until then. */
  isHolderChangePending: boolean;
  holderName: string | null;
};

/** S08: a Collection with every Member's standing, for the Trip's Members only. Null otherwise. */
export async function getCollectionFor(
  ctx: Ctx,
  tripId: string,
  collectionId: string,
  today: string = bangkokToday(),
): Promise<CollectionView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(collectionId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [trip, collection, members, { holderId, pendingHolderId }] = await Promise.all([
    getTripRecord(db, tripId),
    getCollectionRow(db, tripId, collectionId),
    listMemberRows(db, tripId),
    poolWalletRoles(db, tripId),
  ]);
  if (!trip || !collection) return null;
  const [amounts, payments] = await Promise.all([listAmountRows(db, collectionId), listPaymentRows(db, collectionId)]);

  const ownAmount = new Map(amounts.map((a) => [a.memberId, a.amountSatang]));
  const nameOf = new Map(members.map((m) => [m.$id, m.name]));
  const rows = members.map((member): CollectionMemberView => {
    const mine = payments.filter((p) => p.memberId === member.$id);
    const owedSatang = ownAmount.get(member.$id) ?? collection.amountSatang;
    const { paidSatang, status, remainingSatang } = standingOf(owedSatang, mine);
    const latest = mine
      .filter((p) => isCountedPayment(p) && p.confirmedAt)
      .reduce<PaymentRow | undefined>((last, p) => (!last || p.confirmedAt! >= last.confirmedAt! ? p : last), undefined);
    return {
      memberId: member.$id,
      displayName: member.name,
      status,
      owedSatang,
      paidSatang,
      remainingSatang,
      ...(latest && {
        paidVia: latest.via,
        latestPaidSatang: latest.amountSatang,
        method: latest.method ?? undefined,
        recordedByName: latest.via === "manual" && latest.recordedByMemberId ? nameOf.get(latest.recordedByMemberId) : undefined,
        confirmedAt: latest.confirmedAt ?? undefined,
      }),
      isViewer: member.$id === me.$id,
      isMoneyHolder: member.$id === holderId,
      isLeft: isLeftMember(member),
    };
  });

  return {
    id: collection.$id,
    number: collection.number,
    name: collection.name,
    dueDate: collection.dueDate,
    isOverdue: today > collection.dueDate,
    amountSatang: collection.amountSatang,
    totals: collectionTotals(rows),
    members: rows,
    canManage: acceptsChanges(trip) && canManageMoney(trip, me, holderId),
    canDelete: payments.length === 0,
    plan: collection.planId
      ? { futureMonths: (await listCollectionRows(db, tripId)).filter((c) => c.planId === collection.planId && c.dueDate > today).length }
      : null,
    isHolderChangePending: pendingHolderId !== null,
    holderName: holderId ? (nameOf.get(holderId) ?? null) : null,
  };
}

// ---------------------------------------------------------------- mutations

const collectionFields = {
  name: optionalName(60),
  amount: bahtAmount,
  dueDate,
  /** Members whose amount differs from `amount`, by Member ID. */
  amounts: z.record(rowId, memberBahtAmount).default({}),
};

/**
 * S07: the Trip creator or Money holder asks every Member for an amount by a due date. Members can
 * each have their own amount (0 = exempt). Numbered after the Trip's last Collection. A Left member
 * (SUC-26) is exempt, whatever was sent for them.
 *
 * SUC-86 (the owner, ADR 0008 section 5): a Trip with no Trip account can't start a Collection, since
 * there is nowhere to pay it into. Refused as `trip` / `no_account`, read just before the write.
 */
export const createCollection = defineMutation({
  name: "createCollection",
  input: z.object({ tripId: rowId, ...collectionFields }),
  authorize: async (ctx, input) => (await poolManagerOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ collectionId: string }> => {
    const { db } = ctx;
    const [me, members, collections, roles] = await Promise.all([
      actorMemberRow(ctx, input.tripId),
      listMemberRows(db, input.tripId),
      listCollectionRows(db, input.tripId),
      poolWalletRoles(db, input.tripId),
    ]);
    if (!roles.hasTripAccount) throw new InvalidInputError("createCollection", [{ path: "trip", code: "no_account" }]);
    const memberIds = new Set(members.map((m) => m.$id));
    const strangers = Object.keys(input.amounts).filter((id) => !memberIds.has(id));
    if (strangers.length > 0) {
      throw new InvalidInputError("createCollection", strangers.map((id) => ({ path: `amounts.${id}`, code: "invalid" })));
    }

    const collectionId = ID.unique();
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.collections,
        rowId: collectionId,
        data: {
          tripId: input.tripId,
          number: nextCollectionNumber(collections.map((c) => c.number)),
          name: input.name,
          dueDate: input.dueDate,
          amountSatang: input.amount,
          // SUC-89: through an AI app, the row also keeps where it came from (record-origin.ts).
          ...(me && originOf(ctx, me.$id)),
        },
        transactionId,
      });
      const leftIds = members.filter(isLeftMember).map((m) => m.$id);
      const ownAmounts: Array<[string, number]> = [
        ...Object.entries(input.amounts).filter(([memberId, amountSatang]) => !leftIds.includes(memberId) && amountSatang !== input.amount),
        ...leftIds.map((memberId): [string, number] => [memberId, 0]),
      ];
      for (const [memberId, amountSatang] of ownAmounts) {
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.collectionAmounts,
          rowId: ID.unique(),
          data: { tripId: input.tripId, collectionId, memberId, amountSatang },
          transactionId,
        });
      }
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me!.$id,
          action: "collection_created",
          targetId: collectionId,
          fields: [
            ...(input.name ? [{ field: "name", after: input.name }] : []),
            { field: "dueDate", after: input.dueDate },
            { field: "amountSatang", after: input.amount },
            ...ownAmounts.map(([memberId, after]) => ({ field: "amountSatang", after, memberId })),
          ],
        },
        transactionId,
      );
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      throw error;
    }
    return { collectionId };
  },
});

/**
 * The Trip creator or Money holder renames a Collection or moves its due date.
 * Through an AI app (SUC-89): only a Collection that same person added through that same app (mayEditRecord).
 */
export const updateCollection = defineMutation({
  name: "updateCollection",
  input: z.object({ tripId: rowId, collectionId: rowId, name: collectionFields.name, dueDate }),
  authorize: async (ctx, input) => {
    const memberId = await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId);
    const collection = memberId === null ? null : await getCollectionRow(ctx.db, input.tripId, input.collectionId);
    return memberId !== null && collection !== null && mayEditRecord(ctx, collection, memberId);
  },
  run: async (ctx, input) => {
    const [me, before] = await Promise.all([actorMemberRow(ctx, input.tripId), getCollectionRow(ctx.db, input.tripId, input.collectionId)]);
    const fields = (["name", "dueDate"] as const)
      .filter((field) => before![field] !== input[field])
      .map((field) => ({ field, before: before![field], after: input[field] }));
    const { $id: transactionId } = await ctx.db.createTransaction();
    try {
      await ctx.db.updateRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.collections,
        rowId: input.collectionId,
        data: { name: input.name, dueDate: input.dueDate },
        transactionId,
      });
      await addChange(
        ctx.db,
        { tripId: input.tripId, memberId: me!.$id, action: "collection_updated", targetId: input.collectionId, fields },
        transactionId,
      );
      await ctx.db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await ctx.db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      throw error;
    }
  },
});

const satangInt = z.number().int().min(0).max(MAX_SATANG);

/**
 * SUC-106 (ADR 0011): the Trip creator lowers a Collection's amount after collecting has started, never
 * raises it. Without `memberId`: for everyone (1 <= new < the Collection's amount), and every Member's own
 * amount above `new` comes down to it. With `memberId`: that one Member's amount owed (0 <= new < owed).
 * `expectedSatang` is the amount the screen showed: if the live one differs, `expectedSatang` /
 * `amount_changed` and the screen reloads. A raise or an equal amount is `newSatang` / `not_lower`.
 *
 * The amount, every lowered override and the Change history row (ids and satang only) are ONE
 * transaction. Nothing else moves: payments, Slips, Balances and the Settlement are only read, and a
 * Member who paid more than they now owe keeps the extra in their Balance for the Settlement. No LINE push.
 */
export const lowerCollectionAmount = defineMutation({
  name: "lowerCollectionAmount",
  input: z
    .object({ tripId: rowId, collectionId: rowId, memberId: rowId.optional(), expectedSatang: satangInt, newSatang: satangInt })
    .strict(),
  authorize: async (ctx, input) => {
    if ((await creatorOfOpenTrip(ctx, input.tripId)) === null) return false;
    // C1: the Collection and the Member are this Trip's, whatever the browser sent.
    const [collection, members] = await Promise.all([
      getCollectionRow(ctx.db, input.tripId, input.collectionId),
      input.memberId ? listMemberRows(ctx.db, input.tripId) : null,
    ]);
    return collection !== null && (members === null || members.some((m) => m.$id === input.memberId));
  },
  run: async (ctx, input) => {
    const { db } = ctx;
    const { tripId, collectionId, memberId, expectedSatang, newSatang } = input;
    const [me, collection, amounts] = await Promise.all([actorMemberRow(ctx, tripId), getCollectionRow(db, tripId, collectionId), listAmountRows(db, collectionId)]);
    if (!me || !collection) throw new ForbiddenError(lowerCollectionAmount.name);

    // What is owed now, read live: the Collection's amount, or the Member's own (owedSatangOf's rule).
    const own = memberId === undefined ? undefined : amounts.find((a) => a.memberId === memberId);
    const liveSatang = memberId === undefined ? collection.amountSatang : (own?.amountSatang ?? collection.amountSatang);
    if (expectedSatang !== liveSatang) throw new InvalidInputError(lowerCollectionAmount.name, [{ path: "expectedSatang", code: "amount_changed" }]);
    if (memberId === undefined && newSatang < 1) throw new InvalidInputError(lowerCollectionAmount.name, [{ path: "newSatang", code: "too_small" }]);
    if (newSatang >= liveSatang) throw new InvalidInputError(lowerCollectionAmount.name, [{ path: "newSatang", code: "not_lower" }]);

    const lowered = memberId === undefined ? amounts.filter((a) => a.amountSatang > newSatang) : [];
    const fields: FieldChange[] =
      memberId === undefined
        ? [
            { field: "amountSatang", before: liveSatang, after: newSatang },
            ...lowered.map((a) => ({ field: "amountSatang", memberId: a.memberId, before: a.amountSatang, after: newSatang })),
          ]
        : [{ field: "amountSatang", memberId, before: liveSatang, after: newSatang }];

    const { $id: transactionId } = await db.createTransaction();
    try {
      if (memberId === undefined) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.collections, rowId: collectionId, data: { amountSatang: newSatang }, transactionId });
        for (const row of lowered) {
          await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.collectionAmounts, rowId: row.$id, data: { amountSatang: newSatang }, transactionId });
        }
      } else if (own) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.collectionAmounts, rowId: own.$id, data: { amountSatang: newSatang }, transactionId });
      } else {
        // A second lowering of the same Member at once collides on (collectionId, memberId) at commit and rolls back.
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.collectionAmounts,
          rowId: ID.unique(),
          data: { tripId, collectionId, memberId, amountSatang: newSatang },
          transactionId,
        });
      }
      await addChange(db, { tripId, memberId: me.$id, action: "collection_updated", targetId: collectionId, fields }, transactionId);
      // The gate again, last, just before the commit: a Settlement that started since authorize keeps the amount.
      if ((await creatorOfOpenTrip(ctx, tripId)) === null) throw new ForbiddenError(lowerCollectionAmount.name);
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      throw error;
    }
  },
});

/** The Trip creator or Money holder deletes a Collection, only while nothing is paid or waiting against it. */
export const deleteCollection = defineMutation({
  name: "deleteCollection",
  input: z.object({ tripId: rowId, collectionId: rowId }),
  authorize: async (ctx, input) =>
    (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null &&
    (await getCollectionRow(ctx.db, input.tripId, input.collectionId)) !== null &&
    (await listPaymentRows(ctx.db, input.collectionId)).length === 0,
  run: async (ctx, input) => {
    const { db } = ctx;
    const [me, amounts, before] = await Promise.all([
      actorMemberRow(ctx, input.tripId),
      listAmountRows(db, input.collectionId),
      getCollectionRow(db, input.tripId, input.collectionId),
    ]);
    if (!me || !before) throw new ForbiddenError("deleteCollection");
    const { $id: transactionId } = await db.createTransaction();
    try {
      for (const row of amounts) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.collectionAmounts, rowId: row.$id, transactionId });
      }
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.collections, rowId: input.collectionId, transactionId });
      await addChange(
        db,
        {
          tripId: input.tripId,
          memberId: me.$id,
          action: "collection_deleted",
          targetId: input.collectionId,
          fields: [
            { field: "number", before: before.number },
            ...(before.name ? [{ field: "name", before: before.name }] : []),
            { field: "dueDate", before: before.dueDate },
            { field: "amountSatang", before: before.amountSatang },
            ...amounts.map((a) => ({ field: "amountSatang", before: a.amountSatang, memberId: a.memberId })),
          ],
        },
        transactionId,
      );
      // Re-read last, inside the transaction, just before the commit (SUC-57 L7): a payment (a Slip, a
      // record) that landed since authorize, even while the rows above were staged, keeps the Collection.
      if ((await listPaymentRows(db, input.collectionId)).length > 0) throw new ForbiddenError("deleteCollection");
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      throw error;
    }
    return { collectionNumber: before.number };
  },
});
