import "server-only";
import type { TablesDB } from "node-appwrite";
import { collectionTotals } from "@/domain/collections";
import { groupCollectionName } from "@/domain/group-disclosure";
import { planCadence } from "@/domain/monthly-collections";
import { bangkokToday } from "@/domain/trip-phase";
import { listAmountRows, listCollectionRows, listCollectionsDueOn, listMemberRows, standingOf, type CollectionRow } from "../data/collections";
import { tablesDb } from "../data/db";
import { findGroupIdForTrip } from "../data/group-links";
import { listPaymentRowsOfTrip } from "../data/pool-log";
import { claimReminder, markReminder, type ReminderKind } from "../data/reminders-sent";
import { acceptsChanges, getTripRecord } from "../data/trips";
import { isCronRequest } from "../cron-auth";
import { readAppOriginEnv, readCronEnv, readLineBotEnv } from "../env";
import { collectionReminderCard } from "./cards/reminder";
import { createLineClient, type LineClient } from "./client";
import { appLinks, type AppLinks } from "./links";
import { tripThemeKey } from "./messages";
import { sendPush } from "./push";

/**
 * The Collection reminder (SUC-37): a daily job pushes card C3 into a Trip's linked group 3 days and 1
 * day before a Collection's due date, while someone is unpaid. At most 2 pushes per Collection, within
 * LINE's free 300 a month (sendPush counts them and refuses past the quota).
 *
 * Idempotent: a marker row (reminders_sent, unique on Collection, kind and Bangkok day) is written
 * before the push, so a rerun on the same day, or two runs at once, never sends twice. A push skipped
 * for the quota or refused by LINE keeps its marker and is not retried that day.
 *
 * SUC-111: a weekly plan's Collections (ADR 0013) get the 1-day reminder only, so a plan that asks every
 * week sends one push a week, not two (Ch's pick). The cadence is read from the plan's own due dates.
 *
 * Logs counts only: never a group ID, a name, an amount or a message.
 */

type Deps = { db: TablesDB; line: LineClient; links: AppLinks };
const KINDS: ReadonlyArray<{ kind: ReminderKind; daysLeft: number }> = [
  { kind: "3-days", daysLeft: 3 },
  { kind: "1-day", daysLeft: 1 },
];

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export type ReminderRun = { sent: number; skipped: number };

/** SUC-111: whether this Collection is a round of a weekly plan (its plan's due dates are 7 days apart). */
async function isWeeklyPlan(db: TablesDB, collection: CollectionRow): Promise<boolean> {
  if (!collection.planId) return false;
  const plan = (await listCollectionRows(db, collection.tripId)).filter((c) => c.planId === collection.planId);
  return planCadence(plan.map((c) => c.dueDate)) === "weekly";
}

export async function sendCollectionReminders(deps: Deps, now: Date = new Date()): Promise<ReminderRun> {
  const { db } = deps;
  const today = bangkokToday(now);
  const kindOf = new Map(KINDS.map((k) => [addDays(today, k.daysLeft), k]));
  const due = await listCollectionsDueOn(db, [...kindOf.keys()]);
  const run: ReminderRun = { sent: 0, skipped: 0 };

  for (const collection of due) {
    const { kind, daysLeft } = kindOf.get(collection.dueDate)!;
    if (kind === "3-days" && (await isWeeklyPlan(db, collection))) continue;
    const trip = await getTripRecord(db, collection.tripId);
    if (!trip || !acceptsChanges(trip)) continue;
    if (!(await findGroupIdForTrip(db, trip.id))) continue;

    const [members, amounts, payments] = await Promise.all([
      listMemberRows(db, trip.id),
      listAmountRows(db, collection.$id),
      listPaymentRowsOfTrip(db, trip.id),
    ]);
    const own = new Map(amounts.map((a) => [a.memberId, a.amountSatang]));
    const standings = members.map((member) => {
      const owedSatang = own.get(member.$id) ?? collection.amountSatang;
      const mine = payments.filter((p) => p.collectionId === collection.$id && p.memberId === member.$id);
      return { member, owedSatang, ...standingOf(owedSatang, mine) };
    });
    // A Member whose Slip waits for the Money holder has paid as far as they know: not reminded.
    const unpaid = standings.filter((s) => s.status === "unpaid" || s.status === "partial");
    if (unpaid.length === 0) continue;

    const marker = await claimReminder(db, { tripId: trip.id, collectionId: collection.$id, kind, date: today });
    if (!marker) continue;

    const { paidCount, memberCount } = collectionTotals(standings);
    // SUC-64: with no name passed, the card shows the default name.
    const collectionName = groupCollectionName(collection.name, memberCount);
    const card = collectionReminderCard({
      tripName: trip.name,
      themeKey: tripThemeKey(trip.look),
      collectionNumber: collection.number,
      ...(collectionName ? { collectionName } : {}),
      daysLeft,
      dueDate: collection.dueDate,
      paidCount,
      memberCount,
      // SUC-77: how many, never who and never an amount.
      unpaidCount: unpaid.length,
      payUrl: deps.links.pay(trip.id, collection.$id),
    });
    const result = await sendPush({ db, line: deps.line }, { tripId: trip.id, type: "reminder", messages: [card] });
    await markReminder(db, marker, result.sent ? "sent" : result.reason);
    if (result.sent) run.sent += 1;
    else run.skipped += 1;
  }
  console.info(`Reminders: ${run.sent} sent, ${run.skipped} skipped`);
  return run;
}


function defaultJob(): Promise<ReminderRun> {
  const env = readLineBotEnv();
  return sendCollectionReminders({
    db: tablesDb(),
    line: createLineClient({ channelAccessToken: env.channelAccessToken }),
    links: appLinks({ liffId: env.liffId, origin: readAppOriginEnv().APP_ORIGIN }),
  });
}

/**
 * GET /api/cron/reminders, called daily by Vercel Cron (vercel.json) with "Authorization: Bearer
 * <CRON_SECRET>". Anything else gets 401 and nothing runs; with no CRON_SECRET set, nothing ever runs.
 */
export async function receiveReminderCron(request: Request, job: () => Promise<ReminderRun> = defaultJob): Promise<Response> {
  let secret: string;
  try {
    secret = readCronEnv().CRON_SECRET;
  } catch (error) {
    console.error("Reminder job not configured:", error instanceof Error ? error.message : "unknown error");
    return new Response(null, { status: 500 });
  }
  if (!isCronRequest(request, secret)) return new Response(null, { status: 401 });
  const run = await job();
  return Response.json(run);
}
