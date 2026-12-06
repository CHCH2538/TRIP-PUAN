/**
 * A liff.line.me link (`https://liff.line.me/<LIFF ID>/trips/x`) opens the LIFF endpoint, the site
 * root, with the rest of the path in `?liff.state=`. Inside LINE the endpoint starts LIFF and the SDK
 * goes on to the path; elsewhere the proxy sends the person straight on (SUC-42, src/server/
 * liff-endpoint.ts). Either way only the path this returns is followed: anything else is dropped. No
 * page lets the SDK log in by itself more than once a tab (src/lib/liff.ts), so the hop can't come
 * back here in a loop.
 */
import { INVITE_TOKEN_SHAPE } from "./invite-token-shape";

const BASE = "https://same-site.invalid";

export function liffStateTarget(search: URLSearchParams): string | null {
  const state = search.get("liff.state");
  if (!state || !isSameSitePath(state)) return null;
  let url: URL;
  try {
    url = new URL(state, BASE);
  } catch {
    return null;
  }
  // One hop only: a target that carries its own liff.state would send the proxy round again.
  if (url.origin !== BASE || url.searchParams.has("liff.state")) return null;
  const target = `${url.pathname}${url.search}${url.hash}`;
  // Check the result too: URL folds dot segments, so "/.//evil.com" becomes "//evil.com", which a
  // redirect would read as another host.
  if (!isSameSitePath(target) || target === "/") return null;
  // An Invite link on the LIFF URL (SUC-44) carries its token here: follow it only as /join/<token>.
  if (!isJoinPathOk(url.pathname)) return null;
  return target;
}

/** Anything under /join must be exactly /join/<a well-formed Invite token>; other paths pass. */
function isJoinPathOk(pathname: string): boolean {
  if (pathname !== "/join" && !pathname.startsWith("/join/")) return true;
  return INVITE_TOKEN_SHAPE.test(pathname.slice("/join/".length));
}

/** A path on this site: starts with one "/", never "//", and has no backslash (browsers read "\\" as "/"). */
function isSameSitePath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}
