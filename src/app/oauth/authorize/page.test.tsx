// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { format, getStrings } from "@/strings";

type TestActor = { userId: string; name: string; signedInAt?: string };

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
const notFound = vi.fn(() => {
  throw new Error("notFound");
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url), notFound: () => notFound(), useRouter: () => ({ push: vi.fn() }) }));

const ME = "U11111111111111111111111111111111";
const OTHER = "U22222222222222222222222222222222";
let actor: TestActor = { userId: ME, name: "แพร" };
const requireActor = vi.fn<(returnTo: string) => Promise<TestActor>>(async () => actor);
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo), getActor: async () => actor }));
vi.mock("./actions", () => ({ allowAction: vi.fn(), denyAction: vi.fn() }));
// The metadata document is fetched by safeFetch (real DNS, a pinned socket: safe-fetch.test.ts). Here it answers from the stubbed `fetch`.
vi.mock("@/server/oauth/safe-fetch", async (original) => ({ ...(await original<typeof import("@/server/oauth/safe-fetch")>()), safeFetch: (url: string) => fetch(url) }));
let fake = fakeTablesDb();
vi.mock("@/server/data/db", () => ({ tablesDb: () => fake.db }));
// Which LINE panel shows is picked from the user agent and a cookie (SUC-62); not this page's concern.
const retryFor = vi.fn<(href: string) => Promise<undefined>>(async () => undefined);
vi.mock("@/server/auth/fresh-sign-in-retry", () => ({ freshSignInRetryFor: (href: string) => retryFor(href) }));

const { clearClientMetadataCache } = await import("@/server/oauth/client-metadata");
const { storeAuthorizationRequest } = await import("@/server/data/oauth-requests");
const { default: AuthorizePage } = await import("./page");
const { default: AuthorizeRefused } = await import("./not-found");

const CLIENT = "https://claude.ai/oauth/mcp-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
/** An app on no list: an unverified app. */
const APP = "https://tripbot.example/oauth/client.json";
const APP_REDIRECT = "https://tripbot.example/oauth/callback";
const t = getStrings().claudeConnection.consent;
const u = t.unverified;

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
const appQuery = (overrides: Record<string, string | string[] | undefined> = {}) => query({ client_id: APP, redirect_uri: APP_REDIRECT, ...overrides });
const props = (q: Record<string, string | string[] | undefined>) => ({ searchParams: Promise.resolve(q) }) as PageProps<"/oauth/authorize">;
const freshNow = (): TestActor => ({ userId: ME, name: "แพร", signedInAt: new Date().toISOString() });

