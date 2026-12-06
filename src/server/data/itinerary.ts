import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import { isMapUrl, MAP_URL_MAX, moveItem, NOTE_MAX, TITLE_MAX, type ItineraryEntry } from "@/domain/itinerary";
import { bangkokToday, isCalendarDate, tripPhaseInfo, type TripPhaseInfo } from "@/domain/trip-phase";
import { addChange, fieldsFit, type FieldChange } from "./change-history";
import { actorMemberRow } from "./collections";
import { choice, optionalName, requiredText } from "./fields";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { inTransaction } from "./pool-expenses";
import { isThroughAiApp } from "./record-origin";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsChanges, creatorOfOpenTrip, getTripRecord, isMember, rowId, type TripRecord } from "./trips";

/**
 * The Itinerary (SUC-19): a Trip's day-by-day list of planned items. Every Member reads it; only the
 * Trip creator adds, edits, moves or deletes an item, and only while the Trip is not Closed or archived.
 * In the app, no Change history: a deleted item is gone.
 *
 * Through an AI app (SUC-89), under the same rules, with three more:
 * - a delete writes a Change history row that names the app's host and keeps the whole item, so a
 *   person can add it back by hand. An item too long for the row to keep whole is not deleted
 *   (deleteItineraryItem);
 * - an edit writes a Change history row that names the app's host and keeps each field it replaced,
 *   in the same transaction as the edit (saveItineraryItem). An add writes none: it is there to see,
 *   and can be deleted;
 * - the map link is never set or changed: an edit does not write the column at all. It is the one thing
 *   here every Member can press, so it is typed by a Member, in the app (saveItineraryItem).
 *
 * Order: each item has a stored position, across the whole Trip. The screen shows each day with timed
 * items first by time, then untimed ones in saved order (sortDay), so a move only ever swaps an item
 * with its neighbour of the same day and the same time, or no time (moveItem).
 */

type Ctx = Pick<MutationContext, "actor" | "db">;

export type ItineraryItemRow = Models.Row & {
  tripId: string;
  date: string;
  time: string | null;
  title: string;
  note: string | null;
  mapUrl: string | null;
  position: number;
};

/** Enough for any Trip in v1. */
const ROW_LIMIT = 5000;

/** The Trip's items in saved order. Equal positions (two saves at once) fall back to when they were made. */
async function listItemRows(db: Ctx["db"], tripId: string): Promise<ItineraryItemRow[]> {
  const { rows } = await db.listRows<ItineraryItemRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.itineraryItems,
    queries: [Query.equal("tripId", tripId), Query.limit(ROW_LIMIT)],
    total: false,
  });
  return rows.toSorted((a, b) => a.position - b.position || a.$createdAt.localeCompare(b.$createdAt) || a.$id.localeCompare(b.$id));
}

/**
 * The Trip's items on a day outside these dates, in date order (SUC-79: a Trip's new dates must still
 * cover every item).
 */
export async function listItemsOutside(db: Ctx["db"], tripId: string, startDate: string, endDate: string): Promise<Array<{ title: string; date: string }>> {
  const rows = await listItemRows(db, tripId);
  return rows
    .filter((row) => row.date < startDate || row.date > endDate)
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(({ title, date }) => ({ title, date }));
}

