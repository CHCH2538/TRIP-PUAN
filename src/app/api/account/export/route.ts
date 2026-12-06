import { bangkokToday } from "@/domain/trip-phase";
import { getDataContext } from "@/server/data";
import { getMyDataFor } from "@/server/data/account-export";
import { checkLimit, EXPORTS_PER_MINUTE } from "@/server/limits";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Download my data (SUC-54). Auth: the session; signed out gets 401. Only the signed-in person's own
 * data (getMyDataFor), as one JSON file the browser saves. Never cached, by the browser or anything
 * between. Inside LINE the account page fetches this same route with the session cookie and hands the
 * file to the share sheet (SUC-81); the file's name is read from Content-Disposition there.
 */
export async function GET() {
  const ctx = await getDataContext();
  const data = ctx.actor && (await checkLimit(ctx.db, "export", ctx.actor.userId, { perMinute: EXPORTS_PER_MINUTE })) ? await getMyDataFor(ctx) : null;
  if (!ctx.actor) return new Response(null, { status: 401, headers: NO_STORE });
  // Each export reads every Trip the person is in: a few a minute is plenty for a person, not for a script.
  if (!data) return new Response(null, { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      // The date in Thailand: the UTC date is still yesterday until 07:00 there.
      "Content-Disposition": `attachment; filename="trip-puan-my-data-${bangkokToday(new Date(data.exportedAt))}.json"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
