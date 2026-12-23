import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { standingOf } from "@/domain/collections";
import type { Satang } from "@/domain/money";
import { BUDGET_TYPES, MONEY_MODES, type BudgetType, type MoneyMode } from "@/domain/trip-budget";
import { plannedCollections } from "@/domain/planned-rounds";
import { STICKERS } from "@/domain/stickers";
import { bangkokDay } from "@/domain/thai-date";
import { isTripCode } from "@/domain/trip-code";
import { tripDateIssue, tripRangeIssue, tripTextIssue } from "@/domain/trip-input-limits";
import { bangkokToday, isCalendarDate, tripGroup, tripPhase, type TripGroup, type TripPhase } from "@/domain/trip-phase";
import { TONES, TRIP_THEMES, type Tone } from "@/domain/trip-theme";
import { hashedRowId, MAX_OPEN_TRIPS, MAX_TRIPS_CREATED_PER_HOUR } from "../limits";
import { addChange } from "./change-history";
import { bahtAmount, dueDate, optionalName, targetAmount, untilDate } from "./fields";
import { newInviteToken } from "./invite-token";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { NO_TRIP_ACCOUNT_YET, sealedTripAccount } from "./receiving-method";
import { DATABASE_ID, TABLES } from "./schema";
import { maskedTripAccount, newTripAccountChoiceOf, newTripAccountFields, tripAccountOfChoice } from "./trip-account";

/**
 * Trips (SUC-8): the Trip record, its Members' rows as far as Trip creation needs them, and its one
 * Pool wallet. Reads and mutations for the Trip entity live here (docs/architecture.md).
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

// ---------------------------------------------------------------- input

// Only what the pickers offer: the 36 themes, the mixer's three tones and the 84 stickers.
const themeId = z.enum(TRIP_THEMES.map((t) => t.id));
const tone = z.enum(Object.keys(TONES) as Tone[]);
const stickerId = z.enum(STICKERS.map((s) => s.id));
export const rowId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/);

/** A Trip's look: its 3-letter code, one theme or a mixed colour, and one sticker. */
export const tripLookInput = z.object({
  code: z.string().refine(isTripCode),
  theme: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("preset"), id: themeId }),
    z.object({ kind: z.literal("mix"), hue: z.number().int().min(0).max(359), tone }),
  ]),
  sticker: stickerId,
});

export type TripLook = z.output<typeof tripLookInput>;

const text = (max: number) => z.string().trim().min(1).max(max);
const calendarDate = z.string().refine(isCalendarDate);

export const tripDetailsInput = z
  .object({ name: text(60), destination: text(60), startDate: calendarDate, endDate: calendarDate })
  .refine((d) => d.endDate >= d.startDate, { path: ["endDate"], message: "ends before it starts" });

/**
 * SUC-93: a new Trip's details, with the input limits (src/domain/trip-input-limits.ts) on every field,
 * each refused under its own path with the limit's code: `too_far` and `too_long` on the dates,
 * `bad_character` on the name and the destination. Not part of tripDetailsInput on purpose: Edit trip
 * shares that schema and applies a limit only to a field that changed, so a Trip saved before the limits
 * can still be renamed. No read applies them.
 */
const newTripDetails = tripDetailsInput.superRefine((details, ctx) => {
  const refuse = (field: keyof typeof details, code: string | null) => {
    if (code) ctx.addIssue({ code: "custom", path: [field], message: code, params: { code } });
  };
  const today = bangkokToday();
  refuse("name", tripTextIssue(details.name));
  refuse("destination", tripTextIssue(details.destination));
  refuse("startDate", tripDateIssue(details.startDate, today));
  refuse("endDate", tripDateIssue(details.endDate, today));
  refuse("endDate", tripRangeIssue(details.startDate, details.endDate));
});

/** At most this many rounds can be planned while creating a Trip (S03). A repeating round makes more Collections. */
export const MAX_PLANNED_COLLECTIONS = 12;

/** Room for " 12/24" after a plan's name, inside the 60 the column holds (as S07). */
const PLAN_NAME_MAX = 54;

/** SUC-111: a round on the money step. Without `repeat` it is one Collection, as before. */
const plannedRound = z.object({
  amount: bahtAmount,
  dueDate,
  repeat: z.enum(["once", "weekly", "monthly"]).default("once"),
  untilDate,
  target: targetAmount,
});

