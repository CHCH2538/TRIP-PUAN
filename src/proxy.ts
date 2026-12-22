import { NextResponse, type NextRequest } from "next/server";
import { isInsideLine } from "@/lib/inside-line";
import { SESSION_COOKIE } from "@/server/auth/cookies";
import { isPublicPath } from "@/server/auth/public-paths";
import { liffEndpointResponse } from "@/server/liff-endpoint";
import { withContentSecurityPolicy } from "@/server/security/csp";

/** Every response, redirects included, carries the Content-Security-Policy and its nonce (SUC-58). */
export function proxy(request: NextRequest) {
  return withContentSecurityPolicy(request, (requestHeaders) => {
    // THROWAWAY (UI walk branch, never merge): who looks, in which language, from the address. Sample data only.
    const q = request.nextUrl.searchParams;
    for (const [param, header] of [["_as", "x-walk-as"], ["_l", "x-walk-lang"], ["_stale", "x-walk-stale"]] as const) {
      const value = q.get(param);
      if (value) requestHeaders.set(header, value);
      else requestHeaders.delete(header);
    }
    return route(request, requestHeaders);
  });
}

/**
 * Fast check only: no session cookie on a private page → sign-in, then back to the same URL
 * (path + query, so invite links survive). Pages still verify the session with Appwrite.
 */
function route(request: NextRequest, requestHeaders: Headers) {
  const { pathname, search } = request.nextUrl;
  // A liff.line.me link lands on the site root with ?liff.state=<path> (SUC-42).
  const liffEndpoint = liffEndpointResponse(request, requestHeaders);
  if (liffEndpoint) return liffEndpoint;
  if (pathname || isPublicPath(pathname) || request.cookies.has(SESSION_COOKIE)) return NextResponse.next({ request: { headers: requestHeaders } });
  // A signed-out visitor at the bare site root, outside LINE (a link in a post, a search result), meets the
  // landing page first; it has its own sign-in button. Inside LINE, and with any query, / signs in as before.
  if (pathname === "/" && search === "" && !isInsideLine(request.headers.get("user-agent"))) {
    return NextResponse.redirect(new URL("/welcome", request.url));
  }
  const signIn = new URL("/sign-in", request.url);
  signIn.searchParams.set("returnTo", `${pathname}${search}`);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
