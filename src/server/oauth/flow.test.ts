import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../data/mutation";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { resolveBearer, resolveBearerGrant } from "./bearer";
import { clearClientMetadataCache } from "./client-metadata";
import { allowClaude, deleteClaudeGrantsOf, deleteExpiredOAuthRows, denyRedirect, disconnectClaude, listClaudeConnectionsFor, ALLOWS_PER_MINUTE, MAX_LIVE_GRANTS } from "../data/claude-grants";
import { revoke, token, TOKEN_CALLS_PER_MINUTE, type OAuthDeps } from "./token-endpoint";

const CLIENT = "https://claude.ai/oauth/mcp-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const RESOURCE = "https://trippuan.vercel.app/api/mcp";
const ISSUER = "https://trippuan.vercel.app";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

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

const allow = (actor: Actor | null = me, overrides: Record<string, string | undefined> = {}, write = false) =>
  allowClaude.execute({ actor, db: fake.db }, { params: params(overrides), write });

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
    vi.fn(async () => new Response(JSON.stringify({ client_id: CLIENT, client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }))),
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
    await expect(allowClaude.execute({ actor: me, db: fake.db }, { params: { ...params(), userId: OTHER }, write: false })).rejects.toThrow("Invalid input");
  });

  it("grants write only when it was asked for and ticked", async () => {
    const scopeOf = async (scope: string, write: boolean) => {
      fake = fakeTablesDb();
      const result = await exchange(await codeFor(me, { scope }, write));
      return result.ok ? result.body.scope : result.error;
    };
    expect(await scopeOf("trips:read trips:write", false)).toBe("trips:read");
    expect(await scopeOf("trips:read trips:write", true)).toBe("trips:read trips:write");
    expect(await scopeOf("trips:read", true)).toBe("trips:read");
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
    const url = new URL((await denyRedirect(params()))!);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("st-1");
    expect(url.searchParams.get("iss")).toBe(ISSUER);
    await expect(denyRedirect(params({ redirect_uri: "https://evil.example/cb" }))).resolves.toBeNull();
    await expect(denyRedirect(params({ client_id: "https://evil.example/c" }))).resolves.toBeNull();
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
    await expect(refresh(first.refresh_token, { scope: "trips:read trips:write" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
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
    const result = await exchange(await codeFor(me, { scope: "trips:read trips:write" }, true));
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
    await expect(refresh(body.refresh_token, { scope: "trips:read trips:write" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    const again = await refresh(body.refresh_token);
    if (!again.ok) throw new Error(again.error);
    expect(again.body.scope).toBe("trips:read");
    expect(await scopesOf(again.body.access_token)).toEqual(["trips:read"]);
  });

  it("a refresh with no scope keeps the refresh token's scope: the whole grant's when never narrowed", async () => {
    const result = await refresh((await connectWrite()).refresh_token);
    if (!result.ok) throw new Error(result.error);
    expect(result.body.scope).toBe("trips:read trips:write");
    expect(await scopesOf(result.body.access_token)).toEqual(["trips:read", "trips:write"]);
  });

  it("a token with its own scope uses it; one issued before SUC-60 (no scope stored) uses its grant's", async () => {
    const { access_token } = await connectWrite();
    const row = fake.tables("oauth_tokens").find((r) => r.kind === "access")!;
    delete row.scope;
    expect(await scopesOf(access_token)).toEqual(["trips:read", "trips:write"]);
    row.scope = "trips:read";
    expect(await scopesOf(access_token)).toEqual(["trips:read"]);
  });

  it("never wider than the grant: a read-only connection asking for write is still invalid_scope", async () => {
    const first = await connect();
    await expect(refresh(first.refresh_token, { scope: "trips:read trips:write" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
    await expect(refresh(first.refresh_token, { scope: "trips:write" })).resolves.toEqual({ ok: false, error: "invalid_scope" });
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
    expect(read).toEqual({ actor: me, grantId: fake.tables("claude_grants")[0]!.$id, scopes: ["trips:read"], clientHost: "claude.ai" });
    const exchanged = await exchange(await codeFor(me, { scope: "trips:read trips:write" }, true));
    if (!exchanged.ok) throw new Error(exchanged.error);
    const write = await grantOf(exchanged.body.access_token);
    expect(write?.scopes).toEqual(["trips:read", "trips:write"]);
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
    expect(list).toEqual([{ id: expect.stringMatching(/^[0-9a-f]{32}$/), name: "Claude", host: "claude.ai", canWrite: false, connectedAt: expect.any(String), lastUsedAt: expect.any(String) }]);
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
