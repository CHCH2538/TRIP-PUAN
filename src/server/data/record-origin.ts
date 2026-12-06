import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { Query } from "node-appwrite";
import { withChangeSource } from "./change-history";
import { ForbiddenError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * Where a money record came from, and what that lets an AI app do with it (SUC-89, ADR 0007 section 6).
 * The one module for the rule: through an AI app a person adds money records, and edits only the ones
 * their own connection to that same app added.
 *
 * - A Collection, a Pool expense, an Advance and a Side expense each store their origin when they are
 *   made: the AI app's host and the Member who added it. A record made in the app stores none, and a
 *   record with none counts as made in the app.
 * - `mayEditRecord` is the check, called from the `authorize` of every mutation an AI app can edit a
 *   money record with. In the app it changes nothing.
 * - `addOnce` makes a retried add store one record.
 *
 * Whether a call comes through an AI app is read from the database handle /api/mcp builds
 * (`throughAiApp`), never from the mutation's input, so no request can claim or hide it. While a write
 * tool runs (`asAiCall`), a handle that names no connection is refused, never taken for the app.
 */

type Db = MutationContext["db"];

/** One person's connection to one AI app: the host of the app's client ID, and the grant the person gave it. */
export type AiConnection = { host: string; grantId: string };

/** The origin columns of a money record. All empty: made in the app. */
export type RecordOrigin = {
  /** The AI app's host (claude.ai, chatgpt.com). */
  originHost?: string | null;
  /** The Member who added it through that app. A Member ID, never a LINE user ID. */
  originMemberId?: string | null;
  /** The add's retry key, hashed with the person, the connection and the call's arguments. Unique per table. */
  originKey?: string | null;
};

/** The kinds of money record an AI app adds, and the table each is stored in (an Advance is a pool_expenses row). */
const ADD_TABLES = {
  collection: TABLES.collections,
  poolExpense: TABLES.poolExpenses,
  advance: TABLES.poolExpenses,
  sideExpense: TABLES.sideExpenses,
} as const;
export type AddKind = keyof typeof ADD_TABLES;

/** The connection behind each database handle `connect` made, with the retry key of the add in progress. */
const connections = new WeakMap<object, AiConnection & { originKey?: string }>();

function connect(db: Db, connection: AiConnection & { originKey?: string }): Db {
  const marked = withChangeSource(db, connection.host);
  connections.set(marked, connection);
  return marked;
}

/**
 * The database as an AI connection's tools get it: every Change history row names the app's host
 * (withChangeSource), and the mutations can tell which connection is acting. Only /api/mcp calls this.
 */
export function throughAiApp(db: Db, connection: AiConnection): Db {
  return connect(db, { host: connection.host, grantId: connection.grantId });
}

/** Set while a write tool of /api/mcp runs. */
const aiCall = new AsyncLocalStorage<true>();

/**
 * Runs a write tool's handler as an AI call: the tool registry runs every write tool through this, on
 * the context /api/mcp built. The connection is still read from the database handle. But while the
 * handler runs, a handle that names none (one a handler wrapped or built again) fails closed: it is
 * never the app, so an edit is refused (`mayEditRecord`) and an add throws (`originOf`).
 */
export function asAiCall<Result>(ctx: Pick<MutationContext, "db">, run: () => Promise<Result>): Promise<Result> {
  if (!connections.has(ctx.db)) throw new Error("a write tool outside an AI connection");
  return aiCall.run(true, run);
}

/** True when the context came from /api/mcp, or when a write tool is running whatever the handle says. */
export function isThroughAiApp(ctx: Pick<MutationContext, "db">): boolean {
  return connections.has(ctx.db) || aiCall.getStore() === true;
}

/**
 * The origin columns for a new money record, spread into its row by the mutation that creates it.
 * In the app: none. `memberId` is the acting person's Member in the record's Trip.
 */
export function originOf(ctx: Pick<MutationContext, "db">, memberId: string): RecordOrigin {
  const connection = connections.get(ctx.db);
  if (!connection) {
    // In an AI call on a handle that lost its connection: no record is stored as if the app made it.
    if (aiCall.getStore()) throw new ForbiddenError("originOf");
    return {};
  }
  return { originHost: connection.host, originMemberId: memberId, ...(connection.originKey && { originKey: connection.originKey }) };
}

/**
 * THE rule for editing a money record. In the app: true, and the mutation's own rules decide. Through
 * an AI app: only a record that this same Member added through this same app. A record made in the
 * app, by another Member's AI app, through another app, or from before the origin was stored: false.
 * In an AI call on a handle that lost its connection: false for every record.
 */
export function mayEditRecord(ctx: Pick<MutationContext, "db">, record: RecordOrigin, memberId: string): boolean {
  const connection = connections.get(ctx.db);
  if (!connection) return !aiCall.getStore();
  return Boolean(record.originHost) && record.originHost === connection.host && Boolean(record.originMemberId) && record.originMemberId === memberId;
}

/** A request with every object's keys in one fixed order, so the order they were sent in changes nothing. Lists keep theirs. */
const inFixedOrder = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(inFixedOrder);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, inner]) => [name, inFixedOrder(inner)]),
  );
};

/**
 * Runs an add at most once per call (ADR 0007 section 6: a retried tool call must not add a second
 * record). `add` creates the record with the context it is given and returns the new row's ID. The
 * same call again (the same key and the same `request`, from the same person on the same connection
 * for the same kind of record) answers with the first record and adds nothing. `request` is all of
 * the tool's arguments but the key, the Trip among them: a key sent again with another Trip or any
 * other argument changed is another call and adds its own record, so no add is dropped because a key
 * was used before. The call is stored only as a hash on the record itself, in the same transaction,
 * under a unique index: of two of the same call at once, one is stored.
 */
export async function addOnce(
  ctx: MutationContext,
  kind: AddKind,
  key: string,
  request: Record<string, unknown>,
  add: (ctx: MutationContext) => Promise<string>,
): Promise<{ id: string; alreadyAdded: boolean }> {
  const connection = connections.get(ctx.db);
  if (!connection || !ctx.actor) throw new ForbiddenError("addOnce");
  const originKey = createHash("sha256")
    .update(JSON.stringify([connection.grantId, ctx.actor.userId, kind, key, inFixedOrder(request)]))
    .digest("hex");
  const stored = async (): Promise<string | null> => {
    const { rows } = await ctx.db.listRows({
      databaseId: DATABASE_ID,
      tableId: ADD_TABLES[kind],
      queries: [Query.equal("originKey", originKey), Query.select(["$id"]), Query.limit(1)],
      total: false,
    });
    return rows[0]?.$id ?? null;
  };

  const first = await stored();
  if (first) return { id: first, alreadyAdded: true };
  try {
    return { id: await add({ ...ctx, db: connect(ctx.db, { ...connection, originKey }) }), alreadyAdded: false };
  } catch (error) {
    // The same call arrived twice at once and the unique index let one in: answer with that one.
    if ((error as { code?: number }).code !== 409) throw error;
    const winner = await stored();
    if (!winner) throw error;
    return { id: winner, alreadyAdded: true };
  }
}
