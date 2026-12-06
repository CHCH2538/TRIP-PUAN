import "server-only";
import type { TablesDB } from "node-appwrite";
import { z } from "zod";
import { tablesDb } from "../data/db";
import { checkLimit } from "../limits";
import {
  CLAIMED_NAME_MAX_LENGTH,
  METADATA_MAX_BYTES,
  UNKNOWN_FETCH_FAILURE_CACHE_MS,
  UNKNOWN_HOST_FETCHES_PER_MINUTE,
  UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE,
} from "./client-limits";
import { isPublicClient, knownAppOnHost, knownRedirectAllowed, matchKnownClient, type KnownMatch } from "./known-clients";
import { FetchRefused, isPublicHostName, safeFetch } from "./safe-fetch";

/**
 * Who can be a client of the AI connection (SUC-29, SUC-90; ADR 0007). A client names itself with a
 * Client ID Metadata Document: its client_id is an https URL, and the document at that URL lists its
 * redirect URIs. There is no Dynamic Client Registration.
 *
 * Two kinds pass. A **known** app's client ID matches its KNOWN_CLIENTS entry. An **unknown** app is
 * any other https host name that is not a known app's host; it gets less (read only, behind a warning).
 * A client ID on a known app's host that does not match its entry is refused, never unknown.
 *
 * Every document is fetched by safeFetch (public addresses only, pinned, port 443, no redirects, 5 s,
 * 10 KB). A good document is kept for a day. For unknown hosts a failed fetch is kept 10 minutes (for
 * the whole host when it could not be reached, else for that client ID), and new fetches are capped per
 * minute, per signed-in person and then across the whole site. The document's body is never logged.
 */

const MAX_CLIENT_ID_LENGTH = 512;
const CACHE_MS = 24 * 60 * 60_000;
/** A known app's failed fetch is remembered this long, so repeated requests can't make us fetch again and again. */
const FAILURE_CACHE_MS = 60_000;
const CACHE_MAX_ENTRIES = 200;

type Base = {
  clientId: string;
  /** The client ID URL's host as the server parsed it: ASCII (a non-ASCII name is in its xn-- form), in full. */
  host: string;
  redirectUris: string[];
};

export type KnownClientMetadata = Base & {
  tier: "known";
  /** Our own name for the app, from KNOWN_CLIENTS. The document's `client_name` is never read. */
  appName: string;
  /** The KNOWN_CLIENTS entry the client ID matched: decides which redirect URIs it may use. */
  known: KnownMatch;
};

export type UnknownClientMetadata = Base & {
  tier: "unknown";
  /**
   * What the app calls itself (`client_name`), cleaned by `cleanClaimedName`. Unchecked: shown only on
   * the consent page, small, under the host, and never stored.
   */
  claimedName: string | null;
};

export type ClientMetadata = KnownClientMetadata | UnknownClientMetadata;

/** Why a client was refused: for the server log only, next to the host. Never shown. */
export type ClientRule =
  | "client_id_shape"
  | "known_host_other_path"
  | "host_name"
  | "recent_failure"
  | "fetch_cap"
  | `fetch_${FetchRefused["rule"]}`
  | "document"
  | "document_client_id"
  | "document_auth";

export type LoadedClient = { ok: true; client: ClientMetadata } | { ok: false; rule: ClientRule };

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

type Classified = { url: URL; known: KnownMatch | null };

/**
 * THE rule for which client IDs may be fetched, and as what. `known: null` is an unknown app. A
 * client ID on a known app's host that its entry does not match is refused here, before the
 * unknown-app rule is ever asked.
 */
function classify(value: string): Classified | { rule: ClientRule } {
  const url = plainHttpsUrl(value);
  if (!url) return { rule: "client_id_shape" };
  const known = matchKnownClient(url);
  if (known) return { url, known };
  if (knownAppOnHost(url.hostname)) return { rule: "known_host_other_path" };
  // A real host name only: no IP address, no single label, no trailing dot ("claude.ai." is not another host).
  if (!isPublicHostName(url.hostname)) return { rule: "host_name" };
  return { url, known: null };
}

/** The client ID as a URL, or null unless it is a known app's (see KNOWN_CLIENTS). */
export const clientIdUrl = (value: string): URL | null => {
  const client = classify(value);
  return "url" in client && client.known ? client.url : null;
};

