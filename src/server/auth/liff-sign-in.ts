import "server-only";
import { isInsideLine } from "@/lib/inside-line";
import { isLiffId } from "@/lib/liff-id";
import { tablesDb } from "../data/db";
import type { Actor, MutationContext } from "../data/mutation";
import { claimLiffIdToken } from "../data/sign-ins";
import { readLineLoginEnv } from "../env";
import { checkLimit, SIGN_IN_STARTS_PER_MINUTE } from "../limits";
import { verifyIdToken, type LineProfile, type VerifiedLineLogin } from "./line";
import { clientIpOf, isSameOriginRequest } from "./request-headers";
import { safeReturnTo } from "./return-to";
import { getActor, startSession } from "./session";

/**
 * Sign-in inside LINE with the LIFF ID token (SUC-44, ADR 0005), behind one switch.
 *
 * THE switch: `LIFF_SIGN_IN` exactly "on", read per request, AND a well-formed `NEXT_PUBLIC_LIFF_ID`
 * whose channel part (before the dash) is our `LINE_LOGIN_CHANNEL_ID`. Anything else is off, and off,
 * this path is inert: the sign-in page has no LIFF step and the token check refuses.
 *
 * Trust: the token's `aud` is the LINE Login channel, so EVERY LIFF app on that channel can mint a token
 * that passes. Only Trip Puan's own LIFF apps, on our own origins, may sit on it (owner, LINE console).
 *
 * The token is never stored or logged: only a hash of it, for single use. A LIFF sign-in session is
 * never a fresh one (SUC-59): only a forced LINE login proves that.
 */

type EnvSource = Record<string, string | undefined>;

/** Our LINE Login channel ID when the switch is on, else null. */
export function liffSignInChannel(source: EnvSource = process.env): string | null {
  if (source.LIFF_SIGN_IN !== "on") return null;
  const liffId = source.NEXT_PUBLIC_LIFF_ID;
  if (!isLiffId(liffId)) return null;
  let channelId: string;
  try {
    channelId = readLineLoginEnv(source).LINE_LOGIN_CHANNEL_ID;
  } catch {
    return null;
  }
  return liffId.split("-")[0] === channelId ? channelId : null;
}

/** For the sign-in page's gate (and later the Invite link builder): is the LIFF sign-in on? */
export const isLiffSignInOn = (source: EnvSource = process.env): boolean => liffSignInChannel(source) !== null;

/** Why a LIFF sign-in was turned away. Logged by name only, never with a value. */
export type LiffSignInRefusal = "off" | "bad-shape" | "cross-origin" | "rate-limited" | "verify-failed" | "stale" | "replayed" | "other-session";

export type LiffSignInResult = { ok: true; returnTo: string } | { ok: false };

export type LiffSignInDeps = {
  db: MutationContext["db"];
  env?: EnvSource;
  /** LINE's verify endpoint, plus our re-check of iss, aud, exp and sub (line.ts). No nonce: LIFF sets its own. */
  verify(idToken: string, channelId: string): Promise<VerifiedLineLogin>;
  /** The signed-in person on this request, or null (a stale or invalid cookie counts as none). */
  currentActor(): Promise<Actor | null>;
  startSession(profile: LineProfile, options: { fresh: false }): Promise<void>;
};

const defaultDeps = (): LiffSignInDeps => ({
  db: tablesDb(),
  verify: (idToken, channelId) => verifyIdToken({ idToken, channelId }),
  currentActor: getActor,
  startSession,
});

/** Three base64url parts, under 4 KB. */
const ID_TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ID_TOKEN_MAX_LENGTH = 4096;

/** A token issued longer ago than this is refused; the redirect sign-in takes over. */
const MAX_TOKEN_AGE_MS = 10 * 60_000;
/** Clock skew allowed for a token issued "in the future". */
const MAX_CLOCK_SKEW_MS = 60_000;

/** The limiter's scope for sign-ins per network address: the same budget as /auth/line/start (SUC-60). */
const SIGN_IN_LIMIT_SCOPE = "sign-in-start";

/**
 * The token check, in ADR 0005's order: switch and shape, Origin, rate limit, LINE verifies, fresh `iat`,
 * single use, existing session, then open the session. Verify and `iat` come before the single-use insert,
 * so unverified tokens never reach the table. Unexpected failures (the store, Appwrite) throw.
 */
export async function signInWithLiffToken(
  input: { idToken: unknown; returnTo: unknown; headers: Pick<Headers, "get"> },
  deps: LiffSignInDeps = defaultDeps(),
): Promise<LiffSignInResult> {
  const { idToken, headers } = input;
  const fromLine = isInsideLine(headers.get("user-agent")) ? "yes" : "no";
  const refuse = (reason: LiffSignInRefusal): LiffSignInResult => {
    console.warn(`LIFF sign-in refused: ${reason} (in LINE app browser: ${fromLine})`);
    return { ok: false };
  };

  const channelId = liffSignInChannel(deps.env);
  if (!channelId) return refuse("off");
  if (typeof idToken !== "string" || idToken.length >= ID_TOKEN_MAX_LENGTH || !ID_TOKEN_SHAPE.test(idToken)) return refuse("bad-shape");
  const returnTo = safeReturnTo(input.returnTo);

  if (!isSameOriginRequest(headers)) return refuse("cross-origin");

  const ip = clientIpOf(headers);
  // Fails closed: with the limiter down, a refusal only costs the redirect sign-in.
  const withinLimit = !ip || (await checkLimit(deps.db, SIGN_IN_LIMIT_SCOPE, ip, { perMinute: SIGN_IN_STARTS_PER_MINUTE, failClosed: true }));
  if (!withinLimit) return refuse("rate-limited");

  let verified: VerifiedLineLogin;
  try {
    verified = await deps.verify(idToken, channelId);
  } catch {
    return refuse("verify-failed");
  }

  const now = Date.now();
  const issuedAt = verified.issuedAt?.getTime();
  if (issuedAt === undefined || now - issuedAt > MAX_TOKEN_AGE_MS || issuedAt - now > MAX_CLOCK_SKEW_MS) return refuse("stale");

  // `exp` is always set by verifyIdToken; the fallback only keeps the row past every possible replay.
  const expiresAt = verified.expiresAt ?? new Date(issuedAt + 60 * 60_000);
  if (!(await claimLiffIdToken(deps.db, idToken, expiresAt))) return refuse("replayed");

  const { profile } = verified;
  const actor = await deps.currentActor();
  if (actor) {
    // Never switch accounts from here: another person's session stays as it is.
    if (actor.userId !== profile.lineUserId) return refuse("other-session");
    return { ok: true, returnTo };
  }

  await deps.startSession(profile, { fresh: false });
  return { ok: true, returnTo };
}
