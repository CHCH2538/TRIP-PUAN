// SUC-62 temporary device log. This whole file goes with the log (draft PR suc-62-remove-fresh-log).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import type { LineProfile } from "./line";

vi.mock("./session", () => ({ startSession: vi.fn() }));
vi.mock("../env", () => ({ readLineLoginEnv: () => ({ LINE_LOGIN_CHANNEL_ID: "1234567890", LINE_LOGIN_CHANNEL_SECRET: "x".repeat(32) }) }));

const { beginWebLogin, completeWebLogin } = await import("./web-login");

// Obviously fake values only (the repo is public).
const ORIGIN = "https://trippuan.example";
const TON: LineProfile = { lineUserId: "U0123456789abcdef0123456789abcdef", displayName: "ต้น", pictureUrl: null };
const OTHER = "Ufedcba9876543210fedcba9876543210";
const IOS_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const PREFIX = "[suc62-fresh]";

let fake: ReturnType<typeof fakeTablesDb>;
let infos: string[];
let amr: string[];

async function freshRound(options: { try: "one-tap" | "password-route"; userId?: string; userAgent: string; returnTo?: string }) {
  const returnTo = options.returnTo ?? "/trips/t1/promptpay";
  const { authorizeUrl, cookieValue } = await beginWebLogin(ORIGIN, returnTo, fake.db, {
    fresh: { try: options.try, userId: options.userId ?? TON.lineUserId },
    clientIp: "203.0.113.7",
  });
  const state = new URL(authorizeUrl).searchParams.get("state")!;
  const nonce = fake.tables("login_requests")[0]!.nonce as string;
  await completeWebLogin(
    { origin: ORIGIN, searchParams: new URLSearchParams({ state, code: "SECRET-CODE" }), cookieValue, userAgent: options.userAgent },
    { db: fake.db, startSession: async () => {}, verify: async () => ({ profile: TON, amr }) },
  );
  return { state, nonce, returnTo };
}

beforeEach(() => {
  fake = fakeTablesDb();
  infos = [];
  amr = ["lineautologin"];
  vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => void infos.push(args.join(" ")));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("SUC-62 device log: one line per fresh callback, fixed fields only", () => {
  it("says the try, the amr names, the client kind and the result", async () => {
    await freshRound({ try: "one-tap", userAgent: IOS_LINE });
    amr = ["linesso"];
    await freshRound({ try: "password-route", userAgent: DESKTOP });
    expect(infos).toEqual([
      `${PREFIX} try=one-tap amr=lineautologin client=line-ios result=proven`,
      `${PREFIX} try=password-route amr=linesso client=desktop result=not-proven`,
    ]);
  });

  it("writes other for an unknown amr, none for a missing one, and not-proven for another LINE user", async () => {
    amr = ["lineautologin", "<script>"];
    await freshRound({ try: "one-tap", userId: OTHER, userAgent: "" });
    amr = [];
    await freshRound({ try: "one-tap", userAgent: IOS_LINE });
    expect(infos).toEqual([
      `${PREFIX} try=one-tap amr=lineautologin,other client=other result=not-proven`,
      `${PREFIX} try=one-tap amr=none client=line-ios result=not-proven`,
    ]);
  });

  it("holds no identifier: no sub or user ID, state, nonce, code, IP, returnTo, Trip ID or user agent", async () => {
    const { state, nonce } = await freshRound({ try: "one-tap", userAgent: IOS_LINE, returnTo: "/trips/trip-secret-id/promptpay" });
    await freshRound({ try: "one-tap", userId: OTHER, userAgent: IOS_LINE });
    const logged = infos.join("\n");
    for (const value of [TON.lineUserId, OTHER, state, nonce, "SECRET-CODE", "203.0.113.7", "trip-secret-id", "promptpay", "iPhone", "Line/14"]) {
      expect(logged).not.toContain(value);
    }
  });

  it("is silent for an ordinary sign-in", async () => {
    const { authorizeUrl, cookieValue } = await beginWebLogin(ORIGIN, "/", fake.db);
    const state = new URL(authorizeUrl).searchParams.get("state")!;
    await completeWebLogin(
      { origin: ORIGIN, searchParams: new URLSearchParams({ state, code: "c" }), cookieValue, userAgent: IOS_LINE },
      { db: fake.db, startSession: async () => {}, verify: async () => ({ profile: TON, amr }) },
    );
    expect(infos).toEqual([]);
  });
});
