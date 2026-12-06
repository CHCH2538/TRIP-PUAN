import { readdirSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The proxy lets every /api/ path through without a session (public-paths.ts), so each route handler
 * checks its own auth. This list names that check for every route. A new route fails this test until
 * it is added here, so nobody ships an open API route by accident.
 *   none           : no caller identity needed, returns nothing private
 *   line-signature : verifies the X-Line-Signature header against the channel secret
 *   session        : calls requireActor() / getActor() and refuses without a session
 *   cron-secret    : compares "Authorization: Bearer <CRON_SECRET>" in constant time (Vercel Cron)
 *   oauth-grant    : the caller proves a code (with its PKCE verifier) or a token (src/server/oauth)
 */
const API_ROUTE_AUTH: Record<string, "none" | "line-signature" | "session" | "cron-secret" | "oauth-grant"> = {
  // getMyDataFor: the signed-in person's own data only; 401 when signed out (SUC-54).
  "/api/account/export": "session",
  "/api/cron/pool-digest": "cron-secret",
  "/api/cron/reminders": "cron-secret",
  "/api/cron/slip-drafts": "cron-secret",
  "/api/health": "none",
  "/api/line/webhook": "line-signature",
  // SUC-29: the MCP endpoint acts only for the person behind a live access token (Bearer header only).
  "/api/mcp": "oauth-grant",
  // SUC-29: a revoke ends only the grant of the token presented; a token exchange needs the code + verifier.
  "/api/oauth/revoke": "oauth-grant",
  "/api/oauth/token": "oauth-grant",
  // The QR reader's WebAssembly for the browser (SUC-48): public library code, nothing about anyone.
  "/api/qr-reader": "none",
  // getReceiptImageFor: any Member of the expense's Trip; 404 for everyone else and another Trip's expense.
  "/api/trips/[tripId]/expenses/[expenseId]/receipt": "session",
  // getSlipImageFor: the Slip's sender, the Money holder or the Trip creator; 404 for everyone else.
  "/api/trips/[tripId]/slips/[slipId]/image": "session",
};

function apiRoutes(): string[] {
  const apiDir = join(process.cwd(), "src", "app", "api");
  return readdirSync(apiDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file === "route.ts" || file.endsWith(`${sep}route.ts`))
    .map((file) => dirname(file))
    .map((dir) => (dir === "." ? "/api" : `/api/${dir.split(sep).join("/")}`))
    .sort();
}

describe("API routes", () => {
  it("each name their auth check", () => {
    expect(apiRoutes()).toEqual(Object.keys(API_ROUTE_AUTH).sort());
  });
});
