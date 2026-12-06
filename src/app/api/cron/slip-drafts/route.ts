import { isCronRequest } from "@/server/cron-auth";
import { tablesDb } from "@/server/data/db";
import { appwriteReceiptImages } from "@/server/data/receipt-images";
import { appwriteSlipImages } from "@/server/data/slip-images";
import { deleteExpiredSignIns } from "@/server/data/sign-ins";
import { deleteExpiredSlipPicks } from "@/server/data/slip-picks";
import { deleteExpiredSlipDrafts } from "@/server/data/slips";
import { finishPendingTripDeletions } from "@/server/data/trip-lifecycle";
import { deleteExpiredOAuthRows } from "@/server/data/claude-grants";
import { deleteOldLimitWindows } from "@/server/limits";

export const dynamic = "force-dynamic";
/** Seconds one run may take. The Trip delete sweep stops starting new Trips well before (trip-lifecycle.ts). */
export const maxDuration = 60;

/**
 * Daily (vercel.json crons): deletes Slips whose QR couldn't be read and that were never sent, 24 hours
 * on, with their images (SUC-12), and Slip images sent to the bot whose Collection was never picked
 * (SUC-17), and web sign-in attempts past their time (sign-ins.ts). It also finishes any Trip delete
 * that was cut off part-way (SUC-46), per-minute rate-limit counters more than an hour old (SUC-52),
 * and expired Claude connection codes, tokens and grants (SUC-29).
 * Each job runs on its own (SUC-57): one that fails is logged by name and the others still run, the
 * Trip delete sweep above all. Any failure makes the run a 500, so the cron log shows it.
 * Auth: `Authorization: Bearer <CRON_SECRET>`, sent by Vercel Cron.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  const db = tablesDb();
  const images = appwriteSlipImages();
  const jobs: Array<[name: string, run: () => Promise<number>]> = [
    ["slip drafts", () => deleteExpiredSlipDrafts(db, images)],
    ["slip picks", () => deleteExpiredSlipPicks(db, images)],
    ["sign-ins", () => deleteExpiredSignIns(db)],
    ["trip deletions", () => finishPendingTripDeletions(db, { slips: images, receipts: appwriteReceiptImages() })],
    ["limit windows", () => deleteOldLimitWindows(db)],
    ["claude connections", () => deleteExpiredOAuthRows(db)],
  ];
  let deleted = 0;
  let failed = false;
  for (const [name, run] of jobs) {
    try {
      deleted += await run();
    } catch (error) {
      failed = true;
      // The error's name only, never the error itself, which could echo a row (SUC-50).
      console.error(`Cron cleanup failed: ${name}`, error instanceof Error ? error.name : "unknown error");
    }
  }
  return Response.json({ deleted }, { status: failed ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
