import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import type { Actor } from "../data/mutation";
import { LineAuthError, type LineProfile, type VerifiedLineLogin } from "./line";
import { liffSignInChannel, signInWithLiffToken, type LiffSignInDeps } from "./liff-sign-in";

// Obviously fake values only (the repo is public).
const CHANNEL = "1650000000";
const ON: Record<string, string | undefined> = { LIFF_SIGN_IN: "on", NEXT_PUBLIC_LIFF_ID: `${CHANNEL}-AbCd1234`, LINE_LOGIN_CHANNEL_ID: CHANNEL, LINE_LOGIN_CHANNEL_SECRET: "fake-secret" };
const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const TOKEN = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJVMDEyMyJ9.c2lnbmF0dXJl";
const NOW = new Date("2026-12-05T12:00:00.000Z");
const LINE_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.20.0";

const verified = (overrides: Partial<VerifiedLineLogin> = {}): VerifiedLineLogin => ({
  profile: { lineUserId: TON, displayName: "ต้น", pictureUrl: null },
  // A LIFF token may say pwd: it still never makes a fresh session (SUC-59).
  amr: ["pwd"],
  issuedAt: new Date(NOW.getTime() - 5_000),
  expiresAt: new Date(NOW.getTime() + 55 * 60_000),
  ...overrides,
});

let fake: ReturnType<typeof fakeTablesDb>;
let actor: Actor | null;
let sessions: { profile: LineProfile; options: { fresh: boolean } }[];
let verify: ReturnType<typeof vi.fn<LiffSignInDeps["verify"]>>;
let warn: { mock: { calls: unknown[][] } };

const deps = (env: Record<string, string | undefined> = ON): LiffSignInDeps => ({
  db: fake.db,
  env,
  verify,
  currentActor: async () => actor,
  startSession: async (profile, options) => {
    sessions.push({ profile, options });
  },
});

const sameOrigin = (more: Record<string, string> = {}) =>
  new Headers({ origin: "https://trippuan.vercel.app", host: "trippuan.vercel.app", "user-agent": LINE_UA, "x-real-ip": "203.0.113.7", ...more });

const signIn = (input: { idToken?: unknown; returnTo?: unknown; headers?: Headers } = {}, env = ON) =>
  signInWithLiffToken({ idToken: TOKEN, returnTo: "/join/k7q2", headers: sameOrigin(), ...input }, deps(env));

