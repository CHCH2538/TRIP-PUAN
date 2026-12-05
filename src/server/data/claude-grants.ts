import "server-only";
import { randomBytes } from "node:crypto";
import { Query } from "node-appwrite";
import { z } from "zod";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { requireFreshSignIn } from "../auth/fresh-sign-in";
import { AUTHORIZATION_PARAMS, checkAuthorizationRequest, type RawParams } from "../oauth/authorization-request";
import {
  ALL_UNKNOWN_APPS_NEW_GRANTS_PER_DAY,
  MAX_UNKNOWN_CONNECTIONS,
  UNKNOWN_APP_NEW_GRANTS_PER_DAY,
  UNKNOWN_GRANT_MAX_AGE_MS,
  UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY,
  UNKNOWN_REFRESH_TTL_MS,
} from "../oauth/client-limits";
import { CODE_TTL_MS, REFRESH_TTL_MS } from "../oauth/config";
import { knownAppOf } from "../oauth/known-clients";
import { boxesOf, READ_SCOPE, RETIRED_WRITE_SCOPE, scopesIn, WRITE_BOXES, WRITE_SCOPE, type WriteBox } from "../oauth/scopes";
import { deleteExpiredOAuthRequests, deleteOAuthRequestsOf } from "./oauth-requests";
import { authorizationRedirect, deleteRows, getGrant, grantEndsAt, isUnknownAppGrant, revokeGrant, type GrantRow } from "./oauth-tokens";
import { newSecret, tokenRowId } from "../oauth/tokens";
import { checkLimit, countedToday } from "../limits";

/**
 * AI app connections (SUC-29, SUC-90) as the person sees them: Allow on the consent page, the list on
 * /account/claude, and Disconnect. Plus the daily cleanup and the account-delete step.
 */

type Db = MutationContext["db"];

/** At most this many live connections per person, so nobody can fill the tables (security MUST 12). */
export const MAX_LIVE_GRANTS = 10;
/**
 * Allows per person per minute, counted by the SUC-52 limiter (not from grant rows, so a Disconnect
 * gives none back). A person taps Allow once per connection; 3 leaves room for a retry.
 */
export const ALLOWS_PER_MINUTE = 3;
const HOUR_MS = 60 * 60_000;

const GRANT_ID = /^[0-9a-f]{32}$/;

/** Live: its code was exchanged, and its refresh token (30 days from the last use) can still be used. */
const liveSince = (now: Date) => new Date(now.getTime() - REFRESH_TTL_MS).toISOString();

async function countGrants(db: Db, queries: string[], cap: number): Promise<number> {
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.claudeGrants,
    queries: [...queries, Query.select(["$id"]), Query.limit(cap)],
    total: false,
  });
  return rows.length;
}

/**
 * Live, as the person's list and the 3-app cap see it. A known app's: its refresh token (30 days from
 * the last use) can still be used. An unknown app's: the same with 7 days, and inside its 30 days.
 */
function isLive(row: GrantRow, now: Date): boolean {
  if (!row.lastUsedAt) return false;
  const lastUsed = Date.parse(row.lastUsedAt);
  if (!isUnknownAppGrant(row)) return lastUsed > now.getTime() - REFRESH_TTL_MS;
  return lastUsed > now.getTime() - UNKNOWN_REFRESH_TTL_MS && now.getTime() < grantEndsAt(row)!;
}

/**
 * How many unknown-app connections the person has: live ones, and ones Allowed in the last minute
 * whose code may still be exchanged (so pressing Allow several times at once can't get past the cap).
 */
async function countUnknownConnections(db: Db, userId: string, now: Date): Promise<number> {
  const { rows } = await db.listRows<GrantRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.claudeGrants,
    queries: [Query.equal("userId", userId), Query.greaterThan("$createdAt", new Date(now.getTime() - UNKNOWN_GRANT_MAX_AGE_MS).toISOString()), Query.limit(100)],
    total: false,
  });
  const pending = (row: GrantRow) => !row.lastUsedAt && Date.parse(row.$createdAt) > now.getTime() - CODE_TTL_MS;
  return rows.filter((row) => isUnknownAppGrant(row) && (isLive(row, now) || pending(row))).length;
}

/** The person already has MAX_UNKNOWN_CONNECTIONS unknown apps connected: the consent page shows the limit page, with no Allow. */
export async function unknownConnectionsFull({ actor, db }: MutationContext, now: Date = new Date()): Promise<boolean> {
  return actor !== null && (await countUnknownConnections(db, actor.userId, now)) >= MAX_UNKNOWN_CONNECTIONS;
}

const allowInput = z.object({
  // Only the authorization request's own names, each one value: checked again in run, never trusted.
  params: z.partialRecord(z.enum(AUTHORIZATION_PARAMS), z.string().max(2048)),
  // The write boxes the person ticked (SUC-89). A box counts only when its scope was asked for, by a known app.
  boxes: z.array(z.enum(WRITE_BOXES)).max(WRITE_BOXES.length).default([]),
  // The "I know and trust {host}" tick box of an unknown app's consent page. Required for one, on the server.
  trust: z.boolean().default(false),
});

