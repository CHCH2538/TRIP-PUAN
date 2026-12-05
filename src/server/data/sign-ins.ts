import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Query, type Models } from "node-appwrite";
import { FRESH_SIGN_IN_MINUTES, type FreshSignInTry } from "../auth/fresh-sign-in";
import type { MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";

/**
 * Web sign-in bookkeeping (LINE Login). Not mutations: only the /auth/line routes and the sign-in
 * confirm action call these, before anyone is signed in.
 *
 * - A login request (state's nonce, PKCE verifier and returnTo) is kept server-side between /start and
 *   /callback, because LINE's in-app browser on iOS can hop to the LINE app and come back in a browser
 *   that lacks the /start cookie. The row ID is a hash of the state, so the state itself is never
 *   stored. One use (taken by deleting it), 10 minutes.
 * - A pending sign-in is a verified LINE profile waiting for the person to tap "continue as <name>",
 *   for a callback that came back without the matching /start cookie (login CSRF: a stranger's
 *   callback link would show the stranger's name). One use, 5 minutes. Its ID is a bearer secret
 *   (128 random bits, never ID.unique(): a timestamp and little randomness) kept only in an httpOnly
 *   cookie.
 * - A fresh session (SUC-59, SUC-62) marks a web session that a fresh LINE login proved (fresh-sign-in.ts). The row ID is a hash of the Appwrite session ID, with the person's user ID.
 *   Only the callback records one; getActor reads it. 10 minutes.
 * - A used LIFF ID token (SUC-44, ADR 0005) is kept by a hash of its header and payload until it expires, so
 *   the same token can open a session only once. Only the LIFF sign-in claims one.
 */

type Db = MutationContext["db"];

export const LOGIN_REQUEST_TTL_MS = 10 * 60_000;
export const PENDING_SIGN_IN_TTL_MS = 5 * 60_000;

export const FRESH_SESSION_TTL_MS = FRESH_SIGN_IN_MINUTES * 60_000;

/**
 * `fresh`: /start was asked for a fresh sign-in (SUC-59, SUC-62): which try, and the user ID of the session
 * that asked (the one the ID token's `sub` must equal). Set only by /start, never by the callback. Null on
 * a row saved before SUC-62 is a `userId` of null: it can never prove fresh.
 */
export type StoredLoginRequest = {
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  fresh?: { try: FreshSignInTry; userId: string | null } | null;
};
/** `freshLogin`: the verified login proved fresh (SUC-59), so the session it opens is a fresh one. */
export type PendingSignIn = { lineUserId: string; displayName: string; pictureUrl: string | null; returnTo: string; freshLogin?: boolean };

/** `forceLogin` (SUC-59) stays true on every fresh row, so pre-SUC-62 code mid-deploy still reads it as fresh. */
type LoginRequestRow = Models.Row &
  Omit<StoredLoginRequest, "fresh"> & { forceLogin?: boolean; freshTry?: FreshSignInTry | null; freshUserId?: string | null };
type PendingRow = Models.Row & PendingSignIn;
type FreshSessionRow = Models.Row & { userId: string };

/** 128 bits of sha256(state), hex: a valid row ID that reveals nothing about the state. */
export const loginRequestId = (state: string) => createHash("sha256").update(state).digest("hex").slice(0, 32);

const isNotFound = (error: unknown) => (error as { code?: number }).code === 404;
const age = (row: Models.Row, now: Date) => now.getTime() - Date.parse(row.$createdAt);

export async function saveLoginRequest(db: Db, state: string, request: StoredLoginRequest): Promise<void> {
  const { fresh, ...data } = request;
  await db.createRow({
    databaseId: DATABASE_ID,
    tableId: TABLES.loginRequests,
    rowId: loginRequestId(state),
    data: fresh ? { ...data, forceLogin: true, freshTry: fresh.try, freshUserId: fresh.userId } : data,
  });
}

/** The fresh part of a row: none unless /start marked it; a pre-SUC-62 row is a password-route try with no user. */
function freshOf(row: LoginRequestRow): NonNullable<StoredLoginRequest["fresh"]> | null {
  if (row.forceLogin !== true) return null;
  return { try: row.freshTry === "one-tap" ? "one-tap" : "password-route", userId: typeof row.freshUserId === "string" ? row.freshUserId : null };
}

/**
 * The login request for this state, removed so it can never be used again. Null when there is none:
 * never made, already used, or older than 10 minutes. Of two callbacks at once, only one deletes it.
 */
export async function takeLoginRequest(db: Db, state: string, now: Date = new Date()): Promise<Required<StoredLoginRequest> | null> {
  const rowId = loginRequestId(state);
  let row: LoginRequestRow;
  try {
    row = await db.getRow<LoginRequestRow>({ databaseId: DATABASE_ID, tableId: TABLES.loginRequests, rowId });
    await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.loginRequests, rowId });
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  if (age(row, now) >= LOGIN_REQUEST_TTL_MS) return null;
  return { nonce: row.nonce, codeVerifier: row.codeVerifier, returnTo: row.returnTo, fresh: freshOf(row) };
}

/** Keeps a verified profile until the person confirms. Returns the pending ID (a secret). */
export async function savePendingSignIn(db: Db, pending: PendingSignIn): Promise<string> {
  const rowId = randomBytes(16).toString("hex");
  const { freshLogin, ...data } = pending;
  await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, rowId, data: freshLogin ? { ...data, freshLogin: true } : data });
  return rowId;
}

