import "server-only";
import { lookup as dnsLookup } from "node:dns/promises";
import https from "node:https";
import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { METADATA_FETCH_TIMEOUT_MS, METADATA_MAX_BYTES } from "./client-limits";

/**
 * The one way this server fetches a client metadata document (SUC-90, ADR 0007 section 3). The URL comes
 * from whoever built the link, so this must not be a way to reach our own network (SSRF):
 *
 * 1. https on port 443 only, and a host name, never an IP address.
 * 2. The name is resolved once. If ANY address it resolves to is not a public one (loopback, private,
 *    link-local and cloud metadata, CGNAT, multicast, reserved, documentation; IPv4 and IPv6, IPv4-mapped
 *    included), the fetch is refused.
 * 3. The connection goes to the address that was checked: the socket's `lookup` is replaced by one that
 *    returns that address, so the name is never resolved a second time and DNS rebinding can't switch it.
 *    TLS still checks the certificate against the host name. The connected address is checked once more.
 * 4. No redirect is followed (a 3xx is a refusal), and the whole fetch, the DNS answer included, has
 *    5 s and 10 KB.
 *
 * Nothing about the response is logged. A refusal carries only the rule that failed.
 */

/** Why a fetch was refused. The caller logs it with the host; nothing else. */
export type FetchRule = "url" | "dns" | "address" | "status" | "redirect" | "too_big" | "timeout" | "network";

export class FetchRefused extends Error {
  constructor(readonly rule: FetchRule) {
    super(`Fetch refused: ${rule}`);
    this.name = "FetchRefused";
  }
}

export type ResolvedAddress = { address: string; family: 4 | 6 };

// IPv4: everything that is not a public unicast address (IANA special-purpose registry).
const NOT_PUBLIC_V4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT (shared address space)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local: cloud metadata (169.254.169.254) lives here
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay (deprecated)
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, and broadcast
] as const) {
  NOT_PUBLIC_V4.addSubnet(network, prefix, "ipv4");
}

// IPv6: an allow-list. Only global unicast (2000::/3) is public; ::1, fc00::/7 (private), fe80::/10
// (link-local), ff00::/8 (multicast), ::ffff:0:0/96 (IPv4-mapped) and 64:ff9b::/96 (NAT64) all sit outside it.
const GLOBAL_UNICAST_V6 = new BlockList();
GLOBAL_UNICAST_V6.addSubnet("2000::", 3, "ipv6");
// Inside 2000::/3 but not public: they wrap an IPv4 address or are set aside.
const NOT_PUBLIC_V6 = new BlockList();
for (const [network, prefix] of [
  ["2001::", 23], // IETF protocol assignments, Teredo (2001::/32) included
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4: carries an IPv4 address
  ["3fff::", 20], // documentation
] as const) {
  NOT_PUBLIC_V6.addSubnet(network, prefix, "ipv6");
}

/** THE address rule: true only for an address on the public internet. Anything unparsable is not. */
export function isPublicAddress(address: string): boolean {
  try {
    const family = isIP(address);
    if (family === 4) return !NOT_PUBLIC_V4.check(address, "ipv4");
    if (family === 6) return GLOBAL_UNICAST_V6.check(address, "ipv6") && !NOT_PUBLIC_V6.check(address, "ipv6");
    return false;
  } catch {
    return false;
  }
}

