import "server-only";
import { fetchClientMetadata, redirectUriAllowed, type ClientMetadata } from "./client-metadata";
import { mcpResource, SCOPES, type Scope } from "./config";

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
  /** Asked for, in SCOPES order. What is granted is decided on Allow. */
  scopes: Scope[];
  resource: string;
};

/**
 * client: not a known app's client (or its document can't be read). redirect_uri: not one its
 * document lists and its KNOWN_CLIENTS entry allows. Neither may redirect anywhere. invalid_request: anything else wrong; this server shows a page
 * for it too, rather than redirect.
 */
export type AuthorizationRequestError = "client" | "redirect_uri" | "invalid_request";

export type CheckedAuthorizationRequest = { ok: true; request: AuthorizationRequest } | { ok: false; error: AuthorizationRequestError };

/** An S256 challenge: base64url of a sha256, 43 characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const MAX_STATE_LENGTH = 512;

/** One value, or undefined when missing or given more than once (RFC 6749 3.1). */
const single = (params: RawParams, name: string): string | undefined => {
  const value = params[name];
  return typeof value === "string" ? value : undefined;
};

function scopesOf(value: string | undefined): Scope[] | null {
  if (value === undefined) return ["trips:read"];
  const asked = value.split(" ").filter(Boolean);
  if (asked.length === 0 || asked.some((s) => !(SCOPES as readonly string[]).includes(s))) return null;
  return SCOPES.filter((s) => asked.includes(s));
}

/**
 * Checks an authorization request on the server: the page runs it before showing consent, and the
 * Allow and Deny actions run it again rather than trust anything the browser sends back. The client
 * and redirect URI come first, so nothing redirects before they are known to be a known app's.
 */
export async function checkAuthorizationRequest(
  params: RawParams,
  fetcher?: Parameters<typeof fetchClientMetadata>[1],
): Promise<CheckedAuthorizationRequest> {
  const clientId = single(params, "client_id");
  const client = clientId ? await fetchClientMetadata(clientId, fetcher) : null;
  if (!client) return { ok: false, error: "client" };

  const redirectUri = single(params, "redirect_uri");
  if (!redirectUri || !redirectUriAllowed(redirectUri, client)) return { ok: false, error: "redirect_uri" };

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