/** SUC-113: a budget as the form sends it. `trip` and `split` need an amount; `private` is the sender's own, or none yet. */
export const newBudget = z
  .object({ type: z.enum(BUDGET_TYPES), amount: targetAmount })
  .superRefine((budget, ctx) => {
    if (budget.type !== "private" && budget.amount === null) ctx.addIssue({ code: "custom", path: ["amount"], message: "required", params: { code: "required" } });
  });
export type NewBudget = z.output<typeof newBudget>;
type NewNoPoolMoney = { moneyMode: MoneyMode; budget: NewBudget | null };

/**
 * Everything the Create trip steps collect. The Money holder is the creator: the only Member yet.
 * `collections` are Collections planned up front (amount per person, due date), saved as "เก็บเงินรอบที่ N".
 *
 * SUC-86: `tripAccount` says who holds the money and where the Trip account comes from (trip-account.ts):
 * the creator with a copy of their Personal account ("personal", no number in the request), the creator
 * with a separate account ("separate", the default: typed, or the text of their own bank QR, which the
 * server reads itself), or "later" (no account yet). No Collection is planned on a Trip with no Trip
 * account (ADR 0008 section 5): refused as `collections` / `no_account`.
 */
export const createTripInput = z
  .object({
    collections: z.array(plannedRound).max(MAX_PLANNED_COLLECTIONS).default([]),
    /** SUC-111: a repeating round's name, in the creator's language (the action fills these in). */
    planNames: z.object({ weekly: optionalName(PLAN_NAME_MAX), monthly: optionalName(PLAN_NAME_MAX) }).optional(),
    details: newTripDetails,
    look: tripLookInput,
    ...newTripAccountFields,
    /** SUC-113 (ADR 0014): "pool" (the default) collects money; the other two make a no-pool Trip. */
    moneyMode: z.enum(["pool", ...MONEY_MODES]).default("pool"),
    /** SUC-113, a no-pool Trip only: `amount` is the Trip's, or the creator's own with "private" (optional there). */
    budget: newBudget.optional(),
  })
  .transform((sent, ctx) => {
    const { details, look } = sent;
    if (sent.moneyMode !== "pool") {
      // No pool: nobody holds money, so there is no Trip account and no Collection to plan.
      if (sent.collections.length > 0) {
        ctx.addIssue({ code: "custom", path: ["collections"], params: { code: "no_pool" } });
        return z.NEVER;
      }
      const noPool: NewNoPoolMoney = { moneyMode: sent.moneyMode, budget: sent.budget ?? null };
      return { collections: [], details, look, account: { source: "later" as const }, noPool };
    }
    const account = newTripAccountChoiceOf(sent, ctx);
    if (sent.tripAccount === "later" && sent.collections.length > 0) {
      ctx.addIssue({ code: "custom", path: ["collections"], params: { code: "no_account" } });
      return z.NEVER;
    }
    // SUC-111: a repeating round becomes its plan's Collections here, with ADR 0012's rules.
    const planned = plannedCollections(
      sent.collections.map((round) => ({
        repeat: round.repeat,
        amountSatang: round.amount,
        dueDate: round.dueDate,
        untilDate: round.repeat === "once" ? null : round.untilDate,
        targetSatang: round.repeat === "once" ? null : round.target,
      })),
    );
    if (!planned.ok) {
      for (const problem of planned.problems) {
        ctx.addIssue({ code: "custom", path: ["collections", problem.round, problem.path], params: { code: problem.code } });
      }
      return z.NEVER;
    }
    const names = { weekly: sent.planNames?.weekly ?? null, monthly: sent.planNames?.monthly ?? null };
    const collections = planned.collections.map(({ dueDate, amountSatang, round, plan }) => ({
      dueDate,
      amount: amountSatang,
      round,
      // "ออมรายเดือน 2/6", as S07 names a plan's Collections.
      name: plan && names[plan.cadence] ? `${names[plan.cadence]} ${plan.index + 1}/${plan.count}` : null,
      repeats: plan !== null,
    }));
    return { collections, details, look, account, noPool: null as NewNoPoolMoney | null };
  });

export type CreateTripInput = z.output<typeof createTripInput>;

// ---------------------------------------------------------------- rows