/** An item of this Trip, or null (also for one of another Trip). */
async function getItemRow(db: Ctx["db"], tripId: string, itemId: string): Promise<ItineraryItemRow | null> {
  try {
    const row = await db.getRow<ItineraryItemRow>({ databaseId: DATABASE_ID, tableId: TABLES.itineraryItems, rowId: itemId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

const toEntry = (row: ItineraryItemRow): ItineraryEntry => ({
  itemId: row.$id,
  date: row.date,
  ...(row.time ? { time: row.time } : {}),
  title: row.title,
  ...(row.note ? { note: row.note } : {}),
  ...(row.mapUrl ? { mapUrl: row.mapUrl } : {}),
});

// ---------------------------------------------------------------- reads

export type ItineraryView = {
  /** The Trip's phase (Closed beats the dates): which tabs the Trip's bar shows. */
  phase: TripPhaseInfo["phase"];
  /** The Trip's dates, YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  /** Bangkok's calendar day: the screen marks it วันนี้. */
  today: string;
  /** Every item, in saved order. */
  items: ItineraryEntry[];
  /** The viewer is the Trip creator and the Trip is not Closed or archived. */
  canEdit: boolean;
};

/** A Trip's Itinerary, for its Members only (null for anyone else). */
export async function getItineraryFor(ctx: Ctx, tripId: string, today: string = bangkokToday()): Promise<ItineraryView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success) return null;
  const { userId } = ctx.actor;
  const [trip, member, rows] = await Promise.all([getTripRecord(ctx.db, tripId), isMember(ctx.db, tripId, userId), listItemRows(ctx.db, tripId)]);
  if (!trip || !member) return null;
  return {
    phase: tripPhaseInfo(trip, today).phase,
    startDate: trip.startDate,
    endDate: trip.endDate,
    today,
    items: rows.map(toEntry),
    canEdit: trip.creatorUserId === userId && acceptsChanges(trip),
  };
}

// ---------------------------------------------------------------- mutations

function fail(ctx: z.RefinementCtx, code: string): typeof z.NEVER {
  ctx.addIssue({ code: "custom", message: code, params: { code } });
  return z.NEVER;
}

/** A calendar day. Whether it is a day of the Trip is checked in `run`, against the Trip as it is then. */
const itemDate = z.string().transform((text, ctx) => {
  if (!text) return fail(ctx, "required");
  if (!isCalendarDate(text)) return fail(ctx, "out_of_range");
  return text;
});

/** "HH:MM", 24-hour, or empty for no time (null). */
const itemTime = z
  .string()
  .optional()
  .transform((text, ctx) => {
    const value = text?.trim() ?? "";
    if (!value) return null;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return fail(ctx, "invalid");
    return value;
  });

/** An http(s) link with a host, or empty for none (null). Never a javascript:, data: or other link. */
const mapUrl = z
  .string()
  .optional()
  .transform((text, ctx) => {
    const value = text?.trim() ?? "";
    if (!value) return null;
    if (value.length > MAP_URL_MAX) return fail(ctx, "too_long");
    if (!isMapUrl(value)) return fail(ctx, "invalid");
    return value;
  });

const saveInput = z.object({
  tripId: rowId,
  /** Empty: a new item. */
  itemId: z.union([z.literal("").transform(() => undefined), rowId]).optional(),
  date: itemDate,
  time: itemTime,
  title: requiredText(TITLE_MAX),
  note: optionalName(NOTE_MAX),
  mapUrl,
});

/**
 * The Trip when the actor is its Trip creator and it accepts changes, and the item (when one is named)
 * is one of the Trip's. Null otherwise: nobody else changes the Itinerary, the Money holder included.
 */
async function creatorOfOpenTripItem(ctx: Ctx, tripId: string, itemId: string | undefined): Promise<{ trip: TripRecord; row: ItineraryItemRow | null } | null> {
  const [trip, row] = await Promise.all([creatorOfOpenTrip(ctx, tripId), itemId ? getItemRow(ctx.db, tripId, itemId) : null]);
  if (!trip || (itemId && !row)) return null;
  return { trip, row };
}

const nextPosition = (rows: readonly ItineraryItemRow[]) => rows.reduce((max, r) => Math.max(max, r.position + 1), 0);

// ---------------------------------------------------------------- SUC-89: what a change through an AI app records

type ItemText = Pick<ItineraryItemRow, "date" | "time" | "title" | "note">;

/**
 * An item's fields as a Change history row keeps them. The title and note lose their control
 * characters (a note keeps its line breaks): unseen characters take six characters each in the row and
 * could crowd the rest out.
 */
const historyValues = <Item extends ItemText>(item: Item) => ({
  ...item,
  title: item.title.replace(/\p{Cc}/gu, ""),
  note: item.note && item.note.replace(/[^\P{Cc}\n]/gu, ""),
});

/** What a deleted item held, as its Change history row keeps it: its title, and every other field that was filled in. */
const deletedItemFields = (row: ItineraryItemRow): FieldChange[] => {
  const held = historyValues(row);
  return (["date", "time", "title", "note", "mapUrl"] as const).flatMap((field) => (held[field] || field === "title" ? [{ field, before: held[field] }] : []));
};

/**
 * What an edit replaced, as its Change history row keeps it: the title the item had (`itemTitle`, which
 * names the row), then each field that changed, before and after. Empty when nothing changed. Never
 * the map link: through an AI app an edit does not touch it.
 */
function editedItemFields(before: ItineraryItemRow, after: ItemText): FieldChange[] {
  const [was, now] = [historyValues(before), historyValues(after)];
  const changed = (["date", "time", "title", "note"] as const).filter((field) => (before[field] ?? null) !== (after[field] ?? null));
  if (changed.length === 0) return [];
  return [{ field: "itemTitle", before: was.title }, ...changed.map((field) => ({ field, before: was[field] ?? null, after: now[field] ?? null }))];
}

/** A Change history row that must keep every field: refused (`item` / `too_long_for_history`) when it can't. */
function mustFitHistory(mutation: string, fields: readonly FieldChange[]): void {
  if (!fieldsFit(fields)) throw new InvalidInputError(mutation, [{ path: "item", code: "too_long_for_history" }]);
}

/** The Trip creator adds an item (last in saved order) or changes one. */
export const saveItineraryItem = defineMutation({
  name: "saveItineraryItem",
  input: saveInput,
  authorize: async (ctx, input) => (await creatorOfOpenTripItem(ctx, input.tripId, input.itemId)) !== null,
  run: async (ctx, input): Promise<{ itemId: string }> => {
    const { db } = ctx;
    // Re-read just before writing: the Trip may have closed, or the item gone, since authorize.
    const [found, rows] = await Promise.all([creatorOfOpenTripItem(ctx, input.tripId, input.itemId), listItemRows(db, input.tripId)]);
    if (!found) throw new ForbiddenError(saveItineraryItem.name);
    const { trip, row: before } = found;
    // A day of the Trip; an edit may keep the day it already has, even one the Trip no longer covers.
    const inTrip = input.date >= trip.startDate && input.date <= trip.endDate;
    if (!inTrip && input.date !== before?.date) throw new InvalidInputError(saveItineraryItem.name, [{ path: "date", code: "out_of_range" }]);

    // SUC-89: through an AI app the map link is never set or changed, whatever was sent. An add gets
    // none. An edit leaves the column out of the update, so a link a Member changes in the app in the
    // meantime is not put back.
    const viaAiApp = isThroughAiApp(ctx);
    const data = { date: input.date, time: input.time, title: input.title, note: input.note };
    if (!before) {
      const itemId = ID.unique();
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.itineraryItems,
        rowId: itemId,
        data: { tripId: input.tripId, ...data, mapUrl: viaAiApp ? null : input.mapUrl, position: nextPosition(rows) },
      });
      return { itemId };
    }
    // Moved to another day: it goes last there, as a new item would.
    const position = input.date === before.date ? before.position : nextPosition(rows);
    const item = { databaseId: DATABASE_ID, tableId: TABLES.itineraryItems, rowId: before.$id };
    if (!viaAiApp) {
      await db.updateRow({ ...item, data: { ...data, mapUrl: input.mapUrl, position } });
      return { itemId: before.$id };
    }
    // SUC-89: through an AI app the edit and a Change history row are written together. The row names
    // the app's host (withChangeSource) and keeps each field the edit replaced. Nothing changed: no row.
    const fields = editedItemFields(before, data);
    if (fields.length === 0) return { itemId: before.$id };
    mustFitHistory(saveItineraryItem.name, fields);
    const me = await actorMemberRow(ctx, input.tripId);
    if (!me) throw new ForbiddenError(saveItineraryItem.name);
    await inTransaction(db, async (transactionId) => {
      await db.updateRow({ ...item, data: { ...data, position }, transactionId });
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "itinerary_item_edited", targetId: before.$id, fields },
        transactionId,
      );
    });
    return { itemId: before.$id };
  },
});

