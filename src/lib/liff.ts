// LIFF, browser only: sending share cards with shareTargetPicker (SUC-42), and handing the LIFF ID token
// to the sign-in page when LIFF_SIGN_IN is on (getLiffIdToken, SUC-44, ADR 0005). Our session is always
// one our server opens, so this never calls liff.login(), never reads the access token, reads the ID
// token only in getLiffIdToken, and never lets liff.init() log in by itself (see mayInit). The SDK is imported on first
// use, so it stays out of the server bundle and first load; it starts on the LIFF endpoint (see
// startLiffOnEndpoint) and on pages that share. Any LIFF failure means "unavailable": the caller falls
// back to LINE's share URL. openInPhoneBrowser (SUC-81) leaves LINE's browser for the phone's own.
import type { Liff } from "@line/liff";
import type { ShareMessage } from "@/domain/share-cards";
import { isLiffId } from "./liff-id";
import { liffStateTarget } from "./liff-state";

export type ShareResult = "sent" | "cancelled" | "unavailable";

/**
 * Set in this tab while liff.init() runs; cleared when it returns. Still set on a later page load means
 * an init left the page instead of finishing, so LIFF is never started again in this tab: a page must
 * never reload itself because of LIFF. One exception (SUC-42): on the endpoint the value is the SHA-256
 * of the target we checked (never the target: an Invite link carries its token there), and landing on
 * exactly that page means the SDK's own redirect, made once its session was saved. Anywhere else, or
 * after a login hop (which comes back to the endpoint, not the target), it is "1", which no hash equals.
 */
const INIT_PENDING_KEY = "tp:liff-init-pending";
const LEFT_THE_PAGE = "1";

/** Set in this tab once the SDK has its session here: later pages may init without LINE's tokens. */
const SESSION_KEY = "tp:liff-session";

let ready: Promise<Liff | null> | undefined;

/**
 * The initialised SDK, once per page load; null without a well-formed LIFF ID or when init fails.
 * `endpointTarget`: on the LIFF endpoint, the checked target the SDK will go on to by itself.
 */
function loadLiff(endpointTarget?: string): Promise<Liff | null> {
  ready ??= (async () => {
    // Read here, not at module load, so it is inlined at build time and tests can set it.
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
    if (typeof window === "undefined" || !isLiffId(liffId)) return null;
    try {
      const { default: liff } = await import("@line/liff");
      if (!(await mayInit(liff))) return null;
      writeFlag(INIT_PENDING_KEY, endpointTarget ? await sha256(endpointTarget) : LEFT_THE_PAGE);
      await liff.init({ liffId });
      writeFlag(INIT_PENDING_KEY, null);
      writeFlag(SESSION_KEY, "1");
      return liff;
    } catch {
      writeFlag(INIT_PENDING_KEY, null);
      return null;
    }
  })();
  return ready;
}

/**
 * In LINE's LIFF browser, liff.init() calls liff.login() (a full-page hop to LINE's "Logging in" and
 * back) unless it has a LIFF session: LINE's tokens in the URL fragment (LINE's own LIFF transition),
 * or the one it saved on an earlier page in this tab. In-app navigation and reloads lose the fragment,
 * and the hop comes back the same way, so it could reload in a loop. Without either, the share link
 * is used. Outside LINE's client, init never logs in by itself.
 */
async function mayInit(liff: Liff): Promise<boolean> {
  const pending = readFlag(INIT_PENDING_KEY);
  if (pending !== null) {
    if (pending === LEFT_THE_PAGE || pending !== (await sha256(currentPage()))) return false;
    // The SDK's own redirect from the endpoint to the target: it saved its session first.
    writeFlag(SESSION_KEY, "1");
    writeFlag(INIT_PENDING_KEY, null);
  }
  return !liff.isInClient() || hasLiffTokens() || readFlag(SESSION_KEY) !== null;
}

function hasLiffTokens(): boolean {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  return fragment.has("access_token") && fragment.has("feature_token");
}

function currentPage(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

/** Hex SHA-256. Without Web Crypto it throws, and loadLiff counts that as "no LIFF". */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readFlag(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // No storage (private mode): no session flag either, so the token check alone keeps the LIFF
    // browser from logging in.
  }
}

