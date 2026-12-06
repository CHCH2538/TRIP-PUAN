import "server-only";
import { Query, type Models } from "node-appwrite";
import { z } from "zod";
import { checkLimit, hashedRowId } from "../limits";
import { AUTHORIZATION_PARAMS, checkAuthorizationRequest, type RawParams } from "../oauth/authorization-request";
import { STORED_REQUEST_TTL_MS, STORED_REQUESTS_PER_MINUTE } from "../oauth/client-limits";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { deleteRows } from "./oauth-tokens";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * An authorization request kept on the server while the person signs in to LINE again (SUC-90,
 * security condition 6). An unverified app's consent needs a fresh sign-in; the request's own
 * parameters are too long to carry through LINE and back, and what comes back in a URL is not to be
 * trusted. So the page stores the checked request here, sends the person to LINE with only the row's
 * ID, and on the way back reads the parameters from the row: the person returns to the request the
 * server stored. A row belongs to one person, lasts 15 minutes, and is checked again in full when read.
 */

type Db = MutationContext["db"];
type StoredRow = Models.Row & { userId: string; params: string; expiresAt: string };

const MAX_PARAMS_LENGTH = 4096;
/** "ar-" and 33 hex characters: hashedRowId's shape. */
const REQUEST_ID = /^ar-[0-9a-f]{33}$/;

const paramsSchema = z.partialRecord(z.enum(AUTHORIZATION_PARAMS), z.string().max(2048));

const isCode = (error: unknown, code: number) => (error as { code?: number } | null)?.code === code;

/** The stored request's ID from /oauth/authorize's `request` parameter, or null when it is not one. */
export const storedRequestIdOf = (value: unknown): string | null => (typeof value === "string" && REQUEST_ID.test(value) ? value : null);

/**
 * Stores an unverified app's authorization request for the signed-in person and returns its ID. The
 * request is checked in full first, and only one that passes for an unknown app is kept (nothing else
 * needs a fresh sign-in). The same person storing the same request again gets the same row, with its
 * time renewed, so a reload adds nothing. Issue codes: request/<why>, request/too_long, limit/rate_limited.
 */
export const storeAuthorizationRequest = defineMutation({
  name: "storeAuthorizationRequest",
  input: z.object({ params: paramsSchema }),
  authorize: (ctx) => ctx.actor !== null,
  async run({ actor, db }, { params }): Promise<string> {
    const checked = await checkAuthorizationRequest(params as RawParams, actor!.userId);
    if (!checked.ok) throw new InvalidInputError("storeAuthorizationRequest", [{ path: "request", code: checked.error }]);
    if (checked.request.client.tier !== "unknown") throw new InvalidInputError("storeAuthorizationRequest", [{ path: "request", code: "not_needed" }]);

    // Key order fixed, so the same request always makes the same text and the same row ID.
    const text = JSON.stringify(Object.fromEntries(AUTHORIZATION_PARAMS.flatMap((name) => (params[name] === undefined ? [] : [[name, params[name]]]))));
    if (text.length > MAX_PARAMS_LENGTH) throw new InvalidInputError("storeAuthorizationRequest", [{ path: "request", code: "too_long" }]);

    const userId = actor!.userId;
    const now = new Date();
    if (!(await checkLimit(db, "oauth-request", userId, { perMinute: STORED_REQUESTS_PER_MINUTE, failClosed: true }, now))) {
      throw new InvalidInputError("storeAuthorizationRequest", [{ path: "limit", code: "rate_limited" }]);
    }
    const rowId = hashedRowId("ar", [userId, text]);
    const expiresAt = new Date(now.getTime() + STORED_REQUEST_TTL_MS).toISOString();
    try {
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.oauthRequests, rowId, data: { userId, params: text, expiresAt } });
    } catch (error) {
      if (!isCode(error, 409)) throw error;
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.oauthRequests, rowId, data: { expiresAt } });
    }
    return rowId;
  },
});

/**
 * The parameters of a stored request, for the signed-in person who stored it and while it lasts. Null
 * otherwise (another person's, expired, gone, or not a request ID). The caller checks them again.
 */
export async function getStoredAuthorizationRequest({ actor, db }: MutationContext, requestId: string, now: Date = new Date()): Promise<RawParams | null> {
  if (!actor || !REQUEST_ID.test(requestId)) return null;
  let row: StoredRow;
  try {
    row = await db.getRow<StoredRow>({ databaseId: DATABASE_ID, tableId: TABLES.oauthRequests, rowId: requestId });
  } catch (error) {
    if (isCode(error, 404)) return null;
    throw error;
  }
  if (row.userId !== actor.userId || Date.parse(row.expiresAt) <= now.getTime()) return null;
  try {
    const parsed = paramsSchema.safeParse(JSON.parse(row.params));
    return parsed.success ? (parsed.data as RawParams) : null;
  } catch {
    return null;
  }
}

/** For the daily cleanup: stored requests past their time. */
export const deleteExpiredOAuthRequests = (db: Db, now: Date = new Date()) =>
  deleteRows(db, TABLES.oauthRequests, [Query.lessThan("expiresAt", now.toISOString())]);

/** For the account delete: every request the person has stored. */
export const deleteOAuthRequestsOf = async (db: Db, userId: string): Promise<void> => {
  while ((await deleteRows(db, TABLES.oauthRequests, [Query.equal("userId", userId)])) > 0);
};