const itemInput = { tripId: rowId, itemId: rowId };

/**
 * The Trip creator moves an item one place up or down among the items it can swap with (moveItem):
 * the two items trade positions, in one transaction. At an end it does nothing.
 */
export const moveItineraryItem = defineMutation({
  name: "moveItineraryItem",
  input: z.object({ ...itemInput, direction: choice(["up", "down"]) }),
  authorize: async (ctx, input) => (await creatorOfOpenTripItem(ctx, input.tripId, input.itemId)) !== null,
  run: async (ctx, input) => {
    const { db } = ctx;
    const [found, rows] = await Promise.all([creatorOfOpenTripItem(ctx, input.tripId, input.itemId), listItemRows(db, input.tripId)]);
    if (!found) throw new ForbiddenError(moveItineraryItem.name);
    const entries = rows.map(toEntry);
    const moved = moveItem(entries, input.itemId, input.direction);
    const swapped = moved.flatMap((entry, i) => (entry === entries[i] ? [] : [{ rowId: entry.itemId, position: rows[i]!.position }]));
    if (swapped.length === 0) return;
    await inTransaction(db, async (transactionId) => {
      for (const { rowId, position } of swapped) {
        await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.itineraryItems, rowId, data: { position }, transactionId });
      }
    });
  },
});

/**
 * The Trip creator deletes an item. In the app it can't be brought back, and nothing records it.
 * Through an AI app (SUC-89) the delete and a Change history row are written together: the row names
 * the app's host (withChangeSource) and keeps the item, so a person can add it back by hand. When the
 * row can't keep the item whole, nothing is deleted: the person deletes it in the app.
 */
export const deleteItineraryItem = defineMutation({
  name: "deleteItineraryItem",
  input: z.object(itemInput),
  authorize: async (ctx, input) => (await creatorOfOpenTripItem(ctx, input.tripId, input.itemId)) !== null,
  run: async (ctx, input) => {
    const { db } = ctx;
    const found = await creatorOfOpenTripItem(ctx, input.tripId, input.itemId);
    if (!found?.row) throw new ForbiddenError(deleteItineraryItem.name);
    const item = { databaseId: DATABASE_ID, tableId: TABLES.itineraryItems, rowId: input.itemId };
    if (!isThroughAiApp(ctx)) {
      await db.deleteRow(item);
      return;
    }
    const me = await actorMemberRow(ctx, input.tripId);
    if (!me) throw new ForbiddenError(deleteItineraryItem.name);
    const fields = deletedItemFields(found.row);
    mustFitHistory(deleteItineraryItem.name, fields);
    await inTransaction(db, async (transactionId) => {
      await db.deleteRow({ ...item, transactionId });
      await addChange(
        db,
        { tripId: input.tripId, memberId: me.$id, memberName: me.name, action: "itinerary_item_deleted", targetId: input.itemId, fields },
        transactionId,
      );
    });
  },
});
