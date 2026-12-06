import "server-only";
import { z } from "zod";
import { isPublicClient, knownRedirectAllowed, matchKnownClient, type KnownMatch } from "./known-clients";

/**
 * Who can be a client of the AI connection (SUC-29, SUC-90). A client names itself with a Client ID
 * Metadata Document: its client_id is an https URL, and the document at that URL lists its redirect
 * URIs. There is no Dynamic Client Registration.
 *
 * Only the client IDs of known apps (KNOWN_CLIENTS) are ever fetched, so this is no open URL fetcher
 * (SSRF): https only, no redirects, 5 s, 10 KB. A good document is kept for a day. The document's body
 * is never logged.
 */

const MAX_CLIENT_ID_LENGTH = 512;
const FETCH_TIMEOUT_MS = 5_000;
const MAX_DOCUMENT_BYTES = 10 * 1024;
const CACHE_MS = 24 * 60 * 60_000;
/** A failed fetch is remembered this long, so repeated requests can't make us fetch again and again. */
const FAILURE_CACHE_MS = 60_000;
const CACHE_MAX_ENTRIES = 50;

export type ClientMetadata = {
  clientId: string;
  /** Our own name for the app, from KNOWN_CLIENTS. The document's `client_name` is never read. */
  appName: string;
  /** The client ID URL's host: shown with the name, as where the request comes from. */
  host: string;
  redirectUris: string[];
  /** The KNOWN_CLIENTS entry the client ID matched: decides which redirect URIs it may use. */
  known: KnownMatch;
};

/** The client ID as a URL, or null unless it is a plain https URL with a path. */
function plainHttpsUrl(value: string): URL | null {
  if (value.length > MAX_CLIENT_ID_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  // href === value: already in normal form, so no dot segments, odd case or encodings slip past the checks.
  if (url.href !== value) return null;
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return null;
  if (url.pathname === "/") return null;
  return url;
}

/** A client ID that may be fetched: a plain https URL that matches a known app's entry. Null otherwise. */
function knownClient(value: string): { url: URL; known: KnownMatch } | null {
  const url = plainHttpsUrl(value);
  const known = url && matchKnownClient(url);
  return url && known ? { url, known } : null;
}

/** The client ID as a URL, or null unless it is a known app's (see KNOWN_CLIENTS). */
export const clientIdUrl = (value: string): URL | null => knownClient(value)?.url ?? null;

const documentSchema = z.object({
  client_id: z.string(),
  redirect_uris: z.array(z.string().max(MAX_CLIENT_ID_LENGTH)).min(1).max(20),
  token_endpoint_auth_method: z.string().optional(),
  token_endpoint_auth_methods_supported: z.array(z.string().max(64)).max(20).optional(),
});

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Per client ID: its document for a day, or null (a failed fetch) for a minute. */
const cache = new Map<string, { metadata: ClientMetadata | null; expiresAt: number }>();

/** For tests. */
export const clearClientMetadataCache = () => cache.clear();

/** The body as text, or null past `max` bytes (read in chunks, so a huge body is never held). */
async function readCapped(response: Response, max: number): Promise<string | null> {
  const declared = Number(response.headers.get("content-length"));
  if (declared > max) return null;
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function load(url: URL, known: KnownMatch, fetcher: Fetcher): Promise<ClientMetadata | null> {
  const response = await fetcher(url.href, {
    redirect: "error",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const text = await readCapped(response, MAX_DOCUMENT_BYTES);
  if (text === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = documentSchema.safeParse(json);
  if (!parsed.success) return null;
  const doc = parsed.data;
  // The document must name itself, and be a public client (PKCE, no secret).
  if (doc.client_id !== url.href) return null;
  if (!isPublicClient(known.app, doc)) return null;
  return { clientId: url.href, appName: known.app.name, host: url.hostname, redirectUris: doc.redirect_uris, known };
}

/** The client's metadata, or null for anything but a good document of a known app. */
export async function fetchClientMetadata(clientId: string, fetcher: Fetcher = fetch): Promise<ClientMetadata | null> {
  const client = knownClient(clientId);
  if (!client) return null;
  const { url, known } = client;
  const hit = cache.get(url.href);
  if (hit && Date.now() < hit.expiresAt) return hit.metadata;
  let metadata: ClientMetadata | null;
  try {
    metadata = await load(url, known, fetcher);
  } catch {
    // A redirect, a timeout or a network failure. Nothing about the response is logged.
    metadata = null;
  }
  if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
  cache.set(url.href, { metadata, expiresAt: Date.now() + (metadata ? CACHE_MS : FAILURE_CACHE_MS) });
  return metadata;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parse = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const isLoopbackUrl = (url: URL) => url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);

/** A redirect back to this computer (Claude Code): the consent screen says so. */
export function isLoopbackRedirect(redirectUri: string): boolean {
  const url = parse(redirectUri);
  return url !== null && isLoopbackUrl(url);
}

/**
 * The requested redirect URI is one the document lists and the app's KNOWN_CLIENTS entry allows:
 * exactly, or for an app with a loopback redirect (RFC 8252 7.3, Claude Code) the same loopback URI on
 * any port. Nothing else, and never with a fragment or user info.
 */
export function redirectUriAllowed(requested: string, { redirectUris: registered, known }: Pick<ClientMetadata, "redirectUris" | "known">): boolean {
  const url = parse(requested);
  if (!url || url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return registered.includes(requested) && knownRedirectAllowed(known, requested);
  if (!known.app.loopbackRedirect || !isLoopbackUrl(url)) return false;
  const withoutPort = (u: URL) => `${u.protocol}//${u.hostname}${u.pathname}${u.search}`;
  return registered.some((r) => {
    const listed = parse(r);
    return listed !== null && isLoopbackUrl(listed) && withoutPort(listed) === withoutPort(url);
  });
}