/**
 * The path of an accepted client ID, for the unverified consent page (ADR 0007 section 4): on a shared
 * file host the path is what tells two apps apart. Only for a client ID loadClient accepted: that one
 * is a plain https URL in normal form (plainHttpsUrl), so this is percent-encoded ASCII, never "/".
 */
export const clientIdPath = (clientId: string): string => new URL(clientId).pathname;

/** The host of a client ID for the server log, or null when it is not an https URL at all. Unchecked text otherwise. */
export function clientIdHostForLog(value: string | undefined): string | null {
  const url = value ? plainHttpsUrl(value) : null;
  return url ? url.hostname.slice(0, 253) : null;
}

const documentSchema = z.object({
  client_id: z.string(),
  redirect_uris: z.array(z.string().max(MAX_CLIENT_ID_LENGTH)).min(1).max(20),
  token_endpoint_auth_method: z.string().optional(),
  token_endpoint_auth_methods_supported: z.array(z.string().max(64)).max(20).optional(),
  // Read for an unknown app only, and only when it is text.
  client_name: z.unknown().optional(),
});

/**
 * `client_name` as plain text on one line: control characters and line breaks become spaces, format
 * characters go (direction changes such as U+202E, zero-width ones, soft hyphens), spaces are joined,
 * and the result is cut to CLAIMED_NAME_MAX_LENGTH characters. Null when nothing is left.
 */
export function cleanClaimedName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .slice(0, 2000)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\p{Cf}\p{Co}\p{Cs}\p{Cn}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  const cut = [...cleaned].slice(0, CLAIMED_NAME_MAX_LENGTH).join("").trim();
  return cut.length > 0 ? cut : null;
}

/** Fetches a URL and resolves with its response, or throws (FetchRefused names the rule). safeFetch in production. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
/** One more metadata fetch from an unknown host, made for this signed-in person: allowed? */
export type MayFetchUnknown = (userId: string) => Promise<boolean>;

/** The real fetch: public addresses only, pinned (safe-fetch.ts). It takes the URL and nothing else from the caller. */
const pinnedFetch: Fetcher = (url) => safeFetch(url);

/**
 * The two counts a fetch from an unknown host is taken from, in the database, both failing closed. The
 * person's own comes first: past it nothing is taken from the site's, so one person trying made-up
 * hosts can't get every other unknown app refused.
 */
export async function unknownFetchAllowed(db: TablesDB, userId: string, now: Date = new Date()): Promise<boolean> {
  if (!(await checkLimit(db, "oauth-unknown-fetch-by", userId, { perMinute: UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE, failClosed: true }, now))) return false;
  return checkLimit(db, "oauth-unknown-fetch", "all", { perMinute: UNKNOWN_HOST_FETCHES_PER_MINUTE, failClosed: true }, now);
}

const fetchCaps: MayFetchUnknown = (userId) => unknownFetchAllowed(tablesDb(), userId);

/**
 * The host could not be reached at all: remembered for the whole host. Any other failure is that client
 * ID's own, a redirect too: a 3xx means the host answered, so only that path is at fault.
 */
const HOST_WIDE_FAILURES: ReadonlySet<ClientRule> = new Set(["fetch_dns", "fetch_address", "fetch_timeout", "fetch_network"]);

/**
 * Per client ID: its document for a day, or a refusal (a known app's for a minute, an unknown app's
 * unusable document for 10). Per unknown host (`host:<name>`): a connection failure for 10 minutes. In
 * memory, so per server instance; the caps in the database are what hold across instances.
 */
const cache = new Map<string, { loaded: LoadedClient; expiresAt: number }>();

/** For tests. */
export const clearClientMetadataCache = () => cache.clear();

function remember(key: string, loaded: LoadedClient, ms: number) {
  // Full: the oldest entry goes (a Map keeps insertion order), never the whole cache at once.
  if (!cache.has(key) && cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { loaded, expiresAt: Date.now() + ms });
}

function recall(key: string): LoadedClient | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() < hit.expiresAt) return hit.loaded;
  cache.delete(key);
  return null;
}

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

