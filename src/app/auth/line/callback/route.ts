import { NextResponse, type NextRequest } from "next/server";
import {
  LOGIN_REQUEST_COOKIE,
  PENDING_SIGN_IN_COOKIE,
  PENDING_SIGN_IN_COOKIE_PATH,
  PENDING_SIGN_IN_MAX_AGE_SECONDS,
  PENDING_SIGN_IN_PAGE,
} from "@/server/auth/login-request";
import { FRESH_NOT_PROVEN_COOKIE, FRESH_NOT_PROVEN_MAX_AGE_SECONDS } from "@/server/auth/fresh-sign-in";
import { completeWebLogin } from "@/server/auth/web-login";

export const dynamic = "force-dynamic";

/**
 * LINE Login redirects here. Success, or a fresh login for another LINE user (no session opened, the old
 * one kept, SUC-62), goes to the page the person wanted. Verified but without this
 * browser's /start cookie: the "continue as <name>" screen, its pending ID in an httpOnly cookie (never
 * the URL). Anything else back to sign-in.
 */
export async function GET(request: NextRequest) {
  const result = await completeWebLogin({
    origin: request.nextUrl.origin,
    searchParams: request.nextUrl.searchParams,
    cookieValue: request.cookies.get(LOGIN_REQUEST_COOKIE)?.value,
    userAgent: request.headers.get("user-agent"),
  });

  const target =
    result.outcome === "signed-in" || result.outcome === "not-proven"
      ? new URL(result.returnTo, request.nextUrl.origin)
      : result.outcome === "confirm"
        ? new URL(PENDING_SIGN_IN_PAGE, request.nextUrl.origin)
        : new URL(`/sign-in?${new URLSearchParams({ error: result.outcome, returnTo: result.returnTo })}`, request.nextUrl.origin);

  const response = NextResponse.redirect(target, 303);
  response.cookies.delete({ name: LOGIN_REQUEST_COOKIE, path: "/auth/line" });
  // SUC-59 safety net: remember an unproven fresh login for what the screen shows (set only from the
  // verified result, never from this request's query). The confirm hop opens the session in this same browser.
  if (result.outcome === "signed-in" || result.outcome === "confirm" || result.outcome === "not-proven") {
    if (result.outcome === "not-proven" || result.freshNotProven) {
      response.cookies.set(FRESH_NOT_PROVEN_COOKIE, "1", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: FRESH_NOT_PROVEN_MAX_AGE_SECONDS,
      });
    } else {
      response.cookies.delete({ name: FRESH_NOT_PROVEN_COOKIE, path: "/" });
    }
  }
  if (result.outcome === "confirm") {
    response.cookies.set(PENDING_SIGN_IN_COOKIE, result.pendingId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: PENDING_SIGN_IN_COOKIE_PATH,
      maxAge: PENDING_SIGN_IN_MAX_AGE_SECONDS,
    });
  }
  return response;
}
