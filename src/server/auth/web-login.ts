import "server-only";
import { timingSafeEqual } from "node:crypto";
import { tablesDb } from "../data/db";
import type { MutationContext } from "../data/mutation";
import { dropPendingSignIn, getPendingSignIn, saveLoginRequest, savePendingSignIn, takeLoginRequest, takePendingSignIn } from "../data/sign-ins";
import { readLineLoginEnv } from "../env";
import { checkLimit, SIGN_IN_STARTS_PER_MINUTE } from "../limits";
import { clientKindOf, isInLineApp, provesFreshLogin, type FreshSignInTry } from "./fresh-sign-in";
import { buildAuthorizeUrl, exchangeCode, verifyIdToken, type LineProfile, type VerifiedLineLogin } from "./line";
import { codeChallengeFor, createLoginRequest } from "./login-request";
import { safeReturnTo } from "./return-to";
import { startSession } from "./session";

export const CALLBACK_PATH = "/auth/line/callback";

type Db = MutationContext["db"];

/** Too many sign-in starts from one network address this minute (SUC-60); nothing was saved. */
export class SignInStartLimitedError extends Error {
  constructor() {
    super("Too many sign-in starts from one address");
    this.name = "SignInStartLimitedError";
  }
}

/**
 * Step 1: where to send the browser, and the cookie that binds this attempt to this browser. The
 * request itself (nonce, PKCE verifier, returnTo) is kept server-side under a hash of the state: LINE's
 * in-app browser on iOS can hop to the LINE app and return in a browser without this cookie.
 * `fresh`: a fresh sign-in (fresh-sign-in.ts): which try, and the signed-in user the login must match.
 * The password route asks LINE to show its sign-in screen (`prompt=login`); one tap doesn't, so LINE's
 * auto login can answer. `qrFirst`: the password route on a computer leads with the QR code (display only).
 * `clientIp`: the caller's network address; starts from one address are limited per minute (SUC-60) and
 * the address is only ever hashed into the limiter's row ID.
 */
export async function beginWebLogin(
  origin: string,
  returnTo: unknown,
  db: Db = tablesDb(),
  options: { fresh?: { try: FreshSignInTry; userId: string }; qrFirst?: boolean; clientIp?: string | null; now?: Date } = {},
) {
  const { LINE_LOGIN_CHANNEL_ID } = readLineLoginEnv();
  if (options.clientIp && !(await checkLimit(db, "sign-in-start", options.clientIp, { perMinute: SIGN_IN_STARTS_PER_MINUTE }, options.now))) {
    throw new SignInStartLimitedError();
  }
  const request = createLoginRequest(typeof returnTo === "string" ? returnTo : "/");
  // The fresh try and its user live on the server-side row: the callback reads them from there, never
  // from its own query.
  await saveLoginRequest(db, request.state, {
    nonce: request.nonce,
    codeVerifier: request.codeVerifier,
    returnTo: request.returnTo,
    fresh: options.fresh ?? null,
  });
  const passwordRoute = options.fresh?.try === "password-route";
  const authorizeUrl = buildAuthorizeUrl({
    channelId: LINE_LOGIN_CHANNEL_ID,
    redirectUri: new URL(CALLBACK_PATH, origin).toString(),
    state: request.state,
    nonce: request.nonce,
    codeChallenge: codeChallengeFor(request.codeVerifier),
    forceLogin: passwordRoute,
    qrFirst: passwordRoute && options.qrFirst === true,
  });
  return { authorizeUrl, cookieValue: request.state };
}

/**
 * `freshNotProven`: this was a fresh login and LINE's amr didn't prove it (single sign-on, no method).
 * The callback remembers it so the screen can offer the password route too (SUC-59 safety net, SUC-62).
 * It only changes what the screen shows; it grants nothing.
 */
