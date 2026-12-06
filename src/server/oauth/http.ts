import "server-only";
import { oauthDeps } from "../data/oauth-tokens";
import { issuer, mcpResource } from "./config";
import { READ_SCOPE, SCOPES } from "./scopes";
import { revoke, token, type OAuthDeps } from "./token-endpoint";

/** The HTTP side of the Claude connection (SUC-29): metadata documents and the two POST endpoints. */

const MAX_FORM_BYTES = 8 * 1024;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...headers } });

/** The form body, or null when it is not application/x-www-form-urlencoded or is over 8 KB. */
async function readForm(request: Request): Promise<URLSearchParams | null> {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded") return null;
  if (Number(request.headers.get("content-length")) > MAX_FORM_BYTES) return null;
  const text = await request.text();
  return text.length > MAX_FORM_BYTES ? null : new URLSearchParams(text);
}

/** POST /api/oauth/token. Errors are RFC 6749 codes only; the request and any token are never logged. */
export async function handleToken(request: Request, deps: () => OAuthDeps = oauthDeps): Promise<Response> {
  const form = await readForm(request);
  if (!form) return json({ error: "invalid_request" }, 400);
  try {
    const result = await token(deps(), form);
    if (result.ok) return json(result.body);
    return result.status === 429 ? json({ error: result.error }, 429, { "Retry-After": "60" }) : json({ error: result.error }, 400);
  } catch (error) {
    console.error("oauth token failed:", error instanceof Error ? error.name : "unknown error");
    return json({ error: "server_error" }, 500);
  }
}

/** POST /api/oauth/revoke (RFC 7009): 200 for any token, known or not. */
export async function handleRevoke(request: Request, deps: () => OAuthDeps = oauthDeps): Promise<Response> {
  const form = await readForm(request);
  if (!form) return json({ error: "invalid_request" }, 400);
  try {
    return (await revoke(deps(), form)) ? new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } }) : json({ error: "invalid_request" }, 400);
  } catch (error) {
    console.error("oauth revoke failed:", error instanceof Error ? error.name : "unknown error");
    return json({ error: "server_error" }, 500);
  }
}

/** Public documents with nothing about anyone: any site may read them (no cookies are involved). */
const metadata = (body: unknown) =>
  Response.json(body, { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });

/** RFC 9728 protected resource metadata for /api/mcp. A write scope is asked for later, by step-up. */
export const protectedResourceMetadata = () =>
  metadata({
    resource: mcpResource(),
    authorization_servers: [issuer()],
    scopes_supported: [READ_SCOPE],
    bearer_methods_supported: ["header"],
  });

/**
 * RFC 8414 authorization server metadata. Claude uses a Client ID Metadata Document only when both
 * client_id_metadata_document_supported and "none" are here; there is no registration_endpoint.
 */
export const authorizationServerMetadata = () => {
  const origin = issuer();
  return metadata({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });
};
