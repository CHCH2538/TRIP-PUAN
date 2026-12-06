import { describe, expect, it } from "vitest";
import { InvalidInputError } from "../data/mutation";
import {
  clientKindOf,
  FRESH_SIGN_IN_MINUTES,
  freshSignInHref,
  freshSignInPasswordHref,
  isFreshSignIn,
  needsFreshSignIn,
  provesFreshLogin,
  requireFreshSignIn,
} from "./fresh-sign-in";
import { safeReturnTo } from "./return-to";

const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const signedIn = (minutesAgo: number) => ({
  userId: "U0123456789abcdef0123456789abcdef",
  name: "ต้น",
  signedInAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

describe("isFreshSignIn (SUC-48)", () => {
  it("is fresh for a LINE sign-in under 10 minutes old, stale from 10 minutes", () => {
    expect(FRESH_SIGN_IN_MINUTES).toBe(10);
    expect(isFreshSignIn(signedIn(0), NOW)).toBe(true);
    expect(isFreshSignIn(signedIn(9), NOW)).toBe(true);
    expect(isFreshSignIn(signedIn(10), NOW)).toBe(false);
    expect(isFreshSignIn(signedIn(11), NOW)).toBe(false);
  });

  it("is never fresh without a sign-in time (the bot, a connection) or a person", () => {
    expect(isFreshSignIn({ userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" }, NOW)).toBe(false);
    expect(isFreshSignIn({ userId: "U0123456789abcdef0123456789abcdef", name: "ต้น", signedInAt: "not a date" }, NOW)).toBe(false);
    expect(isFreshSignIn(null, NOW)).toBe(false);
  });
});

describe("requireFreshSignIn", () => {
  it("passes a fresh sign-in and refuses a stale one with the reauth code, naming the change", () => {
    expect(() => requireFreshSignIn(signedIn(9), "changeReceivingAccount", NOW)).not.toThrow();
    const error = (() => {
      try {
        requireFreshSignIn(signedIn(11), "changeReceivingAccount", NOW);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(InvalidInputError);
    expect((error as InvalidInputError).message).toContain("changeReceivingAccount");
    expect((error as InvalidInputError).issues).toEqual([{ path: "signIn", code: "reauth" }]);
  });
});

describe("needsFreshSignIn", () => {
  it("spots the reauth refusal in an action result, and nothing else", () => {
    expect(needsFreshSignIn({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] })).toBe(true);
    expect(needsFreshSignIn({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "same" }] })).toBe(false);
    expect(needsFreshSignIn({ ok: false, error: "forbidden" })).toBe(false);
    expect(needsFreshSignIn({ ok: true, data: undefined })).toBe(false);
  });
});

describe("freshSignInHref and freshSignInPasswordHref (SUC-62)", () => {
  const returnToOf = (href: string) => new URL(href, "https://trippuan.example").searchParams.get("returnTo");

  it("the one-tap try goes to the LINE start route as fresh=1, and comes back to the same screen", () => {
    const href = freshSignInHref("/trips/t1/promptpay?from=settings");
    const url = new URL(href, "https://trippuan.example");
    expect(url.pathname).toBe("/auth/line/start");
    expect(url.searchParams.get("fresh")).toBe("1");
    // What /start and the callback do with it: still the same on-site screen.
    expect(safeReturnTo(returnToOf(href))).toBe("/trips/t1/promptpay?from=settings");
  });

  it("the password route is the same start route as fresh=password", () => {
    const url = new URL(freshSignInPasswordHref("/account/promptpay"), "https://trippuan.example");
    expect(url.pathname).toBe("/auth/line/start");
    expect(url.searchParams.get("fresh")).toBe("password");
    expect(url.searchParams.get("returnTo")).toBe("/account/promptpay");
  });

  it.each(["https://evil.example/x", "//evil.example/x", "/\\evil.example", "/sign-in?returnTo=//evil.example"])(
    "never carries an off-site or looping returnTo: %s",
    (unsafe) => {
      expect(returnToOf(freshSignInHref(unsafe))).toBe("/");
      expect(returnToOf(freshSignInPasswordHref(unsafe))).toBe("/");
    },
  );
});

describe("provesFreshLogin (SUC-59, SUC-62 security criteria)", () => {
  const TON = "U0123456789abcdef0123456789abcdef";
  const OTHER = "Ufedcba9876543210fedcba9876543210";
  const login = (...amr: string[]) => ({ lineUserId: TON, amr });

  it("is true for a fresh request saved for this same LINE user, with lineautologin, pwd, lineqr or mfa", () => {
    for (const method of ["lineautologin", "pwd", "lineqr", "mfa"]) expect(provesFreshLogin(TON, login(method))).toBe(true);
    expect(provesFreshLogin(TON, login("linesso", "lineautologin"))).toBe(true);
  });

  it("is never true for single sign-on, no method, or any other value", () => {
    expect(provesFreshLogin(TON, login("linesso"))).toBe(false);
    expect(provesFreshLogin(TON, login())).toBe(false);
    expect(provesFreshLogin(TON, login("something", "PWD", "lineAutoLogin"))).toBe(false);
  });

  it("is never true for another LINE user than the one /start saved, whatever the method", () => {
    expect(provesFreshLogin(OTHER, login("lineautologin"))).toBe(false);
    expect(provesFreshLogin(OTHER, login("pwd"))).toBe(false);
  });

  it("is never true for a request that wasn't fresh (nothing saved)", () => {
    expect(provesFreshLogin(null, login("lineautologin"))).toBe(false);
    expect(provesFreshLogin(null, login("pwd"))).toBe(false);
  });
});

describe("clientKindOf (display and the SUC-62 device log only; never proof)", () => {
  it.each([
    ["line-ios", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0"],
    ["line-android", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 Line/14.20.0/IAB"],
    ["safari", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"],
    ["chrome", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1"],
    ["chrome", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36"],
    ["desktop", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"],
    ["desktop", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0"],
    ["other", "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36"],
    ["other", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15"],
  ])("%s for %s", (kind, userAgent) => {
    expect(clientKindOf(userAgent)).toBe(kind);
  });

  it("is other with no user agent", () => {
    expect(clientKindOf(null)).toBe("other");
    expect(clientKindOf("")).toBe("other");
  });
});