export type WebLoginResult =
  | { outcome: "signed-in"; returnTo: string; freshNotProven: boolean }
  /** Verified, but the /start cookie didn't come back: the person confirms who they are first. */
  | { outcome: "confirm"; pendingId: string; freshNotProven: boolean }
  /**
   * A fresh login for another LINE user than the signed-in one that asked (SUC-62): no session opened,
   * the old one kept. Back to the screen, where it shows as not proven.
   */
  | { outcome: "not-proven"; returnTo: string }
  | { outcome: "cancelled" | "failed"; returnTo: string };

/** Why a callback was turned away before the token exchange. Logged by name, never with a value. */
export type CallbackRefusal = "no-state" | "unknown-state" | "line-error" | "no-code";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** LINE's error codes are a short fixed vocabulary (OAuth 2.0); anything else is logged as "other". */
const lineErrorCode = (value: string) => (/^[a-z_]{1,40}$/.test(value) ? value : "other");

/** Whether the request came from LINE's in-app browser ("yes"/"no" only; the user agent is never logged). */
const inLineApp = (userAgent: string | null) => (isInLineApp(userAgent) ? "yes" : "no");

/** LINE's sign-in methods (`amr`) are a short fixed list; anything else is logged as "other". */
const AMR_VALUES = new Set(["pwd", "lineautologin", "lineqr", "linesso", "mfa"]);
const amrForLog = (amr: readonly string[]) => amr.map((m) => (AMR_VALUES.has(m) ? m : "other")).join(",") || "none";

export type CallbackDeps = {
  db: Db;
  /** Opens the session (sets the session cookie); `fresh`: record it as a fresh one (SUC-59). */
  startSession(profile: LineProfile, options: { fresh: boolean }): Promise<void>;
  /** Trades the code and verifies the ID token: LINE's two calls. */
  verify(input: { code: string; redirectUri: string; codeVerifier: string; nonce: string }): Promise<VerifiedLineLogin>;
};

async function verifyWithLine(input: { code: string; redirectUri: string; codeVerifier: string; nonce: string }): Promise<VerifiedLineLogin> {
  const env = readLineLoginEnv();
  const idToken = await exchangeCode({
    channelId: env.LINE_LOGIN_CHANNEL_ID,
    channelSecret: env.LINE_LOGIN_CHANNEL_SECRET,
    code: input.code,
    redirectUri: input.redirectUri,
    codeVerifier: input.codeVerifier,
  });
  return verifyIdToken({ idToken, channelId: env.LINE_LOGIN_CHANNEL_ID, nonce: input.nonce });
}

const defaultDeps = (): CallbackDeps => ({ db: tablesDb(), startSession, verify: verifyWithLine });

/**
 * Step 2: LINE sent the browser back. The state must name a login request this server made in the
 * last 10 minutes, used once. The code is traded and the ID token verified with that request's
 * verifier and nonce. With this browser's /start cookie, the session opens. Without it (the LINE-app hop
 * drops it; a retry leaves a newer one), the person confirms their LINE name first: a stranger's
 * callback link can't sign them in to the stranger's account unnoticed (login CSRF).
 */
