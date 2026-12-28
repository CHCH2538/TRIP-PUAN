// In its own file so a row with a Slip's eye (SUC-117) loads the check without the Slip screens.

/**
 * A fixed base for resolving relative paths. It is the same on the server and in the browser (these
 * components render on the server, where there is no window), so the result never differs between
 * the two and hydration matches. `.invalid` is reserved and never resolves (RFC 2606).
 */
const BASE = "https://slip.invalid";
const BASE_ORIGIN = new URL(BASE).origin;

/**
 * The only image sources a Slip may use: the picked file's object URL (`blob:`), or a same-origin
 * path such as the authed `/api/trips/{tripId}/slips/{slipId}/image` route. The string is parsed
 * the way the browser will parse it (tabs, newlines and leading spaces removed), and the parsed
 * result is returned, never the input. Anything else (another host, `//host`, `javascript:`,
 * `data:`, an absolute URL, a bare relative path) is refused with null.
 */
export function safeSlipSrc(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src, BASE);
  } catch {
    return null;
  }
  if (url.protocol === "blob:") return url.href;
  // Only a root-relative path lands on BASE_ORIGIN: an absolute URL to the base itself is refused.
  // Dot segments can normalise to "//host" ("/.//evil", "/a/..//evil"), which leaves the origin.
  if (url.origin === BASE_ORIGIN && src.startsWith("/") && !url.pathname.startsWith("//")) {
    return url.pathname + url.search;
  }
  return null;
}