/**
 * One more connection to an unknown app on `host` for this person today (Bangkok)? Three counts, all
 * failing closed, each taken only when the one before had room: the person's own new hosts, the host's
 * new connections across everyone, and every unknown app's together. So one person can't use up a
 * host's day or everyone's, and a host that is full takes nothing from everyone's.
 *
 * A person and host already counted today are not counted again: Allow, Disconnect, Allow adds nothing.
 * They are marked only once all three had room, so a refusal is still a refusal on the next try.
 */
async function unknownAppMayConnect(db: Db, userId: string, host: string, now: Date): Promise<boolean> {
  const pair = `${userId} ${host}`;
  if (await countedToday(db, "oauth-unknown-grant-once", pair, now)) return true;
  const room = (scope: string, key: string, perDay: number) => checkLimit(db, scope, key, { perDay, failClosed: true }, now);
  if (!(await room("oauth-unknown-grant-by", userId, UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY))) return false;
  if (!(await room("oauth-unknown-grant", host, UNKNOWN_APP_NEW_GRANTS_PER_DAY))) return false;
  if (!(await room("oauth-unknown-grant-all", "all", ALL_UNKNOWN_APPS_NEW_GRANTS_PER_DAY))) return false;
  await room("oauth-unknown-grant-once", pair, 1);
  return true;
}

/**
 * Allow on the consent page: a new grant for the signed-in person, and a one-time code (60 s) bound
 * to the client, redirect URI, PKCE challenge and resource. Every request parameter is checked again
 * here (the browser sends them back), and the grant belongs to the session's person only. Returns the
 * URL to send the browser to: the validated redirect URI with code, state and iss.
 *
 * An unknown app (ADR 0007 sections 3 to 5) also needs, all checked here: a LINE sign-in in the last
 * 10 minutes (the one fresh-sign-in rule), the trust tick, fewer than 3 unknown apps already connected,
 * and room in the day's new-connection counts (unknownAppMayConnect). It gets read only whatever it asked for.
 *
 * Issue codes: request/client, request/redirect_uri, request/invalid_request, signIn/reauth,
 * trust/required, limit/too_many_unverified, limit/too_many_connections, limit/rate_limited.
 */
export const allowClaude = defineMutation({
  name: "allowClaude",
  input: allowInput,
  authorize: (ctx) => ctx.actor !== null,
  async run({ actor, db }, input): Promise<string> {
    const checked = await checkAuthorizationRequest(input.params as RawParams, actor!.userId);
    if (!checked.ok) throw new InvalidInputError("allowClaude", [{ path: "request", code: checked.error }]);
    const { client, redirectUri, state, codeChallenge, scopes, resource } = checked.request;
    const userId = actor!.userId;
    const now = new Date();
    const unknown = client.tier === "unknown";

    if (unknown) {
      requireFreshSignIn(actor, "allowClaude", now.getTime());
      if (!input.trust) throw new InvalidInputError("allowClaude", [{ path: "trust", code: "required" }]);
      if ((await countUnknownConnections(db, userId, now)) >= MAX_UNKNOWN_CONNECTIONS) {
        throw new InvalidInputError("allowClaude", [{ path: "limit", code: "too_many_unverified" }]);
      }
    }

    const byUser = Query.equal("userId", userId);
    if ((await countGrants(db, [byUser, Query.greaterThan("lastUsedAt", liveSince(now))], MAX_LIVE_GRANTS)) >= MAX_LIVE_GRANTS) {
      throw new InvalidInputError("allowClaude", [{ path: "limit", code: "too_many_connections" }]);
    }
    if (!(await checkLimit(db, "claude-allow", userId, { perMinute: ALLOWS_PER_MINUTE }, now))) {
      throw new InvalidInputError("allowClaude", [{ path: "limit", code: "rate_limited" }]);
    }

    // Last, so only an Allow that passed everything else is counted for the day. The app's count is by
    // host, so every client ID on it shares it.
    if (unknown && !(await unknownAppMayConnect(db, userId, client.host, now))) {
      throw new InvalidInputError("allowClaude", [{ path: "limit", code: "rate_limited" }]);
    }

    // Read always; a write scope only when a known app asked for it AND the person ticked its box. An
    // unknown app's request for more is cut down to read. The token response says what was granted.
    const ticked = unknown ? [] : WRITE_BOXES.filter((box) => input.boxes.includes(box) && scopes.includes(WRITE_SCOPE[box]));
    const scope = [READ_SCOPE, ...ticked.map((box) => WRITE_SCOPE[box])].join(" ");
    const grantId = randomBytes(16).toString("hex");
    await db.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.claudeGrants,
      rowId: grantId,
      data: { userId, clientId: client.clientId, scope, resource, lastUsedAt: null, ...(unknown && { tier: "unknown" }) },
    });
    const code = newSecret();
    await db.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.oauthTokens,
      rowId: tokenRowId(code),
      data: { grantId, kind: "code", expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString(), redirectUri, codeChallenge },
    });
    return authorizationRedirect(redirectUri, { code, state });
  },
});

