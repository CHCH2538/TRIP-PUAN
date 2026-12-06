// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { format, getStrings } from "@/strings";

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url), useRouter: () => ({ push: vi.fn() }) }));
const requireActor = vi.fn<(returnTo: string) => Promise<{ userId: string; name: string }>>(async () => ({ userId: "U11111111111111111111111111111111", name: "แพร" }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("./actions", () => ({ allowAction: vi.fn(), denyAction: vi.fn() }));

const { clearClientMetadataCache } = await import("@/server/oauth/client-metadata");
const { default: AuthorizePage } = await import("./page");

const CLIENT = "https://claude.ai/oauth/mcp-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const t = getStrings().claudeConnection.consent;

const query = (overrides: Record<string, string | string[] | undefined> = {}) => ({
  response_type: "code",
  client_id: CLIENT,
  redirect_uri: REDIRECT,
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
  state: "st-1",
  scope: "trips:read",
  resource: "https://trippuan.vercel.app/api/mcp",
  ...overrides,
});
const props = (q: Record<string, string | string[] | undefined>) => ({ searchParams: Promise.resolve(q) }) as PageProps<"/oauth/authorize">;

let fetcher = vi.fn();
beforeEach(() => {
  clearClientMetadataCache();
  redirect.mockClear();
  fetcher = vi.fn(async (url: string) =>
    new Response(JSON.stringify({ client_id: url, client_name: "Claude", redirect_uris: url === CLIENT ? [REDIRECT] : ["http://localhost/callback"] })),
  );
  vi.stubGlobal("fetch", fetcher);
  // jsdom has none; the Radix tick box measures itself.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/oauth/authorize (SUC-29)", () => {
  it("needs a session, and comes back to this same request after sign-in", async () => {
    render(await AuthorizePage(props(query())));
    expect(requireActor).toHaveBeenCalledWith(expect.stringMatching(/^\/oauth\/authorize\?response_type=code&client_id=https%3A%2F%2Fclaude\.ai/));
  });

  it("asks every time: names the host, who is signed in, where it goes back, and the PDPA line", async () => {
    render(await AuthorizePage(props(query())));
    expect(screen.getByText("จาก claude.ai")).toBeTruthy();
    expect(screen.getByText(/แพร/)).toBeTruthy();
    expect(screen.getByText("เสร็จแล้วจะกลับไปที่ claude.ai")).toBeTruthy();
    expect(screen.getByText(format(t.privacy, { name: "Claude" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t.allow })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.deny })).toBeTruthy();
  });

  it("shows the write box, unticked, only when write is asked for", async () => {
    render(await AuthorizePage(props(query())));
    expect(screen.queryByRole("checkbox")).toBeNull();
    cleanup();
    render(await AuthorizePage(props(query({ scope: "trips:read trips:write" }))));
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
  });

  it("warns when the browser goes back to this computer (Claude Code)", async () => {
    const code = "https://claude.ai/oauth/claude-code-client-metadata";
    render(await AuthorizePage(props(query({ client_id: code, redirect_uri: "http://localhost:3118/callback" }))));
    expect(screen.getByText(t.loopback)).toBeTruthy();
  });

  it("names a known app by our own name for it, never by its document's client_name (SUC-90)", async () => {
    const id = "https://chatgpt.com/oauth/client.json";
    const back = "https://chatgpt.com/connector_platform_oauth_redirect";
    fetcher.mockImplementation(async () => new Response(JSON.stringify({ client_id: id, client_name: "Claude", redirect_uris: [back] })));
    const { container } = render(await AuthorizePage(props(query({ client_id: id, redirect_uri: back }))));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(format(t.title, { name: "ChatGPT" }));
    expect(screen.getByText("จาก chatgpt.com")).toBeTruthy();
    expect(container.textContent).not.toContain("Claude");
  });

  it("a client no known app owns, or a redirect URI it doesn't list, gets a page and never a redirect", async () => {
    for (const q of [query({ client_id: "https://evil.example/c", redirect_uri: "https://evil.example/cb" }), query({ redirect_uri: "https://evil.example/cb" })]) {
      render(await AuthorizePage(props(q)));
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(q.client_id === CLIENT ? t.invalid.title : t.refused.title);
      expect(screen.queryByRole("button", { name: t.allow })).toBeNull();
      cleanup();
    }
    expect(redirect).not.toHaveBeenCalled();
    expect(fetcher.mock.calls.map(([url]) => url)).not.toContain("https://evil.example/c");
  });

  it("any other bad parameter also gets a page, not a redirect", async () => {
    render(await AuthorizePage(props(query({ code_challenge_method: "plain" }))));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    expect(redirect).not.toHaveBeenCalled();
  });
});
