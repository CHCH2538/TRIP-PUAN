import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { nextCollectionNumber } from "@/domain/collections";
import { parseBaht, type Satang } from "@/domain/money";
import { monthlyCollections } from "@/domain/monthly-collections";
import { bangkokToday, isCalendarDate } from "@/domain/trip-phase";
import { addChange } from "./change-history";
import {
  actorMemberRow,
  creatorOfOpenTrip,
  creatorOrMoneyHolderOfOpenTrip,
  getCollectionRow,
  isLeftMember,
  listAmountRows,
  listCollectionRows,
  listMemberRows,
  listPaymentRows,
  poolWalletRoles,
} from "./collections";
import { bahtAmount, dueDate, memberBahtAmount, optionalName } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { inTransaction, TRANSACTION_MAX_OPERATIONS } from "./pool-expenses";
import { originOf } from "./record-origin";
import { DATABASE_ID, MAX_COLLECTION_NUMBER, MAX_SATANG, TABLES } from "./schema";
import { rowId } from "./trips";

/**
 * Monthly Collections (ADR 0012): one form makes a plan of ordinary Collections, one per month, on the
 * same day of the month, until a last date or a target per Member, whichever comes first
 * (src/domain/monthly-collections.ts). Each is a Collection like any other: reminders, the Pay screen,
 * Slips, celebrations, lowering (ADR 0011) and delete work on it unchanged. Every month of one plan
 * carries the same `planId` (the one new column, SUC-109), which is how a plan is found again: to
 * stop it, and to keep a Member who joins or leaves partway from owing the wrong months.
 *
 * The whole plan is ONE transaction: every month or none. Appwrite allows 100 operations in one
 * (TRANSACTION_MAX_OPERATIONS), and each month takes its Collection row, its Change history row and one
 * row per Member with their own amount (Left members included, at 0), so a plan that wouldn't fit is
 * refused (`stop` / `too_big`) before anything is staged.
 */

function fail(ctx: z.RefinementCtx, code: string): typeof z.NEVER {
  ctx.addIssue({ code: "custom", message: code, params: { code } });
  return z.NEVER;
}

/** The last due date: empty means none (null), otherwise a calendar day. */
const untilDate = z
  .string()
  .optional()
  .transform((text, ctx) => {
    if (!text) return null;
    if (!isCalendarDate(text)) return fail(ctx, "invalid");
    return text;
  });

/** The target per Member: empty means none (null), otherwise more than ฿0. */
const targetAmount = z
  .string()
  .optional()
  .transform((text, ctx): Satang | null => {
    if (!text?.trim()) return null;
    const satang = parseBaht(text);
    if (satang === null || satang > MAX_SATANG) return fail(ctx, "invalid");
    if (satang < 1) return fail(ctx, "too_small");
    return satang;
  });

/** Plans with a month still ahead that one Trip may have at once (security review M3, reminder pushes). */
export const MAX_OPEN_PLANS = 3;

/** Room for " 12/24" after a typed name, inside the 60 the column holds. */
const NAME_MAX = 54;

/** "ทริปญี่ปุ่น 2/6": the typed name with the month's place in the plan. Null when no name was typed. */
const monthName = (name: string | null, index: number, count: number) => (name ? `${name} ${index + 1}/${count}` : null);