/**
 * Deny: back to the client with access_denied, only once its client and redirect URI are checked. Null
 * otherwise. `userId` is the signed-in person denying.
 */
export async function denyRedirect(params: RawParams, userId: string): Promise<string | null> {
  const checked = await checkAuthorizationRequest(params, userId);
  if (!checked.ok) return null;
  return authorizationRedirect(checked.request.redirectUri, { error: "access_denied", state: checked.request.state });
}

export type ClaudeConnection = {
  id: string;
  /** Our own name for a known app (KNOWN_CLIENTS), never the client's `client_name`. Null: the host stands alone. */
  name: string | null;
  host: string;
  /** The write boxes ticked for it, in the consent page's order. Empty: it only reads. */
  boxes: WriteBox[];
  /**
   * It ticked the single write box of before SUC-89, which no longer counts: it reads only until the
   * person connects again and ticks the new boxes. The AI apps page shows its notice while one is listed.
   */
  lostWrite: boolean;
  connectedAt: string;
  lastUsedAt: string;
  /** An unknown app's connection: shown by its host alone, marked "unverified". */
  unverified: boolean;
  /** When an unknown app's connection ends whatever happens (30 days after Allow). Null for a known app's. */
  endsAt: string | null;
};

/** The signed-in person's live connections, newest first. Nobody else's, ever. */
export async function listClaudeConnectionsFor(ctx: MutationContext, now: Date = new Date()): Promise<ClaudeConnection[]> {
  if (!ctx.actor) return [];
  const { rows } = await ctx.db.listRows<GrantRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.claudeGrants,
    queries: [
      Query.equal("userId", ctx.actor.userId),
      Query.greaterThan("lastUsedAt", liveSince(now)),
      Query.orderDesc("$createdAt"),
      Query.limit(MAX_LIVE_GRANTS * 2),
    ],
    total: false,
  });
  return rows
    .filter((row) => isLive(row, now))
    .map((row) => {
      const unverified = isUnknownAppGrant(row);
      const endsAt = grantEndsAt(row);
      return {
        id: row.$id,
        // An unverified app has no name of ours, and its own `client_name` is never stored or shown here.
        name: unverified ? null : (knownAppOf(row.clientId)?.name ?? null),
        host: new URL(row.clientId).hostname,
        boxes: unverified ? [] : boxesOf(scopesIn(row.scope)),
        lostWrite: !unverified && row.scope.split(" ").includes(RETIRED_WRITE_SCOPE),
        connectedAt: row.$createdAt,
        lastUsedAt: row.lastUsedAt!,
        unverified,
        endsAt: endsAt === null ? null : new Date(endsAt).toISOString(),
      };
    });
}

/** Disconnect: the person's own connection only. Its tokens stop working at once. */
export const disconnectClaude = defineMutation({
  name: "disconnectClaude",
  input: z.object({ grantId: z.string().regex(GRANT_ID) }),
  async authorize({ actor, db }, { grantId }) {
    if (!actor) return false;
    const grant = await getGrant(db, grantId);
    return grant !== null && grant.userId === actor.userId;
  },
  async run({ db }, { grantId }): Promise<void> {
    await revokeGrant(db, grantId);
  },
});

/**
 * The daily cleanup: codes, tokens and used markers past their time; connections Allowed but never
 * connected (their code lasted 60 s); connections whose refresh token has run out; unknown apps'
 * connections past their 30 days or unused for 7 (their tokens end with them); and stored requests
 * past their time.
 */
export async function deleteExpiredOAuthRows(db: Db, now: Date = new Date()): Promise<number> {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const unknown = Query.equal("tier", "unknown");
  return (
    (await deleteRows(db, TABLES.oauthTokens, [Query.lessThan("expiresAt", now.toISOString())])) +
    (await deleteRows(db, TABLES.claudeGrants, [Query.isNull("lastUsedAt"), Query.lessThan("$createdAt", ago(HOUR_MS))])) +
    (await deleteRows(db, TABLES.claudeGrants, [Query.lessThan("lastUsedAt", liveSince(now))])) +
    (await deleteRows(db, TABLES.claudeGrants, [unknown, Query.lessThan("$createdAt", ago(UNKNOWN_GRANT_MAX_AGE_MS))])) +
    (await deleteRows(db, TABLES.claudeGrants, [unknown, Query.lessThan("lastUsedAt", ago(UNKNOWN_REFRESH_TTL_MS))])) +
    (await deleteExpiredOAuthRequests(db, now))
  );
}

/**
 * For the account delete (SUC-54): every AI app connection of the person and all its codes and
 * tokens, and any authorization request stored for them. Safe to run again.
 */
export async function deleteClaudeGrantsOf(db: Db, userId: string): Promise<void> {
  await deleteOAuthRequestsOf(db, userId);
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.claudeGrants,
    queries: [Query.equal("userId", userId), Query.select(["$id"]), Query.limit(500)],
    total: false,
  });
  for (const grant of rows) await revokeGrant(db, grant.$id);
}