async function load({ url, known }: Classified, fetcher: Fetcher): Promise<LoadedClient> {
  const response = await fetcher(url.href, { redirect: "error", headers: { accept: "application/json" }, cache: "no-store" });
  if (!response.ok) return { ok: false, rule: "fetch_status" };
  const text = await readCapped(response, METADATA_MAX_BYTES);
  if (text === null) return { ok: false, rule: "fetch_too_big" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, rule: "document" };
  }
  const parsed = documentSchema.safeParse(json);
  if (!parsed.success) return { ok: false, rule: "document" };
  const doc = parsed.data;
  // The document must name itself, and be a public client (PKCE, no secret).
  if (doc.client_id !== url.href) return { ok: false, rule: "document_client_id" };
  const base = { clientId: url.href, host: url.hostname, redirectUris: doc.redirect_uris };
  if (known) {
    if (!isPublicClient(known.app, doc)) return { ok: false, rule: "document_auth" };
    return { ok: true, client: { ...base, tier: "known", appName: known.app.name, known } };
  }
  // An unknown app: a public client by its own word only (no "offered" reading, that is one known app's).
  if (doc.token_endpoint_auth_method !== undefined && doc.token_endpoint_auth_method !== "none") return { ok: false, rule: "document_auth" };
  return { ok: true, client: { ...base, tier: "unknown", claimedName: cleanClaimedName(doc.client_name) } };
}

/**
 * The client behind a client ID, or the rule that refused it. Anything but a good document of a known
 * app, or of an unknown app on a public host, is refused. `userId` is the signed-in person whose request
 * this is: a fetch from an unknown host is counted against them.
 */
export async function loadClient(
  clientId: string,
  userId: string,
  fetcher: Fetcher = pinnedFetch,
  mayFetchUnknown: MayFetchUnknown = fetchCaps,
): Promise<LoadedClient> {
  const client = classify(clientId);
  if ("rule" in client) return { ok: false, rule: client.rule };
  const { url, known } = client;
  const hit = recall(url.href);
  if (hit) return hit;

  const hostKey = `host:${url.hostname}`;
  if (!known) {
    if (recall(hostKey)) return { ok: false, rule: "recent_failure" };
    // Counted only for a fetch that is about to happen; over a cap nothing is fetched or remembered.
    if (!(await mayFetchUnknown(userId))) return { ok: false, rule: "fetch_cap" };
  }

  let loaded: LoadedClient;
  try {
    loaded = await load(client, fetcher);
  } catch (error) {
    // A refused address, a redirect, a timeout or a network failure. Nothing about the response is logged.
    loaded = { ok: false, rule: error instanceof FetchRefused ? `fetch_${error.rule}` : "fetch_network" };
  }
  if (loaded.ok) remember(url.href, loaded, CACHE_MS);
  else if (known) remember(url.href, loaded, FAILURE_CACHE_MS);
  else remember(HOST_WIDE_FAILURES.has(loaded.rule) ? hostKey : url.href, loaded, UNKNOWN_FETCH_FAILURE_CACHE_MS);
  return loaded;
}

/** The client's metadata, or null for anything refused (see loadClient). */
export async function fetchClientMetadata(
  clientId: string,
  userId: string,
  fetcher?: Fetcher,
  mayFetchUnknown?: MayFetchUnknown,
): Promise<ClientMetadata | null> {
  const loaded = await loadClient(clientId, userId, fetcher, mayFetchUnknown);
  return loaded.ok ? loaded.client : null;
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
 * The requested redirect URI is one the client may use. Never with a fragment or user info.
 *
 * Known app: one the document lists and its KNOWN_CLIENTS entry allows, exactly; or for an app with a
 * loopback redirect (RFC 8252 7.3, Claude Code) the same loopback URI on any port.
 *
 * Unknown app (ADR 0007 section 3): https only, on the client ID's own host (so no port either),
 * listed in the document exactly. No loopback.
 */
export function redirectUriAllowed(requested: string, client: ClientMetadata): boolean {
  const url = parse(requested);
  if (!url || url.hash || url.username || url.password) return false;
  const registered = client.redirectUris;
  if (client.tier === "unknown") return url.protocol === "https:" && url.host === client.host && registered.includes(requested);
  const { known } = client;
  if (url.protocol === "https:") return registered.includes(requested) && knownRedirectAllowed(known, requested);
  if (!known.app.loopbackRedirect || !isLoopbackUrl(url)) return false;
  const withoutPort = (u: URL) => `${u.protocol}//${u.hostname}${u.pathname}${u.search}`;
  return registered.some((r) => {
    const listed = parse(r);
    return listed !== null && isLoopbackUrl(listed) && withoutPort(listed) === withoutPort(url);
  });
}
