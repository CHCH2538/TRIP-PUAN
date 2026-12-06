import { beforeEach, describe, expect, it, vi } from "vitest";

let cookie: string | undefined;
let userAgent: string | null;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "tp_fresh_not_proven" && cookie ? { value: cookie } : undefined) }),
  headers: async () => ({ get: (name: string) => (name === "user-agent" ? userAgent : null) }),
}));

const { freshSignInRetryFor } = await import("./fresh-sign-in-retry");

const IN_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const passwordRoute = (screen: string) => `/auth/line/start?${new URLSearchParams({ returnTo: screen, fresh: "password" })}`;

beforeEach(() => {
  cookie = undefined;
  userAgent = SAFARI;
});

describe("freshSignInRetryFor: which gate panel shows (SUC-62; display only, never proof)", () => {
  it("a phone's first try is the one-tap panel (nothing extra)", async () => {
    expect(await freshSignInRetryFor("/account/promptpay")).toBeUndefined();
    userAgent = IN_LINE;
    expect(await freshSignInRetryFor("/account/promptpay")).toBeUndefined();
  });

  it("after an unproven try on a phone, the fallback panel with the password route back to the same screen", async () => {
    cookie = "1";
    expect(await freshSignInRetryFor("/trips/t1/promptpay?from=settings")).toEqual({
      panel: "fallback",
      passwordUrl: passwordRoute("/trips/t1/promptpay?from=settings"),
    });
    userAgent = IN_LINE;
    expect(await freshSignInRetryFor("/account")).toEqual({ panel: "fallback", passwordUrl: passwordRoute("/account") });
  });

  it("a computer always gets the desktop panel, which leads with the QR code (the password route)", async () => {
    userAgent = DESKTOP;
    expect(await freshSignInRetryFor("/account")).toEqual({ panel: "desktop", passwordUrl: passwordRoute("/account") });
    cookie = "1";
    expect(await freshSignInRetryFor("/account")).toEqual({ panel: "desktop", passwordUrl: passwordRoute("/account") });
  });

  it("only the callback's cookie value counts, and the route never leaves our site", async () => {
    cookie = "anything-else";
    expect(await freshSignInRetryFor("/account/promptpay")).toBeUndefined();
    cookie = "1";
    for (const screen of ["//evil.example/x", "https://evil.example/", "/\\evil.example"]) {
      expect((await freshSignInRetryFor(screen))!.passwordUrl).toBe(passwordRoute("/"));
    }
  });
});