/** A host name this server may look up: ASCII labels with a dot between them. Never an IP address, a single label or a trailing dot. */
export function isPublicHostName(hostname: string): boolean {
  if (hostname.length === 0 || hostname.length > 253) return false;
  if (isIP(hostname) !== 0 || hostname.startsWith("[")) return false;
  const labels = hostname.split(".");
  if (labels.length < 2) return false;
  return labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

type Lookup = (hostname: string) => Promise<ReadonlyArray<{ address: string; family: number }>>;

const systemLookup: Lookup = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

/**
 * Resolves the name once and returns the address to connect to. Refused ("dns") when it does not
 * resolve, and ("address") when any of its addresses is not public: a name that answers with one public
 * and one private address is refused whole.
 */
export async function resolvePublicAddress(hostname: string, lookup: Lookup = systemLookup): Promise<ResolvedAddress> {
  let found: ReadonlyArray<{ address: string; family: number }>;
  try {
    found = await lookup(hostname);
  } catch {
    throw new FetchRefused("dns");
  }
  if (found.length === 0) throw new FetchRefused("dns");
  if (!found.every(({ address, family }) => (family === 4 || family === 6) && isIP(address) === family && isPublicAddress(address))) {
    throw new FetchRefused("address");
  }
  const { address, family } = found[0]!;
  return { address, family: family as 4 | 6 };
}

/**
 * The pin: a socket `lookup` that answers every name with the one address already checked, in both
 * forms Node asks for (`all: true` wants a list). The system resolver is never asked again.
 */
export function pinnedLookup(pinned: ResolvedAddress): LookupFunction {
  return ((_hostname: string, options: unknown, callback?: unknown) => {
    const done = (typeof options === "function" ? options : callback) as (error: Error | null, address: unknown, family?: number) => void;
    const all = typeof options === "object" && options !== null && (options as { all?: boolean }).all === true;
    if (all) done(null, [{ address: pinned.address, family: pinned.family }]);
    else done(null, pinned.address, pinned.family);
  }) as LookupFunction;
}

/** How the request is made: https to port 443 of the pinned address, a new socket each time, the host name for SNI and the certificate. */
export function pinnedRequestOptions(url: URL, pinned: ResolvedAddress): RequestOptions & { servername: string } {
  return {
    host: url.hostname,
    servername: url.hostname,
    port: 443,
    path: `${url.pathname}${url.search}`,
    method: "GET",
    // No shared agent: no connection made for another name or address is ever reused.
    agent: false,
    lookup: pinnedLookup(pinned),
    headers: { accept: "application/json", "accept-encoding": "identity", "user-agent": "trip-puan-oauth/1" },
  };
}

type Transport = (options: RequestOptions, onResponse: (response: IncomingMessage) => void) => ClientRequest;

/** The same address, whatever way each is written (IPv6 has several). */
function sameAddress(a: string | undefined, b: ResolvedAddress): boolean {
  const family = b.family === 4 ? "ipv4" : "ipv6";
  if (!a || isIP(a) !== b.family) return false;
  const only = new BlockList();
  only.addAddress(b.address, family);
  return only.check(a, family);
}

export type FetchedBody = { status: number; body: string };

/**
 * GET over a pinned connection. Resolves with the status and the body (at most METADATA_MAX_BYTES).
 * Refused: a 3xx ("redirect": never followed), a body over the cap ("too_big"), the deadline
 * ("timeout"), a socket that ended up on another address ("address"), any other failure ("network").
 * `transport` and `timeoutMs` are for tests; they are https.request and METADATA_FETCH_TIMEOUT_MS.
 */
export function pinnedGet(
  url: URL,
  pinned: ResolvedAddress,
  transport: Transport = https.request,
  timeoutMs: number = METADATA_FETCH_TIMEOUT_MS,
): Promise<FetchedBody> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (outcome: FetchedBody | FetchRule) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      request.destroy();
      if (typeof outcome === "string") reject(new FetchRefused(outcome));
      else resolve(outcome);
    };
    const request = transport(pinnedRequestOptions(url, pinned), (response) => {
      // Belt and braces: the socket must be on the address that was checked.
      if (!sameAddress(response.socket.remoteAddress, pinned)) return finish("address");
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400) return finish("redirect");
      if (Number(response.headers["content-length"] ?? 0) > METADATA_MAX_BYTES) return finish("too_big");
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.byteLength;
        if (size > METADATA_MAX_BYTES) finish("too_big");
        else chunks.push(chunk);
      });
      response.on("end", () => finish({ status, body: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", () => finish("network"));
    });
    const deadline = setTimeout(() => finish("timeout"), timeoutMs);
    request.on("error", () => finish("network"));
    request.end();
  });
}

/** For tests: the resolver, the pinned GET (it is told how much of the deadline is left), and the deadline. */
export type SafeFetchDeps = {
  lookup?: Lookup;
  get?: (url: URL, pinned: ResolvedAddress, timeoutMs: number) => Promise<FetchedBody>;
  timeoutMs?: number;
};

const systemGet: NonNullable<SafeFetchDeps["get"]> = (url, pinned, timeoutMs) => pinnedGet(url, pinned, https.request, timeoutMs);

/** `work`, or a "timeout" refusal once `ms` have passed. A slow resolver can't hold the request open. */
function within<Result>(ms: number, work: Promise<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new FetchRefused("timeout")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * Fetches one https URL the safe way (see the top of this file). Resolves only for a 200, with its
 * body. Throws FetchRefused with the rule that failed for everything else.
 */
export async function safeFetch(href: string, { lookup, get = systemGet, timeoutMs = METADATA_FETCH_TIMEOUT_MS }: SafeFetchDeps = {}): Promise<Response> {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    throw new FetchRefused("url");
  }
  // https, the default port only (a URL's port is empty for 443), no user info, and a real host name.
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password || !isPublicHostName(url.hostname)) {
    throw new FetchRefused("url");
  }
  // One deadline for the whole fetch: what the DNS answer took is taken off the request's time.
  const startedAt = Date.now();
  const pinned = await within(timeoutMs, resolvePublicAddress(url.hostname, lookup));
  const left = timeoutMs - (Date.now() - startedAt);
  if (left <= 0) throw new FetchRefused("timeout");
  const { status, body } = await get(url, pinned, left);
  if (status !== 200) throw new FetchRefused("status");
  return new Response(body, { status: 200 });
}
