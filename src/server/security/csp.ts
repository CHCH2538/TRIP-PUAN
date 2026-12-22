import type { NextRequest, NextResponse } from "next/server";

/**
 * The site's whole Content-Security-Policy (SUC-58, ADR 0005 condition 3), in this one module.
 * The proxy gives every request a fresh nonce: scripts run only from our origin with that nonce, so an
 * injected <script> can't run and carry a LIFF ID token off the device. Next reads the nonce from the
 * policy on the request and stamps its own scripts with it (pages must render per request for that).
 *
 * Imported by next.config.ts too, so no `server-only` here.
 */

/**
 * The one switch. false sends the policy as Report-Only (browsers log what it would block, nothing
 * breaks); true enforces the same policy. SUC-58 PR 2 enforces it after the report-only run.
 */
const ENFORCED = true;

export const POLICY_HEADER = ENFORCED ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";

/** Every outside source the browser may reach, by name, with why. Nothing else is allowed. */
const LINE_SOURCES = {
  // LIFF SDK (bundled from npm, not LINE's CDN): app config, tokens and the share picker's ticket.
  api: "https://api.line.me",
  // LIFF SDK: LINE's OpenID configuration and the share picker's result.
  access: "https://access.line.me",
  // LIFF SDK: permission and permanent-link calls on the LIFF host.
  liff: "https://liff.line.me",
  // LIFF SDK: its message translations, fetched on init.
  liffSdk: "https://liffsdk.line-scdn.net",
} as const;

/**
 * The policy for one response. Sources not listed here are deliberately absent:
 * - Appwrite and SlipOK: only our server talks to them; Slip and Receipt images come through our own
 *   authed routes.
 * - LINE profile pictures: stored at sign-in, never shown (avatars are blobatars).
 * - Fonts: next/font serves Anuphan and Unbounded from our origin.
 * - Vercel scripts: the app adds none (no Analytics or Speed Insights).
 */
function policy(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic' (Next's recommendation) trusts what a nonced script loads, such as Next's chunks
    // and the LIFF SDK chunk; 'self' is the fallback for browsers without it. 'wasm-unsafe-eval' lets
    // the on-device QR reader compile its WebAssembly; it allows no JavaScript eval. React needs
    // 'unsafe-eval' in development only, for its error overlay.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    // Style attributes (Trip colours) and the styles vaul and Radix inject carry no nonce, and a nonce
    // here would switch 'unsafe-inline' off. This policy is about scripts.
    "style-src 'self' 'unsafe-inline'",
    // data: the PromptPay QR (an SVG data URI); blob: a picked Slip or Receipt previewed on the device.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${Object.values(LINE_SOURCES).join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    // Every form posts to us (Server Actions). Sign-in is a link and a redirect to LINE, not a form.
    "form-action 'self'",
    "frame-ancestors 'self'", // THROWAWAY: the walk page frames our own pages
  ];
  return directives.join("; ");
}

/**
 * Enforced on every path from next.config.ts while the full policy only reports, so the rules that
 * were already enforced stay so. Once ENFORCED, the proxy's policy covers them and this goes.
 *
 * It must stay empty while ENFORCED: on Vercel a Content-Security-Policy set in next.config headers()
 * reaches the page render ahead of the proxy's request header, and Next reads the nonce from
 * content-security-policy first. This baseline has no script-src, so Next would find no nonce and
 * every script on the page would be blocked. csp.test.ts checks next.config sets none.
 */
export const ENFORCED_BASELINE_HEADERS = ENFORCED
  ? []
  : [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" }];

function createNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
}

/**
 * Wraps the proxy: makes this request's nonce and policy, passes the policy on to the page render
 * (handed to `route` as the request headers for NextResponse.next), and sets it on whatever response
 * `route` returns, redirects included.
 */
export function withContentSecurityPolicy(
  request: NextRequest,
  route: (requestHeaders: Headers) => NextResponse,
): NextResponse {
  const value = policy(createNonce());
  const requestHeaders = new Headers(request.headers);
  // Next reads the nonce from this request header first, so a client-sent one can't stand in for ours.
  requestHeaders.set("Content-Security-Policy", value);
  const response = route(requestHeaders);
  response.headers.set(POLICY_HEADER, value);
  return response;
}
