// /api/ is public because its callers are machines (LINE webhook, health checks), not people with a
// session cookie. Every route handler under /api checks its own auth (signature or session), and
// api-routes.test.ts makes each new route name that check before it can ship.
// /stickers/ holds the public Fluent emoji files in public/stickers (the sign-in screen shows one).
// /cards/ holds static LINE card art in public/cards (SUC-45): LINE's servers fetch it with no cookie.
// It holds no Trip data, only the same picture for every Trip.
// /brand/ holds the brand files in public/brand (the sign-in wordmark, the manifest's icons).
// /icon.svg, /apple-icon.png and /manifest.webmanifest are the app icon and manifest that browsers
// and home screens fetch, often with no cookie. None of these holds any Trip or Member data.
// /.well-known/ holds the OAuth metadata documents Claude reads with no cookie (SUC-29); /api/oauth/*
// is already public under /api/. /oauth/authorize is NOT public: a signed-out person signs in first.
// /account-deleted is the same words for everyone, shown once deleting the account signed them out (SUC-54).
// /welcome (the landing page) and /privacy are the same words for everyone too, and must open with no
// session: they are what a stranger reads before deciding to sign in (launch plan, Dec 2026).
const PUBLIC_PREFIXES = ["/sign-in", "/auth/", "/api/", "/stickers/", "/cards/", "/brand/", "/.well-known/", "/account-deleted", "/welcome", "/privacy", "/dev/preview"];
const PUBLIC_FILES = new Set(["/icon.svg", "/apple-icon.png", "/manifest.webmanifest"]);

/** Paths the proxy lets through without a session cookie. Everything else redirects to sign-in. */
export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_FILES.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`));
}
