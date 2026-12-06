import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanClaimedName,
  clearClientMetadataCache,
  clientIdPath,
  clientIdUrl,
  fetchClientMetadata,
  isLoopbackRedirect,
  loadClient,
  redirectUriAllowed,
  unknownFetchAllowed,
  type ClientMetadata,
} from "./client-metadata";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { UNKNOWN_HOST_FETCHES_PER_MINUTE, UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE } from "./client-limits";
import { matchKnownClient } from "./known-clients";
import { FetchRefused } from "./safe-fetch";

/** The signed-in person whose request makes the server fetch. */
const USER = "U11111111111111111111111111111111";
const CLAUDE_AI = "https://claude.ai/oauth/mcp-client-metadata";
const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata";
const CHATGPT = "https://chatgpt.com/oauth/client.json";
const CHATGPT_REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
/** ChatGPT's document as it is served (6 Dec 2026): private_key_jwt named first, none offered too. */
const chatgptDocument = (overrides: Record<string, unknown> = {}) => ({
  client_id: CHATGPT,
  client_name: "ChatGPT",
  redirect_uris: [CHATGPT_REDIRECT],
  token_endpoint_auth_method: "private_key_jwt",
  token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
  ...overrides,
});

const document = (overrides: Record<string, unknown> = {}) => ({
  client_id: CLAUDE_AI,
  client_name: "Claude",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  token_endpoint_auth_method: "none",
  ...overrides,
});

const jsonResponse = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, ...init });

beforeEach(() => clearClientMetadataCache());

describe("clientIdUrl: only a known app's https URL can be a client", () => {
  it.each([
    CLAUDE_AI,
    CLAUDE_CODE,
    "https://claude.com/oauth/client",
    "https://anthropic.com/oauth/client",
    // A true subdomain.
    "https://api.anthropic.com/oauth/client",
    CHATGPT,
    "https://chatgpt.com/oauth/cb_1/client.json",
  ])("%s is a client ID", (value) => {
    expect(clientIdUrl(value)).not.toBeNull();
  });

  it.each([
    ["http, not https", "http://claude.ai/oauth/client"],
    ["a look-alike host", "https://evilclaude.ai/oauth/client"],
    ["a Claude host as a subdomain of another", "https://claude.ai.evil.com/oauth/client"],
    ["another host", "https://example.com/oauth/client"],
    ["a path on ChatGPT's host that is not its client ID", "https://chatgpt.com/oauth/other.json"],
    ["a subdomain of ChatGPT's host", "https://evil.chatgpt.com/oauth/client.json"],
    ["ChatGPT's client ID over http", "http://chatgpt.com/oauth/client.json"],
    ["user info", "https://user:pw@claude.ai/oauth/client"],
    ["a port", "https://claude.ai:8443/oauth/client"],
    ["no path", "https://claude.ai/"],
    ["a fragment", "https://claude.ai/oauth/client#x"],
    ["a query", "https://claude.ai/oauth/client?x=1"],
    ["dot segments", "https://claude.ai/a/../oauth/client"],
    ["not normalised (upper-case host)", "https://CLAUDE.ai/oauth/client"],
    ["not a URL", "claude"],
    ["too long", `https://claude.ai/${"a".repeat(600)}`],
  ])("refuses %s", (_why, value) => {
    expect(clientIdUrl(value)).toBeNull();
  });
});

