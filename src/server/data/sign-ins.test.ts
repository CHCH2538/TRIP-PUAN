import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  claimLiffIdToken,
  deleteExpiredSignIns,
  hasFreshSession,
  recordFreshSession,
  savePendingSignIn,
  saveLoginRequest,
  takeLoginRequest,
  takePendingSignIn,
} from "./sign-ins";

// Obviously fake values only (the repo is public).
const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const SESSION = "6a1b2c3d4e5f60718293a4b5";

let fake: ReturnType<typeof fakeTablesDb>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T12:00:00.000Z"));
  fake = fakeTablesDb();
});
afterEach(() => vi.useRealTimers());

describe("a fresh LINE login is kept on the login request, server-side (SUC-59, SUC-62)", () => {
  it("comes back from the row it was saved on, with its try and the signed-in user; an ordinary request is never fresh", async () => {
    await saveLoginRequest(fake.db, "state-tap", { nonce: "n", codeVerifier: "v", returnTo: "/", fresh: { try: "one-tap", userId: TON } });
    await saveLoginRequest(fake.db, "state-pwd", { nonce: "n", codeVerifier: "v", returnTo: "/", fresh: { try: "password-route", userId: TON } });
    await saveLoginRequest(fake.db, "state-plain", { nonce: "n", codeVerifier: "v", returnTo: "/" });
    // forceLogin stays true on every fresh row, so code from before SUC-62 still reads it as fresh mid-deploy.
    expect(fake.tables("login_requests").map((row) => [row.forceLogin, row.freshTry, row.freshUserId])).toEqual([
      [true, "one-tap", TON],
      [true, "password-route", TON],
      [undefined, undefined, undefined],
    ]);
    expect(await takeLoginRequest(fake.db, "state-tap")).toMatchObject({ fresh: { try: "one-tap", userId: TON } });
    expect(await takeLoginRequest(fake.db, "state-pwd")).toMatchObject({ fresh: { try: "password-route", userId: TON } });
    expect(await takeLoginRequest(fake.db, "state-plain")).toMatchObject({ fresh: null });
  });

  it("reads a row saved before SUC-62 (forceLogin only) as a password-route try with no saved user, which can never prove", async () => {
    await fake.db.createRow({
      databaseId: "tp",
      tableId: "login_requests",
      rowId: (await import("./sign-ins")).loginRequestId("state-old"),
      data: { nonce: "n", codeVerifier: "v", returnTo: "/", forceLogin: true },
    });
    expect(await takeLoginRequest(fake.db, "state-old")).toMatchObject({ fresh: { try: "password-route", userId: null } });
  });

  it("a pending sign-in carries whether its login proved fresh to the session it opens", async () => {
    const fresh = await savePendingSignIn(fake.db, { lineUserId: TON, displayName: "ต้น", pictureUrl: null, returnTo: "/", freshLogin: true });
    const plain = await savePendingSignIn(fake.db, { lineUserId: TON, displayName: "ต้น", pictureUrl: null, returnTo: "/" });
    expect(await takePendingSignIn(fake.db, fresh)).toMatchObject({ freshLogin: true });
    expect(await takePendingSignIn(fake.db, plain)).toMatchObject({ freshLogin: false });
  });
});

describe("fresh sessions (SUC-59)", () => {
  it("are found only for the session and the person they were recorded for, under a hash of the session ID", async () => {
    await recordFreshSession(fake.db, SESSION, TON);
    expect(await hasFreshSession(fake.db, SESSION, TON)).toBe(true);
    expect(await hasFreshSession(fake.db, SESSION, PRAE)).toBe(false);
    expect(await hasFreshSession(fake.db, "another-session-id", TON)).toBe(false);
    expect(JSON.stringify(fake.tables("fresh_sessions"))).not.toContain(SESSION);
  });

  it("are not found after 10 minutes", async () => {
    await recordFreshSession(fake.db, SESSION, TON);
    vi.setSystemTime(new Date("2026-12-05T12:09:59.000Z"));
    expect(await hasFreshSession(fake.db, SESSION, TON)).toBe(true);
    vi.setSystemTime(new Date("2026-12-05T12:10:00.000Z"));
    expect(await hasFreshSession(fake.db, SESSION, TON)).toBe(false);
  });
});