export const createMonthlyCollections = defineMutation({
  name: "createMonthlyCollections",
  input: z.object({
    tripId: rowId,
    name: optionalName(NAME_MAX),
    /** Each month, per Member. */
    amount: bahtAmount,
    /** The first due date; its day of the month repeats. */
    dueDate,
    untilDate,
    target: targetAmount,
    /** Members whose monthly amount differs, by Member ID (0 = they don't pay). */
    amounts: z.record(rowId, memberBahtAmount).default({}),
  }),
  authorize: async (ctx, input) => (await creatorOrMoneyHolderOfOpenTrip(ctx, input.tripId)) !== null,
  run: async (ctx, input): Promise<{ collectionIds: string[] }> => {
    const { db } = ctx;
    const plan = monthlyCollections({
      firstDueDate: input.dueDate,
      amountSatang: input.amount,
      untilDate: input.untilDate,
      targetSatang: input.target,
    });
    if (!plan.ok) throw new InvalidInputError(createMonthlyCollections.name, [plan.problem]);

    const [me, members, collections, roles] = await Promise.all([
      actorMemberRow(ctx, input.tripId),
      listMemberRows(db, input.tripId),
      listCollectionRows(db, input.tripId),
      poolWalletRoles(db, input.tripId),
    ]);
    if (!roles.hasTripAccount) throw new InvalidInputError(createMonthlyCollections.name, [{ path: "trip", code: "no_account" }]);
    const memberIds = new Set(members.map((m) => m.$id));
    const strangers = Object.keys(input.amounts).filter((id) => !memberIds.has(id));
    if (strangers.length > 0) {
      throw new InvalidInputError(createMonthlyCollections.name, strangers.map((id) => ({ path: `amounts.${id}`, code: "invalid" })));
    }

    // Each Member's own amount, as createCollection keeps it: a Left member at 0, the rest only when it differs.
    const leftIds = new Set(members.filter(isLeftMember).map((m) => m.$id));
    const own = new Map<string, Satang>([
      ...Object.entries(input.amounts).filter(([memberId]) => !leftIds.has(memberId)),
      ...[...leftIds].map((memberId): [string, Satang] => [memberId, 0]),
    ]);
    // A month that asks less than the rest (the last one under a target) asks nobody for more than it: an own
    // amount above it comes down to it, as lowering for everyone does (ADR 0011 section 3a).
    const months = plan.collections.map((month) => ({
      ...month,
      own: [...own].map(([memberId, satang]): [string, Satang] => [memberId, Math.min(satang, month.amountSatang)]).filter(([, satang]) => satang !== month.amountSatang),
    }));

    const operations = months.reduce((sum, month) => sum + 2 + month.own.length, 0);
    if (operations > TRANSACTION_MAX_OPERATIONS) throw new InvalidInputError(createMonthlyCollections.name, [{ path: "stop", code: "too_big" }]);
    // SUC-109 security review M3: each plan month sends up to two reminder pushes, from one shared monthly
    // LINE budget, so a Trip keeps at most MAX_OPEN_PLANS plans that still have a month ahead.
    const today = bangkokToday();
    const openPlans = new Set(collections.filter((c) => c.planId && c.dueDate >= today).map((c) => c.planId));
    if (openPlans.size >= MAX_OPEN_PLANS) throw new InvalidInputError(createMonthlyCollections.name, [{ path: "stop", code: "too_many_plans" }]);
    const first = nextCollectionNumber(collections.map((c) => c.number));
    if (first + months.length - 1 > MAX_COLLECTION_NUMBER) throw new InvalidInputError(createMonthlyCollections.name, [{ path: "stop", code: "too_many" }]);

    const collectionIds = months.map(() => ID.unique());
    const planId = ID.unique();
    const { $id: transactionId } = await db.createTransaction();
    try {
      for (const [index, month] of months.entries()) {
        const collectionId = collectionIds[index]!;
        const name = monthName(input.name, index, months.length);
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.collections,
          rowId: collectionId,
          data: {
            tripId: input.tripId,
            number: first + index,
            name,
            dueDate: month.dueDate,
            amountSatang: month.amountSatang,
            planId,
            ...(me && originOf(ctx, me.$id)),
          },
          transactionId,
        });
        for (const [memberId, amountSatang] of month.own) {
          await db.createRow({
            databaseId: DATABASE_ID,
            tableId: TABLES.collectionAmounts,
            rowId: ID.unique(),
            // A Left member's ฿0 is marked as leaving's, so bringing them back makes them owe the month.
            data: { tripId: input.tripId, collectionId, memberId, amountSatang, ...(leftIds.has(memberId) && { leftFromSatang: month.amountSatang }) },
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
              ...(name ? [{ field: "name", after: name }] : []),
              { field: "dueDate", after: month.dueDate },
              { field: "amountSatang", after: month.amountSatang },
              ...month.own.map(([memberId, after]) => ({ field: "amountSatang", after, memberId })),
            ],
          },
          transactionId,
        );
      }
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      throw error;
    }
    return { collectionIds };
  },
});