type TripRow = Models.Row & {
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  code: string;
  themeId: string | null;
  mixHue: number | null;
  mixTone: "sod" | "pastel" | "khem" | null;
  sticker: string;
  creatorUserId: string;
  closedAt: string | null;
  /** SUC-46. Absent on rows written before the column existed. */
  archivedAt?: string | null;
  deletingAt?: string | null;
  /** SUC-113. Absent until the columns exist: then every Trip reads as a pool Trip. */
  moneyMode?: MoneyMode | null;
  budgetType?: BudgetType | null;
  budgetSatang?: number | null;
};

type MemberRow = Models.Row & { tripId: string; userId: string | null; name: string };
type CollectionRow = Models.Row & { tripId: string; amountSatang: number };
type AmountRow = Models.Row & { collectionId: string; memberId: string; amountSatang: number };
type PaymentRow = Models.Row & { collectionId: string | null; amountSatang: number; status: "waiting" | "confirmed" };

export type TripRecord = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  look: TripLook;
  creatorUserId: string;
  closedAt: string | null;
  /** SUC-46: put away by the Trip creator (read-only, bot silent) until they bring it back. */
  archivedAt: string | null;
  /** SUC-113 (ADR 0014): null on a pool Trip. Set: a no-pool Trip, and how its new bills start. */
  moneyMode: MoneyMode | null;
  /** SUC-113: a no-pool Trip's budget, else null. `satang` is null with "private": each Member's own is on their row. */
  budget: { type: BudgetType; satang: Satang | null } | null;
};

/** SUC-113: money is collected on this Trip, as on every Trip made before the choice existed. */
export const hasPool = (trip: Pick<TripRecord, "moneyMode">): boolean => trip.moneyMode === null;

/**
 * SUC-113: refuses (`trip` / `no_pool`) a write to the Pool wallet of a Trip that collects no money. Asked
 * by the writes that would start one: a Pool expense, an Advance, an own-money cost, a Money holder or a
 * Trip account. A Collection is refused already, for want of a Trip account.
 */
export async function mustHavePool(mutation: string, db: MutationContext["db"], tripId: string): Promise<void> {
  const trip = await getTripRecord(db, tripId);
  if (trip && !hasPool(trip)) throw new InvalidInputError(mutation, [{ path: "trip", code: "no_pool" }]);
}

/**
 * A Trip whose records may change: not Closed and not archived (SUC-46). Every write and every bot
 * push checks this one rule, so an archived Trip refuses them all.
 */
export function acceptsChanges(trip: Pick<TripRecord, "closedAt" | "archivedAt">): boolean {
  return trip.closedAt === null && trip.archivedAt === null;
}

/** A Trip row the delete job is removing (SUC-46): gone for everyone from the moment it is marked. */
const isBeingDeleted = (row: TripRow) => Boolean(row.deletingAt);

const toRecordFlags = (row: Pick<TripRow, "closedAt" | "archivedAt">) => ({ closedAt: row.closedAt, archivedAt: row.archivedAt ?? null });

function lookColumns(look: TripLook) {
  return {
    code: look.code,
    themeId: look.theme.kind === "preset" ? look.theme.id : null,
    mixHue: look.theme.kind === "mix" ? look.theme.hue : null,
    mixTone: look.theme.kind === "mix" ? look.theme.tone : null,
    sticker: look.sticker,
  };
}

function toRecord(row: TripRow): TripRecord {
  const theme: TripLook["theme"] =
    row.mixHue !== null && row.mixTone !== null
      ? { kind: "mix", hue: row.mixHue, tone: row.mixTone }
      : { kind: "preset", id: themeId.catch("tomato").parse(row.themeId) };
  return {
    id: row.$id,
    name: row.name,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    // A theme or sticker removed from the pickers later still renders: tomato, the luggage.
    look: { code: row.code, theme, sticker: stickerId.catch("luggage").parse(row.sticker) },
    creatorUserId: row.creatorUserId,
    closedAt: row.closedAt,
    archivedAt: row.archivedAt ?? null,
    moneyMode: row.moneyMode ?? null,
    // Kept on the row if the pool is turned on, and read again only if it is turned off.
    budget: row.moneyMode && row.budgetType ? { type: row.budgetType, satang: row.budgetType === "private" ? null : (row.budgetSatang ?? null) } : null,
  };
}