export async function completeWebLogin(
  params: { origin: string; searchParams: URLSearchParams; cookieValue: string | undefined; userAgent?: string | null },
  deps: CallbackDeps = defaultDeps(),
): Promise<WebLoginResult> {
  const { searchParams } = params;
  const userAgent = params.userAgent ?? null;
  const state = searchParams.get("state");
  if (!state) return refuse("no-state", "/");
  const request = await takeLoginRequest(deps.db, state);
  if (!request) return refuse("unknown-state", "/");
  const returnTo = safeReturnTo(request.returnTo);

  if (searchParams.get("error")) return refuse("line-error", returnTo, "cancelled");
  const code = searchParams.get("code");
  if (!code) return refuse("no-code", returnTo);
  // Only this attempt's own cookie opens a session straight away. A missing one, or a retry's newer one,
  // goes through the confirm screen.
  const cookie = !params.cookieValue ? "no-cookie" : sameState(params.cookieValue, state) ? "match" : "other-attempt";

  let verified: VerifiedLineLogin;
  try {
    verified = await deps.verify({ code, redirectUri: new URL(CALLBACK_PATH, params.origin).toString(), codeVerifier: request.codeVerifier, nonce: request.nonce });
  } catch (error) {
    // The redirect origin is public and must match the one /start sent to LINE (same request host).
    console.error("Web sign-in failed:", error instanceof Error ? error.message : "unknown error", `(redirect origin ${new URL(params.origin).origin})`);
    return { outcome: "failed", returnTo };
  }

  const { profile } = verified;
  // Fresh (SUC-59, SUC-62) only by THE rule on this server's own login request row: saved fresh, for this
  // same LINE user, with a method LINE reports. Nothing from the callback's query counts.
  const fresh = provesFreshLogin(request.fresh?.userId ?? null, { lineUserId: profile.lineUserId, amr: verified.amr });
  const freshNotProven = request.fresh != null && !fresh;
  if (request.fresh) console.info(`[suc62-fresh] try=${request.fresh.try} amr=${amrForLog(verified.amr)} client=${clientKindOf(userAgent)} result=${fresh ? "proven" : "not-proven"}`); // shortcut: remove after SUC-62 device check
  if (freshNotProven) console.warn(`Fresh sign-in not proven: LINE amr ${amrForLog(verified.amr)}`);
  // A fresh login for another LINE user than the session that asked never switches accounts (SUC-62):
  // no session, no pending sign-in; the old session stays.
  if (request.fresh && request.fresh.userId !== profile.lineUserId) return { outcome: "not-proven", returnTo };

  if (cookie === "match") {
    await deps.startSession(profile, { fresh });
    return { outcome: "signed-in", returnTo, freshNotProven };
  }
  console.warn(`Web sign-in fallback used: ${cookie} (in LINE app browser: ${inLineApp(userAgent)})`);
  const pendingId = await savePendingSignIn(deps.db, { ...profile, returnTo, freshLogin: fresh });
  return { outcome: "confirm", pendingId, freshNotProven };

  function refuse(reason: CallbackRefusal, to: string, outcome: "cancelled" | "failed" = "failed"): WebLoginResult {
    const error = searchParams.get("error");
    console.warn(
      `Web sign-in refused: ${reason}${error ? ` (LINE error ${lineErrorCode(error)})` : ""} (in LINE app browser: ${inLineApp(userAgent)})`,
    );
    return { outcome, returnTo: to };
  }
}

// ---------------------------------------------------------------- "continue as <name>"

/** A pending ID is 128 random bits in hex (sign-ins.ts); anything else is never looked up. */
const isPendingId = (value: string | undefined): value is string => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

/** The name to show on the confirm screen, or null when there is nothing to confirm. */
export async function readPendingSignIn(pendingId: string | undefined, db: Db = tablesDb()): Promise<{ displayName: string } | null> {
  if (!isPendingId(pendingId)) return null;
  const pending = await getPendingSignIn(db, pendingId);
  return pending && { displayName: pending.displayName };
}

/** The person confirmed it is them: opens the session once. Where to go next, or null when it's gone. */
export async function confirmPendingSignIn(
  pendingId: string | undefined,
  deps: Pick<CallbackDeps, "db" | "startSession"> = defaultDeps(),
): Promise<string | null> {
  if (!isPendingId(pendingId)) return null;
  const pending = await takePendingSignIn(deps.db, pendingId);
  if (!pending) return null;
  await deps.startSession({ lineUserId: pending.lineUserId, displayName: pending.displayName, pictureUrl: pending.pictureUrl }, { fresh: pending.freshLogin });
  return safeReturnTo(pending.returnTo);
}

/** "Not me": the pending sign-in goes, and no session is opened. */
export async function declinePendingSignIn(pendingId: string | undefined, db: Db = tablesDb()): Promise<void> {
  if (isPendingId(pendingId)) await dropPendingSignIn(db, pendingId);
}
