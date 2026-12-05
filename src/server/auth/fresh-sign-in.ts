import "server-only";
import type { ActionResult } from "@/lib/action-result";
import { InvalidInputError, type Actor } from "../data/mutation";
import { safeReturnTo } from "./return-to";

/**
 * A fresh sign-in (SUC-48, SUC-59, SUC-62; ADR 0006): some changes need a web session opened in the last
 * 10 minutes by a LINE login this server asked for, in which LINE reports a sign-in method. Used for the
 * Trip's receiving account, accepting the Money holder role, your own PromptPay (not the first save) and
 * deleting your account.
 *
 * How a session becomes fresh, all server-side:
 * 1. The gate's button goes to /auth/line/start with `fresh=1` (one tap: no `prompt=login`, so LINE's
 *    auto login can answer) or `fresh=password` (the password route: `prompt=login`, LINE asks for its
 *    email and password or a QR code). /start saves the try AND the signed-in account's user ID on the
 *    login request row. The callback never reads a flag from its own query.
 * 2. The callback verifies the ID token (nonce included). `provesFreshLogin` needs the row's saved user ID
 *    to equal the token's `sub`, and an `amr` of lineautologin, pwd, lineqr or mfa, on either try. Single
 *    sign-on (`linesso`), a missing `amr` or anything else never counts. A different `sub` opens no
 *    session at all: the fresh flow never switches accounts. The row lives 10 minutes, used once.
 * 3. Only then is the new session recorded as fresh (sign-ins.ts, keyed by a hash of the session ID).
 *    getActor sets `Actor.signedInAt` only for such a session, opened by our server (provider "server").
 *
 * What it protects against: a stolen session cookie (it can't open a new session; that needs LINE).
 * What it accepts (owner, SUC-62): someone holding an unlocked phone that is signed in to LINE passes,
 * because LINE's auto login asks them for nothing. The receiving-account change also gets a notice and a
 * delay (built separately). The user agent only picks what the gate shows; it never decides proof.
 */
export const FRESH_SIGN_IN_MINUTES = 10;

/** LINE `amr` values that count (SUC-62 security criteria). Not linesso, not a missing amr, nothing else. */
const PROVING_METHODS = new Set(["lineautologin", "pwd", "lineqr", "mfa"]);

/**
 * THE proof rule. `freshFor`: the user ID the /start row saved from the signed-in session (null: the
 * request wasn't fresh). True only when the verified login is that same LINE user and LINE reports one of
 * the methods above. The account ID is the LINE user ID (account.ts), so the two compare directly.
 */
export function provesFreshLogin(freshFor: string | null, login: { lineUserId: string; amr: readonly string[] }): boolean {
  return freshFor !== null && freshFor === login.lineUserId && login.amr.some((method) => PROVING_METHODS.has(method));
}

/** Which button a fresh login came from: one tap (auto login allowed) or the password route (`prompt=login`). */
export type FreshSignInTry = "one-tap" | "password-route";

/** A coarse client kind from the user agent. What the gate shows (and the SUC-62 device log) only: never proof. */
export type ClientKind = "line-ios" | "line-android" | "safari" | "chrome" | "desktop" | "other";

export function clientKindOf(userAgent: string | null | undefined): ClientKind {
  const ua = userAgent ?? "";
  if (!ua) return "other";
  if (isInLineApp(ua)) return /iPhone|iPad|iPod/.test(ua) ? "line-ios" : /Android/.test(ua) ? "line-android" : "other";
  if (!/Mobi|Android|iPhone|iPad|iPod/.test(ua)) return "desktop";
  if (/SamsungBrowser|EdgA|EdgiOS|OPR|OPiOS|FxiOS|Firefox|YaBrowser|UCBrowser/.test(ua)) return "other";
  if (/CriOS|Chrome\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua) && /iPhone|iPad|iPod/.test(ua)) return "safari";
  return "other";
}

/**
 * Safety net (SUC-59, SUC-62): the callback sets this httpOnly cookie when a fresh login came back
 * unproven (single sign-on, no method, or another LINE user), and clears it after a proven one. It only
 * picks what FreshSignIn shows (the password route as a second option); it grants nothing, so a forged
 * one is harmless.
 */
export const FRESH_NOT_PROVEN_COOKIE = "tp_fresh_not_proven";
export const FRESH_NOT_PROVEN_MAX_AGE_SECONDS = FRESH_SIGN_IN_MINUTES * 60;

/** LINE's in-app browser names itself `Line/<version>` in its user agent. */
export const isInLineApp = (userAgent: string | null | undefined): boolean => /\bLine\//.test(userAgent ?? "");

/** The issue code a mutation refuses with when the sign-in is too old. */
export const FRESH_SIGN_IN_ISSUE = "reauth";

/**
 * THE check: true when the actor's session is a fresh one (see above) that opened less than 10 minutes
 * ago. Never for an actor with no `signedInAt` (an ordinary session, the bot, a connection).
 */
export function isFreshSignIn(actor: Actor | null, now: number = Date.now()): boolean {
  const signedAt = actor?.signedInAt ? Date.parse(actor.signedInAt) : Number.NaN;
  return Number.isFinite(signedAt) && now - signedAt < FRESH_SIGN_IN_MINUTES * 60_000;
}

/** For a mutation's authorize or run: refuses a stale sign-in with the `reauth` issue (runAction returns it). */
export function requireFreshSignIn(actor: Actor | null, mutation: string, now: number = Date.now()): void {
  if (!isFreshSignIn(actor, now)) throw new InvalidInputError(mutation, [{ path: "signIn", code: FRESH_SIGN_IN_ISSUE }]);
}

/** For a Server Action: true when the change was refused only because the sign-in is too old. */
export function needsFreshSignIn(result: ActionResult<unknown>): boolean {
  return !result.ok && result.error === "invalid" && result.issues.some((issue) => issue.code === FRESH_SIGN_IN_ISSUE);
}

/**
 * Where to send someone for a fresh LINE sign-in, one tap, coming back to `returnTo` (same-site paths
 * only: anything else, or the sign-in page, comes back to "/"). /auth/line/start and the callback check it again.
 */
export function freshSignInHref(returnTo: string): string {
  return `/auth/line/start?${new URLSearchParams({ returnTo: safeReturnTo(returnTo), fresh: "1" })}`;
}

/** The same by the password route (SUC-62): LINE asks for its email and password, or a QR code. */
export function freshSignInPasswordHref(returnTo: string): string {
  return `/auth/line/start?${new URLSearchParams({ returnTo: safeReturnTo(returnTo), fresh: "password" })}`;
}
