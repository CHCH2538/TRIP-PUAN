import { describe, expect, it, vi } from "vitest";
import { buildAuthorizeUrl, exchangeCode, isLinePictureUrl, LineAuthError, verifyIdToken } from "./line";

const channel = { channelId: "1650000000", channelSecret: "channel-secret" };
const now = () => 1_800_000_000_000;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const claims = {
  iss: "https://access.line.me",
  sub: "U0123456789abcdef0123456789abcdef",
  aud: "1650000000",
  exp: 1_800_000_600,
  iat: 1_799_999_000,
  nonce: "n-123",
  name: "แพร",
  picture: "https://profile.line-scdn.net/abc",
};

describe("buildAuthorizeUrl", () => {
  it("asks for openid + profile with state, nonce, S256 PKCE and the add-bot prompt", () => {
    const url = new URL(
      buildAuthorizeUrl({ channelId: "1650000000", redirectUri: "https://app.test/auth/line/callback", state: "s", nonce: "n", codeChallenge: "c" }),
    );
    expect(url.origin + url.pathname).toBe("https://access.line.me/oauth2/v2.1/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "1650000000",
      redirect_uri: "https://app.test/auth/line/callback",
      state: "s",
      nonce: "n",
      scope: "openid profile",
      code_challenge: "c",
      code_challenge_method: "S256",
      bot_prompt: "normal",
    });
  });

  it("asks LINE to show its sign-in screen even when already signed in, for a fresh sign-in (SUC-48)", () => {
    const base = { channelId: "1650000000", redirectUri: "https://app.test/auth/line/callback", state: "s", nonce: "n", codeChallenge: "c" };
    expect(new URL(buildAuthorizeUrl({ ...base, forceLogin: true })).searchParams.get("prompt")).toBe("login");
    expect(new URL(buildAuthorizeUrl(base)).searchParams.has("prompt")).toBe(false);
  });

  it("leads LINE's screen with the QR code when asked (the password route on a computer, SUC-62), and only then", () => {
    const base = { channelId: "1650000000", redirectUri: "https://app.test/auth/line/callback", state: "s", nonce: "n", codeChallenge: "c" };
    const qr = new URL(buildAuthorizeUrl({ ...base, forceLogin: true, qrFirst: true })).searchParams;
    expect(qr.get("initial_amr_display")).toBe("lineqr");
    expect(qr.get("prompt")).toBe("login");
    expect(new URL(buildAuthorizeUrl({ ...base, forceLogin: true })).searchParams.has("initial_amr_display")).toBe(false);
  });
});

describe("exchangeCode", () => {
  it("posts the code with the verifier and secret, returns the ID token", async () => {
    const fetch = vi.fn(async () => jsonResponse({ id_token: "id.tok.en", access_token: "a" }));
    const idToken = await exchangeCode(
      { ...channel, code: "code-1", redirectUri: "https://app.test/cb", codeVerifier: "v" },
      fetch,
    );
    expect(idToken).toBe("id.tok.en");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.line.me/oauth2/v2.1/token");
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: "authorization_code",
      code: "code-1",
      redirect_uri: "https://app.test/cb",
      client_id: "1650000000",
      client_secret: "channel-secret",
      code_verifier: "v",
    });
  });

  it("names the step and LINE's OAuth error, never what we sent", async () => {
    const sent = { code: "the-auth-code", codeVerifier: "the-pkce-verifier", redirectUri: "https://x.example/cb" };
    const fetch = vi.fn(async () =>
      jsonResponse({ error: "invalid_grant", error_description: "code the-auth-code and channel-secret and the-pkce-verifier are bad" }, 400),
    );
    const error = await exchangeCode({ ...channel, ...sent }, fetch).catch((e) => e);
    expect(error).toBeInstanceOf(LineAuthError);
    expect(error.message).toBe("LINE sign-in failed: LINE token returned 400 (invalid_grant: code [redacted] and [redacted] and [redacted] are bad)");
    for (const value of ["the-auth-code", "channel-secret", "the-pkce-verifier"]) expect(error.message).not.toContain(value);
  });

  it("still fails cleanly when LINE's error body isn't JSON", async () => {
    const fetch = vi.fn(async () => new Response("<html>oops</html>", { status: 400 }));
    const error = await exchangeCode({ ...channel, code: "c", redirectUri: "r", codeVerifier: "v" }, fetch).catch((e) => e);
    expect(error.message).toBe("LINE sign-in failed: LINE token returned 400");
  });

  it("caps LINE's text and keeps it to printable characters", async () => {
    const fetch = vi.fn(async () => jsonResponse({ error: "invalid_client", error_description: `bad\n${"x".repeat(500)}` }, 401));
    const error = await exchangeCode({ ...channel, code: "c", redirectUri: "r", codeVerifier: "v" }, fetch).catch((e) => e);
    expect(error.message).toMatch(/^LINE sign-in failed: LINE token returned 401 \(invalid_client: bad x+\)$/);
    expect(error.message.length).toBeLessThan(220);
  });
});