/** The Trip, or null when there is none or it is being deleted (SUC-46). */
export async function getTripRecord(db: Ctx["db"], tripId: string): Promise<TripRecord | null> {
  try {
    const row = await db.getRow<TripRow>({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: tripId });
    return isBeingDeleted(row) ? null : toRecord(row);
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export async function isMember(db: Ctx["db"], tripId: string, userId: string): Promise<boolean> {
  const { rows } = await db.listRows<MemberRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.members,
    queries: [Query.equal("tripId", tripId), Query.equal("userId", userId), Query.limit(1)],
    total: false,
  });
  return rows.length > 0;
}

/**
 * The Trip's name for the browser tab, for its Members only: anyone else (or a malformed ID) gets null,
 * so a link to someone else's Trip never shows its name.
 */
export async function tripNameFor(ctx: Ctx, tripId: string): Promise<string | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const [trip, member] = await Promise.all([getTripRecord(ctx.db, tripId), isMember(ctx.db, tripId, ctx.actor.userId)]);
  return trip && member ? trip.name : null;
}

/** The Trip, when the actor is its Trip creator and it accepts changes (SUC-9 authorize rules, SUC-46). */
export async function creatorOfOpenTrip(ctx: Ctx, tripId: string): Promise<TripRecord | null> {
  if (!ctx.actor) return null;
  const trip = await getTripRecord(ctx.db, tripId);
  return trip && trip.creatorUserId === ctx.actor.userId && acceptsChanges(trip) ? trip : null;
}

/** The Trip, when the actor is its Trip creator, in any phase, Closed or archived (SUC-46). */
export async function creatorOfTrip(ctx: Ctx, tripId: string): Promise<TripRecord | null> {
  if (!ctx.actor) return null;
  const trip = await getTripRecord(ctx.db, tripId);
  return trip && trip.creatorUserId === ctx.actor.userId ? trip : null;
}

/** Appwrite takes at most 100 values in one equal query. */
const QUERY_VALUES = 100;

// The numbers live with every other abuse limit (SUC-52); pages and tests still read them from here.
export { MAX_OPEN_TRIPS, MAX_TRIPS_CREATED_PER_HOUR };

const HOUR_MS = 60 * 60_000;

/** How many Trips the person created after `since` (an ISO time), up to the hourly limit. */
async function countTripsCreatedSince(db: Ctx["db"], userId: string, since: string): Promise<number> {
  const { rows } = await db.listRows<TripRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.trips,
    queries: [
      Query.equal("creatorUserId", userId),
      Query.greaterThan("$createdAt", since),
      Query.select(["$id"]),
      Query.limit(MAX_TRIPS_CREATED_PER_HOUR),
    ],
    total: false,
  });
  return rows.length;
}

export async function countOpenTrips(db: Ctx["db"], userId: string): Promise<number> {
  return (await readOpenTrips(db, userId)).openCount;
}

/**
 * Every Trip the person is a Member of, and how many of those are open, read in full (SUC-40): the
 * memberships a page of 100 at a time, and each page's Trips in one read (100 IDs, Appwrite's most).
 */
async function readOpenTrips(db: Ctx["db"], userId: string): Promise<{ tripIds: string[]; openCount: number }> {
  const tripIds: string[] = [];
  let openCount = 0;
  for (let cursor: string | undefined; ; ) {
    const { rows: memberships } = await db.listRows<MemberRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.members,
      queries: [
        Query.equal("userId", userId),
        Query.select(["$id", "tripId"]),
        Query.limit(QUERY_VALUES),
        ...(cursor ? [Query.cursorAfter(cursor)] : []),
      ],
      total: false,
    });
    if (memberships.length === 0) break;
    // One Member row per Trip and person (the unique index), so a page holds no Trip twice.
    const pageTripIds = memberships.map((m) => m.tripId);
    tripIds.push(...pageTripIds);
    const { rows: trips } = await db.listRows<TripRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.trips,
      queries: [
        Query.equal("$id", pageTripIds),
        Query.isNull("closedAt"),
        Query.isNull("archivedAt"),
        Query.isNull("deletingAt"),
        Query.select(["$id", "closedAt", "archivedAt", "deletingAt"]),
        Query.limit(QUERY_VALUES),
      ],
      total: false,
    });
    openCount += trips.filter((t) => !isBeingDeleted(t) && acceptsChanges(toRecordFlags(t))).length;
    if (memberships.length < QUERY_VALUES) break;
    cursor = memberships.at(-1)!.$id;
  }
  return { tripIds, openCount };
}

