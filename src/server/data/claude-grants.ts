import "server-only";
import { randomBytes } from "node:crypto";
import { Query } from "node-appwrite";
import { z } from "zod";
import { defineMutation, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { AUTHORIZATION_PARAMS, checkAuthorizationRequest, type RawParams } from "../oauth/authorization-request";
import { CODE_TTL_MS, REFRESH_TTL_MS } from "../oauth/config";
import { knownAppOf } from "../oauth/known-clients";
import { authorizationRedirect, deleteRows, getGrant, revokeGrant, type GrantRow } from "./oauth-tokens";
import { newSecret, tokenRowId } from "../oauth/tokens";
import { checkLimit } from "../limits";

/**
 * Claude connections (SUC-29) as the person sees them: Allow on the consent page, the list on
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

const allowInput = z.object({
  // Only the authorization request's own names, each one value: checked again in run, never trusted.
  params: z.partialRecord(z.enum(AUTHORIZATION_PARAMS), z.string().max(2048)),
  // The "let Claude make changes" tick box. Counts only when trips:write was asked for.
  write: z.boolean(),
});

/**
 * Allow on the consent page: a new grant for the signed-in person, and a one-time code (60 s) bound
 * to the client, redirect URI, PKCE challenge and resource. Every request parameter is checked again
 * here (the browser sends them back), and the grant belongs to the session's person only. Returns the
 * URL to send the browser to: the validated redirect URI with code, state and iss. Issue codes:
 * request/client, request/redirect_uri, request/invalid_request, limit/too_many_connections,
 * limit/rate_limited.
 */
export const allowClaude = defineMutation({
  name: "allowClaude",
  input: allowInput,
  authorize: (ctx) => ctx.actor !== null,
  async run({ actor, db }, input): Promise<string> {
    const checked = await checkAuthorizationRequest(input.params as RawParams);
    if (!checked.ok) throw new InvalidInputError("allowClaude", [{ path: "request", code: checked.error }]);
    const { client, redirectUri, state, codeChallenge, scopes, resource } = checked.request;
    const userId = actor!.userId;
    const now = new Date();

    const byUser = Query.equal("userId", userId);
    if ((await countGrants(db, [byUser, Query.greaterThan("lastUsedAt", liveSince(now))], MAX_LIVE_GRANTS)) >= MAX_LIVE_GRANTS) {
      throw new InvalidInputError("allowClaude", [{ path: "limit", code: "too_many_connections" }]);
    }
    if (!(await checkLimit(db, "claude-allow", userId, { perMinute: ALLOWS_PER_MINUTE }, now))) {
      throw new InvalidInputError("allowClaude", [{ path: "limit", code: "rate_limited" }]);
    }

    // Read always; write only when asked for AND ticked. The token response says what was granted.
    const scope = input.write && scopes.includes("trips:write") ? "trips:read trips:write" : "trips:read";
    const grantId = randomBytes(16).toString("hex");
    await db.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.claudeGrants,
      rowId: grantId,
      data: { userId, clientId: client.clientId, scope, resource, lastUsedAt: null },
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

/** Deny: back to the client with access_denied, only once its client and redirect URI are checked. Null otherwise. */
export async function denyRedirect(params: RawParams): Promise<string | null> {
  const checked = await checkAuthorizationRequest(params);
  if (!checked.ok) return null;
  return authorizationRedirect(checked.request.redirectUri, { error: "access_denied", state: checked.request.state });
}

export type ClaudeConnection = {
  id: string;
  /** Our own name for a known app (KNOWN_CLIENTS), never the client's `client_name`. Null: the host stands alone. */
  name: string | null;
  host: string;
  canWrite: boolean;
  connectedAt: string;
  lastUsedAt: string;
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
  return rows.map((row) => ({
    id: row.$id,
    name: knownAppOf(row.clientId)?.name ?? null,
    host: new URL(row.clientId).hostname,
    canWrite: row.scope.split(" ").includes("trips:write"),
    connectedAt: row.$createdAt,
    lastUsedAt: row.lastUsedAt!,
  }));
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
 * connected (their code lasted 60 s); and connections whose refresh token has run out.
 */
export async function deleteExpiredOAuthRows(db: Db, now: Date = new Date()): Promise<number> {
  const hourAgo = new Date(now.getTime() - HOUR_MS).toISOString();
  return (
    (await deleteRows(db, TABLES.oauthTokens, [Query.lessThan("expiresAt", now.toISOString())])) +
    (await deleteRows(db, TABLES.claudeGrants, [Query.isNull("lastUsedAt"), Query.lessThan("$createdAt", hourAgo)])) +
    (await deleteRows(db, TABLES.claudeGrants, [Query.lessThan("lastUsedAt", liveSince(now))]))
  );
}

/**
 * For the account delete (SUC-54): every Claude connection of the person and all its codes and
 * tokens. Safe to run again.
 */
export async function deleteClaudeGrantsOf(db: Db, userId: string): Promise<void> {
  const { rows } = await db.listRows({
    databaseId: DATABASE_ID,
    tableId: TABLES.claudeGrants,
    queries: [Query.equal("userId", userId), Query.select(["$id"]), Query.limit(500)],
    total: false,
  });
  for (const grant of rows) await revokeGrant(db, grant.$id);
}
