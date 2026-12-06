import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";

// The session cookie, Appwrite's account endpoints and the database, as startSession and getActor see them.
let cookie: string | undefined;
const setCookie = vi.fn();
let account: () => Promise<{ $id: string; name: string }>;
let session: () => Promise<{ $id: string; $createdAt: string; provider: string }>;
let fake = fakeTablesDb();
let savedLocale: "th" | "en" | null = null;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "tp_session" && cookie ? { value: cookie } : undefined),
    set: (...args: unknown[]) => setCookie(...args),
    delete: vi.fn(),
  }),
}));
vi.mock("../appwrite", () => ({ createSessionClient: () => ({}), createAdminClient: () => ({}) }));
vi.mock("../data/db", () => ({ tablesDb: () => fake.db }));
vi.mock("./account", () => ({
  findLineActor: vi.fn(),
  signInLineProfile: async () => ({ id: SESSION, secret: "a-session-secret", expiresAt: new Date("2027-01-01T00:00:00.000Z"), savedLocale }),
}));
vi.mock("node-appwrite", async (original) => ({
  ...(await original<typeof import("node-appwrite")>()),
  Account: class {
    get = () => account();
    getSession = () => session();
  },
}));

const { getActor, startSession } = await import("./session");

const TON = "U0123456789abcdef0123456789abcdef";
const SESSION = "6a1b2c3d4e5f60718293a4b5";
const PROFILE = { lineUserId: TON, displayName: "ต้น", pictureUrl: null };
const OPENED = "2026-12-05T11:55:00.000+00:00";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T11:55:00.000Z"));
  fake = fakeTablesDb();
  savedLocale = null;
  setCookie.mockClear();
  cookie = "a-session-secret";
  account = async () => ({ $id: TON, name: "ต้น" });
  session = async () => ({ $id: SESSION, $createdAt: OPENED, provider: "server" });
});
afterEach(() => vi.useRealTimers());

describe("getActor: a fresh sign-in only from a forced, proven LINE login (SUC-59)", () => {
  it("carries when the session opened, for a session the callback recorded as fresh", async () => {
    await startSession(PROFILE, { fresh: true });
    vi.setSystemTime(new Date("2026-12-05T12:04:00.000Z"));
    expect(await getActor()).toEqual({ userId: TON, name: "ต้น", signedInAt: OPENED });
  });

  it("an ordinary new session is signed in, but never fresh", async () => {
    await startSession(PROFILE, { fresh: false });
    expect(fake.tables("fresh_sessions")).toHaveLength(0);
    expect(await getActor()).toEqual({ userId: TON, name: "ต้น" });
  });

  it("trusts the session's time only for a session our server opened (provider server)", async () => {
    await startSession(PROFILE, { fresh: true });
    for (const provider of ["email", "oauth2", "magic-url", "anonymous", "token"]) {
      session = async () => ({ $id: SESSION, $createdAt: OPENED, provider });
      expect(await getActor()).toEqual({ userId: TON, name: "ต้น" });
    }
  });

  it("a fresh record for another session doesn't make this one fresh", async () => {
    await startSession(PROFILE, { fresh: true });
    session = async () => ({ $id: "another-session-0000000", $createdAt: OPENED, provider: "server" });
    expect(await getActor()).toEqual({ userId: TON, name: "ต้น" });
  });

  it("still signs the person in when the session or its record can't be read, but never as fresh", async () => {
    session = async () => {
      throw new Error("unavailable");
    };
    expect(await getActor()).toEqual({ userId: TON, name: "ต้น" });
  });

  it("is nobody without a cookie or with a session Appwrite refuses", async () => {
    account = async () => {
      throw new Error("401");
    };
    expect(await getActor()).toBeNull();
    cookie = undefined;
    expect(await getActor()).toBeNull();
  });
});

describe("startSession", () => {
  it("records a fresh session under a hash of its ID, and sets the httpOnly cookie either way", async () => {
    await startSession(PROFILE, { fresh: true });
    expect(fake.tables("fresh_sessions")).toEqual([expect.objectContaining({ userId: TON })]);
    expect(JSON.stringify(fake.tables("fresh_sessions"))).not.toContain(SESSION);
    expect(setCookie).toHaveBeenCalledWith("tp_session", "a-session-secret", expect.objectContaining({ httpOnly: true }));
  });

  it("opens the session even if the fresh record can't be written (it just isn't fresh)", async () => {
    fake = fakeTablesDb({ failOnCreate: (tableId) => tableId === "fresh_sessions" });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await startSession(PROFILE, { fresh: true });
    expect(setCookie).toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain(SESSION);
    expect(await getActor()).toEqual({ userId: TON, name: "ต้น" });
  });
});

describe("startSession: the language the person saved comes back on this device (SUC-30)", () => {
  it("sets the tp_locale cookie to their saved language", async () => {
    savedLocale = "en";
    await startSession(PROFILE, { fresh: false });
    expect(setCookie).toHaveBeenCalledWith("tp_locale", "en", expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }));
  });

  it("leaves the language cookie alone when they never saved one", async () => {
    await startSession(PROFILE, { fresh: false });
    expect(setCookie.mock.calls.map(([name]) => name)).toEqual(["tp_session"]);
  });
});
