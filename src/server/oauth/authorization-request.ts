import "server-only";
import { clientIdHostForLog, loadClient, redirectUriAllowed, type ClientMetadata, type ClientRule, type Fetcher, type MayFetchUnknown } from "./client-metadata";
import { mcpResource } from "./config";
import { READ_SCOPE, RETIRED_WRITE_SCOPE, SCOPES, scopesIn, type Scope } from "./scopes";

/** The query of /oauth/authorize as Next gives it (or the same names bound into the Allow action). */
export type RawParams = Record<string, string | string[] | undefined>;

/** The parameters of an authorization request, by name. Nothing else is carried. */
export const AUTHORIZATION_PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

export type AuthorizationRequest = {
  client: ClientMetadata;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  /** Asked for, in SCOPES order. What is granted is decided on Allow (an unknown app never gets more than read). */
  scopes: Scope[];
  resource: string;
};

/**
 * client: not a client we take (not a known app's, not an unknown app that passes the rules, or its
 * document can't be read). redirect_uri: not one the client may use. Neither may redirect anywhere, and
 * both get the same refused page. invalid_request: anything else wrong; this server shows a page for it
 * too, rather than redirect.
 */
export type AuthorizationRequestError = "client" | "redirect_uri" | "invalid_request";

/**
 * A refused request. `refused` is for the server log only (ADR 0007, security condition 4): the
 * client ID's host as sent (null when it is not an https URL) and the rule that failed. Never shown.
 */
export type RefusedAuthorizationRequest = {
  ok: false;
  error: AuthorizationRequestError;
  refused?: { host: string | null; rule: ClientRule | "redirect_uri" };
};

export type CheckedAuthorizationRequest = { ok: true; request: AuthorizationRequest } | RefusedAuthorizationRequest;

/** An S256 challenge: base64url of a sha256, 43 characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const MAX_STATE_LENGTH = 512;

/** One value, or undefined when missing or given more than once (RFC 6749 3.1). */
const single = (params: RawParams, name: string): string | undefined => {
  const value = params[name];
  return typeof value === "string" ? value : undefined;
};

/**
 * The scopes a request asks for. A name we never had refuses the request. The retired write scope
 * (an app that connected before SUC-89 may still send it) is taken and counts for nothing: no write
 * box is shown for it.
 */
function scopesOf(value: string | undefined): Scope[] | null {
  if (value === undefined) return [READ_SCOPE];
  const asked = value.split(" ").filter(Boolean);
  if (asked.length === 0 || asked.some((s) => s !== RETIRED_WRITE_SCOPE && !(SCOPES as readonly string[]).includes(s))) return null;
  return scopesIn(value);
}

/**
 * Checks an authorization request on the server: the page runs it before showing consent, and the
 * Allow and Deny actions run it again rather than trust anything the browser sends back. The client
 * and redirect URI come first, so nothing redirects before they are known to be the client's own.
 */
export async function checkAuthorizationRequest(
  params: RawParams,
  userId: string,
  fetcher?: Fetcher,
  mayFetchUnknown?: MayFetchUnknown,
): Promise<CheckedAuthorizationRequest> {
  const clientId = single(params, "client_id");
  const loaded = clientId ? await loadClient(clientId, userId, fetcher, mayFetchUnknown) : ({ ok: false, rule: "client_id_shape" } as const);
  if (!loaded.ok) return { ok: false, error: "client", refused: { host: clientIdHostForLog(clientId), rule: loaded.rule } };
  const { client } = loaded;

  const redirectUri = single(params, "redirect_uri");
  if (!redirectUri || !redirectUriAllowed(redirectUri, client)) {
    return { ok: false, error: "redirect_uri", refused: { host: client.host, rule: "redirect_uri" } };
  }

  const invalid = { ok: false, error: "invalid_request" } as const;
  if (AUTHORIZATION_PARAMS.some((name) => Array.isArray(params[name]))) return invalid;
  if (single(params, "response_type") !== "code") return invalid;
  if (single(params, "code_challenge_method") !== "S256") return invalid;
  const codeChallenge = single(params, "code_challenge");
  if (!codeChallenge || !CHALLENGE.test(codeChallenge)) return invalid;
  const state = single(params, "state");
  if (!state || state.length > MAX_STATE_LENGTH) return invalid;
  const scopes = scopesOf(single(params, "scope"));
  if (!scopes) return invalid;
  const resource = single(params, "resource");
  if (resource !== mcpResource()) return invalid;

  return { ok: true, request: { client, redirectUri, state, codeChallenge, scopes, resource } };
}