/**
 * The row ID of a new Trip's first Change history row (SUC-40), from the creator and every Trip they
 * were in when the create read them. Two creates at the same moment read the same Trips, get the same ID,
 * and the second one's transaction fails on the taken ID and rolls back, so the open-Trip cap holds
 * exactly. The next create reads the new Trip too, so its ID differs. The same Trips are only read again
 * once the new Trip is deleted, and the delete job removes this row with it: the Trip creator is never
 * removed from their own Trip.
 */
function createSlotId(userId: string, tripIds: string[]): string {
  return hashedRowId("trip", [userId, tripIds.toSorted()]);
}

// ---------------------------------------------------------------- reads

/**
 * What the browser may see of a Trip. No LINE user IDs: the creator is reduced to `isCreator`
 * for the viewer (security acceptance criterion on SUC-8).
 */
export type TripView = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  look: TripLook;
  phase: TripPhase;
  group: TripGroup;
  closed: boolean;
  /** SUC-46: an Archived Trip (read-only for every Member, in its own group on My Trips). */
  archived: boolean;
  /** A Closed Trip: the Bangkok day it closed (YYYY-MM-DD). */
  closedOn?: string;
  isCreator: boolean;
  /** SUC-113: set on a no-pool Trip only. */
  moneyMode?: MoneyMode;
};

export type TripCard = TripView & {
  memberCount: number;
  /**
   * What the viewer still owes across the Trip's Collections (a waiting Slip still counts). Null when
   * nothing is asked of them: no Collections, exempt from all, or the Trip is Closed. Theirs only.
   */
  viewerRemainingSatang: Satang | null;
  /** The part of viewerRemainingSatang that waiting Slips would cover once confirmed (0: none). */
  viewerWaitingSatang: Satang;
};

function toView(trip: TripRecord, viewerUserId: string, today: string): TripView {
  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    look: trip.look,
    phase: tripPhase(trip, today),
    group: tripGroup(trip, today),
    closed: trip.closedAt !== null,
    archived: trip.archivedAt !== null,
    ...(trip.closedAt !== null && { closedOn: bangkokDay(trip.closedAt) }),
    isCreator: trip.creatorUserId === viewerUserId,
    ...(trip.moneyMode && { moneyMode: trip.moneyMode }),
  };
}

/** "my Trips": every Trip the actor is a Member of (at most 100), soonest start first. Empty when signed out. */
export async function listTripsFor(ctx: Ctx, today: string = bangkokToday()): Promise<TripCard[]> {
  if (!ctx.actor) return [];
  const { db } = ctx;
  const { rows: memberships } = await db.listRows<MemberRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.members,
    queries: [Query.equal("userId", ctx.actor.userId), Query.select(["$id", "tripId"]), Query.limit(100)],
    total: false,
  });
  const tripIds = [...new Set(memberships.map((m) => m.tripId))];
  if (tripIds.length === 0) return [];
  const myMemberIds = memberships.map((m) => m.$id);

  const [{ rows: trips }, { rows: members }, { rows: collections }, { rows: myPayments }] = await Promise.all([
    db.listRows<TripRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.trips,
      queries: [Query.equal("$id", tripIds), Query.limit(tripIds.length)],
      total: false,
    }),
    db.listRows<MemberRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.members,
      queries: [Query.equal("tripId", tripIds), Query.select(["tripId"]), Query.limit(5000)],
      total: false,
    }),
    db.listRows<CollectionRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.collections,
      queries: [Query.equal("tripId", tripIds), Query.select(["$id", "tripId", "amountSatang"]), Query.limit(5000)],
      total: false,
    }),
    // The viewer's own payments only: another Member's money never reaches this function.
    db.listRows<PaymentRow>({
      databaseId: DATABASE_ID,
      tableId: TABLES.payments,
      queries: [
        Query.equal("tripId", tripIds),
        Query.equal("memberId", myMemberIds),
        // voidedAt: a voided payment (SUC-56 M5) counts nowhere (standingOf).
        Query.select(["collectionId", "amountSatang", "status", "voidedAt"]),
        Query.limit(5000),
      ],
      total: false,
    }),
  ]);
  const counts = new Map<string, number>();
  for (const m of members) counts.set(m.tripId, (counts.get(m.tripId) ?? 0) + 1);

  const open = new Set(trips.filter((t) => t.closedAt === null).map((t) => t.$id));
  const owedIn = collections.filter((c) => open.has(c.tripId));
  const myAmounts = await listOwnAmounts(db, owedIn.map((c) => c.$id), myMemberIds);
  const remaining = new Map<string, Satang>();
  const waiting = new Map<string, Satang>();
  for (const collection of owedIn) {
    // As owedSatangOf in collections.ts: the viewer's own amount, or the Collection's. 0 = exempt.
    const owedSatang = myAmounts.get(collection.$id) ?? collection.amountSatang;
    if (owedSatang === 0) continue;
    const payments = myPayments.filter((p) => p.collectionId === collection.$id);
    const { remainingSatang } = standingOf(owedSatang, payments);
    const waitingSatang = payments.filter((p) => p.status === "waiting").reduce((sum, p) => sum + p.amountSatang, 0);
    remaining.set(collection.tripId, (remaining.get(collection.tripId) ?? 0) + remainingSatang);
    // A waiting Slip covers at most what this Collection still asks: never another Collection's part.
    waiting.set(collection.tripId, (waiting.get(collection.tripId) ?? 0) + Math.min(waitingSatang, remainingSatang));
  }

  const userId = ctx.actor.userId;
  return trips
    .filter((row) => !isBeingDeleted(row))
    .map((row) => ({
      ...toView(toRecord(row), userId, today),
      memberCount: counts.get(row.$id) ?? 0,
      viewerRemainingSatang: remaining.get(row.$id) ?? null,
      viewerWaitingSatang: waiting.get(row.$id) ?? 0,
    }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, "th"));
}

