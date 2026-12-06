import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkAuthorizationRequest, type RawParams } from "./authorization-request";
import { clearClientMetadataCache } from "./client-metadata";

const CLIENT = "https://claude.ai/oauth/mcp-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const RESOURCE = "https://trippuan.vercel.app/api/mcp";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const fetcher = vi.fn(async () =>
  new Response(JSON.stringify({ client_id: CLIENT, client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" })),
);

const params = (overrides: RawParams = {}): RawParams => ({
  response_type: "code",
  client_id: CLIENT,
  redirect_uri: REDIRECT,
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "st-1",
  scope: "trips:read",
  resource: RESOURCE,
  ...overrides,
});

/** The site-wide cap on fetches from unknown hosts: open here (client-metadata.test.ts closes it). */
const mayFetch = vi.fn(async () => true);
/** The signed-in person whose request it is. */
const USER = "U11111111111111111111111111111111";
const check = (p: RawParams) => checkAuthorizationRequest(p, USER, fetcher, mayFetch);

/** An app on no list: an unknown app. */
const APP = "https://tripbot.example/oauth/client.json";
const APP_REDIRECT = "https://tripbot.example/oauth/callback";
const appDocument = (document: Record<string, unknown> = {}) =>
  vi.fn(async () => new Response(JSON.stringify({ client_id: APP, client_name: "Trip Bot", redirect_uris: [APP_REDIRECT, "https://evil.example/cb", "http://localhost/callback", "https://tripbot.example:8443/cb"], ...document })));
const checkApp = (overrides: RawParams = {}, document = appDocument()) =>
  checkAuthorizationRequest(params({ client_id: APP, redirect_uri: APP_REDIRECT, ...overrides }), USER, document, mayFetch);

beforeEach(() => {
  clearClientMetadataCache();
  fetcher.mockClear();
});

describe("checkAuthorizationRequest", () => {
  it("accepts a well-formed request from Claude", async () => {
    await expect(check(params())).resolves.toEqual({
      ok: true,
      request: {
        client: expect.objectContaining({ clientId: CLIENT, appName: "Claude", host: "claude.ai", redirectUris: [REDIRECT] }),
        redirectUri: REDIRECT,
        state: "st-1",
        codeChallenge: CHALLENGE,
        scopes: ["trips:read"],
        resource: RESOURCE,
      },
    });
  });

  it("reads trips:read when no scope is asked for, and each write box's scope when it is asked for, in a fixed order", async () => {
    await expect(check(params({ scope: undefined }))).resolves.toMatchObject({ request: { scopes: ["trips:read"] } });
    await expect(check(params({ scope: "trips:members trips:money trips:read trips:itinerary" }))).resolves.toMatchObject({ request: { scopes: ["trips:read", "trips:itinerary", "trips:money", "trips:members"] } });
    await expect(check(params({ scope: "trips:read trips:money" }))).resolves.toMatchObject({ request: { scopes: ["trips:read", "trips:money"] } });
  });

  it("takes the single write scope of before SUC-89 and gives nothing for it; a scope we never had refuses the request", async () => {
    await expect(check(params({ scope: "trips:write trips:read" }))).resolves.toMatchObject({ ok: true, request: { scopes: ["trips:read"] } });
    await expect(check(params({ scope: "trips:read trips:write trips:money" }))).resolves.toMatchObject({ ok: true, request: { scopes: ["trips:read", "trips:money"] } });
    await expect(check(params({ scope: "trips:read trips:admin" }))).resolves.toEqual({ ok: false, error: "invalid_request" });
  });

  it("is a client error, checked first and with no fetch, for a missing client ID or one that is not a host name's https URL", async () => {
    await expect(check(params({ client_id: undefined }))).resolves.toEqual({ ok: false, error: "client", refused: { host: null, rule: "client_id_shape" } });
    await expect(check(params({ client_id: "http://tripbot.example/c" }))).resolves.toEqual({ ok: false, error: "client", refused: { host: null, rule: "client_id_shape" } });
    await expect(check(params({ client_id: "https://192.0.2.7/c" }))).resolves.toEqual({ ok: false, error: "client", refused: { host: "192.0.2.7", rule: "host_name" } });
    await expect(check(params({ client_id: "https://claude.ai./oauth/mcp-client-metadata" }))).resolves.toEqual({ ok: false, error: "client", refused: { host: "claude.ai.", rule: "host_name" } });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts an unknown app as the unknown tier, by its host, with what it calls itself kept apart", async () => {
    await expect(checkApp({ scope: "trips:read trips:itinerary trips:money trips:members" })).resolves.toEqual({
      ok: true,
      request: {
        client: { tier: "unknown", clientId: APP, host: "tripbot.example", redirectUris: expect.any(Array), claimedName: "Trip Bot" },
        redirectUri: APP_REDIRECT,
        state: "st-1",
        codeChallenge: CHALLENGE,
        // What it asked for. Allow cuts it to read (flow.test.ts).
        scopes: ["trips:read", "trips:itinerary", "trips:money", "trips:members"],
        resource: RESOURCE,
      },
    });
  });

  it("an unknown app's redirect URI must be https on its own host and listed: another host, a port and loopback are refused though the document lists them", async () => {
    const refused = { ok: false, error: "redirect_uri", refused: { host: "tripbot.example", rule: "redirect_uri" } };
    for (const redirect_uri of ["https://evil.example/cb", "http://localhost/callback", "http://localhost:3118/callback", "https://tripbot.example:8443/cb", "https://tripbot.example/not-listed", `${APP_REDIRECT}#x`]) {
      await expect(checkApp({ redirect_uri })).resolves.toEqual(refused);
    }
  });

  it("an unknown app's document that can't be used is a client error that names the rule for the log, never the page", async () => {
    const rule = async (document: ReturnType<typeof appDocument>) => {
      clearClientMetadataCache();
      const checked = await checkApp({}, document);
      return checked.ok ? "ok" : `${checked.error}:${checked.refused?.host}:${checked.refused?.rule}`;
    };
    expect(await rule(appDocument({ client_id: "https://other.example/oauth/client.json" }))).toBe("client:tripbot.example:document_client_id");
    expect(await rule(appDocument({ token_endpoint_auth_method: "client_secret_basic" }))).toBe("client:tripbot.example:document_auth");
    expect(await rule(appDocument({ token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none"] }))).toBe("client:tripbot.example:document_auth");
    expect(await rule(appDocument({ redirect_uris: [] }))).toBe("client:tripbot.example:document");
    expect(await rule(vi.fn(async () => new Response("no", { status: 404 })))).toBe("client:tripbot.example:fetch_status");
  });

  it("accepts a well-formed request from ChatGPT, and names it ChatGPT whatever its document calls itself", async () => {
    const id = "https://chatgpt.com/oauth/client.json";
    const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
    const chatgpt = vi.fn(async () => new Response(JSON.stringify({ client_id: id, client_name: "Claude", redirect_uris: [redirect], token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none", "private_key_jwt"] })));
    const checked = await checkAuthorizationRequest(params({ client_id: id, redirect_uri: redirect }), USER, chatgpt);
    expect(checked).toMatchObject({ ok: true, request: { client: { clientId: id, appName: "ChatGPT", host: "chatgpt.com" }, redirectUri: redirect } });
    expect(JSON.stringify(checked)).not.toContain("Claude");
  });

  it("is a client error with no fetch for a client ID on ChatGPT's host that is not its own", async () => {
    await expect(check(params({ client_id: "https://chatgpt.com/share/client.json", redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect" }))).resolves.toEqual({
      ok: false,
      error: "client",
      refused: { host: "chatgpt.com", rule: "known_host_other_path" },
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("is a redirect error for a ChatGPT redirect its entry does not allow, even when the document lists it", async () => {
    const id = "https://chatgpt.com/oauth/cb_1/client.json";
    const listed = ["https://chatgpt.com/connector/oauth/cb_1", "https://chatgpt.com/connector/oauth/cb_2", "https://evil.example/cb"];
    const chatgpt = vi.fn(async () => new Response(JSON.stringify({ client_id: id, redirect_uris: listed })));
    const result = (redirect_uri: string) => checkAuthorizationRequest(params({ client_id: id, redirect_uri }), USER, chatgpt);
    await expect(result("https://chatgpt.com/connector/oauth/cb_1")).resolves.toMatchObject({ ok: true });
    await expect(result("https://chatgpt.com/connector/oauth/cb_2")).resolves.toMatchObject({ ok: false, error: "redirect_uri" });
    await expect(result("https://evil.example/cb")).resolves.toMatchObject({ ok: false, error: "redirect_uri" });
    // Allowed by the entry, but the document does not list it.
    await expect(result("https://chatgpt.com/connector_platform_oauth_redirect")).resolves.toMatchObject({ ok: false, error: "redirect_uri" });
  });

  it("is a redirect error for a redirect URI the document does not list", async () => {
    const refused = { ok: false, error: "redirect_uri", refused: { host: "claude.ai", rule: "redirect_uri" } };
    await expect(check(params({ redirect_uri: "https://evil.example/cb" }))).resolves.toEqual(refused);
    await expect(check(params({ redirect_uri: undefined }))).resolves.toEqual(refused);
  });

  it.each([
    ["response_type token", { response_type: "token" }],
    ["the plain PKCE method", { code_challenge_method: "plain" }],
    ["no PKCE method", { code_challenge_method: undefined }],
    ["no code challenge", { code_challenge: undefined }],
    ["a malformed code challenge", { code_challenge: "short" }],
    ["no state", { state: undefined }],
    ["an empty state", { state: "" }],
    ["a scope we do not have", { scope: "trips:read admin" }],
    ["offline_access (not advertised)", { scope: "trips:read offline_access" }],
    ["no resource", { resource: undefined }],
    ["another resource", { resource: "https://evil.example/api/mcp" }],
    ["the resource with a trailing slash", { resource: `${RESOURCE}/` }],
    ["a parameter given twice", { state: ["a", "b"] }],
  ])("is invalid for %s", async (_why, overrides) => {
    await expect(check(params(overrides as RawParams))).resolves.toEqual({ ok: false, error: "invalid_request" });
  });
});
