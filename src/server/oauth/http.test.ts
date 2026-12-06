import { describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { authorizationServerMetadata, handleRevoke, handleToken, protectedResourceMetadata } from "./http";
import type { OAuthDeps } from "./token-endpoint";
import { tokenRowId } from "./tokens";

const deps = (): OAuthDeps => ({ db: fakeTablesDb().db, users: { get: vi.fn() } });
const post = (body: string, type = "application/x-www-form-urlencoded") =>
  new Request("https://trippuan.vercel.app/api/oauth/token", { method: "POST", headers: { "content-type": type }, body });

describe("POST /api/oauth/token", () => {
  it("answers an unknown code with invalid_grant as JSON, never cached", async () => {
    const response = await handleToken(post("grant_type=authorization_code&code=x&redirect_uri=r&client_id=c&code_verifier=v&resource=https%3A%2F%2Ftrippuan.vercel.app%2Fapi%2Fmcp"), deps);
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "invalid_grant" });
  });

  it("takes form bodies only (Claude sends application/x-www-form-urlencoded), and none over 8 KB", async () => {
    expect((await handleToken(post('{"grant_type":"refresh_token"}', "application/json"), deps)).status).toBe(400);
    expect(await (await handleToken(post(`grant_type=refresh_token&x=${"a".repeat(9000)}`), deps)).json()).toEqual({ error: "invalid_request" });
  });

  it("logs only the error's name when the database fails, never the request", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = (): OAuthDeps => ({
      db: { getRow: async () => { throw new TypeError("secret-ish detail"); } } as never,
      users: { get: vi.fn() },
    });
    const response = await handleToken(post("grant_type=refresh_token&refresh_token=SECRET-TOKEN&client_id=c"), failing);
    expect(response.status).toBe(500);
    expect(JSON.stringify(error.mock.calls)).not.toContain("SECRET-TOKEN");
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret-ish detail");
  });

  it("answers a call over the per-connection limit with 429, invalid_request and Retry-After", async () => {
    const { db } = fakeTablesDb();
    const grantId = "a".repeat(32);
    const code = "c".repeat(43);
    await db.createRow({ databaseId: "tp", tableId: "claude_grants", rowId: grantId, data: { userId: "U1", clientId: "https://claude.ai/c", scope: "trips:read", resource: "https://trippuan.vercel.app/api/mcp", lastUsedAt: null } });
    await db.createRow({ databaseId: "tp", tableId: "oauth_tokens", rowId: tokenRowId(code), data: { grantId, kind: "code", expiresAt: new Date(Date.now() + 60_000).toISOString(), redirectUri: "https://claude.ai/cb", codeChallenge: "x" } });
    const at = new Date();
    const shared = (): OAuthDeps => ({ db, users: { get: vi.fn() }, now: at });
    const body = `grant_type=authorization_code&code=${code}&redirect_uri=r&client_id=c&code_verifier=v&resource=https%3A%2F%2Ftrippuan.vercel.app%2Fapi%2Fmcp`;
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await handleToken(post(body), shared)).status);
    expect(statuses).toEqual([400, 400, 400, 400, 400, 400, 429]);
    const response = await handleToken(post(body), shared);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });
});

describe("POST /api/oauth/revoke", () => {
  it("is 200 for an unknown token and 400 with no token", async () => {
    expect((await handleRevoke(post("token=nothing-like-ours"), deps)).status).toBe(200);
    expect((await handleRevoke(post("x=1"), deps)).status).toBe(400);
  });
});

describe("metadata", () => {
  it("protected resource: the canonical MCP URI, this site as the one authorization server, header bearer only", async () => {
    expect(await protectedResourceMetadata().json()).toEqual({
      resource: "https://trippuan.vercel.app/api/mcp",
      authorization_servers: ["https://trippuan.vercel.app"],
      scopes_supported: ["trips:read"],
      bearer_methods_supported: ["header"],
    });
  });

  it("authorization server: S256 only, public clients with CIMD, no registration endpoint, iss in the response", async () => {
    const doc = await authorizationServerMetadata().json();
    expect(doc).toMatchObject({
      issuer: "https://trippuan.vercel.app",
      authorization_endpoint: "https://trippuan.vercel.app/oauth/authorize",
      token_endpoint: "https://trippuan.vercel.app/api/oauth/token",
      revocation_endpoint: "https://trippuan.vercel.app/api/oauth/revoke",
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
    // The read scope and one per write box of the consent page (SUC-89). The single write scope of before is gone.
    expect(doc.scopes_supported).toEqual(["trips:read", "trips:itinerary", "trips:money", "trips:members"]);
    expect(doc).not.toHaveProperty("registration_endpoint");
  });
});