/**
 * The LIFF endpoint's client entry (SUC-42, ADR 0003): `/?liff.state=<path>` inside LINE. Starts LIFF
 * here, where LINE's tokens are, so the SDK saves its session and the pages after it can share.
 * `go` leaves the page for a path on this site (location.replace; passed in for tests). Once per page
 * load: a second start would find its own pending flag and take it for a login hop.
 */
export function startLiffOnEndpoint(go: (path: string) => void = (path) => window.location.replace(path)): Promise<void> {
  endpointStarted ??= startOnEndpoint(go);
  return endpointStarted;
}

let endpointStarted: Promise<void> | undefined;

async function startOnEndpoint(go: (path: string) => void): Promise<void> {
  const target = liffStateTarget(new URLSearchParams(window.location.search));
  // A target we won't follow: the SDK must never see it, so it never loads.
  if (!target) return go("/");
  // An init left this tab before (a login hop came back here): one hop is the most, ever.
  if (readFlag(INIT_PENDING_KEY) !== null) {
    writeFlag(INIT_PENDING_KEY, LEFT_THE_PAGE);
    return go(target);
  }
  // The SDK reads liff.state itself: leave it only the target we checked, so its reading can't differ
  // from ours. The fragment (LINE's tokens) stays.
  window.history.replaceState(window.history.state, "", `/?liff.state=${encodeURIComponent(target)}${window.location.hash}`);
  await loadLiff(target);
  // Still here: the SDK didn't go on by itself (no LIFF, init failed, or it finished in place).
  go(target);
}

function canShare(liff: Liff): boolean {
  try {
    // Logged in only when the page was opened through the liff.line.me URL (or the person logged in
    // to LIFF before); the endpoint URL opened directly in LINE's browser is not, even in the client.
    return liff.isLoggedIn() && liff.isApiAvailable("shareTargetPicker");
  } catch {
    return false;
  }
}

/** True when LINE's share picker can open here: inside LINE, or already logged in to LIFF. */
export async function canShareToLine(): Promise<boolean> {
  const liff = await loadLiff();
  return liff !== null && canShare(liff);
}

/** Opens LINE's share picker with the messages. The person picks a chat; LINE sends them as theirs. */
export async function shareToLine(messages: ShareMessage[]): Promise<ShareResult> {
  const liff = await loadLiff();
  if (!liff || !canShare(liff)) return "unavailable";
  try {
    // Our Flex builder's loose objects; LINE validates the JSON and fails the call if it is wrong.
    const result = await liff.shareTargetPicker(messages as Parameters<Liff["shareTargetPicker"]>[0]);
    return result ? "sent" : "cancelled";
  } catch {
    return "unavailable";
  }
}

/**
 * SUC-81: opens a page of this site in the phone's own browser, out of LINE's (which saves no file).
 * With LIFF running here, LIFF's own way out; otherwise (LIFF starts only under mayInit's rules) a
 * plain visit to `url`, which carries LINE's `openExternalBrowser=1` mark. `url` is absolute and holds
 * no data and no token: the person signs in again in that browser. Only a page of this site: any other
 * address (another origin, a relative or broken one) opens nothing. `go` is passed in for tests.
 */
export async function openInPhoneBrowser(url: string, go: (url: string) => void = (to) => window.location.assign(to)): Promise<void> {
  if (!isThisSite(url)) return;
  const liff = await loadLiff();
  try {
    if (liff) return liff.openWindow({ url, external: true });
  } catch {
    // LIFF couldn't: the plain visit below.
  }
  go(url);
}

/** True for an absolute address on this page's own origin. */
function isThisSite(url: string): boolean {
  try {
    return typeof window !== "undefined" && new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * The LIFF ID token for the sign-in page's LIFF step (SUC-44, ADR 0005), or null. Only inside LINE's
 * client, with LIFF already logged in in this tab (opened through the liff.line.me URL); LIFF starts
 * here only under mayInit's rules and never logs in, so this can't cause a LINE login hop. The token is
 * only ever posted to our own server, never stored or put in a URL.
 */
export async function getLiffIdToken(): Promise<string | null> {
  const liff = await loadLiff();
  if (!liff) return null;
  try {
    return liff.isInClient() && liff.isLoggedIn() ? liff.getIDToken() : null;
  } catch {
    return null;
  }
}
