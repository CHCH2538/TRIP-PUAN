// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/account" }));
// Signed in with LINE `signedInMinutesAgo` minutes ago (SUC-59: deleting needs under 10, proven).
let signedInMinutesAgo = 11;
vi.mock("@/server/auth/session", () => ({
  requireActor: async () => ({ userId: "U1", name: "แพร", signedInAt: new Date(Date.now() - signedInMinutesAgo * 60_000).toISOString() }),
}));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
vi.mock("@/server/data/account-delete", () => ({ getDeleteBlockersFor: async () => [] }));
vi.mock("./actions", () => ({ deleteAccountAction: vi.fn() }));
vi.mock("@/app/locale-action", () => ({ setLocaleAction: vi.fn() }));

// SUC-59 safety net: the callback's cookie after an unproven forced login, and the browser it came from.
let notProvenCookie: string | undefined;
let userAgent = "";
const IN_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "tp_fresh_not_proven" && notProvenCookie ? { value: notProvenCookie } : undefined) }),
  headers: async () => ({ get: (name: string) => (name === "user-agent" ? userAgent : null) }),
}));
vi.mock("@/server/env", async (original) => ({
  ...(await original<typeof import("@/server/env")>()),
  readAppOriginEnv: () => ({ APP_ORIGIN: "https://trippuan.example" }),
}));

const { default: AccountPage } = await import("./page");
const props = (query: Record<string, string> = {}) => ({ searchParams: Promise.resolve(query) }) as PageProps<"/account">;
const s = getStrings().reauth;

afterEach(() => {
  cleanup();
  signedInMinutesAgo = 11;
  notProvenCookie = undefined;
  userAgent = "";
});

describe("Account page: deleting needs a fresh sign-in (SUC-54, SUC-59)", () => {
  it("asks for a fresh LINE sign-in, coming back to the delete sheet", async () => {
    render(await AccountPage(props({ delete: "1" })));
    const start = new URL(screen.getByRole("link", { name: s.button }).getAttribute("href")!, "https://trippuan.example");
    expect(start.pathname).toBe("/auth/line/start");
    expect(start.searchParams.get("returnTo")).toBe("/account?delete=1");
  });

  it("after an unproven one-tap try, the fallback panel: the password route back to the delete sheet (SUC-62)", async () => {
    notProvenCookie = "1";
    userAgent = IN_LINE;
    render(await AccountPage(props({ delete: "1" })));
    expect(screen.getByText(s.fallback.title)).toBeTruthy();
    const start = new URL(screen.getByRole("link", { name: s.fallback.button }).getAttribute("href")!, "https://trippuan.example");
    expect(start.pathname).toBe("/auth/line/start");
    expect(start.searchParams.get("fresh")).toBe("password");
    expect(start.searchParams.get("returnTo")).toBe("/account?delete=1");
    expect(screen.queryByRole("link", { name: s.button })).toBeNull();
  });
});

describe("Account page: the way in to Claude connections (SUC-63)", () => {
  it.each([
    ["on the website", ""],
    ["inside LINE", IN_LINE],
  ])("links to /account/claude %s", async (_where, ua) => {
    userAgent = ua;
    render(await AccountPage(props()));
    const row = screen.getByRole("link", { name: new RegExp(getStrings().claudeConnection.settings.title) });
    expect(row.getAttribute("href")).toBe("/account/claude");
  });
});
