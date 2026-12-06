import { NextRequest } from "next/server";
import { getRedirectUrl, getRewrittenUrl, isRewrite } from "next/experimental/testing/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";
import { inviteLinkUrl } from "./server/data/invite-token";
import { appLinks } from "./server/line/links";

// SUC-44 PR 2 (ADR 0005, Links): how an Invite link opens, from the link builder to the proxy.
// Obviously fake values only (the repo is public).
const CHANNEL = "1650000000";
const LIFF_ID = `${CHANNEL}-AbCd1234`;
const ORIGIN = "https://trippuan.example";
const TOKEN = "K7Q2abcdefghijklmnopqrstuvwxyz_-";
const IN_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/15.2.0 LIFF";
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const ENV = { APP_ORIGIN: ORIGIN, NEXT_PUBLIC_LIFF_ID: LIFF_ID, LINE_LOGIN_CHANNEL_ID: CHANNEL, LINE_LOGIN_CHANNEL_SECRET: "fake-secret" };

const request = (url: string, userAgent: string, cookie?: string) =>
  new NextRequest(url, { headers: { "user-agent": userAgent, ...(cookie ? { cookie } : {}) } });

/** What LINE opens for https://liff.line.me/<LIFF ID>/<path>: the endpoint, the site root, with liff.state=/<path>. */
const whatLineOpens = (liffUrl: string): string => {
  const { pathname } = new URL(liffUrl);
  const prefix = `/${LIFF_ID}`;
  expect(pathname.startsWith(`${prefix}/`)).toBe(true);
  return `${ORIGIN}/?liff.state=${encodeURIComponent(pathname.slice(prefix.length))}`;
};

const switchOn = () => {
  for (const [key, value] of Object.entries({ ...ENV, LIFF_SIGN_IN: "on" })) vi.stubEnv(key, value);
};

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
  vi.stubEnv("LIFF_SIGN_IN", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("an Invite link made with the switch on", () => {
  beforeEach(switchOn);

  it("is the LIFF URL, which LINE opens at the endpoint with liff.state=/join/<token>", () => {
    const link = inviteLinkUrl(TOKEN);
    expect(link).toBe(`https://liff.line.me/${LIFF_ID}/join/${TOKEN}`);
    expect(whatLineOpens(link)).toBe(`${ORIGIN}/?liff.state=%2Fjoin%2F${TOKEN}`);
  });

  it("inside LINE: the endpoint serves the client entry, which starts LIFF and goes on to /join/<token>", () => {
    const response = proxy(request(whatLineOpens(inviteLinkUrl(TOKEN)), IN_LINE));
    expect(isRewrite(response)).toBe(true);
    expect(new URL(getRewrittenUrl(response)!).pathname).toBe("/liff-endpoint");
  });

  it("outside LINE: straight to /join/<token>, then a signed-out friend gets today's sign-in, back to the join screen", () => {
    const toJoin = proxy(request(whatLineOpens(inviteLinkUrl(TOKEN)), BROWSER));
    expect(getRedirectUrl(toJoin)).toBe(`${ORIGIN}/join/${TOKEN}`);
    const toSignIn = new URL(getRedirectUrl(proxy(request(`${ORIGIN}/join/${TOKEN}`, BROWSER)))!);
    expect(toSignIn.pathname).toBe("/sign-in");
    expect(toSignIn.searchParams.get("returnTo")).toBe(`/join/${TOKEN}`);
  });
});

describe("an Invite link sent before the switch was on (APP_ORIGIN/join/<token>)", () => {
  it.each([
    ["off", () => {}],
    ["on", switchOn],
  ])("still opens the old way with the switch %s: signed out, sign in and back; signed in, the join screen", (_case, set) => {
    set();
    const old = `${ORIGIN}/join/${TOKEN}`;
    const signedOut = new URL(getRedirectUrl(proxy(request(old, IN_LINE)))!);
    expect(signedOut.pathname).toBe("/sign-in");
    expect(signedOut.searchParams.get("returnTo")).toBe(`/join/${TOKEN}`);
    const signedIn = proxy(request(old, IN_LINE, "tp_session=fake"));
    expect(getRedirectUrl(signedIn)).toBeNull();
    expect(isRewrite(signedIn)).toBe(false);
  });
});

describe("bot links (appLinks) don't follow the switch (ADR 0005)", () => {
  it("are the same with the switch off and on: the LIFF URL whenever a LIFF ID is set, else the website", () => {
    const build = () => [appLinks({ liffId: LIFF_ID, origin: ORIGIN }), appLinks({ liffId: undefined, origin: ORIGIN })] as const;
    const sample = ([liff, web]: ReturnType<typeof build>) => [liff.trip("t1"), liff.signIn(`/join/${TOKEN}`), web.trip("t1"), web.pay("t1", "c1")];
    const off = sample(build());
    switchOn();
    expect(sample(build())).toEqual(off);
    expect(off).toEqual([
      `https://liff.line.me/${LIFF_ID}/trips/t1`,
      `https://liff.line.me/${LIFF_ID}/sign-in?returnTo=%2Fjoin%2F${TOKEN}`,
      `${ORIGIN}/trips/t1`,
      `${ORIGIN}/trips/t1/collections/c1/pay`,
    ]);
  });
});