/** The refusal reasons logged so far, in order. */
const refusals = () => warn.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith("LIFF sign-in refused"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fake = fakeTablesDb();
  actor = null;
  sessions = [];
  verify = vi.fn<LiffSignInDeps["verify"]>(async () => verified());
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

describe("the switch (ADR 0005)", () => {
  it("is on only for exactly `on`, a well-formed LIFF ID, and that LIFF ID on our LINE Login channel", () => {
    expect(liffSignInChannel(ON)).toBe(CHANNEL);
    expect(liffSignInChannel({ ...ON, LINE_LOGIN_CHANNEL_ID: ` ${CHANNEL}\n` })).toBe(CHANNEL);
    expect(liffSignInChannel({ ...ON, LIFF_SIGN_IN: undefined })).toBeNull();
    expect(liffSignInChannel({ ...ON, LIFF_SIGN_IN: "ON" })).toBeNull();
    expect(liffSignInChannel({ ...ON, LIFF_SIGN_IN: "true" })).toBeNull();
    expect(liffSignInChannel({ ...ON, NEXT_PUBLIC_LIFF_ID: "" })).toBeNull();
    expect(liffSignInChannel({ ...ON, NEXT_PUBLIC_LIFF_ID: "not-a-liff-id" })).toBeNull();
    expect(liffSignInChannel({ ...ON, NEXT_PUBLIC_LIFF_ID: "1659999999-AbCd1234" })).toBeNull();
    expect(liffSignInChannel({ ...ON, LINE_LOGIN_CHANNEL_ID: undefined })).toBeNull();
  });

  it("off: the endpoint refuses before anything else, and nothing reaches LINE", async () => {
    expect(await signIn({}, { ...ON, LIFF_SIGN_IN: undefined })).toEqual({ ok: false });
    expect(verify).not.toHaveBeenCalled();
    expect(sessions).toEqual([]);
    expect(refusals()).toEqual(["LIFF sign-in refused: off (in LINE app browser: yes)"]);
  });
});

describe("signInWithLiffToken: refusals, each logged by name only", () => {
  it.each([
    ["not a string", 42],
    ["two parts", "aaa.bbb"],
    ["a character outside base64url", "aaa.b+b.ccc"],
    ["4 KB or more", `${"a".repeat(4094)}.b.c`],
  ])("bad-shape: %s", async (_case, idToken) => {
    expect(await signIn({ idToken })).toEqual({ ok: false });
    expect(verify).not.toHaveBeenCalled();
    expect(refusals()).toEqual(["LIFF sign-in refused: bad-shape (in LINE app browser: yes)"]);
  });

  it.each([
    ["no Origin", { origin: "" }],
    ["another site's Origin", { origin: "https://evil.example" }],
    ["an opaque Origin", { origin: "null" }],
  ])("cross-origin: %s", async (_case, more) => {
    const headers = sameOrigin(more);
    if (!more.origin) headers.delete("origin");
    expect(await signIn({ headers })).toEqual({ ok: false });
    expect(verify).not.toHaveBeenCalled();
    expect(refusals()).toEqual(["LIFF sign-in refused: cross-origin (in LINE app browser: yes)"]);
  });

  it("checks Origin against the forwarded host when there is one, not the internal Host", async () => {
    const behindProxy = { host: "internal.vercel.local", "x-forwarded-host": "trippuan.vercel.app" };
    expect(await signIn({ headers: sameOrigin(behindProxy) })).toMatchObject({ ok: true });
    const spoofedHost = { host: "trippuan.vercel.app", "x-forwarded-host": "evil.example" };
    expect(await signIn({ idToken: "aaa.bbb.ccc", headers: sameOrigin(spoofedHost) })).toEqual({ ok: false });
    expect(refusals()).toEqual(["LIFF sign-in refused: cross-origin (in LINE app browser: yes)"]);
  });

  it("rate-limited: the limiter can't be reached, so the sign-in is refused (the redirect sign-in takes over)", async () => {
    fake = fakeTablesDb({ failOnCreate: (table) => table === "rate_limits" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await signIn()).toEqual({ ok: false });
    expect(verify).not.toHaveBeenCalled();
    expect(refusals()).toEqual(["LIFF sign-in refused: rate-limited (in LINE app browser: yes)"]);
  });

  it("rate-limited: one address over the sign-in limit, before anything reaches LINE", async () => {
    for (let i = 0; i < 60; i++) await signIn({ idToken: `aaa.b${i}.ccc` });
    verify.mockClear();
    expect(await signIn()).toEqual({ ok: false });
    expect(verify).not.toHaveBeenCalled();
    expect(refusals().at(-1)).toBe("LIFF sign-in refused: rate-limited (in LINE app browser: yes)");
  });

  it("verify-failed: LINE (or our re-check of iss, aud, exp, sub) refuses the token", async () => {
    verify.mockRejectedValue(new LineAuthError("wrong audience"));
    expect(await signIn()).toEqual({ ok: false });
    expect(verify).toHaveBeenCalledWith(TOKEN, CHANNEL);
    expect(refusals()).toEqual(["LIFF sign-in refused: verify-failed (in LINE app browser: yes)"]);
  });

  it.each([
    ["issued over 10 minutes ago", new Date(NOW.getTime() - 10 * 60_000 - 1_000)],
    ["issued over 60 seconds in the future", new Date(NOW.getTime() + 61_000)],
    ["with no iat", undefined],
  ])("stale: %s", async (_case, issuedAt) => {
    verify.mockResolvedValue(verified({ issuedAt }));
    expect(await signIn()).toEqual({ ok: false });
    expect(refusals()).toEqual(["LIFF sign-in refused: stale (in LINE app browser: yes)"]);
  });

  it("passes a token issued exactly 10 minutes ago, or up to 60 seconds ahead", async () => {
    verify.mockResolvedValueOnce(verified({ issuedAt: new Date(NOW.getTime() - 10 * 60_000) }));
    expect(await signIn({ idToken: "aaa.bb1.ccc" })).toMatchObject({ ok: true });
    verify.mockResolvedValueOnce(verified({ issuedAt: new Date(NOW.getTime() + 60_000) }));
    expect(await signIn({ idToken: "aaa.bb2.ccc" })).toMatchObject({ ok: true });
  });

  it("replayed: the same token with another signature segment is refused (only header and payload count)", async () => {
    expect(await signIn()).toEqual({ ok: true, returnTo: "/join/k7q2" });
    expect(await signIn({ idToken: `${TOKEN.slice(0, TOKEN.lastIndexOf("."))}.b3RoZXJzaWduYXR1cmU` })).toEqual({ ok: false });
    expect(sessions).toHaveLength(1);
    expect(refusals()).toEqual(["LIFF sign-in refused: replayed (in LINE app browser: yes)"]);
  });

  it("replayed: the same token a second time is refused (its row ID is taken: 409)", async () => {
    expect(await signIn()).toEqual({ ok: true, returnTo: "/join/k7q2" });
    expect(await signIn()).toEqual({ ok: false });
    expect(sessions).toHaveLength(1);
    expect(refusals()).toEqual(["LIFF sign-in refused: replayed (in LINE app browser: yes)"]);
  });

  it("other-session: another LINE user's session is kept, and no session is opened", async () => {
    actor = { userId: PRAE, name: "แพร" };
    expect(await signIn()).toEqual({ ok: false });
    expect(sessions).toEqual([]);
    expect(refusals()).toEqual(["LIFF sign-in refused: other-session (in LINE app browser: yes)"]);
  });

  it("logs no token, hash, LINE user ID or name, and says when the request wasn't from LINE's browser", async () => {
    await signIn();
    await signIn({ headers: sameOrigin({ "user-agent": "Mozilla/5.0 Safari/605.1.15" }) });
    const logged = JSON.stringify(warn.mock.calls);
    expect(refusals()).toEqual(["LIFF sign-in refused: replayed (in LINE app browser: no)"]);
    for (const secret of [TOKEN, TON, "ต้น", fake.tables("used_liff_tokens")[0]!.$id]) expect(logged).not.toContain(secret);
  });
});

describe("signInWithLiffToken: the order of the checks (security condition 2)", () => {
  it("never stores a token LINE didn't verify", async () => {
    verify.mockRejectedValue(new LineAuthError("LINE verify returned 400"));
    await signIn();
    expect(fake.tables("used_liff_tokens")).toEqual([]);
  });

  it("never stores a verified token that is too old", async () => {
    verify.mockResolvedValue(verified({ issuedAt: new Date(NOW.getTime() - 11 * 60_000) }));
    await signIn();
    expect(fake.tables("used_liff_tokens")).toEqual([]);
  });

  it("stores a verified, fresh token's hash until the token expires", async () => {
    await signIn();
    expect(fake.tables("used_liff_tokens")).toEqual([expect.objectContaining({ expiresAt: verified().expiresAt!.toISOString() })]);
  });
});

describe("signInWithLiffToken: signing in", () => {
  it("opens a session for the verified LINE profile and goes to returnTo", async () => {
    expect(await signIn()).toEqual({ ok: true, returnTo: "/join/k7q2" });
    expect(sessions).toEqual([{ profile: verified().profile, options: { fresh: false } }]);
  });

  it("never opens a fresh session, whatever the token's amr says: only SUC-59's forced login proves fresh", async () => {
    verify.mockResolvedValue(verified({ amr: ["pwd", "mfa"] }));
    await signIn();
    expect(sessions.map((s) => s.options)).toEqual([{ fresh: false }]);
  });

  it("two requests with the same token at once open exactly one session", async () => {
    const results = await Promise.all([signIn(), signIn()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(sessions).toHaveLength(1);
  });

  it("the same LINE user already signed in: keeps that session, opens nothing, goes to returnTo", async () => {
    actor = { userId: TON, name: "ต้น" };
    expect(await signIn()).toEqual({ ok: true, returnTo: "/join/k7q2" });
    expect(sessions).toEqual([]);
  });

  it.each([
    ["https://evil.example/x", "/"],
    ["//evil.example", "/"],
    ["/sign-in?returnTo=/x", "/"],
    [undefined, "/"],
    ["/trips/t1?tab=pay", "/trips/t1?tab=pay"],
  ])("returnTo goes through safeReturnTo (%s)", async (returnTo, expected) => {
    expect(await signIn({ returnTo })).toEqual({ ok: true, returnTo: expected });
  });
});