/** The viewer's own amounts in these Collections, by Collection ID: one read per 100 Collections. */
async function listOwnAmounts(db: Ctx["db"], collectionIds: string[], memberIds: string[]): Promise<Map<string, Satang>> {
  const chunks: string[][] = [];
  for (let i = 0; i < collectionIds.length; i += QUERY_VALUES) chunks.push(collectionIds.slice(i, i + QUERY_VALUES));
  const pages = await Promise.all(
    chunks.map((ids) =>
      db.listRows<AmountRow>({
        databaseId: DATABASE_ID,
        tableId: TABLES.collectionAmounts,
        queries: [Query.equal("collectionId", ids), Query.equal("memberId", memberIds), Query.limit(5000)],
        total: false,
      }),
    ),
  );
  return new Map(pages.flatMap(({ rows }) => rows.map((a) => [a.collectionId, a.amountSatang] as const)));
}

/** A Trip, only if the actor is one of its Members. Null otherwise (show "not found", never the Trip). */
export async function getTripFor(ctx: Ctx, tripId: string, today: string = bangkokToday()): Promise<TripView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  if (!(await isMember(ctx.db, tripId, ctx.actor.userId))) return null;
  const trip = await getTripRecord(ctx.db, tripId);
  return trip ? toView(trip, ctx.actor.userId, today) : null;
}

// ---------------------------------------------------------------- mutations

/**
 * Any signed-in person can create a Trip, up to MAX_OPEN_TRIPS that are not Closed or archived (refused
 * as the issue `trip` / `too_many_trips`) and MAX_TRIPS_CREATED_PER_HOUR (`trip` / `rate_limited`).
 * In one transaction: the Trip, the creator as its first Member, its one Pool wallet with the creator as
 * Money holder, its first Invite link, and the planned Collections. All of them exist, or none do. Two
 * creates at once by one person share a Change history row ID (createSlotId): the second rolls back.
 */
