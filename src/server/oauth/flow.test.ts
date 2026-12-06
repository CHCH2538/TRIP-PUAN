import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../data/mutation";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { resolveBearer, resolveBearerGrant } from "./bearer";
import { clearClientMetadataCache } from "./client-metadata";
import { allowClaude, deleteClaudeGrantsOf, deleteExpiredOAuthRows, denyRedirect, disconnectClaude, listClaudeConnectionsFor, unknownConnectionsFull, ALLOWS_PER_MINUTE, MAX_LIVE_GRANTS } from "../data/claude-grants";
import { getStoredAuthorizationRequest, storeAuthorizationRequest } from "../data/oauth-requests";
import {
  MAX_UNKNOWN_CONNECTIONS,
  STORED_REQUESTS_PER_MINUTE,
  UNKNOWN_APP_NEW_GRANTS_PER_DAY,
  ALL_UNKNOWN_APPS_NEW_GRANTS_PER_DAY,
  UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE,
  UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY,
} from "./client-limits";
import { issueTokens, type GrantRow } from "../data/oauth-tokens";
import { revoke, token, TOKEN_CALLS_PER_MINUTE, type OAuthDeps } from "./token-endpoint";

// The metadata document is fetched by safeFetch (real DNS, a pinned socket: safe-fetch.test.ts). Here it
// answers from the stubbed `fetch` below.
vi.mock("./safe-fetch", async (original) => ({ ...(await original<typeof import("./safe-fetch")>()), safeFetch: (url: string) => fetch(url) }));
// The site-wide cap on fetches from unknown hosts counts in the database.
vi.mock("../data/db", () => ({ tablesDb: () => fake.db }));

const CLIENT = "https://claude.ai/oauth/mcp-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const RESOURCE = "https://trippuan.vercel.app/api/mcp";
const ISSUER = "https://trippuan.vercel.app";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

/** An app on no list: an unknown ("unverified") app. */
const APP = "https://tripbot.example/oauth/client.json";
const APP_REDIRECT = "https://tripbot.example/oauth/callback";

const ME = "U11111111111111111111111111111111";
const OTHER = "U22222222222222222222222222222222";
const me: Actor = { userId: ME, name: "Guy" };

let fake = fakeTablesDb();
let accounts: Record<string, { status: boolean; labels: string[] }> = {};
const users = {
  async get({ userId }: { userId: string }) {
    const account = accounts[userId];
    if (!account) throw Object.assign(new Error("not found"), { code: 404 });
    return { $id: userId, name: "Guy", prefs: {}, email: "", phone: "", passwordUpdate: "", ...account };
  },
};
const deps = (now?: Date): OAuthDeps => ({ db: fake.db, users, now });

const params = (overrides: Record<string, string | undefined> = {}) =>
  Object.fromEntries(
    Object.entries({
      response_type: "code",
      client_id: CLIENT,
      redirect_uri: REDIRECT,
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      state: "st-1",
      scope: "trips:read",
      resource: RESOURCE,
      ...overrides,
    }).filter(([, v]) => v !== undefined),
  );

/** Every scope a connection can hold, and the three write boxes of the consent page (SUC-89), written out on purpose. */
const ALL_SCOPES = "trips:read trips:itinerary trips:money trips:members";
const ALL_BOXES = ["itinerary", "money", "members"];

/** `write`: every write box ticked. */
const allow = (actor: Actor | null = me, overrides: Record<string, string | undefined> = {}, write = false) =>
  allowClaude.execute({ actor, db: fake.db }, { params: params(overrides), boxes: write ? ALL_BOXES : [] });

/** Allow, then the code from the redirect. */
async function codeFor(actor: Actor = me, overrides: Record<string, string | undefined> = {}, write = false) {
  const url = new URL(await allow(actor, overrides, write));
  return url.searchParams.get("code")!;
}

const form = (values: Record<string, string>) => new URLSearchParams(values);
const exchange = (code: string, overrides: Record<string, string> = {}, now?: Date) =>
  token(deps(now), form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: CLIENT, code_verifier: VERIFIER, resource: RESOURCE, ...overrides }));
const refresh = (refreshToken: string, overrides: Record<string, string> = {}, now?: Date) =>
  token(deps(now), form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: CLIENT, ...overrides }));
const bearer = (accessToken: string, now?: Date) =>
  resolveBearer(new Request("https://trippuan.vercel.app/api/mcp", { headers: { authorization: `Bearer ${accessToken}` } }), deps(now));

async function connect(actor: Actor = me) {
  const result = await exchange(await codeFor(actor));
  if (!result.ok) throw new Error(result.error);
  return result.body;
}

const later = (ms: number) => new Date(Date.now() + ms);

