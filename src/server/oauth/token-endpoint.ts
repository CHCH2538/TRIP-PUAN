import "server-only";
import {
  findActiveActor,
  getGrant,
  getLiveGrant,
  getLiveToken,
  issueTokens,
  revokeGrant,
  spend,
  tokenScopes,
  type GrantRow,
  type OAuthDeps,
  type TokenResponse,
} from "../data/oauth-tokens";
import { checkLimit } from "../limits";
import { mcpResource } from "./config";
import { RETIRED_WRITE_SCOPE } from "./scopes";
import { pkceMatches } from "./tokens";

export type { OAuthDeps } from "../data/oauth-tokens";

/**
 * Token calls (code exchange and refresh) per connection per minute. Claude refreshes about once an
 * hour; 6 a minute leaves room for retries and stops a script from filling oauth_tokens.
 */
export const TOKEN_CALLS_PER_MINUTE = 6;

/**
 * POST /api/oauth/token and /api/oauth/revoke (SUC-29), apart from HTTP. Public clients only: no
 * client secret; PKCE binds the code to whoever started the request. Every refusal of a code or token
 * is the same `invalid_grant`, so a caller learns nothing about why. Nothing here is logged.
 */

export type TokenError = "invalid_request" | "invalid_grant" | "unsupported_grant_type" | "invalid_scope" | "invalid_target";

/** `status: 429` only for a call over TOKEN_CALLS_PER_MINUTE; every other refusal is a 400. */
export type TokenResult = { ok: true; body: TokenResponse } | { ok: false; error: TokenError; status?: 429 };

const fail = (error: TokenError): TokenResult => ({ ok: false, error });

/**
 * RFC 6749 has no error code for a rate limit (slow_down is the device flow's, RFC 8628), so: HTTP 429
 * with invalid_request. Counted per grant before any check that could spend or write, so the call
 * over the limit changes nothing but the counter.
 */
const SLOW_DOWN: TokenResult = { ok: false, error: "invalid_request", status: 429 };
const overLimit = async (db: OAuthDeps["db"], grant: GrantRow, now: Date) =>
  !(await checkLimit(db, "oauth-token", grant.$id, { perMinute: TOKEN_CALLS_PER_MINUTE }, now));

/** One value of a form field, or undefined when missing, empty or given more than once. */
function field(form: URLSearchParams, name: string): string | undefined {
  const all = form.getAll(name);
  return all.length === 1 && all[0] !== "" ? all[0] : undefined;
}

const repeated = (form: URLSearchParams) => [...new Set(form.keys())].some((key) => form.getAll(key).length > 1);

/** authorization_code or refresh_token, by the form's grant_type. */
export async function token(deps: OAuthDeps, form: URLSearchParams): Promise<TokenResult> {
  if (repeated(form)) return fail("invalid_request");
  const grantType = field(form, "grant_type");
  if (grantType === "authorization_code") return exchangeCode(deps, form);
  if (grantType === "refresh_token") return refresh(deps, form);
  return fail(grantType ? "unsupported_grant_type" : "invalid_request");
}

async function exchangeCode({ db, users, now = new Date() }: OAuthDeps, form: URLSearchParams): Promise<TokenResult> {
  const code = field(form, "code");
  const redirectUri = field(form, "redirect_uri");
  const clientId = field(form, "client_id");
  const verifier = field(form, "code_verifier");
  const resource = field(form, "resource");
  if (!code || !redirectUri || !clientId || !verifier || !resource) return fail("invalid_request");
  if (resource !== mcpResource()) return fail("invalid_target");

  const row = await getLiveToken(db, code, ["code"], now);
  const grant = row ? await getLiveGrant(db, row.grantId, now) : null;
  if (!row || !grant) return fail("invalid_grant");
  if (await overLimit(db, grant, now)) return SLOW_DOWN;
  if (grant.clientId !== clientId || row.redirectUri !== redirectUri || grant.resource !== resource) return fail("invalid_grant");
  if (!row.codeChallenge || !pkceMatches(verifier, row.codeChallenge)) return fail("invalid_grant");
  if (!(await findActiveActor(users, grant.userId))) return fail("invalid_grant");
  // The one atomic step: a second exchange of this code collides here and revokes the grant.
  if (!(await spend(db, code, row))) return fail("invalid_grant");
  const body = await issueTokens(db, grant, tokenScopes(row, grant), now);
  return body ? { ok: true, body } : fail("invalid_grant");
}

async function refresh({ db, users, now = new Date() }: OAuthDeps, form: URLSearchParams): Promise<TokenResult> {
  const refreshToken = field(form, "refresh_token");
  const clientId = field(form, "client_id");
  if (!refreshToken || !clientId) return fail("invalid_request");
  const resource = field(form, "resource");
  if (resource !== undefined && resource !== mcpResource()) return fail("invalid_target");

  const row = await getLiveToken(db, refreshToken, ["refresh"], now);
  // An unknown app's connection past its 30 days is gone for a refresh too: connecting again is a new consent.
  const grant = row ? await getLiveGrant(db, row.grantId, now) : null;
  if (!row || !grant) return fail("invalid_grant");
  if (await overLimit(db, grant, now)) return SLOW_DOWN;
  if (grant.clientId !== clientId || grant.resource !== mcpResource()) return fail("invalid_grant");
  // RFC 6749 §6: a refresh may ask for less than this refresh token has, never more, and the new
  // tokens carry only what it asked for (SUC-60). No scope asked for: the refresh token's own.
  // The retired write scope, which a connection made before SUC-89 may still ask for, is left out: it
  // gets nothing, and the connection keeps reading rather than failing its refresh. When that leaves
  // nothing asked for, it is the same as asking for nothing: the refresh token's own scopes, never an
  // empty list (security review of #282: an empty list was stored and then read as "the grant's").
  const current = tokenScopes(row, grant);
  const asked = (field(form, "scope")?.split(" ") ?? []).filter((s) => s !== RETIRED_WRITE_SCOPE);
  if (asked.some((s) => !(current as string[]).includes(s))) return fail("invalid_scope");
  const scopes = asked.length > 0 ? current.filter((s) => asked.includes(s)) : current;
  // A refresh token with no scope that still counts gets no new tokens (and is not spent for it).
  if (scopes.length === 0) return fail("invalid_grant");
  if (!(await findActiveActor(users, grant.userId))) return fail("invalid_grant");
  // Rotation: the old refresh token is spent here. Its row stays until it expires, so a reuse finds
  // the marker and revokes the grant.
  if (!(await spend(db, refreshToken, row))) return fail("invalid_grant");
  const body = await issueTokens(db, grant, scopes, now);
  return body ? { ok: true, body } : fail("invalid_grant");
}

/**
 * RFC 7009. Revoking an access or refresh token revokes its whole grant. An unknown token, or one
 * of another client, changes nothing and is not an error (the caller learns nothing).
 * False only for a request with no token.
 */
export async function revoke({ db, now = new Date() }: OAuthDeps, form: URLSearchParams): Promise<boolean> {
  const secret = field(form, "token");
  if (!secret || repeated(form)) return false;
  const clientId = field(form, "client_id");
  const row = await getLiveToken(db, secret, ["access", "refresh"], now);
  const grant = row ? await getGrant(db, row.grantId) : null;
  if (grant && (clientId === undefined || clientId === grant.clientId)) await revokeGrant(db, grant.$id);
  return true;
}
