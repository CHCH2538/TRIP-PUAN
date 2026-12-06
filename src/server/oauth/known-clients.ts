import "server-only";

/**
 * The AI apps Trip Puan knows (ADR 0007 sections 1 and 2). A client is known only when its client ID
 * matches an entry here; the entry also fixes its redirect URIs and how it may authenticate. Changing
 * this list follows ADR 0007 section 7: security checks the app, the owner approves, a reviewed PR.
 */

export type KnownClient = {
  /** Our own name for the app, on the consent page and the Account page. Never the document's `client_name`. */
  name: string;
  /**
   * The app's hosts. A client ID on one of them, or on a subdomain of one, that `clientIds` does not
   * match is refused: it is never treated as an unknown app.
   */
  hosts: readonly string[];
  /**
   * "any-path": any path on those hosts and their subdomains (Claude, as before SUC-90). Otherwise the
   * exact client ID URLs, each with at most one `{callback_id}` segment.
   */
  clientIds: "any-path" | readonly string[];
  /**
   * "listed": whatever the client's own document lists. Otherwise the exact redirect URIs, where
   * `{callback_id}` is the one in the client ID; each must be listed in the document too.
   */
  redirectUris: "listed" | readonly string[];
  /** A loopback redirect (http://localhost or 127.0.0.1, any port) that the document lists: Claude Code. */
  loopbackRedirect: boolean;
  /** Token endpoint authentication we take from it. Only "none": a public client with PKCE, no secret, no JWKS fetch. */
  tokenEndpointAuth: readonly ["none"];
  /**
   * How its document must say it can be a public client. "declared": `token_endpoint_auth_method` is
   * absent or "none". "offered": that, or `token_endpoint_auth_methods_supported` lists "none"
   * (ChatGPT's document names private_key_jwt first and offers both).
   */
  publicClient: "declared" | "offered";
};

export const KNOWN_CLIENTS: readonly KnownClient[] = [
  {
    name: "Claude",
    hosts: ["claude.ai", "claude.com", "anthropic.com"],
    clientIds: "any-path",
    redirectUris: "listed",
    loopbackRedirect: true,
    tokenEndpointAuth: ["none"],
    publicClient: "declared",
  },
  {
    name: "ChatGPT",
    hosts: ["chatgpt.com"],
    clientIds: ["https://chatgpt.com/oauth/client.json", "https://chatgpt.com/oauth/{callback_id}/client.json"],
    redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect", "https://chatgpt.com/connector/oauth/{callback_id}"],
    loopbackRedirect: false,
    tokenEndpointAuth: ["none"],
    publicClient: "offered",
  },
];

const CALLBACK_ID = "{callback_id}";
const CALLBACK_ID_PATTERN = "([A-Za-z0-9_-]{1,64})";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A client ID template as a pattern: everything literal, `{callback_id}` as one captured segment. */
const templatePattern = (template: string) => new RegExp(`^${template.split(CALLBACK_ID).map(escapeRegExp).join(CALLBACK_ID_PATTERN)}$`);

const CLIENT_ID_PATTERNS = new Map(KNOWN_CLIENTS.map((app) => [app, app.clientIds === "any-path" ? null : app.clientIds.map(templatePattern)]));

/** The known app that owns this host (the host itself or a true subdomain, never a substring match), or null. */
export function knownAppOnHost(hostname: string): KnownClient | null {
  return KNOWN_CLIENTS.find((app) => app.hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))) ?? null;
}

/** A client ID that matched a known app, and the `{callback_id}` it carries (null when it has none). */
export type KnownMatch = { app: KnownClient; callbackId: string | null };

/**
 * The known app this client ID URL belongs to, or null. Null on a known app's host means refused
 * (see `knownAppOnHost`): the caller must not go on to treat it as an unknown app.
 */
export function matchKnownClient(url: URL): KnownMatch | null {
  const app = knownAppOnHost(url.hostname);
  if (!app) return null;
  const patterns = CLIENT_ID_PATTERNS.get(app);
  if (!patterns) return { app, callbackId: null };
  for (const pattern of patterns) {
    const hit = pattern.exec(url.href);
    if (hit) return { app, callbackId: hit[1] ?? null };
  }
  return null;
}

/** The known app behind a stored client ID (a grant's), or null. */
export function knownAppOf(clientId: string): KnownClient | null {
  try {
    return matchKnownClient(new URL(clientId))?.app ?? null;
  } catch {
    return null;
  }
}

/**
 * For an https redirect URI the document lists: does the app's entry allow it too? Always for
 * "listed". Otherwise it must be one of the entry's URIs, with `{callback_id}` replaced by the client
 * ID's own, so a client ID without one never gets a per-callback redirect, nor another's.
 */
export function knownRedirectAllowed({ app, callbackId }: KnownMatch, redirectUri: string): boolean {
  if (app.redirectUris === "listed") return true;
  return app.redirectUris.some((template) =>
    template.includes(CALLBACK_ID) ? callbackId !== null && template.replace(CALLBACK_ID, callbackId) === redirectUri : template === redirectUri,
  );
}

/** What the document says about token endpoint authentication, as far as this module reads it. */
export type DeclaredAuth = { token_endpoint_auth_method?: string; token_endpoint_auth_methods_supported?: string[] };

/** The document lets the app be a public client (no secret, PKCE), by the entry's `publicClient` rule. */
export function isPublicClient(app: KnownClient, doc: DeclaredAuth): boolean {
  if (doc.token_endpoint_auth_method === undefined || doc.token_endpoint_auth_method === "none") return true;
  return app.publicClient === "offered" && (doc.token_endpoint_auth_methods_supported ?? []).includes("none");
}