// ---------------------------------------------------------------- Members who join or leave partway

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];
type AmountRow = Models.Row & { collectionId: string; memberId: string; amountSatang: number; leftFromSatang?: number | null };

/**
 * SUC-109 round 2: what one Member's own amounts in the Trip's plans must become. A plan month is due
 * on or after `today` ("not yet due" includes today, when it can still be paid on time).
 *
 * - `joined`: a new Member owes only the plan months not yet due, so each month already due gets ฿0.
 * - `left`: a Member marked Left owes none of the plan months not yet due: ฿0 on each, marked with what
 *   they owed before (`leftFromSatang`). A ฿0 already there (the Trip creator's choice) is left alone.
 *   Months already due, and every payment, stay as they are; money paid ahead is given back at the Settlement.
 * - `back`: a Left member brought back owes the plan months not yet due again: each ฿0 that leaving wrote
 *   goes back to what they owed before (capped at the month's amount, which may have been lowered since).
 *   A ฿0 that leaving didn't write stays (security review M1).
 *
 * One-off Collections never change here: they keep today's rules (a new Member owes them; a Left member
 * is only left out of new ones).
 */
export type PlanAmountChange = {
  collectionId: string;
  /** What the Member owes in the month before and after the change (for Change history). */
  before: Satang;
  after: Satang;
} & (
  | { kind: "create"; leftFromSatang: Satang | null }
  | { kind: "update"; rowId: string; leftFromSatang: Satang | null }
  | { kind: "delete"; rowId: string }
);

/** Operations one change takes: its own amount row and its collection_updated Change history row. */
export const PLAN_CHANGE_OPERATIONS = 2;

export async function planAmountChanges(
  db: Db,
  tripId: string,
  memberId: string,
  event: "joined" | "left" | "back",
  today: string = bangkokToday(),
): Promise<PlanAmountChange[]> {
  const collections = (await listCollectionRows(db, tripId)).filter((c) => c.planId);
  if (collections.length === 0) return [];
  // Only this Member's rows (security review L4: the Trip-wide read is capped, and a missed row would collide).
  const { rows } = await db.listRows<AmountRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.collectionAmounts,
    queries: [Query.equal("tripId", tripId), Query.equal("memberId", memberId), Query.limit(MAX_COLLECTION_NUMBER)],
    total: false,
  });
  const own = new Map(rows.map((a) => [a.collectionId, a] as const));
  const changes: PlanAmountChange[] = [];
  for (const c of collections) {
    const notYetDue = c.dueDate >= today;
    const row = own.get(c.$id);
    const owed = row ? row.amountSatang : c.amountSatang;
    if (event === "back") {
      if (!notYetDue || !row || row.amountSatang !== 0 || row.leftFromSatang == null) continue;
      const after = Math.min(row.leftFromSatang, c.amountSatang);
      changes.push(
        after === c.amountSatang
          ? { kind: "delete", rowId: row.$id, collectionId: c.$id, before: 0, after }
          : { kind: "update", rowId: row.$id, collectionId: c.$id, before: 0, after, leftFromSatang: null },
      );
      continue;
    }
    if (event === "joined" ? notYetDue : !notYetDue) continue;
    if (owed === 0) continue;
    const leftFromSatang = event === "left" ? owed : null;
    changes.push(
      row
        ? { kind: "update", rowId: row.$id, collectionId: c.$id, before: owed, after: 0, leftFromSatang }
        : { kind: "create", collectionId: c.$id, before: owed, after: 0, leftFromSatang },
    );
  }
  return changes;
}

/** Who made the change, for its Change history rows: the joiner, or the Trip creator. */
export type PlanChangeActor = { memberId: string; memberName: string };