describe("verifyIdToken", () => {
  it("names the verify step when LINE refuses the ID token", async () => {
    const fetch = vi.fn(async () => jsonResponse({ error: "invalid_request", error_description: "Invalid IdToken Nonce." }, 400));
    const error = await verifyIdToken({ idToken: "the-id-token", channelId: channel.channelId, nonce: "n-123" }, fetch, now).catch((e) => e);
    expect(error.message).toBe("LINE sign-in failed: LINE verify returned 400 (invalid_request: Invalid IdToken Nonce.)");
  });

  it("verifies with LINE and returns the profile", async () => {
    const fetch = vi.fn(async () => jsonResponse(claims));
    const { profile } = await verifyIdToken({ idToken: "t", channelId: "1650000000", nonce: "n-123" }, fetch, now);
    expect(profile).toEqual({ lineUserId: claims.sub, displayName: "แพร", pictureUrl: claims.picture });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.line.me/oauth2/v2.1/verify");
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      id_token: "t",
      client_id: "1650000000",
      nonce: "n-123",
    });
  });

  it("works without a nonce (LIFF tokens) and without a picture", async () => {
    const fetch = vi.fn(async () => jsonResponse({ ...claims, nonce: undefined, picture: undefined }));
    const { profile } = await verifyIdToken({ idToken: "t", channelId: "1650000000" }, fetch, now);
    expect(profile.pictureUrl).toBeNull();
    expect(new URLSearchParams((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).has("nonce")).toBe(false);
  });

  it("returns how LINE says the person signed in (amr), from the verified token only (SUC-59)", async () => {
    const amrOf = async (amr: unknown) =>
      (await verifyIdToken({ idToken: "t", channelId: "1650000000", nonce: "n-123" }, vi.fn(async () => jsonResponse({ ...claims, amr })), now)).amr;
    expect(await amrOf(["pwd"])).toEqual(["pwd"]);
    expect(await amrOf(["lineautologin"])).toEqual(["lineautologin"]);
    expect(await amrOf(["linesso", "mfa"])).toEqual(["linesso", "mfa"]);
    expect(await amrOf(undefined)).toEqual([]);
    expect(await amrOf("pwd")).toEqual([]);
  });

  it("returns when the verified token was issued and when it expires, for the LIFF sign-in (SUC-44)", async () => {
    const verified = await verifyIdToken({ idToken: "t", channelId: "1650000000" }, vi.fn(async () => jsonResponse(claims)), now);
    expect(verified.issuedAt).toEqual(new Date(1_799_999_000_000));
    expect(verified.expiresAt).toEqual(new Date(1_800_000_600_000));
    const noIat = await verifyIdToken({ idToken: "t", channelId: "1650000000" }, vi.fn(async () => jsonResponse({ ...claims, iat: "soon" })), now);
    expect(noIat.issuedAt).toBeUndefined();
  });

  it.each([
    ["LINE rejects the token", jsonResponse({ error: "invalid_request" }, 400)],
    ["wrong audience", jsonResponse({ ...claims, aud: "999" })],
    ["wrong issuer", jsonResponse({ ...claims, iss: "https://evil.example" })],
    ["expired", jsonResponse({ ...claims, exp: 1_799_999_999 })],
    ["nonce mismatch", jsonResponse({ ...claims, nonce: "other" })],
    ["malformed sub", jsonResponse({ ...claims, sub: "../../x" })],
  ])("rejects when %s", async (_case, response) => {
    const fetch = vi.fn(async () => response);
    await expect(verifyIdToken({ idToken: "t", channelId: "1650000000", nonce: "n-123" }, fetch, now)).rejects.toBeInstanceOf(
      LineAuthError,
    );
  });

  it.each(["javascript:alert(1)", "https://evil.example/p.png", "http://profile.line-scdn.net/p"])(
    "drops a picture URL that is not LINE's (%s)",
    async (picture) => {
      const fetch = vi.fn(async () => jsonResponse({ ...claims, picture }));
      const { profile } = await verifyIdToken({ idToken: "t", channelId: "1650000000", nonce: "n-123" }, fetch, now);
      expect(profile.pictureUrl).toBeNull();
    },
  );
});

describe("isLinePictureUrl", () => {
  it.each([
    ["https://profile.line-scdn.net/0h-abc", true],
    ["https://profile.line-scdn.net.evil.example/x", false],
    ["https://user@profile.line-scdn.net/x", false],
    ["https://profile.line-scdn.net:8443/x", false],
    ["not a url", false],
  ])("%s → %s", (url, expected) => {
    expect(isLinePictureUrl(url)).toBe(expected);
  });
});
