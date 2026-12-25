import "server-only";
import type { TablesDB } from "node-appwrite";
import { countOutflows, digestDayOf, digestWindow, outflowTotal } from "@/domain/pool-digest";
import { claimDigest, markDigest } from "../data/digests-sent";
import { tablesDb } from "../data/db";
import { listRepaymentRows } from "../data/advance-repayments";
import { listExpenseRows } from "../data/pool-expenses";
import { listLinkedTripIds } from "../data/group-links";
import { listSlipRowsSentIn } from "../data/slips";
import { getTripRecord } from "../data/trips";
import { isCronRequest } from "../cron-auth";
import { readAppOriginEnv, readCronEnv, readLineBotEnv } from "../env";
import { COUNTDOWN_IMAGE_PATH } from "./cards/countdown";
import { poolDigestCard } from "./cards/pool-digest";
import { createLineClient, type LineClient, type LineMessage } from "./client";
import { countdownCards } from "./countdown";
import { appLinks, type AppLinks } from "./links";
import { tripThemeKey } from "./messages";
import { sendPush } from "./push";

/**
 * The daily Pool digest (SUC-84, ADR 0009 section 7): a job at 20:00 Bangkok pushes one card into each
 * linked group whose Trip had money leave the Pool wallet in the last 20:00 to 20:00 window: a Pool
 * expense paid from the Pool, a pay-back, a take-back (src/domain/pool-digest.ts). Not for an Archived
 * Trip; a Closed Trip's last day still gets its digest while the group is linked.
 *
 * SUC-116: the same push carries the Countdown cards (countdown.ts) on a day someone sent a first Slip. A day
 * with no money out still gets those, as a push of its own that stops much sooner in the month (push.ts).
 *
 * Idempotent: a marker row (digests_sent, unique on Trip and Bangkok day) is written before the push, so
 * a rerun on the same day, or two runs at once, never sends twice. A push skipped for the quota (the
 * digest stops at 240 of the month's 300, push.ts) or refused by LINE keeps its marker and is not retried.
 *
 * Logs counts only: never a group ID, a name, an amount or a message.
 */

type Deps = { db: TablesDB; line: LineClient; links: AppLinks; /** Absolute HTTPS URL of the Countdown card's picture. */ countdownImageUrl: string };
export type DigestRun = { sent: number; skipped: number };

export async function sendPoolDigests(deps: Deps, now: Date = new Date()): Promise<DigestRun> {
  const { db } = deps;
  const day = digestDayOf(now);
  const window = digestWindow(day);
  const [linked, sentSlips] = await Promise.all([listLinkedTripIds(db), orNone(() => listSlipRowsSentIn(db, window))]);
  const run: DigestRun = { sent: 0, skipped: 0 };

  for (const tripId of linked) {
    const trip = await getTripRecord(db, tripId);
    if (!trip || trip.archivedAt !== null) continue;

    const [expenses, repayments] = await Promise.all([listExpenseRows(db, tripId), listRepaymentRows(db, tripId)]);
    // listExpenseRows leaves out every Advance, an own-money cost too: that one counts only when taken back.
    const counts = countOutflows({ expenses, repayments }, day);
    const outflowCount = outflowTotal(counts);
    const countdown = await orNone(() => countdownCards(deps, trip, sentSlips, window));
    if (outflowCount === 0 && countdown.length === 0) continue;

    const marker = await claimDigest(db, { tripId, date: day, ...counts });
    if (!marker) continue;

    const digest: LineMessage[] =
      outflowCount === 0
        ? []
        : [poolDigestCard({ tripName: trip.name, themeKey: tripThemeKey(trip.look), outflowCount, poolLogUrl: deps.links.poolLog(tripId, day) })];
    // The Countdown last: the newest message is the one a group sees. Its push type follows what matters more.
    const result = await sendPush({ db, line: deps.line }, { tripId, type: outflowCount === 0 ? "countdown" : "pool-digest", messages: [...digest, ...countdown] });
    await markDigest(db, marker, result.sent ? "sent" : result.reason);
    if (result.sent) run.sent += 1;
    else run.skipped += 1;
  }
  console.info(`Pool digests: ${run.sent} sent, ${run.skipped} skipped`);
  return run;
}

/** The Countdown is for fun: a failure there never costs a group its Pool digest. Logs the error's name only. */
async function orNone<T>(read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch (error) {
    console.error("Countdown failed:", error instanceof Error ? error.name : "unknown error");
    return [];
  }
}

function defaultJob(): Promise<DigestRun> {
  const env = readLineBotEnv();
  const origin = readAppOriginEnv().APP_ORIGIN;
  return sendPoolDigests({
    db: tablesDb(),
    line: createLineClient({ channelAccessToken: env.channelAccessToken }),
    links: appLinks({ liffId: env.liffId, origin }),
    countdownImageUrl: new URL(COUNTDOWN_IMAGE_PATH, origin).toString(),
  });
}

/**
 * GET /api/cron/pool-digest, called daily by Vercel Cron (vercel.json) with "Authorization: Bearer
 * <CRON_SECRET>". Anything else gets 401 and nothing runs; with no CRON_SECRET set, nothing ever runs.
 */
export async function receivePoolDigestCron(request: Request, job: () => Promise<DigestRun> = defaultJob): Promise<Response> {
  let secret: string;
  try {
    secret = readCronEnv().CRON_SECRET;
  } catch (error) {
    console.error("Pool digest job not configured:", error instanceof Error ? error.message : "unknown error");
    return new Response(null, { status: 500 });
  }
  if (!isCronRequest(request, secret)) return new Response(null, { status: 401 });
  const run = await job();
  return Response.json(run);
}