/** Stages one change and its Change history row (security review M2) in a transaction. */
async function stagePlanAmount(
  db: Db,
  tripId: string,
  memberId: string,
  actor: PlanChangeActor,
  change: PlanAmountChange,
  transactionId: string,
): Promise<void> {
  const where = { databaseId: DATABASE_ID, tableId: TABLES.collectionAmounts, transactionId };
  if (change.kind === "create") {
    await db.createRow({
      ...where,
      rowId: ID.unique(),
      data: { tripId, collectionId: change.collectionId, memberId, amountSatang: change.after, leftFromSatang: change.leftFromSatang },
    });
  } else if (change.kind === "update") {
    await db.updateRow({ ...where, rowId: change.rowId, data: { amountSatang: change.after, leftFromSatang: change.leftFromSatang } });
  } else {
    await db.deleteRow({ ...where, rowId: change.rowId });
  }
  await addChange(
    db,
    {
      tripId,
      memberId: actor.memberId,
      memberName: actor.memberName,
      action: "collection_updated",
      targetId: change.collectionId,
      fields: [{ field: "amountSatang", before: change.before, after: change.after, memberId }],
    },
    transactionId,
  );
}

/**
 * Writes the changes with the Member write that caused them: as many as fit go into that write's own
 * transaction (`room`: operations it leaves free), so join or leave and its plan amounts land together.
 * Only when several plans are open at once can more be needed; those follow in transactions of their own,
 * right after, each whole or not at all. Returns the ones left for after the main transaction.
 */
export async function stagePlanAmounts(
  db: Db,
  tripId: string,
  memberId: string,
  actor: PlanChangeActor,
  changes: PlanAmountChange[],
  transactionId: string,
  room: number,
): Promise<PlanAmountChange[]> {
  const now = changes.slice(0, Math.max(0, Math.floor(room / PLAN_CHANGE_OPERATIONS)));
  for (const change of now) await stagePlanAmount(db, tripId, memberId, actor, change, transactionId);
  return changes.slice(now.length);
}

export async function writePlanAmountsLater(db: Db, tripId: string, memberId: string, actor: PlanChangeActor, changes: PlanAmountChange[]): Promise<void> {
  const perTransaction = TRANSACTION_MAX_OPERATIONS / PLAN_CHANGE_OPERATIONS;
  for (let i = 0; i < changes.length; i += perTransaction) {
    const batch = changes.slice(i, i + perTransaction);
    await inTransaction(db, async (transactionId) => {
      for (const change of batch) await stagePlanAmount(db, tripId, memberId, actor, change, transactionId);
    });
  }
}

// ---------------------------------------------------------------- stopping a plan

/** The Trip creator's gate closed while stopping (a Settlement started, the Trip closed): stop, don't retry. */
class GateClosed extends Error {}

/** "ทริปญี่ปุ่น 2/6": the plan's name and the month's place, as createMonthlyCollections wrote it. */
const PLACE = /^(.*) (\d+)\/(\d+)$/;

/**
 * SUC-109 round 3: the Trip creator stops a monthly plan, from any of its months. Every month of the plan
 * due after today that nobody has paid or sent a Slip for is deleted, as deleteCollection would delete it
 * (its own amounts, the row, a collection_deleted Change history row). Months already due, due today, or
 * with any payment stay as they are. The months that stay are renamed "1/k" to "k/k" when their name still
 * has the plan's "i/n" ending, with a collection_updated row each.
 *
 * Large plans go in several transactions (Appwrite's 100 operations), each whole or not at all, each
 * checking again for payments just before it commits. If a payment lands meanwhile, that month stays:
 * stopping again removes whatever is still removable.
 */
