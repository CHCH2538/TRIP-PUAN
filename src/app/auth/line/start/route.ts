import { NextResponse, type NextRequest } from "next/server";
import { clientKindOf, type FreshSignInTry } from "@/server/auth/fresh-sign-in";
import { LOGIN_REQUEST_COOKIE, LOGIN_REQUEST_MAX_AGE_SECONDS } from "@/server/auth/login-request";
import { clientIpOf } from "@/server/auth/request-headers";
import { safeReturnTo } from "@/server/auth/return-to";
import { getActor } from "@/server/auth/session";
import { beginWebLogin } from "@/server/auth/web-login";

export const dynamic = "force-dynamic";

const FRESH_TRIES = new Map<string | null, FreshSignInTry>([
  ["1", "one-tap"],
  ["password", "password-route"],
]);

/**
 * Sends the browser to LINE Login. `fresh=1` (one tap) or `fresh=password` (the password route): a fresh
 * sign-in (fresh-sign-in.ts) for the signed-in account, whose user ID goes on the server-side row. With
 * nobody signed in it is an ordinary sign-in. The user agent only picks the QR-first screen on a computer.
 */
export async function GET(request: NextRequest) {
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const freshTry = FRESH_TRIES.get(request.nextUrl.searchParams.get("fresh"));
  const actor = freshTry ? await getActor() : null;
  const fresh = freshTry && actor ? { try: freshTry, userId: actor.userId } : undefined;
  const qrFirst = freshTry === "password-route" && clientKindOf(request.headers.get("user-agent")) === "desktop";
  let login;
  try {
    login = await beginWebLogin(request.nextUrl.origin, returnTo, undefined, { fresh, qrFirst, clientIp: clientIpOf(request.headers) });
  } catch (error) {
    // A refusal over the per-address limit (SUC-60) lands here too; its message holds no address.
    console.error("Sign-in start failed:", error instanceof Error ? error.message : "unknown error");
    const signIn = new URL(`/sign-in?${new URLSearchParams({ error: "failed", returnTo })}`, request.nextUrl.origin);
    return NextResponse.redirect(signIn, 303);
  }

  const response = NextResponse.redirect(login.authorizeUrl);
  response.cookies.set(LOGIN_REQUEST_COOKIE, login.cookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth/line",
    maxAge: LOGIN_REQUEST_MAX_AGE_SECONDS,
  });
  return response;
}
