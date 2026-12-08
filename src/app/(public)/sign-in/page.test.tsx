import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageSwitch } from "@/components/tp/language-switch";
import type { Actor } from "@/server/data/mutation";
import type { Locale } from "@/strings/locale";
import { setLocaleAction } from "../../locale-action";
import { LiffSignInStep } from "./_components/liff-sign-in-step";
import { SignInScene } from "./_components/sign-in-scene";

// The request as the page sees it: its user agent, the session, and where a redirect would go.
let userAgent: string | null;
let actor: Actor | null;
let localeCookie: string | undefined;
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { url });
});

vi.mock("next/headers", () => ({
  headers: async () => new Headers(userAgent ? { "user-agent": userAgent } : {}),
  cookies: async () => ({ get: (name: string) => (name === "tp_locale" && localeCookie ? { name, value: localeCookie } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("@/server/auth/session", () => ({ getActor: async () => actor }));
vi.mock("./_components/liff-sign-in-step", () => ({ LiffSignInStep: () => null }));
vi.mock("./_components/sign-in-scene", () => ({ SignInScene: () => null }));

const { default: SignInPage, generateMetadata } = await import("./page");

const LINE_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.20.0";
const SAFARI_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Safari/604.1";
const START = "/auth/line/start?returnTo=%2Fjoin%2Fk7q2";
/** SUC-30: the language switch, on dark, under the tagline; the page passes it to the scene. */
const SWITCH = (current: Locale = "th") => <LanguageSwitch current={current} action={setLocaleAction} tone="onDark" />;

const ON = { LIFF_SIGN_IN: "on", NEXT_PUBLIC_LIFF_ID: "1650000000-AbCd1234", LINE_LOGIN_CHANNEL_ID: "1650000000", LINE_LOGIN_CHANNEL_SECRET: "fake-secret" };
const stubEnv = (env: Record<string, string | undefined>) => {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
};

/** The page's result: the element it renders, or where it redirected. */
async function open(params: Record<string, string> = {}) {
  try {
    return { element: await SignInPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ returnTo: "/join/k7q2", ...params }) } as never) };
  } catch (error) {
    return { redirectedTo: (error as { url?: string }).url };
  }
}

beforeEach(() => {
  userAgent = LINE_UA;
  actor = null;
  localeCookie = undefined;
  stubEnv(ON);
});
afterEach(() => vi.unstubAllEnvs());

describe("sign-in page, LIFF_SIGN_IN off: exactly today's page (SUC-44)", () => {
  beforeEach(() => vi.stubEnv("LIFF_SIGN_IN", ""));

  it("inside LINE: straight to the redirect sign-in", async () => {
    expect(await open()).toEqual({ redirectedTo: START });
  });

  it("elsewhere, or after a failed attempt: the sign-in screen alone", async () => {
    userAgent = SAFARI_UA;
    expect(await open()).toEqual({ element: <SignInScene error={null} startUrl={START} languageSwitch={SWITCH()} /> });
    userAgent = LINE_UA;
    expect(await open({ error: "failed" })).toEqual({ element: <SignInScene error="failed" startUrl={START} languageSwitch={SWITCH()} /> });
  });

  it.each([
    ["the LIFF ID is on another channel", { NEXT_PUBLIC_LIFF_ID: "1659999999-AbCd1234" }],
    ["there is no LIFF ID", { NEXT_PUBLIC_LIFF_ID: "" }],
  ])("counts as off when %s", async (_case, env) => {
    stubEnv({ ...ON, ...env });
    expect(await open()).toEqual({ redirectedTo: START });
  });
});

describe("sign-in page, LIFF_SIGN_IN on", () => {
  it("inside LINE: the usual screen, its button on the redirect sign-in, with the LIFF step on top", async () => {
    expect(await open()).toEqual({
      element: (
        <>
          <SignInScene error={null} startUrl={START} languageSwitch={SWITCH()} />
          <LiffSignInStep startUrl={START} returnTo="/join/k7q2" />
        </>
      ),
    });
  });

  it("returnTo is made safe before the step sees it", async () => {
    const { element } = await open({ returnTo: "https://evil.example" });
    expect(element).toEqual(
      <>
        <SignInScene error={null} startUrl="/auth/line/start?returnTo=%2F" languageSwitch={SWITCH()} />
        <LiffSignInStep startUrl="/auth/line/start?returnTo=%2F" returnTo="/" />
      </>,
    );
  });

  it("outside LINE, or after a failed attempt: no LIFF step, as today", async () => {
    userAgent = SAFARI_UA;
    expect(await open()).toEqual({ element: <SignInScene error={null} startUrl={START} languageSwitch={SWITCH()} /> });
    userAgent = LINE_UA;
    expect(await open({ error: "cancelled" })).toEqual({ element: <SignInScene error="cancelled" startUrl={START} languageSwitch={SWITCH()} /> });
  });

  it("the switch shows the reader's language (SUC-30): English from tp_locale, inside LINE and out", async () => {
    localeCookie = "en";
    expect(await open({ error: "cancelled" })).toEqual({ element: <SignInScene error="cancelled" startUrl={START} languageSwitch={SWITCH("en")} /> });
    const { element } = await open();
    expect(element).toEqual(
      <>
        <SignInScene error={null} startUrl={START} languageSwitch={SWITCH("en")} />
        <LiffSignInStep startUrl={START} returnTo="/join/k7q2" />
      </>,
    );
  });

  it("already signed in: on to returnTo, as today", async () => {
    actor = { userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" };
    expect(await open()).toEqual({ redirectedTo: "/join/k7q2" });
  });
});

describe("sign-in page link preview (SUC-80): LINE's crawler is signed out and lands here", () => {
  const metadata = (returnTo: unknown) => generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({ returnTo }) } as never);
  beforeEach(() => vi.stubEnv("APP_ORIGIN", "https://trippuan.example"));

  it("the tab title stays; the preview's words come from the kind of link, and no part of the link is repeated", async () => {
    const tags = await metadata("/join/k7q2");
    expect(tags.title).toBe("เข้าสู่ระบบ");
    expect(tags.openGraph).toMatchObject({ title: "มีคนชวนคุณเข้าทริป", url: "https://trippuan.example/" });
    expect(tags.twitter).toMatchObject({ title: "มีคนชวนคุณเข้าทริป" });
    expect(JSON.stringify(tags)).not.toContain("k7q2");
  });

  it.each([
    ["another site's link", "https://evil.example/join/k7q2"],
    ["a repeated returnTo", ["/join/k7q2", "/trips/t1/settlement"]],
    ["no returnTo", undefined],
  ])("%s gets the home words", async (_case, returnTo) => {
    const tags = await metadata(returnTo);
    expect(tags.openGraph).toMatchObject({ title: "ทริปป่วน" });
    expect(JSON.stringify(tags)).not.toContain("k7q2");
  });

  it("in the reader's language (SUC-30)", async () => {
    localeCookie = "en";
    expect((await metadata("/trips/t1/settlement")).openGraph).toMatchObject({ title: "Trip settle-up", locale: "en_US" });
  });
});

describe("sign-in page and search engines (SUC-94): a sign-in page that carries a return address is never listed", () => {
  const metadata = (returnTo: unknown) => generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({ returnTo }) } as never);
  const NO_INDEX = { index: false, follow: false };
  beforeEach(() => vi.stubEnv("APP_ORIGIN", "https://trippuan.example"));

  it.each([
    ["no returnTo", undefined],
    ['returnTo "/"', "/"],
    ["another site's link, which counts as “/”", "https://evil.example/join/k7q2"],
    ["a repeated returnTo, which counts as “/”", ["/join/k7q2", "/trips/t1"]],
    ["a return to the sign-in page itself, which counts as “/”", "/sign-in?returnTo=%2Fjoin%2Fk7q2"],
  ])("plain sign-in stays listable: %s", async (_case, returnTo) => {
    expect((await metadata(returnTo)).robots).toBeUndefined();
  });

  it.each([
    ["a Trip", "/trips/t1"],
    ["a Collection", "/trips/t1/collections/c1/pay"],
    ["the home page with a query", "/?from=line"],
    ["Create trip", "/trips/new"],
  ])("noindex, nofollow with a return address: %s", async (_case, returnTo) => {
    expect((await metadata(returnTo)).robots).toEqual(NO_INDEX);
  });

  it("an Invite link's sign-in page is noindex, and its token is in no tag", async () => {
    const token = "Zk3vN8qLw2Xy7BfRt5HsJc9PdUa4MgE_";
    const tags = await metadata(`/join/${token}`);
    expect(tags.robots).toEqual(NO_INDEX);
    expect(tags.openGraph).toMatchObject({ title: "มีคนชวนคุณเข้าทริป", url: "https://trippuan.example/" });
    expect(JSON.stringify(tags)).not.toContain(token);
    expect(JSON.stringify(tags)).not.toContain("/join/");
  });
});