/** Reads a pending sign-in without using it (the confirm screen), or null when gone or expired. */
export async function getPendingSignIn(db: Db, pendingId: string, now: Date = new Date()): Promise<Required<PendingSignIn> | null> {
  try {
    const row = await db.getRow<PendingRow>({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, rowId: pendingId });
    return age(row, now) < PENDING_SIGN_IN_TTL_MS ? pick(row) : null;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Uses a pending sign-in: removed first, so only one tap can ever open a session from it. */
export async function takePendingSignIn(db: Db, pendingId: string, now: Date = new Date()): Promise<Required<PendingSignIn> | null> {
  let row: PendingRow;
  try {
    row = await db.getRow<PendingRow>({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, rowId: pendingId });
    await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, rowId: pendingId });
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  return age(row, now) < PENDING_SIGN_IN_TTL_MS ? pick(row) : null;
}

/** Drops a pending sign-in the person said isn't them. Already gone is fine. */
export async function dropPendingSignIn(db: Db, pendingId: string): Promise<void> {
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.pendingSignIns, rowId: pendingId }).catch((error: unknown) => {
    if (!isNotFound(error)) throw error;
  });
}

const pick = (row: PendingRow): Required<PendingSignIn> => ({
  lineUserId: row.lineUserId,
  displayName: row.displayName,
  pictureUrl: row.pictureUrl ?? null,
  returnTo: row.returnTo,
  freshLogin: row.freshLogin === true,
});

/** 128 bits of sha256(session ID), hex: the fresh-session row for a session, without the session ID itself. */
const freshSessionId = (sessionId: string) => createHash("sha256").update(sessionId).digest("hex").slice(0, 32);

/** The callback opened `sessionId` for `userId` from a forced, strong LINE login (SUC-59). */
export async function recordFreshSession(db: Db, sessionId: string, userId: string): Promise<void> {
  await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.freshSessions, rowId: freshSessionId(sessionId), data: { userId } });
}

/** True when `sessionId` was recorded as fresh for this same person, under 10 minutes ago. */
export async function hasFreshSession(db: Db, sessionId: string, userId: string, now: Date = new Date()): Promise<boolean> {
  try {
    const row = await db.getRow<FreshSessionRow>({ databaseId: DATABASE_ID, tableId: TABLES.freshSessions, rowId: freshSessionId(sessionId) });
    return row.userId === userId && age(row, now) < FRESH_SESSION_TTL_MS;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

/**
 * 128 bits of sha256(header.payload), hex: the used-token row, without the token itself. The signature
 * segment is left out: one signed token can be re-encoded with another signature that still verifies
 * (ES256: s flipped to n - s; base64url: the last character's unused bits), and that is the same token.
 */
const usedLiffTokenId = (idToken: string) =>
  createHash("sha256").update(idToken.slice(0, idToken.lastIndexOf("."))).digest("hex").slice(0, 32);

/**
 * Marks a verified LIFF ID token as used, until `expiresAt` (its `exp`). True the first time; false when
 * it was already used. The insert is the atomic step: of two claims at once, only one gets past it. Any
 * other failure throws, so the sign-in fails closed.
 */
export async function claimLiffIdToken(db: Db, idToken: string, expiresAt: Date): Promise<boolean> {
  try {
    await db.createRow({
      databaseId: DATABASE_ID,
      tableId: TABLES.usedLiffTokens,
      rowId: usedLiffTokenId(idToken),
      data: { expiresAt: expiresAt.toISOString() },
    });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 409) return false;
    throw error;
  }
}

const CLEANUP_BATCH = 500;

/**
 * The daily cleanup: login requests, pending sign-ins, fresh sessions and used LIFF tokens past their time. Each table is
 * swept in batches until no old row is left (SUC-60), so a burst of /start calls can't outgrow it.
 */
export async function deleteExpiredSignIns(db: Db, now: Date = new Date()): Promise<number> {
  const createdBefore = (ttl: number) => ["$createdAt", new Date(now.getTime() - ttl).toISOString()] as const;
  let deleted = 0;
  for (const [tableId, [column, cutoff]] of [
    [TABLES.loginRequests, createdBefore(LOGIN_REQUEST_TTL_MS)],
    [TABLES.pendingSignIns, createdBefore(PENDING_SIGN_IN_TTL_MS)],
    [TABLES.freshSessions, createdBefore(FRESH_SESSION_TTL_MS)],
    // A used LIFF ID token (SUC-44) is kept until the token itself expires.
    [TABLES.usedLiffTokens, ["expiresAt", now.toISOString()]],
  ] as const) {
    for (;;) {
      const { rows } = await db.listRows({
        databaseId: DATABASE_ID,
        tableId,
        queries: [Query.lessThan(column, cutoff), Query.select(["$id"]), Query.limit(CLEANUP_BATCH)],
        total: false,
      });
      for (const row of rows) {
        await db.deleteRow({ databaseId: DATABASE_ID, tableId, rowId: row.$id }).catch((error: unknown) => {
          if (!isNotFound(error)) throw error;
        });
      }
      deleted += rows.length;
      if (rows.length < CLEANUP_BATCH) break;
    }
  }
  return deleted;
}
