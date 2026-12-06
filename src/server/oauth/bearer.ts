import "server-only";
import type { Actor } from "../data/mutation";
import { appLimitKey, findActiveActor, getLiveGrant, getLiveToken, isUnknownAppGrant, oauthDeps, tokenScopes, type OAuthDeps } from "../data/oauth-tokens";
import { mcpResource } from "./config";
import type { Scope } from "./scopes";

/** Our access tokens: 43 base64url characters (32 random bytes). Anything else is not one. */
const BEARER = /^Bearer ([A-Za-z0-9_-]{43})$/i;

/**
 * Who an access token acts for, the grant it belongs to, the scopes this token may use (tokenScopes),
 * the host of the connected app's client ID (what Change history names), and the app as the tool gate
 * needs it: unverified or not (isUnknownAppGrant), and what its per-app limit counts by.
 */
export type BearerGrant = { actor: Actor; grantId: string; scopes: Scope[]; clientHost: string; app: { unverified: boolean; limitKey: string } };

/**
 * For /api/mcp: the grant behind a request's access token, or null. Only the `Authorization: Bearer`
 * header counts, never the session cookie: otherwise a page in the person's browser could post to
 * /api/mcp with their cookie. The token must be an access token, unexpired, of a grant that still
 * exists (an unknown app's: not past its 30 days), for this MCP resource (audience), of a person still
 * allowed in.
 */
export async function resolveBearerGrant(request: Request, deps?: OAuthDeps): Promise<BearerGrant | null> {
  const secret = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret) return null;
  const { db, users, now = new Date() } = deps ?? oauthDeps();
  const row = await getLiveToken(db, secret, ["access"], now);
  const grant = row ? await getLiveGrant(db, row.grantId, now) : null;
  if (!row || !grant || grant.resource !== mcpResource()) return null;
  const actor = await findActiveActor(users, grant.userId);
  if (!actor) return null;
  return {
    actor,
    grantId: grant.$id,
    scopes: tokenScopes(row, grant),
    clientHost: new URL(grant.clientId).hostname,
    app: { unverified: isUnknownAppGrant(grant), limitKey: appLimitKey(grant) },
  };
}

/** The person a request's access token acts for, or null. See resolveBearerGrant. */
export async function resolveBearer(request: Request, deps?: OAuthDeps): Promise<Actor | null> {
  return (await resolveBearerGrant(request, deps))?.actor ?? null;
}