/** What each client ID's document says. Anything else: Claude's own shape, listing a loopback redirect. */
let documents: Record<string, unknown> = {};
let fetcher = vi.fn();
let warn = vi.spyOn(console, "warn");
beforeEach(() => {
  clearClientMetadataCache();
  fake = fakeTablesDb();
  actor = { userId: ME, name: "แพร" };
  redirect.mockClear();
  notFound.mockClear();
  requireActor.mockClear();
  retryFor.mockClear();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  documents = { [APP]: { client_id: APP, client_name: "Trip Bot", redirect_uris: [APP_REDIRECT, "https://evil.example/cb"] } };
  fetcher = vi.fn(async (url: string) =>
    new Response(JSON.stringify(documents[url] ?? { client_id: url, client_name: "Claude", redirect_uris: url === CLIENT ? [REDIRECT] : ["http://localhost/callback"] })),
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
  vi.restoreAllMocks();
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

  it("shows a write box, unticked, for each write scope the request asks for, and none when it asks for none (SUC-89)", async () => {
    render(await AuthorizePage(props(query())));
    expect(screen.queryByRole("checkbox")).toBeNull();
    cleanup();
    render(await AuthorizePage(props(query({ scope: "trips:read trips:itinerary trips:money trips:members" }))));
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    expect(boxes.map((box) => box.textContent!.startsWith(t.write.boxes[(["itinerary", "money", "members"] as const)[boxes.indexOf(box)]!].label))).toEqual([true, true, true]);
    cleanup();
    render(await AuthorizePage(props(query({ scope: "trips:read trips:members" }))));
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox").textContent).toContain(t.write.boxes.members.label);
  });

  it("the single write scope of before SUC-89 (trips:write) offers no box: the page is the read-only consent", async () => {
    render(await AuthorizePage(props(query({ scope: "trips:read trips:write" }))));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(t.cannotReadOnly)).toBeTruthy();
    expect(screen.getByRole("button", { name: t.allow })).toBeTruthy();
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

  it("a known app needs no fresh sign-in and stores no request", async () => {
    render(await AuthorizePage(props(query())));
    expect(screen.getByRole("button", { name: t.allow })).toBeTruthy();
    expect(fake.tables("oauth_requests")).toEqual([]);
  });

  it("any other bad parameter gets a page, not a redirect", async () => {
    render(await AuthorizePage(props(query({ code_challenge_method: "plain" }))));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    expect(redirect).not.toHaveBeenCalled();
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe("/oauth/authorize: the refused page (SUC-90, security condition 4)", () => {
  const refusedFor = async (q: Record<string, string | string[] | undefined>) => {
    clearClientMetadataCache();
    warn.mockClear();
    await expect(AuthorizePage(props(q))).rejects.toThrow("notFound");
    return warn.mock.calls;
  };

  it("is the same answer for every reason: notFound (a 404, the segment's not-found page), never a redirect, never a consent page", async () => {
    documents["https://badauth.example/c"] = { client_id: "https://badauth.example/c", redirect_uris: ["https://badauth.example/cb"], token_endpoint_auth_method: "client_secret_basic" };
    documents["https://liar.example/c"] = { client_id: "https://other.example/c", redirect_uris: ["https://liar.example/cb"] };
    const cases: Array<[Record<string, string | undefined>, string | null, string]> = [
      [query({ client_id: undefined }), null, "client_id_shape"],
      [query({ client_id: "http://tripbot.example/c" }), null, "client_id_shape"],
      [query({ client_id: "https://chatgpt.com/share/client.json" }), "chatgpt.com", "known_host_other_path"],
      [query({ client_id: "https://claude.ai./oauth/mcp-client-metadata" }), "claude.ai.", "host_name"],
      [query({ client_id: "https://192.0.2.7/c" }), "192.0.2.7", "host_name"],
      [query({ client_id: "https://localhost/c" }), "localhost", "host_name"],
      [query({ client_id: "https://badauth.example/c", redirect_uri: "https://badauth.example/cb" }), "badauth.example", "document_auth"],
      [query({ client_id: "https://liar.example/c", redirect_uri: "https://liar.example/cb" }), "liar.example", "document_client_id"],
      // A known app's redirect URI its document doesn't list, and an unknown app's on another host though listed.
      [query({ redirect_uri: "https://evil.example/cb" }), "claude.ai", "redirect_uri"],
      [appQuery({ redirect_uri: "https://evil.example/cb" }), "tripbot.example", "redirect_uri"],
      [appQuery({ redirect_uri: "http://localhost:3118/callback" }), "tripbot.example", "redirect_uri"],
    ];
    for (const [q, host, rule] of cases) {
      const logged = await refusedFor(q);
      // The reason goes to the server log only: the host and the rule that failed, nothing else.
      expect(logged, `${host} ${rule}`).toEqual([["oauth authorize refused", { host, rule }]]);
    }
    expect(notFound).toHaveBeenCalledTimes(cases.length);
    expect(redirect).not.toHaveBeenCalled();
    expect(fake.tables("oauth_requests")).toEqual([]);
  });

  it("a host name typed in another script is refused; only the ASCII (xn--) form the server parsed is ever a client", async () => {
    await refusedFor(query({ client_id: "https://bücher.example/oauth/client.json", redirect_uri: "https://bücher.example/cb" }));
    const id = "https://xn--bcher-kva.example/oauth/client.json";
    documents[id] = { client_id: id, client_name: "Bücher", redirect_uris: ["https://xn--bcher-kva.example/cb"] };
    actor = freshNow();
    render(await AuthorizePage(props(query({ client_id: id, redirect_uri: "https://xn--bcher-kva.example/cb" }))));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("xn--bcher-kva.example");
  });

  it("the not-found page names no host and no app, and has no link and no button: no way back to the client", () => {
    const { container } = render(<AuthorizeRefused />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.pageTitle);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(t.refused.title);
    expect(container.textContent).toContain(t.refused.body);
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(container.querySelector("form")).toBeNull();
    expect(container.textContent).not.toMatch(/\.example|claude|chatgpt/i);
  });
});

describe("/oauth/authorize: an unverified app (SUC-90)", () => {
  it("with a LINE sign-in in the last 10 minutes: the unverified consent, named by the server-parsed host, tick empty, no write box", async () => {
    actor = freshNow();
    const { container } = render(await AuthorizePage(props(appQuery({ scope: "trips:read trips:itinerary trips:money trips:members" }))));
    expect(screen.getByText(u.bannerTitle)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    // The client ID's path, from the server-parsed client ID, right under the host (ADR 0007 section 4).
    expect(screen.getByRole("heading", { level: 2 }).nextElementSibling?.textContent).toBe("/oauth/client.json");
    expect(screen.getByText(format(u.callsItself, { name: "Trip Bot" }))).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("button", { name: u.allow }).getAttribute("aria-disabled")).toBe("true");
    // It asked for write: told no, and no write box.
    expect(screen.getByText(u.askedWrite)).toBeTruthy();
    expect(container.querySelector('input[name="write"]')).toBeNull();
    expect(container.querySelector('input[name="box"]')).toBeNull();
    expect(container.textContent).not.toContain(t.write.title);
    expect(container.textContent).toContain(format(u.goesTo, { host: "tripbot.example" }));
    expect(fake.tables("oauth_requests")).toEqual([]);
  });

  it("what the app calls itself is shown cleaned: one line, no direction changes or control characters, cut to 40 characters, never in place of the host", async () => {
    actor = freshNow();
    documents[APP] = { client_id: APP, client_name: `Claude‮\n\tby​ Anthropic \u0007${"x".repeat(200)}`, redirect_uris: [APP_REDIRECT] };
    const { container } = render(await AuthorizePage(props(appQuery())));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    const shown = `Claude by Anthropic ${"x".repeat(20)}`;
    expect(shown).toHaveLength(40);
    expect(screen.getByText(format(u.callsItself, { name: shown }))).toBeTruthy();
    expect(container.textContent).not.toMatch(/[‪-‮⁦-⁩​\u0000-\u001F]/);
    expect(container.textContent).not.toContain("x".repeat(21));
    cleanup();
    // Not text at all: no line, and the host still stands.
    clearClientMetadataCache();
    documents[APP] = { client_id: APP, client_name: { html: "<b>Claude</b>" }, redirect_uris: [APP_REDIRECT] };
    const again = render(await AuthorizePage(props(appQuery())));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    expect(again.container.textContent).not.toContain(u.ownName);
  });

  it("with an older sign-in: the fresh sign-in step, and the way back from LINE names only the request the server stored", async () => {
    for (const stale of [{ userId: ME, name: "แพร" }, { userId: ME, name: "แพร", signedInAt: new Date(Date.now() - 10 * 60_000 - 1000).toISOString() }]) {
      actor = stale;
      fake = fakeTablesDb();
      const { container } = render(await AuthorizePage(props(appQuery())));
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(getStrings().reauth.title);
      expect(container.textContent).toContain(format(u.freshBody, { host: "tripbot.example" }));
      expect(screen.queryByRole("button", { name: u.allow })).toBeNull();
      expect(screen.queryByRole("checkbox")).toBeNull();

      const rows = fake.tables("oauth_requests");
      expect(rows).toEqual([expect.objectContaining({ userId: ME, $id: expect.stringMatching(/^ar-[0-9a-f]{33}$/) })]);
      expect(JSON.parse(rows[0]!.params as string)).toEqual(appQuery());
      const back = `/oauth/authorize?request=${rows[0]!.$id}`;
      const start = `/auth/line/start?${new URLSearchParams({ returnTo: back, fresh: "1" })}`;
      const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
      expect(hrefs).toContain(start);
      // Nothing of the request itself travels through LINE and back.
      for (const href of hrefs) expect(href).not.toMatch(/tripbot|client_id|redirect_uri|code_challenge/);
      expect(retryFor).toHaveBeenLastCalledWith(back);
      cleanup();
    }
  });

  it("back from LINE: `request` reads the stored row for this person, and everything else in the URL is ignored", async () => {
    const id = await storeAuthorizationRequest.execute({ actor: { userId: ME, name: "แพร" }, db: fake.db }, { params: appQuery() });
    actor = freshNow();
    // The URL also carries another client, another redirect URI and a wider scope: none of it is read.
    render(await AuthorizePage(props({ ...query({ scope: "trips:read trips:money", redirect_uri: "https://evil.example/cb" }), request: id })));
    expect(requireActor).toHaveBeenCalledWith(`/oauth/authorize?request=${id}`);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(u.askedWrite)).toBeNull();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("a `request` that is someone else's, expired, made up or not an ID opens nothing of theirs", async () => {
    const id = await storeAuthorizationRequest.execute({ actor: { userId: OTHER, name: "x" }, db: fake.db }, { params: appQuery() });
    actor = freshNow();
    render(await AuthorizePage(props({ request: id })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    cleanup();
    render(await AuthorizePage(props({ request: `ar-${"0".repeat(33)}` })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    cleanup();
    const mine = await storeAuthorizationRequest.execute({ actor: { userId: ME, name: "แพร" }, db: fake.db }, { params: appQuery() });
    fake.tables("oauth_requests").find((r) => r.$id === mine)!.expiresAt = new Date(Date.now() - 1000).toISOString();
    render(await AuthorizePage(props({ request: mine })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    cleanup();
    // Not an ID: the parameter is ignored, and the URL's own request is checked as usual.
    render(await AuthorizePage(props({ ...appQuery(), request: "https://evil.example/next" })));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    expect(screen.queryAllByRole("link").map((a) => a.getAttribute("href")).join(" ")).not.toContain("evil.example");
  });

  it("with 3 unverified apps connected: the limit page, with no tick and no Allow, even right after a fresh sign-in", async () => {
    actor = freshNow();
    for (let n = 0; n < 3; n++) {
      fake.tables("claude_grants").push({
        $id: `${n}`.padEnd(32, "a"),
        $createdAt: new Date().toISOString(),
        userId: ME,
        clientId: `https://app${n}.example/c`,
        scope: "trips:read",
        resource: "https://trippuan.vercel.app/api/mcp",
        lastUsedAt: new Date().toISOString(),
        tier: "unknown",
      });
    }
    const { container } = render(await AuthorizePage(props(appQuery())));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("tripbot.example");
    expect(screen.getByText(u.limitTitle)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: u.allow })).toBeNull();
    expect(container.textContent).not.toContain(u.allow);
    expect(screen.getByRole("link", { name: u.openApps }).getAttribute("href")).toBe("/account/claude");
    cleanup();
    // Someone else's three don't count against me.
    for (const row of fake.tables("claude_grants")) row.userId = OTHER;
    render(await AuthorizePage(props(appQuery())));
    expect(screen.getByRole("button", { name: u.allow })).toBeTruthy();
  });
});
