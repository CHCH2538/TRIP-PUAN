import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
const denyRedirect = vi.fn();
vi.mock("@/server/data/claude-grants", () => ({ allowClaude: { name: "allowClaude" }, denyRedirect: (p: unknown, userId: string) => denyRedirect(p, userId) }));
vi.mock("@/server/data/oauth-requests", () => ({ storeAuthorizationRequest: { name: "storeAuthorizationRequest" } }));
const getActor = vi.fn<() => Promise<{ userId: string; name: string } | null>>(async () => ({ userId: "U1", name: "Guy" }));
vi.mock("@/server/auth/session", () => ({ getActor: () => getActor() }));

const { allowAction, denyAction } = await import("./actions");

const form = (entries: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  denyRedirect.mockReset();
  redirect.mockClear();
});

describe("allowAction (SUC-29)", () => {
  it("hands the bound parameters and only the ticked boxes to allowClaude, then redirects to its URL", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "https://claude.ai/api/mcp/auth_callback?code=c&state=s&iss=i" });
    const sent = form({ userId: "U2", scope: "trips:members", write: "on" });
    sent.append("box", "money");
    sent.append("box", "itinerary");
    await expect(allowAction({ state: "s" }, null, sent)).rejects.toThrow("redirect https://claude.ai/api/mcp/auth_callback?code=c");
    expect(runAction).toHaveBeenCalledWith({ name: "allowClaude" }, { params: { state: "s" }, boxes: ["money", "itinerary"], trust: false });
  });

  it("the single write box of before SUC-89 (`write=on`) ticks nothing", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "https://claude.ai/api/mcp/auth_callback?code=c" });
    await expect(allowAction({ state: "s" }, null, form({ write: "on" }))).rejects.toThrow("redirect");
    expect(runAction).toHaveBeenCalledWith({ name: "allowClaude" }, { params: { state: "s" }, boxes: [], trust: false });
  });

  it("reads the trust tick from the form only as `trust=on` (SUC-90): anything else is unticked", async () => {
    for (const [entries, trust] of [[{ trust: "on" }, true], [{ trust: "true" }, false], [{ trust: "1" }, false], [{}, false]] as const) {
      runAction.mockReset();
      runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "trust", code: "required" }] });
      await allowAction({ state: "s" }, null, form(entries));
      expect(runAction).toHaveBeenCalledWith({ name: "allowClaude" }, { params: { state: "s" }, boxes: [], trust });
    }
  });

  it("an Allow refused only for an old sign-in stores the request and goes back to it by its ID, never to an address from the form", async () => {
    const reauth = { ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] };
    runAction.mockResolvedValueOnce(reauth).mockResolvedValueOnce({ ok: true, data: `ar-${"a".repeat(33)}` });
    await expect(allowAction({ state: "s" }, null, form({ trust: "on", returnTo: "https://evil.example", request: "ar-x" }))).rejects.toThrow(
      `redirect /oauth/authorize?request=ar-${"a".repeat(33)}`,
    );
    expect(runAction).toHaveBeenLastCalledWith({ name: "storeAuthorizationRequest" }, { params: { state: "s" } });
    expect(redirect).toHaveBeenCalledTimes(1);
    // The request could not be stored: the refusal goes back to the page, and nothing redirects.
    redirect.mockClear();
    runAction.mockResolvedValueOnce(reauth).mockResolvedValueOnce({ ok: false, error: "rate_limited" });
    await expect(allowAction({ state: "s" }, null, form({ trust: "on" }))).resolves.toEqual(reauth);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns a refusal to the page and redirects nowhere", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "request", code: "redirect_uri" }] });
    await expect(allowAction({}, null, form())).resolves.toEqual({ ok: false, error: "invalid", issues: [{ path: "request", code: "redirect_uri" }] });
    expect(runAction).toHaveBeenCalledWith({ name: "allowClaude" }, { params: {}, boxes: [], trust: false });
    expect(runAction).toHaveBeenCalledTimes(1);
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("denyAction (SUC-29)", () => {
  it("redirects to the checked access_denied URL", async () => {
    denyRedirect.mockResolvedValueOnce("https://claude.ai/api/mcp/auth_callback?error=access_denied");
    await expect(denyAction({ state: "s" })).rejects.toThrow("redirect https://claude.ai/api/mcp/auth_callback?error=access_denied");
    // The server fetch behind it is counted against the person who is signed in.
    expect(denyRedirect).toHaveBeenCalledWith({ state: "s" }, "U1");
  });

  it("never redirects for a request that fails the check, or for garbage", async () => {
    denyRedirect.mockResolvedValueOnce(null);
    await expect(denyAction({ redirect_uri: "https://evil.example" })).resolves.toMatchObject({ ok: false });
    await expect(denyAction(null)).resolves.toMatchObject({ ok: false });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("needs a signed-in person: signed out, it checks nothing and redirects nowhere", async () => {
    getActor.mockResolvedValueOnce(null);
    denyRedirect.mockResolvedValueOnce("https://claude.ai/api/mcp/auth_callback?error=access_denied");
    await expect(denyAction({ state: "s" })).resolves.toEqual({ ok: false, error: "forbidden" });
    expect(denyRedirect).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