export const createTrip = defineMutation({
  name: "createTrip",
  input: createTripInput,
  authorize: (ctx) => ctx.actor !== null,
  run: async ({ actor, db }, input): Promise<{ tripId: string }> => {
    const creator = actor!;
    const { tripIds, openCount } = await readOpenTrips(db, creator.userId);
    if (openCount >= MAX_OPEN_TRIPS) {
      throw new InvalidInputError("createTrip", [{ path: "trip", code: "too_many_trips" }]);
    }
    const since = new Date(Date.now() - HOUR_MS).toISOString();
    if ((await countTripsCreatedSince(db, creator.userId, since)) >= MAX_TRIPS_CREATED_PER_HOUR) {
      throw new InvalidInputError("createTrip", [{ path: "trip", code: "rate_limited" }]);
    }
    // SUC-86: the Trip account, or none yet. A copy of the creator's own Personal account is read and
    // encrypted again here, on the server, under the Trip's columns. Before anything is written: refused
    // (`unavailable`) in Production with no PROMPTPAY_KEY (SUC-53).
    const account = input.account.source === "later" ? null : await tripAccountOfChoice({ actor: creator, db }, input.account, "createTrip");
    const { noPool } = input;
    // SUC-113: written only for a no-pool Trip, so a pool Trip never names a column that isn't there yet.
    const noPoolColumns = noPool && {
      moneyMode: noPool.moneyMode,
      budgetType: noPool.budget?.type ?? null,
      budgetSatang: noPool.budget && noPool.budget.type !== "private" ? noPool.budget.amount : null,
    };
    const ownBudget = noPool?.budget?.type === "private" ? noPool.budget.amount : null;
    const walletAccount = account ? sealedTripAccount("createTrip", account) : NO_TRIP_ACCOUNT_YET;
    const tripId = ID.unique();
    const memberId = ID.unique();
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.trips,
        rowId: tripId,
        data: { ...input.details, ...lookColumns(input.look), creatorUserId: creator.userId, closedAt: null, archivedAt: null, deletingAt: null, ...noPoolColumns },
        transactionId,
      });
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.members,
        rowId: memberId,
        data: { tripId, userId: creator.userId, name: creator.name.slice(0, 80), ...(ownBudget !== null && { budgetSatang: ownBudget }) },
        transactionId,
      });
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.poolWallets,
        rowId: ID.unique(),
        data: { tripId, moneyHolderMemberId: memberId, ...walletAccount, holderSince: new Date().toISOString() },
        transactionId,
      });
      // Every set and change of the receiving account is in the Change history, masked (SUC-48). With no
      // Trip account yet (SUC-86) the row says so (`after` null); the first set writes its own.
      await addChange(
        db,
        {
          rowId: createSlotId(creator.userId, tripIds),
          tripId,
          memberId,
          memberName: creator.name,
          action: "promptpay_set",
          targetId: tripId,
          fields: [{ field: "promptPayId", after: account ? maskedTripAccount(account) : null }],
        },
        transactionId,
      );
      // The first Invite link, so S04 "just created" can offer it straight away (SUC-9).
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.invites,
        rowId: ID.unique(),
        data: { tripId, token: newInviteToken() },
        transactionId,
      });
      // SUC-111: each repeating round is one plan: its Collections share one planId (ADR 0012).
      const planIds = new Map<number, string>();
      for (const [index, collection] of input.collections.entries()) {
        const collectionId = ID.unique();
        let planId: string | undefined;
        if (collection.repeats) {
          planId = planIds.get(collection.round) ?? ID.unique();
          planIds.set(collection.round, planId);
        }
        await db.createRow({
          databaseId: DATABASE_ID,
          tableId: TABLES.collections,
          rowId: collectionId,
          data: { tripId, number: index + 1, name: collection.name, dueDate: collection.dueDate, amountSatang: collection.amount, ...(planId && { planId }) },
          transactionId,
        });
        await addChange(
          db,
          {
            tripId,
            memberId,
            memberName: creator.name,
            action: "collection_created",
            targetId: collectionId,
            fields: [
              ...(collection.name ? [{ field: "name", after: collection.name }] : []),
              { field: "dueDate", after: collection.dueDate },
              { field: "amountSatang", after: collection.amount },
            ],
          },
          transactionId,
        );
      }
      await db.updateTransaction({ transactionId, commit: true });
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
      // The slot ID was taken: another create of theirs landed first, or a deleted Trip's rows are still
      // going. Refused as `trip` / `busy`, which the form shows as its "try again" message.
      if ((error as { code?: number }).code === 409) throw new InvalidInputError("createTrip", [{ path: "trip", code: "busy" }]);
      throw error;
    }
    return { tripId };
  },
});

/** Only the Trip creator changes the look (code, colour, sticker), and never on a Closed Trip. */
export const updateTripLook = defineMutation({
  name: "updateTripLook",
  input: z.object({ tripId: rowId, look: tripLookInput }),
  authorize: async ({ actor, db }, input) => {
    if (!actor) return false;
    const trip = await getTripRecord(db, input.tripId);
    return trip !== null && trip.creatorUserId === actor.userId && acceptsChanges(trip);
  },
  run: async ({ db }, input) => {
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.trips, rowId: input.tripId, data: lookColumns(input.look) });
  },
});
