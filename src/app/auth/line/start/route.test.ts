import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Obviously fake values only (the repo is public).
const TON = "U0123456789abcdef0123456789abcdef";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

let actor: { userId: string; name: string } | null;
const begun: Array<{ returnTo: unknown; options: Record<string, unknown> }> = [];
vi.mock("@/server/auth/session", () => ({ getActor: async () => actor }));
vi.mock("@/server/auth/web-login", () => ({
  beginWebLogin: async (_origin: string, returnTo: unknown, _db: unknown, options: Record<string, unknown>) => {
    begun.push({ returnTo, options });
    return { authorizeUrl: "https://access.line.me/oauth2/v2.1/authorize?state=s", cookieValue: "s" };
  },
}));

const { GET } = await import("./route");

const start = (query: string, userAgent = PHONE) =>
  GET(new NextRequest(`https://trippuan.example/auth/line/start?${query}`, { headers: { "user-agent": userAgent } }));

beforeEach(() => {
  actor = { userId: TON, name: "ต้น" };
  begun.length = 0;
});

describe("/auth/line/start: the fresh tries (SUC-62)", () => {
  it("fresh=1 is the one-tap try, saved for the signed-in account", async () => {
    await start("returnTo=%2Faccount&fresh=1");
    expect(begun[0]!.options).toMatchObject({ fresh: { try: "one-tap", userId: TON }, qrFirst: false });
  });

  it("fresh=password is the password route; it leads with the QR code on a computer only (display)", async () => {
    await start("returnTo=%2Faccount&fresh=password");
    await start("returnTo=%2Faccount&fresh=password", DESKTOP);
    expect(begun.map((b) => b.options)).toMatchObject([
      { fresh: { try: "password-route", userId: TON }, qrFirst: false },
      { fresh: { try: "password-route", userId: TON }, qrFirst: true },
    ]);
  });

  it("the user ID saved is the signed-in session's, never anything in the query", async () => {
    await start(`returnTo=%2Faccount&fresh=1&userId=${"U" + "f".repeat(32)}&freshUserId=x`);
    expect(begun[0]!.options).toMatchObject({ fresh: { userId: TON } });
  });

  it("with nobody signed in, or no fresh flag, it is an ordinary sign-in", async () => {
    actor = null;
    await start("returnTo=%2Faccount&fresh=1");
    actor = { userId: TON, name: "ต้น" };
    await start("returnTo=%2Faccount");
    await start("returnTo=%2Faccount&fresh=yes");
    await start("returnTo=%2Faccount&fresh=constructor");
    expect(begun.map((b) => b.options.fresh)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
