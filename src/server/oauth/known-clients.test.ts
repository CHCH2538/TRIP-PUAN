import { describe, expect, it } from "vitest";
import { isPublicClient, KNOWN_CLIENTS, knownAppOf, knownAppOnHost, knownRedirectAllowed, matchKnownClient } from "./known-clients";

const match = (clientId: string) => matchKnownClient(new URL(clientId));
const app = (name: string) => KNOWN_CLIENTS.find((a) => a.name === name)!;

const CHATGPT = "https://chatgpt.com/oauth/client.json";
const CHATGPT_CALLBACK = "https://chatgpt.com/oauth/cb_Abc-123/client.json";
const CHATGPT_REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";

describe("KNOWN_CLIENTS (ADR 0007 section 2)", () => {
  it("is Claude and ChatGPT, each a public client only", () => {
    expect(KNOWN_CLIENTS.map((a) => a.name)).toEqual(["Claude", "ChatGPT"]);
    expect(KNOWN_CLIENTS.map((a) => a.tokenEndpointAuth)).toEqual([["none"], ["none"]]);
  });
});

describe("matchKnownClient", () => {
  it.each([
    "https://claude.ai/oauth/mcp-client-metadata",
    "https://claude.ai/oauth/claude-code-client-metadata",
    "https://claude.com/oauth/client",
    "https://anthropic.com/oauth/client",
    "https://api.anthropic.com/oauth/client",
  ])("Claude: %s, any path on its hosts and their subdomains, as before", (clientId) => {
    expect(match(clientId)).toEqual({ app: app("Claude"), callbackId: null });
  });

  it("ChatGPT: the stable client ID, with no callback ID", () => {
    expect(match(CHATGPT)).toEqual({ app: app("ChatGPT"), callbackId: null });
  });

  it("ChatGPT: the per-callback client ID carries its callback ID", () => {
    expect(match(CHATGPT_CALLBACK)).toEqual({ app: app("ChatGPT"), callbackId: "cb_Abc-123" });
    expect(match(`https://chatgpt.com/oauth/${"a".repeat(64)}/client.json`)?.callbackId).toBe("a".repeat(64));
  });

  it.each([
    ["another path on chatgpt.com", "https://chatgpt.com/oauth/other.json"],
    ["a shared-link path on chatgpt.com", "https://chatgpt.com/share/client.json"],
    ["a callback ID over 64 characters", `https://chatgpt.com/oauth/${"a".repeat(65)}/client.json`],
    ["an empty callback ID", "https://chatgpt.com/oauth//client.json"],
    ["a callback ID with a dot", "https://chatgpt.com/oauth/a.b/client.json"],
    ["a callback ID with an encoded slash", "https://chatgpt.com/oauth/a%2Fb/client.json"],
    ["two segments where one belongs", "https://chatgpt.com/oauth/a/b/client.json"],
    ["a suffix after the stable ID", "https://chatgpt.com/oauth/client.json/x"],
    ["a subdomain of chatgpt.com", "https://evil.chatgpt.com/oauth/client.json"],
  ])("ChatGPT: refuses %s (on its host, not its entry)", (_why, clientId) => {
    expect(match(clientId)).toBeNull();
    expect(knownAppOnHost(new URL(clientId).hostname)?.name).toBe("ChatGPT");
  });

  it.each(["https://evilclaude.ai/c", "https://claude.ai.evil.example/c", "https://chatgpt.com.evil.example/oauth/client.json", "https://trip-helper.example/c"])(
    "%s is on no known app's host",
    (clientId) => {
      expect(match(clientId)).toBeNull();
      expect(knownAppOnHost(new URL(clientId).hostname)).toBeNull();
    },
  );
});

describe("knownAppOf (a stored client ID)", () => {
  it("names the app, or null for anything else", () => {
    expect(knownAppOf("https://claude.ai/oauth/mcp-client-metadata")?.name).toBe("Claude");
    expect(knownAppOf(CHATGPT_CALLBACK)?.name).toBe("ChatGPT");
    expect(knownAppOf("https://chatgpt.com/oauth/other.json")).toBeNull();
    expect(knownAppOf("https://trip-helper.example/c")).toBeNull();
    expect(knownAppOf("not a url")).toBeNull();
  });
});

describe("knownRedirectAllowed", () => {
  it("Claude: whatever its document lists", () => {
    expect(knownRedirectAllowed(match("https://claude.ai/oauth/mcp-client-metadata")!, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
  });

  it("ChatGPT: the stable redirect, from either client ID form", () => {
    expect(knownRedirectAllowed(match(CHATGPT)!, CHATGPT_REDIRECT)).toBe(true);
    expect(knownRedirectAllowed(match(CHATGPT_CALLBACK)!, CHATGPT_REDIRECT)).toBe(true);
  });

  it("ChatGPT: the per-callback redirect only with the client ID's own callback ID", () => {
    expect(knownRedirectAllowed(match(CHATGPT_CALLBACK)!, "https://chatgpt.com/connector/oauth/cb_Abc-123")).toBe(true);
    expect(knownRedirectAllowed(match(CHATGPT_CALLBACK)!, "https://chatgpt.com/connector/oauth/cb_other")).toBe(false);
    expect(knownRedirectAllowed(match(CHATGPT_CALLBACK)!, "https://chatgpt.com/connector/oauth/cb_Abc-123/x")).toBe(false);
    // The stable client ID has no callback ID to tie a per-callback redirect to.
    expect(knownRedirectAllowed(match(CHATGPT)!, "https://chatgpt.com/connector/oauth/cb_Abc-123")).toBe(false);
  });

  it.each(["https://chatgpt.com/other", "https://chatgpt.com/connector_platform_oauth_redirect/", "https://evil.example/connector_platform_oauth_redirect"])(
    "ChatGPT: refuses %s",
    (redirectUri) => {
      expect(knownRedirectAllowed(match(CHATGPT)!, redirectUri)).toBe(false);
    },
  );
});

describe("isPublicClient", () => {
  it("any app: no method, or none", () => {
    for (const a of KNOWN_CLIENTS) {
      expect(isPublicClient(a, {})).toBe(true);
      expect(isPublicClient(a, { token_endpoint_auth_method: "none" })).toBe(true);
      expect(isPublicClient(a, { token_endpoint_auth_method: "client_secret_basic" })).toBe(false);
    }
  });

  it("ChatGPT: its document names private_key_jwt and offers none too", () => {
    const doc = { token_endpoint_auth_method: "private_key_jwt", token_endpoint_auth_methods_supported: ["none", "private_key_jwt"] };
    expect(isPublicClient(app("ChatGPT"), doc)).toBe(true);
    expect(isPublicClient(app("ChatGPT"), { ...doc, token_endpoint_auth_methods_supported: ["private_key_jwt"] })).toBe(false);
    // Claude's rule is unchanged: the method itself must be absent or none.
    expect(isPublicClient(app("Claude"), doc)).toBe(false);
  });
});