export const stopMonthlyPlan = defineMutation({
  name: "stopMonthlyPlan",
  input: z.object({ tripId: rowId, collectionId: rowId }),
  authorize: async (ctx, input) =>
    (await creatorOfOpenTrip(ctx, input.tripId)) !== null && Boolean((await getCollectionRow(ctx.db, input.tripId, input.collectionId))?.planId),
  run: async (ctx, input): Promise<{ removed: number }> => {
    const { db } = ctx;
    const today = bangkokToday();
    const [me, from] = await Promise.all([actorMemberRow(ctx, input.tripId), getCollectionRow(db, input.tripId, input.collectionId)]);
    if (!me || !from?.planId) throw new ForbiddenError(stopMonthlyPlan.name);
    const planId = from.planId;
    const plan = (await listCollectionRows(db, input.tripId)).filter((c) => c.planId === planId);

    const candidates = plan.filter((c) => c.dueDate > today);
    const paid = await Promise.all(candidates.map(async (c) => (await listPaymentRows(db, c.$id)).length > 0));
    const removable = candidates.filter((_, i) => !paid[i]);
    const amounts = new Map(await Promise.all(removable.map(async (c) => [c.$id, await listAmountRows(db, c.$id)] as const)));

    let removed = 0;
    let batch: typeof removable = [];
    let batchOps = 0;
    const flush = async () => {
      if (batch.length === 0) return;
      const months = batch;
      batch = [];
      batchOps = 0;
      try {
        await inTransaction(db, async (transactionId) => {
          for (const c of months) {
            const own = amounts.get(c.$id) ?? [];
            for (const row of own) await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.collectionAmounts, rowId: row.$id, transactionId });
            await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.collections, rowId: c.$id, transactionId });
            await addChange(
              db,
              {
                tripId: input.tripId,
                memberId: me.$id,
                action: "collection_deleted",
                targetId: c.$id,
                fields: [
                  { field: "number", before: c.number },
                  ...(c.name ? [{ field: "name", before: c.name }] : []),
                  { field: "dueDate", before: c.dueDate },
                  { field: "amountSatang", before: c.amountSatang },
                  ...own.map((a) => ({ field: "amountSatang", before: a.amountSatang, memberId: a.memberId })),
                ],
              },
              transactionId,
            );
          }
          // As deleteCollection (SUC-57 L7): a payment that landed since the first read keeps its month.
          const late = await Promise.all(months.map(async (c) => (await listPaymentRows(db, c.$id)).length > 0));
          if (late.some(Boolean)) throw new ForbiddenError(stopMonthlyPlan.name);
          // Security review L1: as lowerCollectionAmount, the gate again just before commit (Settlement, Closed).
          if ((await creatorOfOpenTrip(ctx, input.tripId)) === null) throw new GateClosed();
        });
        removed += months.length;
      } catch (error) {
        if (error instanceof GateClosed) throw new ForbiddenError(stopMonthlyPlan.name);
        if (!(error instanceof ForbiddenError)) throw error;
        // A payment landed in this batch: none of it was written. Remove the rest one month at a time.
        for (const c of months) {
          if ((await listPaymentRows(db, c.$id)).length > 0) continue;
          batch = [c];
          batchOps = 0;
          await flush();
        }
      }
    };
    for (const c of removable) {
      const ops = (amounts.get(c.$id)?.length ?? 0) + 3; // amounts, the row, the Change history row, and the re-check's room
      if (batchOps + ops > TRANSACTION_MAX_OPERATIONS) await flush();
      batch.push(c);
      batchOps += ops;
    }
    await flush();

    // The months that stay, renumbered "1/k" to "k/k" by due date, where the name still ends that way.
    const kept = (await listCollectionRows(db, input.tripId))
      .filter((c) => c.planId === planId)
      .toSorted((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number);
    const renames = kept.flatMap((c, i) => {
      const match = c.name ? PLACE.exec(c.name) : null;
      if (!match) return [];
      const name = `${match[1]} ${i + 1}/${kept.length}`;
      return name === c.name ? [] : [{ c, name }];
    });
    for (let i = 0; i < renames.length; i += TRANSACTION_MAX_OPERATIONS / 2) {
      const part = renames.slice(i, i + TRANSACTION_MAX_OPERATIONS / 2);
      await inTransaction(db, async (transactionId) => {
        for (const { c, name } of part) {
          await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.collections, rowId: c.$id, data: { name }, transactionId });
          await addChange(
            db,
            { tripId: input.tripId, memberId: me.$id, action: "collection_updated", targetId: c.$id, fields: [{ field: "name", before: c.name, after: name }] },
            transactionId,
          );
        }
      });
    }
    return { removed };
  },
});
