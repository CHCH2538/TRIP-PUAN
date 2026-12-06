import "server-only";

type RequestHeaders = Pick<Headers, "get">;

/**
 * True when a POST comes from our own pages: its Origin names this request's host. A missing, opaque
 * ("null") or different Origin is refused. Next already refuses cross-origin Server Actions; the sign-in
 * actions check again because they are ways into a session.
 */
export function isSameOriginRequest(headers: RequestHeaders): boolean {
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The caller's address as Vercel's edge sets it (it overwrites what the client sends). For limits only. */
export function clientIpOf(headers: RequestHeaders): string | null {
  return headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}