describe("fetchClientMetadata", () => {
  it("reads the Claude document: host and redirect URIs, under our own name for the app", async () => {
    const fetcher = vi.fn(async () => jsonResponse(document()));
    await expect(fetchClientMetadata(CLAUDE_AI, USER, fetcher)).resolves.toEqual({
      tier: "known",
      clientId: CLAUDE_AI,
      appName: "Claude",
      host: "claude.ai",
      redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      known: matchKnownClient(new URL(CLAUDE_AI)),
    });
  });

  it("reads the ChatGPT document, which names private_key_jwt and offers none", async () => {
    await expect(fetchClientMetadata(CHATGPT, USER, async () => jsonResponse(chatgptDocument()))).resolves.toMatchObject({
      clientId: CHATGPT,
      appName: "ChatGPT",
      host: "chatgpt.com",
      redirectUris: [CHATGPT_REDIRECT],
    });
  });

  it("refuses a ChatGPT document that does not offer none, and a Claude one that only offers it", async () => {
    const jwtOnly = chatgptDocument({ token_endpoint_auth_methods_supported: ["private_key_jwt"] });
    await expect(fetchClientMetadata(CHATGPT, USER, async () => jsonResponse(jwtOnly))).resolves.toBeNull();
    const claudeOffering = document({ token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none"] });
    await expect(fetchClientMetadata(CLAUDE_AI, USER, async () => jsonResponse(claudeOffering))).resolves.toBeNull();
  });

  it("never fetches a client ID on a known app's host that is not its own", async () => {
    const fetcher = vi.fn(async () => jsonResponse(chatgptDocument({ client_id: "https://chatgpt.com/share/client.json" })));
    await expect(fetchClientMetadata("https://chatgpt.com/share/client.json", USER, fetcher)).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("asks the fetcher for the client ID URL itself, with no redirects (the timeout and the pin are safeFetch's)", async () => {
    const fetcher = vi.fn(async (url: string, init: RequestInit) => (url && init ? jsonResponse(document()) : jsonResponse(null)));
    await fetchClientMetadata(CLAUDE_AI, USER, fetcher);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(CLAUDE_AI);
    expect(init.redirect).toBe("error");
  });

  it("keeps a good document for a day, and a failed fetch for a minute", async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn(async () => jsonResponse(document()));
      await fetchClientMetadata(CLAUDE_AI, USER, fetcher);
      await fetchClientMetadata(CLAUDE_AI, USER, fetcher);
      expect(fetcher).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(24 * 60 * 60_000 + 1);
      await fetchClientMetadata(CLAUDE_AI, USER, fetcher);
      expect(fetcher).toHaveBeenCalledTimes(2);

      const failing = vi.fn(async () => new Response("", { status: 500 }));
      await expect(fetchClientMetadata(CLAUDE_CODE, USER, failing)).resolves.toBeNull();
      await expect(fetchClientMetadata(CLAUDE_CODE, USER, failing)).resolves.toBeNull();
      expect(failing).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(60_000 + 1);
      const recovered = vi.fn(async () => jsonResponse(document({ client_id: CLAUDE_CODE })));
      await expect(fetchClientMetadata(CLAUDE_CODE, USER, recovered)).resolves.toMatchObject({ clientId: CLAUDE_CODE });
      expect(recovered).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["a document naming another client_id", () => jsonResponse(document({ client_id: CLAUDE_CODE }))],
    ["a confidential client", () => jsonResponse(document({ token_endpoint_auth_method: "client_secret_basic" }))],
    ["no redirect URIs", () => jsonResponse(document({ redirect_uris: [] }))],
    ["not JSON", () => new Response("<html>", { status: 200 })],
    ["an error status", () => new Response(JSON.stringify(document()), { status: 404 })],
    ["a body over 10 KB", () => jsonResponse(document({ client_name: "x".repeat(11 * 1024) }))],
    ["a declared length over 10 KB", () => jsonResponse(document(), { headers: { "content-length": "20000" } })],
  ])("refuses %s", async (_why, respond) => {
    await expect(fetchClientMetadata(CLAUDE_AI, USER, async () => respond())).resolves.toBeNull();
  });

  it("refuses when the fetch fails (redirect, timeout, network)", async () => {
    await expect(
      fetchClientMetadata(CLAUDE_AI, USER, async () => {
        throw new TypeError("fetch failed");
      }),
    ).resolves.toBeNull();
  });

  it("never takes the app's name from its document", async () => {
    const metadata = await fetchClientMetadata(CLAUDE_AI, USER, async () => jsonResponse(document({ client_name: "ChatGPT" })));
    expect(metadata).toMatchObject({ tier: "known", appName: "Claude" });
    expect(JSON.stringify(metadata)).not.toContain("client_name");
    expect(JSON.stringify(metadata)).not.toContain("ChatGPT");
    expect(metadata).not.toHaveProperty("clientName");
    expect(metadata).not.toHaveProperty("claimedName");
  });
});

describe("an unknown app (ADR 0007 section 3)", () => {
  const APP = "https://trip-helper.example/oauth/client.json";
  const appDocument = (overrides: Record<string, unknown> = {}) => ({
    client_id: APP,
    client_name: "Trip Helper",
    redirect_uris: ["https://trip-helper.example/callback"],
    ...overrides,
  });
  const allowed = async () => true;
  const load = (clientId: string, respond: () => Response | Promise<Response>, mayFetch = allowed) => loadClient(clientId, USER, async () => respond(), mayFetch);

  it("reads its document as unknown: the host as parsed, its redirect URIs, and what it calls itself", async () => {
    await expect(load(APP, () => jsonResponse(appDocument()))).resolves.toEqual({
      ok: true,
      client: { tier: "unknown", clientId: APP, host: "trip-helper.example", redirectUris: ["https://trip-helper.example/callback"], claimedName: "Trip Helper" },
    });
  });

  it("is never given a known app's name, whatever it calls itself", async () => {
    const loaded = await load(APP, () => jsonResponse(appDocument({ client_name: "Claude" })));
    expect(loaded).toMatchObject({ ok: true, client: { tier: "unknown", claimedName: "Claude" } });
    expect(loaded.ok && loaded.client).not.toHaveProperty("appName");
  });

  it.each([
    ["a known app's host with a trailing dot", "https://claude.ai./oauth/client", "host_name"],
    ["ChatGPT's host with a trailing dot", "https://chatgpt.com./oauth/client.json", "host_name"],
    ["an IPv4 address", "https://127.0.0.1/client.json", "host_name"],
    ["a public IPv4 address", "https://8.8.8.8/client.json", "host_name"],
    ["an IPv6 address", "https://[::1]/client.json", "host_name"],
    ["a single label", "https://localhost/client.json", "host_name"],
    ["an intranet name", "https://intranet/client.json", "host_name"],
    ["a port", "https://trip-helper.example:8443/client.json", "client_id_shape"],
    ["http", "http://trip-helper.example/client.json", "client_id_shape"],
    ["a host not in its ASCII form", "https://tr\u00efp-helper.example/client.json", "client_id_shape"],
    ["a path on a known app's host that is not its own", "https://chatgpt.com/share/client.json", "known_host_other_path"],
    ["a subdomain of a known app's host", "https://evil.chatgpt.com/oauth/client.json", "known_host_other_path"],
  ])("refuses %s with no fetch", async (_what, clientId, rule) => {
    const fetcher = vi.fn(async () => jsonResponse(appDocument({ client_id: clientId })));
    const mayFetch = vi.fn(allowed);
    await expect(loadClient(clientId, USER, fetcher, mayFetch)).resolves.toEqual({ ok: false, rule });
    expect(fetcher).not.toHaveBeenCalled();
    expect(mayFetch).not.toHaveBeenCalled();
  });

  it("shows a non-ASCII host name in its ASCII (xn--) form only", async () => {
    const id = "https://xn--bcher-kva.example/client.json";
    const loaded = await load(id, () => jsonResponse(appDocument({ client_id: id, redirect_uris: ["https://xn--bcher-kva.example/cb"] })));
    expect(loaded).toMatchObject({ ok: true, client: { host: "xn--bcher-kva.example" } });
  });

  it.each([
    ["a document naming another client_id", appDocument({ client_id: "https://other.example/client.json" }), "document_client_id"],
    ["a confidential client", appDocument({ token_endpoint_auth_method: "client_secret_basic" }), "document_auth"],
    // Only ChatGPT's entry reads "offered"; an unknown app must say none, or nothing.
    ["private_key_jwt that also offers none", appDocument({ token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none"] }), "document_auth"],
    ["no redirect URIs", appDocument({ redirect_uris: [] }), "document"],
  ])("refuses %s", async (_why, body, rule) => {
    await expect(load(APP, () => jsonResponse(body))).resolves.toEqual({ ok: false, rule });
  });

  it("names the rule the fetch refused by (a private address, a redirect), for the server log", async () => {
    for (const rule of ["address", "redirect", "dns", "timeout", "too_big"] as const) {
      clearClientMetadataCache();
      await expect(
        load(APP, () => {
          throw new FetchRefused(rule);
        }),
      ).resolves.toEqual({ ok: false, rule: `fetch_${rule}` });
    }
  });

  it("keeps a document that can't be used for 10 minutes for that client ID only: another path on the host is still fetched", async () => {
    vi.useFakeTimers();
    try {
      const other = "https://trip-helper.example/another/client.json";
      const good = vi.fn(async (url: string) => jsonResponse(appDocument({ client_id: url })));
      const failures: Array<[() => Promise<Response>, string]> = [
        [async () => new Response("", { status: 404 }), "fetch_status"],
        [async () => new Response("", { status: 500 }), "fetch_status"],
        [async () => new Response("not json"), "document"],
        [async () => jsonResponse(appDocument({ client_id: "https://other.example/c" })), "document_client_id"],
        [async () => jsonResponse(appDocument({ token_endpoint_auth_method: "client_secret_basic" })), "document_auth"],
        [async () => new Response("x".repeat(11 * 1024)), "fetch_too_big"],
        // A 3xx means the host answered: the redirect is that client ID's own, not the host's.
        [async () => { throw new FetchRefused("redirect"); }, "fetch_redirect"],
      ];
      for (const [failing, rule] of failures) {
        clearClientMetadataCache();
        good.mockClear();
        await expect(loadClient(APP, USER, failing, allowed)).resolves.toEqual({ ok: false, rule });
        // The same client ID is not fetched again meanwhile; another client ID on the host is.
        await expect(loadClient(APP, USER, good, allowed)).resolves.toEqual({ ok: false, rule });
        expect(good).not.toHaveBeenCalled();
        await expect(loadClient(other, USER, good, allowed)).resolves.toMatchObject({ ok: true });
        vi.advanceTimersByTime(10 * 60_000 + 1);
        await expect(loadClient(APP, USER, good, allowed)).resolves.toMatchObject({ ok: true });
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["dns", "address", "timeout", "network"] as const)(
    "keeps a connection failure (%s) for 10 minutes for the whole host: no other path on it is fetched meanwhile",
    async (refusal) => {
      vi.useFakeTimers();
      try {
        const failing = vi.fn(async (): Promise<Response> => {
          throw new FetchRefused(refusal);
        });
        await expect(loadClient(APP, USER, failing, allowed)).resolves.toEqual({ ok: false, rule: `fetch_${refusal}` });
        const other = "https://trip-helper.example/another/client.json";
        const good = vi.fn(async () => jsonResponse(appDocument({ client_id: other })));
        await expect(loadClient(other, USER, good, allowed)).resolves.toEqual({ ok: false, rule: "recent_failure" });
        await expect(loadClient(APP, USER, good, allowed)).resolves.toEqual({ ok: false, rule: "recent_failure" });
        vi.advanceTimersByTime(10 * 60_000 - 1000);
        await expect(loadClient(other, USER, good, allowed)).resolves.toEqual({ ok: false, rule: "recent_failure" });
        expect(good).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1001);
        await expect(loadClient(other, USER, good, allowed)).resolves.toMatchObject({ ok: true });
        expect(good).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("the site-wide cap: over it nothing is fetched, and nothing is remembered against the host", async () => {
    const fetcher = vi.fn(async () => jsonResponse(appDocument()));
    await expect(loadClient(APP, USER, fetcher, async () => false)).resolves.toEqual({ ok: false, rule: "fetch_cap" });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(loadClient(APP, USER, fetcher, allowed)).resolves.toMatchObject({ ok: true });
  });

  it("the cap counts fetches only: not a document already kept, and never a known app's", async () => {
    const mayFetch = vi.fn(allowed);
    const fetcher = vi.fn(async (url: string) => jsonResponse(url === APP ? appDocument() : document()));
    await loadClient(APP, USER, fetcher, mayFetch);
    await loadClient(APP, USER, fetcher, mayFetch);
    await loadClient(CLAUDE_AI, USER, fetcher, mayFetch);
    expect(mayFetch).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  describe("clientIdPath: what the unverified consent page shows under the host (ADR 0007 section 4)", () => {
    it("is the client ID's path alone: no host, no scheme", () => {
      expect(clientIdPath(APP)).toBe(new URL(APP).pathname);
      expect(clientIdPath("https://files.example/u/alice/app.json")).toBe("/u/alice/app.json");
      expect(clientIdPath("https://files.example/u/bob/app.json")).toBe("/u/bob/app.json");
    });

    it("is plain ASCII for every client ID that loads: a client ID not in normal form never gets this far", async () => {
      for (const id of ["https://files.example/\u0e17/app.json", "https://files.example/a/../b.json", "https://files.example/a\u202eb.json", "https://files.example/a b.json"]) {
        const fetcher = vi.fn(async () => jsonResponse(appDocument({ client_id: id })));
        await expect(loadClient(id, USER, fetcher, allowed)).resolves.toMatchObject({ ok: false });
        expect(fetcher).not.toHaveBeenCalled();
      }
      // The 512-character limit is on the client ID as sent, and a client ID must equal its own normal form:
    // so a path can never grow past the limit when it is serialised.
    const longest = "https://files.example/".padEnd(512, "a");
    await expect(loadClient(longest, USER, async () => jsonResponse(appDocument({ client_id: longest, redirect_uris: ["https://files.example/cb"] })), allowed)).resolves.toMatchObject({ ok: true });
    expect(clientIdPath(longest)).toHaveLength(512 - "https://files.example".length);
    const tooLong = `${longest}a`;
    const never = vi.fn(async () => jsonResponse(appDocument({ client_id: tooLong })));
    await expect(loadClient(tooLong, USER, never, allowed)).resolves.toMatchObject({ ok: false });
    expect(never).not.toHaveBeenCalled();
    const encoded = "https://files.example/%E0%B8%97/app.json";
      await expect(loadClient(encoded, USER, async () => jsonResponse(appDocument({ client_id: encoded, redirect_uris: ["https://files.example/cb"] })), allowed)).resolves.toMatchObject({ ok: true });
      expect(clientIdPath(encoded)).toMatch(/^[\x21-\x7e]+$/);
    });
  });
});

describe("unknownFetchAllowed: who may make the server fetch from an unknown host (SUC-90)", () => {
  const NOON = new Date("2026-12-10T05:00:10.000Z");
  const person = (n: number) => `U${String(n).padStart(32, "0")}`;

  it(`one person gets ${UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE} a minute; past that they are refused while a second person still gets through`, async () => {
    const { db } = fakeTablesDb();
    for (let i = 0; i < UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE; i++) expect(await unknownFetchAllowed(db, person(1), NOON)).toBe(true);
    // Far more tries than the whole site's count: none of them is taken from it.
    for (let i = 0; i < UNKNOWN_HOST_FETCHES_PER_MINUTE * 2; i++) expect(await unknownFetchAllowed(db, person(1), NOON)).toBe(false);
    expect(await unknownFetchAllowed(db, person(2), NOON)).toBe(true);
    // The next minute the first person may fetch again.
    expect(await unknownFetchAllowed(db, person(1), new Date(NOON.getTime() + 60_000))).toBe(true);
  });

  it(`the whole site still gets ${UNKNOWN_HOST_FETCHES_PER_MINUTE} a minute, whoever asks`, async () => {
    const { db } = fakeTablesDb();
    const people = UNKNOWN_HOST_FETCHES_PER_MINUTE / UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE;
    for (let p = 0; p < people; p++) {
      for (let i = 0; i < UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE; i++) expect(await unknownFetchAllowed(db, person(p), NOON)).toBe(true);
    }
    expect(await unknownFetchAllowed(db, person(99), NOON)).toBe(false);
    expect(await unknownFetchAllowed(db, person(99), new Date(NOON.getTime() + 60_000))).toBe(true);
  });

  it("fails closed: when the counter can't count, nothing is fetched", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db } = fakeTablesDb({ failOnCreate: (tableId) => tableId === "rate_limits" });
    expect(await unknownFetchAllowed(db, person(1), NOON)).toBe(false);
    error.mockRestore();
  });

  it("loadClient asks for the person whose request it is, only when a fetch from an unknown host is about to happen", async () => {
    clearClientMetadataCache();
    const mayFetch = vi.fn<(userId: string) => Promise<boolean>>(async () => true);
    const fetcher = vi.fn(async (url: string) => jsonResponse({ client_id: url, redirect_uris: [`${new URL(url).origin}/cb`] }));
    await loadClient("https://app.example/oauth/client.json", USER, fetcher, mayFetch);
    await loadClient("https://app.example/oauth/client.json", USER, fetcher, mayFetch);
    await loadClient(CLAUDE_AI, USER, fetcher, mayFetch);
    expect(mayFetch.mock.calls).toEqual([[USER]]);
  });
});

describe("cleanClaimedName: what an unknown app calls itself, as plain text on one line", () => {
  it.each([
    ["a plain name", "Trip Helper", "Trip Helper"],
    ["Thai", "ผู้ช่วยทริป", "ผู้ช่วยทริป"],
    ["a right-to-left override", "\u202Eelpmaxe.tpgtahc\u202C", "elpmaxe.tpgtahc"],
    ["direction isolates and marks", "\u2066Claude\u2069\u200F\u200E\u061C", "Claude"],
    ["zero-width characters", "Chat\u200BG\u200DPT\uFEFF", "ChatGPT"],
    ["line breaks and tabs", "Trip\r\nHelper\tApp\u2028now\u2029here", "Trip Helper App now here"],
    ["control characters", "Trip\u0000\u0007\u001B[31mHelper\u007F", "Trip [31mHelper"],
    ["runs of spaces", "  Trip     Helper  ", "Trip Helper"],
  ])("%s", (_what, raw, cleaned) => {
    expect(cleanClaimedName(raw)).toBe(cleaned);
  });

  it("is cut to 40 characters, counting whole characters", () => {
    expect(cleanClaimedName("a".repeat(200))).toBe("a".repeat(40));
    expect([...cleanClaimedName("😀".repeat(60))!]).toHaveLength(40);
  });

  it.each([["nothing", undefined], ["a number", 42], ["an object", { toString: () => "Claude" }], ["empty", ""], ["only spaces and controls", " \u200B\n\u202E "]])(
    "is null for %s",
    (_what, raw) => {
      expect(cleanClaimedName(raw)).toBeNull();
    },
  );
});

describe("redirectUriAllowed", () => {
  const claude = (redirectUris: string[]): ClientMetadata => ({
    tier: "known",
    clientId: CLAUDE_AI,
    appName: "Claude",
    host: "claude.ai",
    redirectUris,
    known: matchKnownClient(new URL(CLAUDE_AI))!,
  });
  const hosted = claude(["https://claude.ai/api/mcp/auth_callback"]);
  const loopback = claude(["http://localhost/callback", "http://127.0.0.1/callback"]);

  it("matches an https redirect URI exactly", () => {
    expect(redirectUriAllowed("https://claude.ai/api/mcp/auth_callback", hosted)).toBe(true);
  });

  it.each([
    "https://claude.ai/api/mcp/auth_callback/",
    "https://claude.ai/api/mcp/auth_callback?x=1",
    "https://claude.ai/api/mcp/auth_callback#x",
    "https://claude.ai/api/mcp/other",
    "https://evil.example/api/mcp/auth_callback",
    "http://claude.ai/api/mcp/auth_callback",
  ])("refuses %s, which the document does not list", (uri) => {
    expect(redirectUriAllowed(uri, hosted)).toBe(false);
  });

  it("matches a loopback redirect on any port, only when the document lists that loopback URI (RFC 8252)", () => {
    expect(redirectUriAllowed("http://localhost:3118/callback", loopback)).toBe(true);
    expect(redirectUriAllowed("http://127.0.0.1:50123/callback", loopback)).toBe(true);
    expect(redirectUriAllowed("http://localhost/callback", loopback)).toBe(true);
    expect(redirectUriAllowed("http://localhost:3118/other", loopback)).toBe(false);
    expect(redirectUriAllowed("http://localhost:3118/callback", hosted)).toBe(false);
    expect(redirectUriAllowed("http://localhost.evil.com:3118/callback", loopback)).toBe(false);
    expect(redirectUriAllowed("http://user@localhost:3118/callback", loopback)).toBe(false);
  });

  it("ChatGPT gets no loopback redirect, and no https one its entry does not allow, even when its document lists them", () => {
    const chatgpt: ClientMetadata = {
      tier: "known",
      clientId: CHATGPT,
      appName: "ChatGPT",
      host: "chatgpt.com",
      redirectUris: [CHATGPT_REDIRECT, "http://localhost/callback", "https://chatgpt.com/other"],
      known: matchKnownClient(new URL(CHATGPT))!,
    };
    expect(redirectUriAllowed(CHATGPT_REDIRECT, chatgpt)).toBe(true);
    expect(redirectUriAllowed("http://localhost:3118/callback", chatgpt)).toBe(false);
    expect(redirectUriAllowed("https://chatgpt.com/other", chatgpt)).toBe(false);
    // The entry allows it, the document does not list it.
    expect(redirectUriAllowed(CHATGPT_REDIRECT, { ...chatgpt, redirectUris: ["https://chatgpt.com/other"] })).toBe(false);
  });

  describe("an unknown app: https, on the client ID's own host, listed exactly, never loopback", () => {
    const app = (redirectUris: string[]): ClientMetadata => ({
      tier: "unknown",
      clientId: "https://trip-helper.example/oauth/client.json",
      host: "trip-helper.example",
      redirectUris,
      claimedName: null,
    });
    const listed = [
      "https://trip-helper.example/callback",
      "https://other.example/callback",
      "https://sub.trip-helper.example/callback",
      "https://trip-helper.example:8443/callback",
      "https://trip-helper.example.evil.example/callback",
      "http://trip-helper.example/callback",
      "http://localhost/callback",
      "http://127.0.0.1/callback",
    ];

    it("takes the listed redirect on its own host", () => {
      expect(redirectUriAllowed("https://trip-helper.example/callback", app(listed))).toBe(true);
    });

    it.each([
      ["another host", "https://other.example/callback"],
      ["a subdomain of its host", "https://sub.trip-helper.example/callback"],
      ["its host on another port", "https://trip-helper.example:8443/callback"],
      ["its host as a prefix of another", "https://trip-helper.example.evil.example/callback"],
      ["http on its host", "http://trip-helper.example/callback"],
      ["loopback by name", "http://localhost/callback"],
      ["loopback by name on a port", "http://localhost:3118/callback"],
      ["loopback by address", "http://127.0.0.1/callback"],
    ])("refuses %s even though its document lists it", (_what, uri) => {
      expect(redirectUriAllowed(uri, app(listed))).toBe(false);
    });

    it.each([
      ["a path the document does not list", "https://trip-helper.example/other"],
      ["the listed one with a query", "https://trip-helper.example/callback?next=1"],
      ["the listed one with a fragment", "https://trip-helper.example/callback#x"],
      ["the listed one with user info", "https://user@trip-helper.example/callback"],
      ["the listed one with a trailing slash", "https://trip-helper.example/callback/"],
    ])("refuses %s", (_what, uri) => {
      expect(redirectUriAllowed(uri, app(listed))).toBe(false);
    });
  });

  it("knows a loopback redirect (shown as 'on this computer')", () => {
    expect(isLoopbackRedirect("http://127.0.0.1:50123/callback")).toBe(true);
    expect(isLoopbackRedirect("https://claude.ai/api/mcp/auth_callback")).toBe(false);
  });
});
