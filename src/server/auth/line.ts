import "server-only";
import { z } from "zod";

// LINE Login v2.1. https://developers.line.biz/en/reference/line-login/
const AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
const TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";
const VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";
const ISSUER = "https://access.line.me";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** A LINE profile we trust: it came from LINE's own verify endpoint. */
export type LineProfile = {
  /** LINE user ID (`sub`), e.g. "U" + 32 hex chars. Same ID the bot sees (same provider). */
  lineUserId: string;
  displayName: string;
  pictureUrl: string | null;
};

/**
 * LINE profile pictures are served from this host only. Use this when storing AND when rendering:
 * a person can edit their own prefs, so a stored URL is not proof it came from LINE.
 */
export function isLinePictureUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "profile.line-scdn.net" && url.port === "" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Sign-in failed. The message is safe to log: at most the step, LINE's HTTP status and LINE's own
 * `error` / `error_description` (OAuth error codes), with anything we sent scrubbed out. Never a code,
 * token, PKCE verifier or secret.
 */
export class LineAuthError extends Error {
  constructor(reason: string) {
    super(`LINE sign-in failed: ${reason}`);
    this.name = "LineAuthError";
  }
}

export function buildAuthorizeUrl(params: {
  channelId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  /** A fresh sign-in (SUC-48): LINE shows its sign-in screen even if the person is signed in already. */
  forceLogin?: boolean;
  /** Show the QR code first on LINE's screen (SUC-62: the password route on a computer). Display only. */
  qrFirst?: boolean;
}): string {
  const url = new URL(AUTHORIZE_URL);
  const query = new URLSearchParams({
    response_type: "code",
    client_id: params.channelId,
    redirect_uri: params.redirectUri,
    state: params.state,
    nonce: params.nonce,
    scope: "openid profile",
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
    // Offer "add the ทริปป่วน bot as a friend" on the consent screen, so 1:1 bot messages can reach them.
    // Needs the bot's LINE Official Account linked to this Login channel; LINE ignores it otherwise.
    bot_prompt: "normal",
  });
  // LINE Login v2.1 docs: `prompt=login` shows LINE's sign-in screen even to someone already signed in,
  // and turns auto login off. (`max_age` is documented only by reference to OIDC; we don't rely on it.)
  if (params.forceLogin) query.set("prompt", "login");
  if (params.qrFirst) query.set("initial_amr_display", "lineqr");
  url.search = query.toString();
  return url.toString();
}

/** Longest piece of LINE's error text we keep. */
const ERROR_TEXT_MAX = 160;

/**
 * LINE's `error` and `error_description`, made safe to log: printable characters only, capped, and
 * with every value we sent replaced, in case LINE ever echoes one back.
 */
async function lineErrorText(response: Response, sent: Record<string, string>): Promise<string> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return "";
  }
  const field = (key: string) => {
    const value = (body as Record<string, unknown> | null)?.[key];
    return typeof value === "string" ? value : "";
  };
  let text = [field("error"), field("error_description")].filter(Boolean).join(": ");
  for (const value of Object.values(sent)) if (value.length >= 4) text = text.split(value).join("[redacted]");
  text = text.replace(/[^\x20-\x7E]/g, " ").trim().slice(0, ERROR_TEXT_MAX);
  return text ? ` (${text})` : "";
}

async function postForm(fetch: Fetch, step: "token" | "verify", url: string, form: Record<string, string>): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    cache: "no-store",
  });
  if (!response.ok) throw new LineAuthError(`LINE ${step} returned ${response.status}${await lineErrorText(response, form)}`);
  return response.json();
}

const tokenResponse = z.object({ id_token: z.string().min(1) });

/** Trades the authorization code (plus PKCE verifier) for an ID token. */
export async function exchangeCode(
  params: { channelId: string; channelSecret: string; code: string; redirectUri: string; codeVerifier: string },
  fetch: Fetch = globalThis.fetch,
): Promise<string> {
  const body = await postForm(fetch, "token", TOKEN_URL, {
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.channelId,
    client_secret: params.channelSecret,
    code_verifier: params.codeVerifier,
  });
  const parsed = tokenResponse.safeParse(body);
  if (!parsed.success) throw new LineAuthError("no ID token in response");
  return parsed.data.id_token;
}

const idTokenClaims = z.object({
  iss: z.string(),
  sub: z.string().regex(/^U[0-9a-f]{32}$/),
  aud: z.string(),
  exp: z.number(),
  // When LINE issued the token (seconds). The LIFF sign-in (SUC-44) refuses an old one. Not a number: none.
  iat: z.number().optional().catch(undefined),
  nonce: z.string().optional(),
  name: z.string().default(""),
  picture: z.string().optional(),
  // How the person signed in (pwd, lineautologin, lineqr, linesso, mfa). Anything but a list of strings: none.
  amr: z.array(z.string()).optional().catch(undefined),
});

/**
 * A verified LINE login: the profile, and how LINE says the person signed in (`amr`, SUC-59). `issuedAt`
 * and `expiresAt` (the token's `iat` and `exp`) are for the LIFF sign-in's freshness and single use (SUC-44).
 */
export type VerifiedLineLogin = { profile: LineProfile; amr: string[]; issuedAt?: Date; expiresAt?: Date };

/**
 * Checks an ID token with LINE's verify endpoint (works for web login and LIFF tokens),
 * then re-checks issuer, audience, expiry and nonce ourselves. `amr` comes from that verified token only.
 */
export async function verifyIdToken(
  params: { idToken: string; channelId: string; nonce?: string },
  fetch: Fetch = globalThis.fetch,
  now: () => number = Date.now,
): Promise<VerifiedLineLogin> {
  const form: Record<string, string> = { id_token: params.idToken, client_id: params.channelId };
  if (params.nonce !== undefined) form.nonce = params.nonce;

  const parsed = idTokenClaims.safeParse(await postForm(fetch, "verify", VERIFY_URL, form));
  if (!parsed.success) throw new LineAuthError("unexpected ID token claims");
  const claims = parsed.data;

  if (claims.iss !== ISSUER) throw new LineAuthError("wrong issuer");
  if (claims.aud !== params.channelId) throw new LineAuthError("wrong audience");
  if (claims.exp * 1000 <= now()) throw new LineAuthError("expired");
  if (params.nonce !== undefined && claims.nonce !== params.nonce) throw new LineAuthError("nonce mismatch");

  const pictureUrl = claims.picture && isLinePictureUrl(claims.picture) ? claims.picture : null;
  return {
    profile: { lineUserId: claims.sub, displayName: claims.name, pictureUrl },
    amr: claims.amr ?? [],
    issuedAt: claims.iat === undefined ? undefined : new Date(claims.iat * 1000),
    expiresAt: new Date(claims.exp * 1000),
  };
}