describe("deleteExpiredSignIns (SUC-60)", () => {
  it("keeps going until every old row is gone, however many there are", async () => {
    const old = "2026-12-05T11:00:00.000Z";
    for (let i = 0; i < 1203; i++) fake.tables("login_requests").push({ $id: `lr${i}`, $createdAt: old, nonce: "n", codeVerifier: "v", returnTo: "/" });
    for (let i = 0; i < 3; i++) fake.tables("pending_sign_ins").push({ $id: `ps${i}`, $createdAt: old, lineUserId: TON, displayName: "ต้น", returnTo: "/" });
    fake.tables("fresh_sessions").push({ $id: "fs-old", $createdAt: old, userId: TON });
    await recordFreshSession(fake.db, SESSION, TON);
    await saveLoginRequest(fake.db, "state-new", { nonce: "n", codeVerifier: "v", returnTo: "/" });

    expect(await deleteExpiredSignIns(fake.db)).toBe(1207);
    expect(fake.tables("login_requests")).toHaveLength(1);
    expect(fake.tables("pending_sign_ins")).toHaveLength(0);
    expect(fake.tables("fresh_sessions")).toHaveLength(1);
  });

  it("removes a used LIFF ID token's row once the token itself has expired, never before (SUC-44)", async () => {
    await claimLiffIdToken(fake.db, "aaa.bbb.ccc", new Date("2026-12-05T11:59:59.000Z"));
    await claimLiffIdToken(fake.db, "ddd.eee.fff", new Date("2026-12-05T12:30:00.000Z"));
    expect(await deleteExpiredSignIns(fake.db)).toBe(1);
    expect(fake.tables("used_liff_tokens")).toHaveLength(1);
    expect(await claimLiffIdToken(fake.db, "ddd.eee.fff", new Date("2026-12-05T12:30:00.000Z"))).toBe(false);
  });
});

describe("a LIFF ID token is used once (SUC-44)", () => {
  const TOKEN = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJVMDEyMyJ9.c2lnbmF0dXJl";
  const EXP = new Date("2026-12-05T13:00:00.000Z");

  it("is claimed the first time and refused the second, kept under a hash only", async () => {
    expect(await claimLiffIdToken(fake.db, TOKEN, EXP)).toBe(true);
    expect(await claimLiffIdToken(fake.db, TOKEN, EXP)).toBe(false);
    expect(fake.tables("used_liff_tokens")).toEqual([expect.objectContaining({ expiresAt: EXP.toISOString() })]);
    expect(fake.tables("used_liff_tokens")[0]!.$id).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(fake.tables("used_liff_tokens"))).not.toContain(TOKEN);
  });

  it("a used token in another form (ES256 s flipped to n-s, or the signature's unused last bits) is the same token", async () => {
    // A key made here, for this test only. LINE's LIFF ID tokens are ES256: a 64-byte r||s signature.
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const signed = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJVMDEyMyIsImF1ZCI6IjE2NTAwMDAwMDAifQ";
    const signature = sign("sha256", Buffer.from(signed), { key: privateKey, dsaEncoding: "ieee-p1363" });
    const original = `${signed}.${signature.toString("base64url")}`;

    // ECDSA malleability: (r, n - s) verifies just as (r, s) does.
    const n = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
    const s = BigInt(`0x${signature.subarray(32).toString("hex")}`);
    const flippedS = Buffer.from((n - s).toString(16).padStart(64, "0"), "hex");
    const flipped = `${signed}.${Buffer.concat([signature.subarray(0, 32), flippedS]).toString("base64url")}`;

    // 64 bytes are 86 base64url characters: the last one carries 2 bits of the signature and 4 unused ones.
    const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = ALPHABET.indexOf(original.at(-1)!);
    const sameBytes = Array.from({ length: 15 }, (_, i) => `${original.slice(0, -1)}${ALPHABET[(last & ~0b1111) | ((last + i + 1) & 0b1111)]}`);
    for (const variant of sameBytes) expect(Buffer.from(variant.split(".")[2]!, "base64url")).toEqual(signature);

    expect(await claimLiffIdToken(fake.db, original, EXP)).toBe(true);
    for (const replay of [flipped, ...sameBytes]) expect(await claimLiffIdToken(fake.db, replay, EXP)).toBe(false);
    expect(fake.tables("used_liff_tokens")).toHaveLength(1);
  });

  it("of two claims at once, exactly one wins", async () => {
    const results = await Promise.all([claimLiffIdToken(fake.db, TOKEN, EXP), claimLiffIdToken(fake.db, TOKEN, EXP)]);
    expect(results.sort()).toEqual([false, true]);
  });

  it("fails closed when the store can't be written", async () => {
    const broken = fakeTablesDb({ failOnCreate: (table) => table === "used_liff_tokens" });
    await expect(claimLiffIdToken(broken.db, TOKEN, EXP)).rejects.toThrow();
  });
});