beforeEach(() => {
  fake = fakeTablesDb();
  accounts = { [ME]: { status: true, labels: ["line"] }, [OTHER]: { status: true, labels: ["line"] } };
  clearClientMetadataCache();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const app = /^https:\/\/tripbot[0-9]*\.example\/oauth\/client\.json$/.test(url);
      const document = app
        ? { client_id: url, client_name: "Trip Bot", redirect_uris: [url.replace("client.json", "callback")] }
        : { client_id: CLIENT, client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" };
      return new Response(JSON.stringify(document));
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Only Date is faked, so the limiter's minute can be moved on. */
const freezeClock = () => vi.useFakeTimers({ toFake: ["Date"] });
const nextMinute = () => vi.setSystemTime(later(60_000));

describe("Allow", () => {
  it("redirects to the validated redirect URI with a code, the state and iss", async () => {
    const url = new URL(await allow());
    expect(`${url.origin}${url.pathname}`).toBe(REDIRECT);
    expect(url.searchParams.get("code")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("state")).toBe("st-1");
    expect(url.searchParams.get("iss")).toBe(ISSUER);
  });

  it("stores only hashes: the code itself is in no row", async () => {
    const code = await codeFor();
    expect(JSON.stringify(fake.tables("oauth_tokens"))).not.toContain(code);
  });

  it("needs a signed-in person, and the grant is theirs", async () => {
    await expect(allow(null)).rejects.toThrow("Not allowed");
    await allow();
    expect(fake.tables("claude_grants")).toEqual([expect.objectContaining({ userId: ME, clientId: CLIENT, resource: RESOURCE })]);
    // The document's own client_name is never stored (SUC-90): a known app is named from KNOWN_CLIENTS.
    expect(fake.tables("claude_grants")[0]).not.toHaveProperty("clientName");
  });

  it("checks every parameter again: a changed redirect URI, resource or client never gets a code", async () => {
    await expect(allow(me, { redirect_uri: "https://evil.example/cb" })).rejects.toMatchObject({ issues: [{ path: "request", code: "redirect_uri" }] });
    await expect(allow(me, { resource: "https://evil.example/api/mcp" })).rejects.toMatchObject({ issues: [{ path: "request", code: "invalid_request" }] });
    await expect(allow(me, { client_id: "https://evil.example/c" })).rejects.toMatchObject({ issues: [{ path: "request", code: "client" }] });
    await expect(allow(me, { code_challenge_method: "plain" })).rejects.toMatchObject({ issues: [{ path: "request", code: "invalid_request" }] });
    expect(fake.tables("oauth_tokens")).toEqual([]);
  });

  it("refuses parameters it does not know", async () => {
    await expect(allowClaude.execute({ actor: me, db: fake.db }, { params: { ...params(), userId: OTHER } })).rejects.toThrow("Invalid input");
  });

  it("grants a write scope only when its box was asked for AND ticked: each box alone, nothing for an unasked or unticked one (SUC-89)", async () => {
    const scopeOf = async (scope: string, boxes: string[]) => {
      fake = fakeTablesDb();
      const redirect = await allowClaude.execute({ actor: me, db: fake.db }, { params: params({ scope }), boxes });
      const result = await exchange(new URL(redirect).searchParams.get("code")!);
      return result.ok ? result.body.scope : result.error;
    };
    // Nothing ticked: read only, whatever was asked for.
    expect(await scopeOf(ALL_SCOPES, [])).toBe("trips:read");
    // One box ticked: that box's scope and no other.
    expect(await scopeOf(ALL_SCOPES, ["itinerary"])).toBe("trips:read trips:itinerary");
    expect(await scopeOf(ALL_SCOPES, ["money"])).toBe("trips:read trips:money");
    expect(await scopeOf(ALL_SCOPES, ["members"])).toBe("trips:read trips:members");
    expect(await scopeOf(ALL_SCOPES, ALL_BOXES)).toBe(ALL_SCOPES);
    // A box that is ticked in the form but was not asked for (so never shown) gives nothing.
    expect(await scopeOf("trips:read trips:itinerary", ["itinerary", "money"])).toBe("trips:read trips:itinerary");
    expect(await scopeOf("trips:read", ALL_BOXES)).toBe("trips:read");
    // The single write scope of before SUC-89 asks for no box.
    expect(await scopeOf("trips:read trips:write", ALL_BOXES)).toBe("trips:read");
  });

  it("takes only a box's own name from the form: anything else refuses the Allow, and no grant is made", async () => {
    for (const boxes of [["write"], ["trips:money"], ["money", "admin"], "money", [1]]) {
      await expect(allowClaude.execute({ actor: me, db: fake.db }, { params: params({ scope: ALL_SCOPES }), boxes })).rejects.toThrow("Invalid input");
    }
    expect(fake.tables("claude_grants")).toEqual([]);
  });

  it(`counts Allows per person, ${ALLOWS_PER_MINUTE} a minute, and a Disconnect gives none back`, async () => {
    freezeClock();
    for (let i = 0; i < ALLOWS_PER_MINUTE; i++) {
      await connect();
      const { id } = (await listClaudeConnectionsFor({ actor: me, db: fake.db }))[0]!;
      await disconnectClaude.execute({ actor: me, db: fake.db }, { grantId: id });
    }
    expect(fake.tables("claude_grants")).toEqual([]);
    await expect(allow()).rejects.toMatchObject({ issues: [{ path: "limit", code: "rate_limited" }] });
    expect(fake.tables("claude_grants")).toEqual([]);
    await expect(allow({ userId: OTHER, name: "x" })).resolves.toContain("code=");
    nextMinute();
    await expect(allow()).resolves.toContain("code=");
  });

  it(`allows at most ${MAX_LIVE_GRANTS} live connections per person`, async () => {
    freezeClock();
    for (let i = 0; i < MAX_LIVE_GRANTS; i++) {
      await connect();
      nextMinute();
    }
    await expect(allow()).rejects.toMatchObject({ issues: [{ path: "limit", code: "too_many_connections" }] });
  });
});

describe("Deny", () => {
  it("redirects with access_denied, the state and iss, only to a validated redirect URI", async () => {
    const url = new URL((await denyRedirect(params(), ME))!);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("st-1");
    expect(url.searchParams.get("iss")).toBe(ISSUER);
    await expect(denyRedirect(params({ redirect_uri: "https://evil.example/cb" }), ME)).resolves.toBeNull();
    await expect(denyRedirect(params({ client_id: "https://evil.example/c" }), ME)).resolves.toBeNull();
  });
});

describe("code exchange", () => {
  it("gives an access token (1 hour) and a refresh token for the granted scope", async () => {
    const result = await exchange(await codeFor());
    expect(result).toEqual({
      ok: true,
      body: { access_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), token_type: "Bearer", expires_in: 3600, refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), scope: "trips:read" },
    });
    expect(JSON.stringify(fake.tables("oauth_tokens"))).not.toContain((result as { body: { access_token: string } }).body.access_token);
  });

  it("PKCE: a wrong verifier is refused", async () => {
    const code = await codeFor();
    await expect(exchange(code, { code_verifier: `${VERIFIER.slice(0, -1)}A` })).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it("refuses another client, another redirect URI, an expired code and a made-up code", async () => {
    const code = await codeFor();
    await expect(exchange(code, { client_id: "https://claude.ai/oauth/claude-code-client-metadata" })).resolves.toEqual({ ok: false, error: "invalid_grant" });
    await expect(exchange(code, { redirect_uri: "https://claude.ai/other" })).resolves.toEqual({ ok: false, error: "invalid_grant" });
    await expect(exchange(code, {}, later(61_000))).resolves.toEqual({ ok: false, error: "invalid_grant" });
    await expect(exchange("x".repeat(43))).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it("resource/audience: another resource is invalid_target, and a missing one is invalid_request", async () => {
    const code = await codeFor();
    await expect(exchange(code, { resource: "https://evil.example/api/mcp" })).resolves.toEqual({ ok: false, error: "invalid_target" });
    await expect(token(deps(), form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: CLIENT, code_verifier: VERIFIER }))).resolves.toEqual({ ok: false, error: "invalid_request" });
  });

  it("code reuse: a second exchange is refused and revokes the grant, so the first tokens stop working", async () => {
    const code = await codeFor();
    const first = await exchange(code);
    if (!first.ok) throw new Error(first.error);
    expect(await bearer(first.body.access_token)).toEqual(me);
    await expect(exchange(code)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(await bearer(first.body.access_token)).toBeNull();
    await expect(refresh(first.body.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(fake.tables("oauth_tokens")).toEqual([]);
  });

  it(`rate limit: after ${TOKEN_CALLS_PER_MINUTE} tries on one connection in a minute, the next is refused with 429 and writes nothing`, async () => {
    const code = await codeFor();
    const at = new Date();
    for (let i = 0; i < TOKEN_CALLS_PER_MINUTE; i++) {
      await expect(exchange(code, { code_verifier: "x".repeat(43) }, at)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    }
    const rows = structuredClone(fake.tables("oauth_tokens"));
    // The right verifier, but over the limit: refused before PKCE and before the code is spent.
    await expect(exchange(code, {}, at)).resolves.toEqual({ ok: false, error: "invalid_request", status: 429 });
    expect(fake.tables("oauth_tokens")).toEqual(rows);
    expect(fake.tables("claude_grants")).toHaveLength(1);
  });

  it("two exchanges of one code at once: at most one token pair, one refusal, and the grant revoked", async () => {
    const code = await codeFor();
    const results = await Promise.all([exchange(code), exchange(code)]);
    expect(results.filter((r) => !r.ok)).toHaveLength(results.filter((r) => r.ok).length === 1 ? 1 : 2);
    expect(fake.tables("oauth_tokens").filter((r) => r.kind === "access").length).toBeLessThanOrEqual(1);
    expect(fake.tables("claude_grants")).toEqual([]);
    for (const r of results) if (r.ok) expect(await bearer(r.body.access_token)).toBeNull();
  });

  it("refuses a blocked person, a deleted account and an account not made by LINE sign-in", async () => {
    for (const account of [{ status: false, labels: ["line"] }, undefined, { status: true, labels: [] }]) {
      fake = fakeTablesDb();
      const code = await codeFor();
      if (account) accounts[ME] = account;
      else delete accounts[ME];
      await expect(exchange(code)).resolves.toEqual({ ok: false, error: "invalid_grant" });
      accounts[ME] = { status: true, labels: ["line"] };
    }
  });

  it("refuses a repeated field, an unknown grant type and a missing one", async () => {
    const code = await codeFor();
    const twice = form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: CLIENT, code_verifier: VERIFIER, resource: RESOURCE });
    twice.append("code", code);
    await expect(token(deps(), twice)).resolves.toEqual({ ok: false, error: "invalid_request" });
    await expect(token(deps(), form({ grant_type: "client_credentials" }))).resolves.toEqual({ ok: false, error: "unsupported_grant_type" });
    await expect(token(deps(), form({}))).resolves.toEqual({ ok: false, error: "invalid_request" });
  });
});

describe("refresh", () => {
  it("rotates: a new access and refresh token every time, and the old access token still lasts its hour", async () => {
    const first = await connect();
    const second = await refresh(first.refresh_token);
    if (!second.ok) throw new Error(second.error);
    expect(second.body.refresh_token).not.toBe(first.refresh_token);
    expect(await bearer(second.body.access_token)).toEqual(me);
    const third = await refresh(second.body.refresh_token);
    expect(third.ok).toBe(true);
  });

  it("refresh reuse: an old refresh token revokes the grant, so the newest tokens stop working too", async () => {
    const first = await connect();
    const second = await refresh(first.refresh_token);
    if (!second.ok) throw new Error(second.error);
    await expect(refresh(first.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(await bearer(second.body.access_token)).toBeNull();
    await expect(refresh(second.body.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it(`rate limit: the refresh after ${TOKEN_CALLS_PER_MINUTE} in a minute is refused with 429, writes nothing and spends nothing`, async () => {
    const first = await connect();
    const minute = later(60_000);
    let current = first.refresh_token;
    for (let i = 0; i < TOKEN_CALLS_PER_MINUTE; i++) {
      const next = await refresh(current, {}, minute);
      if (!next.ok) throw new Error(next.error);
      current = next.body.refresh_token;
    }
    const rows = structuredClone(fake.tables("oauth_tokens"));
    await expect(refresh(current, {}, minute)).resolves.toEqual({ ok: false, error: "invalid_request", status: 429 });
    expect(fake.tables("oauth_tokens")).toEqual(rows);
    // Not spent, not revoked: the same refresh token works in the next minute.
    await expect(refresh(current, {}, later(120_000))).resolves.toMatchObject({ ok: true });
  });

  it("two refreshes at once with one token: the grant is revoked", async () => {
    const first = await connect();
    const results = await Promise.all([refresh(first.refresh_token), refresh(first.refresh_token)]);
    expect(results.some((r) => !r.ok)).toBe(true);
    expect(fake.tables("claude_grants")).toEqual([]);
  });

  it("only a refresh token refreshes: an access token or a code is refused", async () => {
    const first = await connect();
    await expect(refresh(first.access_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    await expect(refresh(await codeFor())).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it("refuses another client, another resource, a wider scope, after 30 days, and a blocked person", async () => {
    const first = await connect();
    await expect(refresh(first.refresh_token, { client_id: "https://claude.ai/oauth/claude-code-client-metadata" })).resolves.toEqual({ ok: false, error: "invalid_grant" });
    await expect(refresh(first.refresh_token, { resource: "https://evil.example/api/mcp" })).resolves.toEqual({ ok: false, error: "invalid_target" });
    await expect(refresh(first.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    await expect(refresh(first.refresh_token, {}, later(30 * 24 * 60 * 60_000 + 1))).resolves.toEqual({ ok: false, error: "invalid_grant" });
    accounts[ME] = { status: false, labels: ["line"] };
    await expect(refresh(first.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });
});

describe("refresh that asks for less (SUC-60, RFC 6749 §6)", () => {
  const scopesOf = async (accessToken: string) =>
    (await resolveBearerGrant(new Request(RESOURCE, { headers: { authorization: `Bearer ${accessToken}` } }), deps()))?.scopes;

  /** A read-and-write connection's tokens. */
  async function connectWrite() {
    const result = await exchange(await codeFor(me, { scope: ALL_SCOPES }, true));
    if (!result.ok) throw new Error(result.error);
    return result.body;
  }

  async function narrowed() {
    const result = await refresh((await connectWrite()).refresh_token, { scope: "trips:read" });
    if (!result.ok) throw new Error(result.error);
    return result.body;
  }

  it("gives a read-only access token, and the response's scope says so", async () => {
    const body = await narrowed();
    expect(body.scope).toBe("trips:read");
    expect(await scopesOf(body.access_token)).toEqual(["trips:read"]);
  });

  it("the narrowed refresh token caps later refreshes: asking for write again is invalid_scope, asking for nothing stays read-only", async () => {
    const body = await narrowed();
    await expect(refresh(body.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    const again = await refresh(body.refresh_token);
    if (!again.ok) throw new Error(again.error);
    expect(again.body.scope).toBe("trips:read");
    expect(await scopesOf(again.body.access_token)).toEqual(["trips:read"]);
  });

  it("a refresh with no scope keeps the refresh token's scope: the whole grant's when never narrowed", async () => {
    const result = await refresh((await connectWrite()).refresh_token);
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe(ALL_SCOPES);
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read", "trips:itinerary", "trips:money", "trips:members"]);
  });

  it("a token with its own scope uses it; one issued before SUC-60 (no scope stored) uses its grant's", async () => {
    const { access_token } = await connectWrite();
    const row = fake.tables("oauth_tokens").find((r) => r.kind === "access")!;
    delete row.scope;
    expect(await scopesOf(access_token)).toEqual(["trips:read", "trips:itinerary", "trips:money", "trips:members"]);
    row.scope = "trips:read";
    expect(await scopesOf(access_token)).toEqual(["trips:read"]);
  });

  // Security review of #282 (MEDIUM 1): the retired write scope is left out of what a refresh asks
  // for, and what is left may be nothing. Nothing asked must never read as "the whole grant's".
  it("a token narrowed to read, refreshed with only the retired write scope, stays read: never its grant's scopes back", async () => {
    const result = await refresh((await narrowed()).refresh_token, { scope: "trips:write" });
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe("trips:read");
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read"]);
    // Its new refresh token is capped the same way.
    await expect(refresh(result.body.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    const again = await refresh(result.body.refresh_token);
    if (!again.ok) throw new Error(again.error);
    expect(again.body.scope).toBe("trips:read");
    expect(await scopesOf(again.body.access_token)).toEqual(["trips:read"]);
    // No token of this connection was ever stored with an empty scope.
    expect(fake.tables("oauth_tokens").filter((r) => r.scope === "")).toEqual([]);
  });

  it("the retired write scope mixed with a scope the narrowed token holds gives that scope only; mixed with one it does not hold, invalid_scope", async () => {
    const body = await narrowed();
    await expect(refresh(body.refresh_token, { scope: "trips:write trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    const result = await refresh(body.refresh_token, { scope: "trips:write trips:read" });
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe("trips:read");
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read"]);
  });

  it("a token narrowed to two scopes, refreshed with only the retired write scope, keeps those two and no more", async () => {
    const two = await refresh((await connectWrite()).refresh_token, { scope: "trips:read trips:itinerary" });
    if (!two.ok) throw new Error(two.error);
    const result = await refresh(two.body.refresh_token, { scope: "trips:write" });
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe("trips:read trips:itinerary");
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read", "trips:itinerary"]);
  });

  it("a token stored with an empty scope, or with only a scope that no longer counts, has none: it never falls back to its grant's", async () => {
    const { access_token, refresh_token } = await connectWrite();
    const rows = fake.tables("oauth_tokens").filter((r) => r.kind === "access" || r.kind === "refresh");
    for (const scope of ["", "trips:write"]) {
      for (const row of rows) row.scope = scope;
      expect([scope, await scopesOf(access_token)]).toEqual([scope, []]);
    }
    // And its refresh token gets no new tokens: none are written.
    const tokens = fake.tables("oauth_tokens").length;
    await expect(refresh(refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(fake.tables("oauth_tokens")).toHaveLength(tokens);
  });

  it("no tokens are ever issued for an empty scope list", async () => {
    await connectWrite();
    const tokens = fake.tables("oauth_tokens").length;
    const grant = fake.tables("claude_grants")[0] as unknown as GrantRow;
    expect(await issueTokens(fake.db, grant, [], new Date())).toBeNull();
    expect(fake.tables("oauth_tokens")).toHaveLength(tokens);
  });

  it("never wider than the grant: a read-only connection asking for write is still invalid_scope", async () => {
    const first = await connect();
    await expect(refresh(first.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    await expect(refresh(first.refresh_token, { scope: "trips:members" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
  });

  it("one box ticked: a refresh can't reach another box's scope", async () => {
    const result = await exchange(new URL(await allowClaude.execute({ actor: me, db: fake.db }, { params: params({ scope: ALL_SCOPES }), boxes: ["itinerary"] })).searchParams.get("code")!);
    if (!result.ok) throw new Error(result.error);
    await expect(refresh(result.body.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read", "trips:itinerary"]);
  });
});

describe("a connection made before SUC-89 with the single write box ticked (ADR 0007 section 6)", () => {
  const grantOf = async (accessToken: string) => resolveBearerGrant(new Request(RESOURCE, { headers: { authorization: `Bearer ${accessToken}` } }), deps());

  /** Connected as it was then: the row says "trips:read trips:write", and nothing migrates it. */
  async function connectedBefore() {
    const tokens = await connect();
    fake.tables("claude_grants")[0]!.scope = "trips:read trips:write";
    return tokens;
  }

  it("reads only: its access token carries no write scope at all", async () => {
    const tokens = await connectedBefore();
    expect((await grantOf(tokens.access_token))?.scopes).toEqual(["trips:read"]);
  });

  it("keeps working as a read-only connection: a refresh answers with scope trips:read, also when it still asks for the old write scope", async () => {
    const tokens = await connectedBefore();
    const plain = await refresh(tokens.refresh_token);
    if (!plain.ok) throw new Error(plain.error);
    expect(plain.body.scope).toBe("trips:read");
    const asking = await refresh(plain.body.refresh_token, { scope: "trips:read trips:write" });
    if (!asking.ok) throw new Error(asking.error);
    expect(asking.body.scope).toBe("trips:read");
    expect((await grantOf(asking.body.access_token))?.scopes).toEqual(["trips:read"]);
    // A new write scope is still more than it has.
    await expect(refresh(asking.body.refresh_token, { scope: "trips:read trips:money" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
  });

  it("the person's list shows it as read only, and marks that it lost write (the notice); a new connection is not marked", async () => {
    await connectedBefore();
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db })).toEqual([expect.objectContaining({ boxes: [], lostWrite: true })]);
    fake = fakeTablesDb();
    const result = await exchange(new URL(await allowClaude.execute({ actor: me, db: fake.db }, { params: params({ scope: ALL_SCOPES }), boxes: ["money", "itinerary"] })).searchParams.get("code")!);
    if (!result.ok) throw new Error(result.error);
    // In the consent page's order, whatever order the form sent.
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db })).toEqual([expect.objectContaining({ boxes: ["itinerary", "money"], lostWrite: false })]);
  });
});

describe("resolveBearer", () => {
  it("is the person behind a live access token", async () => {
    expect(await bearer((await connect()).access_token)).toEqual(me);
  });

  it("is null after an hour, for a refresh token or a code, and for a blocked person", async () => {
    const tokens = await connect();
    expect(await bearer(tokens.access_token, later(60 * 60_000 + 1))).toBeNull();
    expect(await bearer(tokens.refresh_token)).toBeNull();
    expect(await bearer(await codeFor())).toBeNull();
    accounts[ME] = { status: false, labels: ["line"] };
    expect(await bearer(tokens.access_token)).toBeNull();
  });

  it("audience: is null for a grant made for another resource", async () => {
    const tokens = await connect();
    fake.tables("claude_grants")[0]!.resource = "https://other.example/api/mcp";
    expect(await bearer(tokens.access_token)).toBeNull();
  });

  it("reads only the Authorization Bearer header: never a cookie, a query or another scheme", async () => {
    const { access_token } = await connect();
    const call = (init: RequestInit, url = "https://trippuan.vercel.app/api/mcp") => resolveBearer(new Request(url, init), deps());
    expect(await call({ headers: { cookie: `tp_session=${access_token}` } })).toBeNull();
    expect(await call({}, `https://trippuan.vercel.app/api/mcp?access_token=${access_token}`)).toBeNull();
    expect(await call({ headers: { authorization: `Basic ${access_token}` } })).toBeNull();
    expect(await call({ headers: { authorization: `Bearer ${access_token}x` } })).toBeNull();
    expect(await call({ headers: { authorization: `bearer ${access_token}` } })).toEqual(me);
  });

  it("resolveBearerGrant also names the grant and the scopes it was given, for /api/mcp's scope gate and rate limit", async () => {
    const grantOf = async (accessToken: string) =>
      resolveBearerGrant(new Request(RESOURCE, { headers: { authorization: `Bearer ${accessToken}` } }), deps());
    const read = await grantOf((await connect()).access_token);
    expect(read).toEqual({ actor: me, grantId: fake.tables("claude_grants")[0]!.$id, scopes: ["trips:read"], clientHost: "claude.ai", app: { unverified: false, limitKey: CLIENT } });
    const exchanged = await exchange(await codeFor(me, { scope: ALL_SCOPES }, true));
    if (!exchanged.ok) throw new Error(exchanged.error);
    const write = await grantOf(exchanged.body.access_token);
    expect(write?.scopes).toEqual(["trips:read", "trips:itinerary", "trips:money", "trips:members"]);
    expect(await grantOf("x".repeat(43))).toBeNull();
  });
});

describe("revoke", () => {
  it("revoking a refresh or an access token ends the whole grant at once and deletes all its tokens", async () => {
    for (const which of ["refresh_token", "access_token"] as const) {
      const tokens = await connect();
      await expect(revoke(deps(), form({ token: tokens[which], client_id: CLIENT }))).resolves.toBe(true);
      expect(fake.tables("claude_grants")).toEqual([]);
      expect(fake.tables("oauth_tokens")).toEqual([]);
      expect(await bearer(tokens.access_token)).toBeNull();
      await expect(refresh(tokens.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    }
  });

  it("an unknown token, or another client's, changes nothing; no token is a bad request", async () => {
    const tokens = await connect();
    await expect(revoke(deps(), form({ token: "x".repeat(43) }))).resolves.toBe(true);
    await expect(revoke(deps(), form({ token: tokens.access_token, client_id: "https://claude.ai/other" }))).resolves.toBe(true);
    expect(await bearer(tokens.access_token)).toEqual(me);
    await expect(revoke(deps(), form({}))).resolves.toBe(false);
  });
});

describe("the person's connections", () => {
  it("lists only my live connections, newest first", async () => {
    await connect();
    await connect({ userId: OTHER, name: "x" });
    await allow(); // Allowed but never connected: not listed.
    const list = await listClaudeConnectionsFor({ actor: me, db: fake.db });
    expect(list).toEqual([
      { id: expect.stringMatching(/^[0-9a-f]{32}$/), name: "Claude", host: "claude.ai", boxes: [], lostWrite: false, connectedAt: expect.any(String), lastUsedAt: expect.any(String), unverified: false, endsAt: null },
    ]);
    expect(await listClaudeConnectionsFor({ actor: null, db: fake.db })).toEqual([]);
  });

  it("Disconnect fails every token of that connection at once and deletes them, nobody else's", async () => {
    const tokens = await connect();
    await connect({ userId: OTHER, name: "x" });
    const { id } = (await listClaudeConnectionsFor({ actor: me, db: fake.db }))[0]!;
    const othersTokens = fake.tables("oauth_tokens").filter((t) => t.grantId !== id);
    await disconnectClaude.execute({ actor: me, db: fake.db }, { grantId: id });
    expect(fake.tables("oauth_tokens")).toEqual(othersTokens);
    expect(await bearer(tokens.access_token)).toBeNull();
    await expect(refresh(tokens.refresh_token)).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db })).toEqual([]);
  });

  it("nobody can disconnect someone else's connection", async () => {
    const tokens = await connect();
    const { id } = (await listClaudeConnectionsFor({ actor: me, db: fake.db }))[0]!;
    await expect(disconnectClaude.execute({ actor: { userId: OTHER, name: "x" }, db: fake.db }, { grantId: id })).rejects.toThrow("Not allowed");
    await expect(disconnectClaude.execute({ actor: null, db: fake.db }, { grantId: id })).rejects.toThrow("Not allowed");
    expect(await bearer(tokens.access_token)).toEqual(me);
  });
});

describe("cleanup", () => {
  it("the daily job deletes expired tokens, never-connected grants and run-out grants, and keeps live ones", async () => {
    const live = await connect();
    await allow();
    const in2Hours = later(2 * 60 * 60_000);
    await deleteExpiredOAuthRows(fake.db, in2Hours);
    // The code and the access token have expired; the refresh token and its grant live on.
    expect(fake.tables("claude_grants")).toHaveLength(1);
    expect(await refresh(live.refresh_token, {}, in2Hours)).toMatchObject({ ok: true });
    await deleteExpiredOAuthRows(fake.db, later(31 * 24 * 60 * 60_000 + 3 * 60 * 60_000));
    expect(fake.tables("claude_grants")).toEqual([]);
    expect(fake.tables("oauth_tokens")).toEqual([]);
  });

  it("the account delete removes all of a person's grants and tokens, nobody else's", async () => {
    await connect();
    const other = await connect({ userId: OTHER, name: "x" });
    await deleteClaudeGrantsOf(fake.db, ME);
    expect(fake.tables("claude_grants").map((g) => g.userId)).toEqual([OTHER]);
    expect(await bearer(other.access_token)).toEqual({ userId: OTHER, name: "Guy" });
    expect(fake.tables("oauth_tokens").every((t) => t.grantId === fake.tables("claude_grants")[0]!.$id)).toBe(true);
  });
});

describe("an unknown app (SUC-90, ADR 0007 sections 3 to 5)", () => {
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;
  /** Signed in to LINE again just now: what an unknown app's Allow needs. */
  const fresh = (actor: Actor = me): Actor => ({ ...actor, signedInAt: new Date().toISOString() });
  const app = (n: number | "" = "") => `https://tripbot${n}.example/oauth/client.json`;
  const appParams = (n: number | "" = "", overrides: Record<string, string | undefined> = {}) =>
    params({ client_id: app(n), redirect_uri: app(n).replace("client.json", "callback"), ...overrides });

  const allowApp = (actor: Actor | null = fresh(), options: { n?: number | ""; trust?: boolean; write?: boolean; scope?: string } = {}) =>
    allowClaude.execute({ actor, db: fake.db }, { params: appParams(options.n ?? "", { scope: options.scope ?? "trips:read" }), boxes: options.write ? ALL_BOXES : [], trust: options.trust ?? true });

  const exchangeApp = async (redirect: string, n: number | "" = "", now?: Date) =>
    exchange(new URL(redirect).searchParams.get("code")!, { client_id: app(n), redirect_uri: app(n).replace("client.json", "callback") }, now);

  async function connectApp(actor: Actor = fresh(), n: number | "" = "") {
    const result = await exchangeApp(await allowApp(actor, { n }), n);
    if (!result.ok) throw new Error(result.error);
    return result.body;
  }
  const refreshApp = (refreshToken: string, now?: Date, n: number | "" = "") => refresh(refreshToken, { client_id: app(n) }, now);
  const grantOf = (accessToken: string, now?: Date) => resolveBearerGrant(new Request(RESOURCE, { headers: { authorization: `Bearer ${accessToken}` } }), deps(now));

  it("Allow needs a LINE sign-in in the last 10 minutes: an ordinary session, or an older fresh one, is refused with reauth", async () => {
    const reauth = { issues: [{ path: "signIn", code: "reauth" }] };
    await expect(allowApp(me)).rejects.toMatchObject(reauth);
    await expect(allowApp({ ...me, signedInAt: new Date(Date.now() - 10 * MINUTE - 1).toISOString() })).rejects.toMatchObject(reauth);
    expect(fake.tables("claude_grants")).toEqual([]);
    await expect(allowApp()).resolves.toContain(`${APP_REDIRECT}?code=`);
    // A known app's Allow never asks for it.
    await expect(allow(me)).resolves.toContain("code=");
  });

  it("Allow needs the trust tick, checked on the server: a form without it gets no code", async () => {
    await expect(allowApp(fresh(), { trust: false })).rejects.toMatchObject({ issues: [{ path: "trust", code: "required" }] });
    // The field left out altogether is the same as unticked.
    await expect(allowClaude.execute({ actor: fresh(), db: fake.db }, { params: appParams() })).rejects.toMatchObject({ issues: [{ path: "trust", code: "required" }] });
    expect(fake.tables("claude_grants")).toEqual([]);
    expect(fake.tables("oauth_tokens")).toEqual([]);
  });

  it("gets read only, whatever it asked for and whatever the form sent, and the grant is stored as unknown", async () => {
    const result = await exchangeApp(await allowApp(fresh(), { scope: ALL_SCOPES, write: true }));
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe("trips:read");
    expect(fake.tables("claude_grants")).toEqual([expect.objectContaining({ userId: ME, clientId: APP, scope: "trips:read", tier: "unknown" })]);
    // What the app calls itself is stored nowhere.
    expect(JSON.stringify([fake.tables("claude_grants"), fake.tables("oauth_tokens")])).not.toContain("Trip Bot");
    expect(await grantOf(result.body.access_token)).toEqual({
      actor: me,
      grantId: fake.tables("claude_grants")[0]!.$id,
      scopes: ["trips:read"],
      clientHost: "tripbot.example",
      app: { unverified: true, limitKey: "tripbot.example" },
    });
  });

  it("a grant row that says write is still read only for an unknown app, and so is a known-looking row with no known client", async () => {
    const tokens = await connectApp();
    const row = fake.tables("claude_grants")[0]!;
    row.scope = ALL_SCOPES;
    expect((await grantOf(tokens.access_token))?.scopes).toEqual(["trips:read"]);
    await expect(refreshApp(tokens.refresh_token)).resolves.toMatchObject({ ok: true, body: { scope: "trips:read" } });
    // The tier column lost (or never written): the client ID is on no list, so it is still unknown.
    delete row.tier;
    const again = await exchangeApp(await allowApp(fresh(), { n: 2 }), 2);
    if (!again.ok) throw new Error(again.error);
    delete fake.tables("claude_grants")[1]!.tier;
    fake.tables("claude_grants")[1]!.scope = ALL_SCOPES;
    expect(await grantOf(again.body.access_token)).toMatchObject({ scopes: ["trips:read"], app: { unverified: true, limitKey: "tripbot2.example" } });
  });

  it("tokens: access 15 minutes, refresh 7 days, rotated with reuse detection", async () => {
    const result = await exchangeApp(await allowApp());
    if (!result.ok) throw new Error(result.error);
    expect(result.body.expires_in).toBe(15 * 60);
    expect(await bearer(result.body.access_token, later(15 * MINUTE - 1000))).toEqual(me);
    expect(await bearer(result.body.access_token, later(15 * MINUTE + 1))).toBeNull();
    await expect(refreshApp(result.body.refresh_token, later(7 * DAY + 1000))).resolves.toEqual({ ok: false, error: "invalid_grant" });

    const second = await refreshApp(result.body.refresh_token, later(6 * DAY));
    if (!second.ok) throw new Error(second.error);
    expect(second.body.expires_in).toBe(15 * 60);
    expect(second.body.refresh_token).not.toBe(result.body.refresh_token);
    // The first refresh token again: the whole connection is revoked.
    await expect(refreshApp(result.body.refresh_token, later(6 * DAY))).resolves.toEqual({ ok: false, error: "invalid_grant" });
    expect(await bearer(second.body.access_token, later(6 * DAY))).toBeNull();
    expect(fake.tables("claude_grants")).toEqual([]);
  });

  it("the connection ends 30 days after Allow whatever happens: tokens are cut to that end, then nothing works", async () => {
    const first = await connectApp();
    const createdAt = Date.parse(fake.tables("claude_grants")[0]!.$createdAt as string);
    const end = createdAt + 30 * DAY;
    // Refreshed every 6 days, so the refresh token never runs out on its own.
    let current = first.refresh_token;
    for (const day of [6, 12, 18, 24]) {
      const next = await refreshApp(current, new Date(createdAt + day * DAY));
      if (!next.ok) throw new Error(next.error);
      current = next.body.refresh_token;
    }
    // 5 minutes before the end: the new access token lasts 5 minutes, not 15, and the refresh token ends there too.
    const late = await refreshApp(current, new Date(end - 5 * MINUTE));
    if (!late.ok) throw new Error(late.error);
    expect(late.body.expires_in).toBe(5 * 60);
    expect(fake.tables("oauth_tokens").filter((t) => t.kind !== "used").every((t) => Date.parse(t.expiresAt as string) <= end)).toBe(true);
    expect(await bearer(late.body.access_token, new Date(end - 1000))).toEqual(me);
    expect(await bearer(late.body.access_token, new Date(end))).toBeNull();
    await expect(refreshApp(late.body.refresh_token, new Date(end))).resolves.toEqual({ ok: false, error: "invalid_grant" });
    // Even a token row that claims to last longer is dead once the grant has ended.
    for (const t of fake.tables("oauth_tokens")) t.expiresAt = new Date(end + 30 * DAY).toISOString();
    expect(await bearer(late.body.access_token, new Date(end + 1))).toBeNull();
    await expect(refreshApp(late.body.refresh_token, new Date(end + 1))).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it("a code is not exchanged once the 30 days are over (a row with an old date)", async () => {
    const redirect = await allowApp();
    fake.tables("claude_grants")[0]!.$createdAt = new Date(Date.now() - 30 * DAY - 1).toISOString();
    await expect(exchangeApp(redirect)).resolves.toEqual({ ok: false, error: "invalid_grant" });
  });

  it(`at most ${MAX_UNKNOWN_CONNECTIONS} unknown apps per person, counting an Allow whose code is not exchanged yet; known apps are not counted`, async () => {
    freezeClock();
    await connect();
    for (let n = 1; n < MAX_UNKNOWN_CONNECTIONS; n++) {
      await connectApp(fresh(), n);
      nextMinute();
    }
    expect(await unknownConnectionsFull({ actor: me, db: fake.db })).toBe(false);
    // The last place is taken by an Allow that has not connected yet.
    const pending = await allowApp(fresh(), { n: MAX_UNKNOWN_CONNECTIONS });
    expect(await unknownConnectionsFull({ actor: me, db: fake.db })).toBe(true);
    const full = { issues: [{ path: "limit", code: "too_many_unverified" }] };
    await expect(allowApp(fresh(), { n: 9 })).rejects.toMatchObject(full);
    await exchangeApp(pending, MAX_UNKNOWN_CONNECTIONS);
    nextMinute();
    await expect(allowApp(fresh(), { n: 9 })).rejects.toMatchObject(full);
    // Someone else is not held back by my three, and a known app still connects.
    await expect(allowApp(fresh({ userId: OTHER, name: "x" }), { n: 9 })).resolves.toContain("code=");
    await expect(allow(me)).resolves.toContain("code=");
    expect(await unknownConnectionsFull({ actor: null, db: fake.db })).toBe(false);

    // Disconnecting one frees a place.
    const { id } = (await listClaudeConnectionsFor({ actor: me, db: fake.db })).find((c) => c.unverified)!;
    await disconnectClaude.execute({ actor: me, db: fake.db }, { grantId: id });
    nextMinute();
    await expect(allowApp(fresh(), { n: 9 })).resolves.toContain("code=");
  });

  /** Midday in Bangkok, so the minutes a test moves on all stay inside one day. */
  const MIDDAY = new Date("2026-12-10T05:00:00.000Z");
  const person = (i: number): Actor => fresh({ userId: `U${String(i).padStart(32, "0")}`, name: "x" });
  const limited = { issues: [{ path: "limit", code: "rate_limited" }] };

  it(`one unknown host gets at most ${UNKNOWN_APP_NEW_GRANTS_PER_DAY} new connections a day across everyone, whatever its client ID path`, async () => {
    freezeClock();
    for (let i = 0; i < UNKNOWN_APP_NEW_GRANTS_PER_DAY; i++) await expect(allowApp(person(i))).resolves.toContain("code=");
    const grants = fake.tables("claude_grants").length;
    await expect(allowApp(person(99))).rejects.toMatchObject(limited);
    expect(fake.tables("claude_grants")).toHaveLength(grants);
    // Another host has its own count; a known app has none.
    await expect(allowApp(person(99), { n: 2 })).resolves.toContain("code=");
    await expect(allow(person(98))).resolves.toContain("code=");
  });

  it("one person allowing the same host again and again in a day is counted once toward that host's day", async () => {
    freezeClock();
    vi.setSystemTime(MIDDAY);
    // Allow, let the code run out, Allow again: more times than the host's whole day.
    for (let i = 0; i < UNKNOWN_APP_NEW_GRANTS_PER_DAY + 5; i++) {
      await expect(allowApp(person(0))).resolves.toContain("code=");
      vi.setSystemTime(later(2 * MINUTE));
    }
    // The host's day still has every other place: 19 more people connect it, and the one after is refused.
    for (let i = 1; i < UNKNOWN_APP_NEW_GRANTS_PER_DAY; i++) await expect(allowApp(person(i))).resolves.toContain("code=");
    await expect(allowApp(person(99))).rejects.toMatchObject(limited);
    // Someone already counted today is not counted, or refused, again.
    vi.setSystemTime(later(2 * MINUTE));
    await expect(allowApp(person(0))).resolves.toContain("code=");
    // The next day the host has its places again.
    vi.setSystemTime(later(DAY));
    await expect(allowApp(person(99))).resolves.toContain("code=");
  });

  it(`all unknown apps together get at most ${ALL_UNKNOWN_APPS_NEW_GRANTS_PER_DAY} new connections a day: a new host for every person still reaches it`, async () => {
    freezeClock();
    vi.setSystemTime(MIDDAY);
    for (let i = 0; i < ALL_UNKNOWN_APPS_NEW_GRANTS_PER_DAY; i++) {
      // Every new host is a metadata fetch, and those are capped per minute: move on before that is in the way.
      if (i % 20 === 0) nextMinute();
      await expect(allowApp(person(i), { n: i + 1 })).resolves.toContain("code=");
    }
    nextMinute();
    const grants = fake.tables("claude_grants").length;
    // A person and a host never seen are refused. So is a new person on a host that has places left.
    await expect(allowApp(person(500), { n: 500 })).rejects.toMatchObject(limited);
    await expect(allowApp(person(501), { n: 1 })).rejects.toMatchObject(limited);
    expect(fake.tables("claude_grants")).toHaveLength(grants);
    // Someone counted today allows their app again; a known app is never counted.
    await expect(allowApp(person(0), { n: 1 })).resolves.toContain("code=");
    await expect(allow(person(502))).resolves.toContain("code=");
    // The next day there is room again.
    vi.setSystemTime(later(DAY));
    await expect(allowApp(person(500), { n: 500 })).resolves.toContain("code=");
  });

  it(`one person gets at most ${UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY} new unknown hosts a day, and past that takes nothing from everyone's count`, async () => {
    freezeClock();
    vi.setSystemTime(MIDDAY);
    for (let n = 1; n <= UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY; n++) {
      await expect(allowApp(person(0), { n })).resolves.toContain("code=");
      vi.setSystemTime(later(2 * MINUTE));
    }
    const everyones = () => fake.tables("rate_limits").find((row) => row.scope === "oauth-unknown-grant-all")!.count;
    expect(everyones()).toBe(UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY);
    for (let n = 50; n < 55; n++) {
      await expect(allowApp(person(0), { n })).rejects.toMatchObject(limited);
      vi.setSystemTime(later(2 * MINUTE));
    }
    expect(everyones()).toBe(UNKNOWN_NEW_GRANTS_PER_PERSON_PER_DAY);
    // A host they already allowed today, and anyone else, are not held back.
    await expect(allowApp(person(0), { n: 1 })).resolves.toContain("code=");
    await expect(allowApp(person(1), { n: 50 })).resolves.toContain("code=");
  });

  it("the daily counts fail closed: when the counter can't count, no unknown app is connected, and a known app still is", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await allowApp();
    const broken = fakeTablesDb({ failOnCreate: (tableId) => tableId === "rate_limits" });
    fake = broken;
    // The app's document is kept from the Allow above, so nothing here is a fetch: only the counts are in the way.
    await expect(allowApp(person(1))).rejects.toMatchObject(limited);
    expect(broken.tables("claude_grants")).toEqual([]);
    await expect(allow(person(2))).resolves.toContain("code=");
    error.mockRestore();
  });

  it(`one person trying made-up hosts is refused past their own ${UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE} fetches a minute; another person's unknown app still gets through`, async () => {
    freezeClock();
    vi.setSystemTime(MIDDAY);
    const madeUp = (i: number) => params({ client_id: `https://made-up-${i}.example/c`, redirect_uri: `https://made-up-${i}.example/cb` });
    const tryHost = (i: number) => storeAuthorizationRequest.execute({ actor: person(0), db: fake.db }, { params: madeUp(i) });
    // Far more tries than the whole site's count for the minute.
    for (let i = 0; i < 40; i++) await expect(tryHost(i)).rejects.toMatchObject({ issues: [{ path: "request", code: "client" }] });
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(UNKNOWN_HOST_FETCHES_PER_PERSON_PER_MINUTE);
    // The same minute, someone else's real unknown app is fetched and allowed.
    await expect(allowApp(person(1))).resolves.toContain("code=");
    // The first person still gets an app whose document is already kept (no fetch), and is refused one that needs a fetch.
    await expect(allowApp(person(0))).resolves.toContain("code=");
    await expect(allowApp(person(0), { n: 2 })).rejects.toMatchObject({ issues: [{ path: "request", code: "client" }] });
  });

  it("the person's list shows it by its host alone, read only, marked unverified, with the day it ends", async () => {
    await connectApp();
    const row = fake.tables("claude_grants")[0]!;
    row.scope = ALL_SCOPES;
    const list = await listClaudeConnectionsFor({ actor: me, db: fake.db });
    expect(list).toEqual([
      {
        id: row.$id,
        name: null,
        host: "tripbot.example",
        boxes: [],
        lostWrite: false,
        connectedAt: row.$createdAt,
        lastUsedAt: expect.any(String),
        unverified: true,
        endsAt: new Date(Date.parse(row.$createdAt as string) + 30 * DAY).toISOString(),
      },
    ]);
    // Unused for 7 days, or past its 30: no longer listed.
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db }, later(7 * DAY + 1000))).toEqual([]);
    row.lastUsedAt = later(29 * DAY).toISOString();
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db }, later(30 * DAY - MINUTE))).toHaveLength(1);
    expect(await listClaudeConnectionsFor({ actor: me, db: fake.db }, later(30 * DAY + 1000))).toEqual([]);
  });

  it("the daily job deletes an unknown app's connection after 7 unused days or 30 days in all, and keeps a known app's", async () => {
    await connect();
    await connectApp();
    await deleteExpiredOAuthRows(fake.db, later(6 * DAY));
    expect(fake.tables("claude_grants")).toHaveLength(2);
    await deleteExpiredOAuthRows(fake.db, later(7 * DAY + 1000));
    expect(fake.tables("claude_grants").map((g) => g.clientId)).toEqual([CLIENT]);

    await connectApp(fresh(), 2);
    const used = fake.tables("claude_grants").find((g) => g.clientId === app(2))!;
    used.lastUsedAt = later(29 * DAY).toISOString();
    await deleteExpiredOAuthRows(fake.db, later(29 * DAY + MINUTE));
    expect(fake.tables("claude_grants").map((g) => g.clientId)).toContain(app(2));
    fake.tables("claude_grants").find((g) => g.clientId === CLIENT)!.lastUsedAt = later(30 * DAY).toISOString();
    used.lastUsedAt = later(30 * DAY).toISOString();
    await deleteExpiredOAuthRows(fake.db, later(30 * DAY + MINUTE));
    expect(fake.tables("claude_grants").map((g) => g.clientId)).toEqual([CLIENT]);
  });

  describe("the request stored for the fresh sign-in", () => {
    const store = (actor: Actor | null = me, p: Record<string, string> = appParams()) => storeAuthorizationRequest.execute({ actor, db: fake.db }, { params: p });

    it("is kept for the person who stored it, read back by its ID, and checked: only an unknown app's good request is kept", async () => {
      const id = await store();
      expect(id).toMatch(/^ar-[0-9a-f]{33}$/);
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, id)).toEqual(appParams());
      expect(fake.tables("oauth_requests")).toEqual([expect.objectContaining({ $id: id, userId: ME })]);
      await expect(store(null)).rejects.toThrow("Not allowed");
      await expect(store(me, params())).rejects.toMatchObject({ issues: [{ path: "request", code: "not_needed" }] });
      await expect(store(me, appParams("", { redirect_uri: "https://evil.example/cb" }))).rejects.toMatchObject({ issues: [{ path: "request", code: "redirect_uri" }] });
      await expect(store(me, appParams("", { code_challenge_method: "plain" }))).rejects.toMatchObject({ issues: [{ path: "request", code: "invalid_request" }] });
      await expect(storeAuthorizationRequest.execute({ actor: me, db: fake.db }, { params: { ...appParams(), userId: OTHER } })).rejects.toThrow("Invalid input");
      expect(fake.tables("oauth_requests")).toHaveLength(1);
    });

    it("nobody reads another person's, an expired one, a made-up ID or one whose row was changed into something else", async () => {
      const id = await store();
      expect(await getStoredAuthorizationRequest({ actor: { userId: OTHER, name: "x" }, db: fake.db }, id)).toBeNull();
      expect(await getStoredAuthorizationRequest({ actor: null, db: fake.db }, id)).toBeNull();
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, id, later(15 * MINUTE + 1000))).toBeNull();
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, `ar-${"0".repeat(33)}`)).toBeNull();
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, "../claude_grants")).toBeNull();
      fake.tables("oauth_requests")[0]!.params = JSON.stringify({ client_id: APP, next: "https://evil.example" });
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, id)).toBeNull();
      fake.tables("oauth_requests")[0]!.params = "not json";
      expect(await getStoredAuthorizationRequest({ actor: me, db: fake.db }, id)).toBeNull();
    });

    it(`the same request again renews the same row; ${STORED_REQUESTS_PER_MINUTE} a minute per person`, async () => {
      freezeClock();
      // A fixed time: the 10 seconds below must not cross into the next minute, which has its own count.
      vi.setSystemTime(MIDDAY);
      const id = await store();
      const firstEnd = fake.tables("oauth_requests")[0]!.expiresAt;
      vi.setSystemTime(later(10_000));
      expect(await store()).toBe(id);
      expect(fake.tables("oauth_requests")).toHaveLength(1);
      expect(fake.tables("oauth_requests")[0]!.expiresAt).not.toBe(firstEnd);
      // Another person's same request is another row.
      expect(await store({ userId: OTHER, name: "x" })).not.toBe(id);
      for (let i = 2; i < STORED_REQUESTS_PER_MINUTE; i++) await store(me, appParams("", { state: `st-${i}` }));
      await expect(store(me, appParams("", { state: "one-more" }))).rejects.toMatchObject({ issues: [{ path: "limit", code: "rate_limited" }] });
      expect(fake.tables("oauth_requests").filter((r) => r.userId === ME)).toHaveLength(STORED_REQUESTS_PER_MINUTE - 1);
    });

    it("the daily job deletes stored requests past their 15 minutes, and the account delete removes the person's", async () => {
      await store();
      await store({ userId: OTHER, name: "x" });
      await deleteClaudeGrantsOf(fake.db, ME);
      expect(fake.tables("oauth_requests").map((r) => r.userId)).toEqual([OTHER]);
      await deleteExpiredOAuthRows(fake.db, later(14 * MINUTE));
      expect(fake.tables("oauth_requests")).toHaveLength(1);
      await deleteExpiredOAuthRows(fake.db, later(15 * MINUTE + 1000));
      expect(fake.tables("oauth_requests")).toEqual([]);
    });
  });
});
