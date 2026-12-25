import "server-only";
import type { TablesDB } from "node-appwrite";
import { z } from "zod";
import { formatDateRange } from "@/domain/dates";
import { getStrings } from "@/strings";
import type { Locale } from "@/strings/locale";
import { findLinkedTrip, findTripByLinkCode, lineGroupId, linkGroup, takenTripNameFor } from "../data/group-links";
import { countMembers } from "../data/members";
import { ForbiddenError, type Actor } from "../data/mutation";
import { getMoneyHolderName } from "../data/pool-wallets";
import type { SlipDeps } from "../data/slips";
import { hasPool, isMember, listTripsFor, type TripRecord } from "../data/trips";
import { claimUnlinkedNotice } from "../data/unlinked-notices";
import { BOT_EVENTS_PER_MINUTE, checkLimit, GROUP_IMAGES_WITHOUT_USER_PER_MINUTE } from "../limits";
import { slipReply } from "./cards/slip-replies";
import type { LineClient, LineMessage } from "./client";
import type { AppLinks } from "./links";
import {
  appMessage,
  badCodeMessage,
  followMessage,
  helpMessage,
  joinedMessage,
  linkedMessage,
  notCreatorMessage,
  signInMessage,
  takenMessage,
  tripsMessage,
  unknownMessage,
} from "./messages";
import { forTripMessage, moneyReply, nearestOpenTrip, type MoneyCommand } from "./money-replies";
import { botLocale, botStrings, inLanguage } from "./reply-language";
import { slipImageReply, slipPostbackReply } from "./slips";

/**
 * What the bot does with each webhook event (SUC-16). Every answer is a reply (free), never a push;
 * the one push is to the Money holder, 1:1, when a Slip came in (SUC-116, `slipSent`).
 * Group rule (SUC-36): in a group the bot answers only an exact keyword or the link command and stays
 * silent on everything else; in a 1:1 chat it answers everything. The help word (SUC-49) answers anyone
 * in a group, since its card carries no money and no names. Group replies carry no Member name and no ฿
 * figure (SUC-77, src/domain/group-disclosure.ts). A group with no linked Trip hears "not linked" at most once a day, and
 * a sender who isn't a Member of the linked Trip gets no reply about it. Images and the Slip buttons
 * (SUC-17) are handled in slips.ts: in a group, only an image with a Slip QR gets a reply.
 *
 * The events come from a signature-checked request, so their user and group IDs are LINE's own.
 * Never log them, nor message text or reply tokens: errors are logged by name only.
 */

export type BotDeps = {
  db: TablesDB;
  line: Pick<LineClient, "reply" | "content">;
  /** The account behind a LINE user ID, or null for someone who never signed in. */
  findActor(lineUserId: string): Promise<Actor | null>;
  /** The language a LINE user chose in the app (SUC-30); Thai when none. Never rejects. */
  localeOf(lineUserId: string): Promise<Locale>;
  links: AppLinks;
  /** Where Slip images are kept and how a Slip is checked (SUC-17), as the app's send uses. */
  slips: SlipDeps;
  /** SUC-116: tells the Money holder 1:1 that a Slip came in through the chat, as the app's send does. Runs later: the sender's reply never waits for it. */
  slipSent(tripId: string, slipId: string): void;
};

const lineUserId = z.string().regex(/^U[0-9a-f]{32}$/);
const source = z.discriminatedUnion("type", [
  z.object({ type: z.literal("user"), userId: lineUserId }),
  z.object({ type: z.literal("group"), groupId: lineGroupId, userId: lineUserId.optional() }),
]);
const message = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string().max(5000) }),
  // Only content LINE holds: an "external" image is someone else's URL and is never fetched.
  z.object({ type: z.literal("image"), id: z.string().regex(/^\d{1,32}$/), contentProvider: z.object({ type: z.literal("line") }) }),
]);
const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join"), replyToken: z.string().min(1), source }),
  // Added as a friend, or unblocked (SUC-69). LINE sends it from a 1:1 chat only.
  z.object({ type: z.literal("follow"), replyToken: z.string().min(1), source }),
  z.object({ type: z.literal("message"), replyToken: z.string().min(1), source, message }),
  z.object({ type: z.literal("postback"), replyToken: z.string().min(1), source, postback: z.object({ data: z.string().max(300) }) }),
]);
type BotEvent = z.output<typeof event>;
type Source = z.output<typeof source>;

/** "ผูกทริป 123456" or "link 123456", the whole message. */
const LINK_COMMAND = /^(?:ผูกทริป|link)\s*(\d{6})$/i;

type Command = "app" | MoneyCommand;

/** Other spellings the bot answers, beside the keywords in the strings (SUC-18). */
const OTHER_SPELLINGS = new Map<string, Command>([
  ["app", "app"],
  ["pool", "pool"],
  ["สถานะ", "status"],
  ["status", "status"],
  ["ใครยังไม่จ่าย", "status"],
  ["balance", "balance"],
  ["เช็คยอด", "balance"],
]);

const folded = (text: string) => text.trim().normalize("NFC").toLowerCase();

/** The help words (SUC-49), each only as the whole message. ทริปป่วน is the one the cards tell people. */
const HELP_WORDS = new Set(["ทริปป่วน", "ช่วยด้วย", "ทริปป่วนช่วยด้วย", "เมนู", "คำสั่ง", "วิธีใช้", "help", "menu"].map(folded));
const isHelp = (text: string) => HELP_WORDS.has(folded(text));

/**
 * The command a message is, compared as a whole (trimmed, NFC, lowercase), never a part of it. The Thai
 * keywords always count; in a reply in another language (1:1 only, SUC-30) that language's keywords count too.
 */
function commandOf(text: string): Command | null {
  const word = folded(text);
  const match = (keywords: Record<Command, string>) => (Object.keys(keywords) as Command[]).find((key) => folded(keywords[key]) === word);
  return match(getStrings().bot.keywords) ?? match(botStrings().bot.keywords) ?? OTHER_SPELLINGS.get(word) ?? null;
}

/** Handles each event on its own: one that fails is logged and the rest still run. */
export async function handleLineEvents(deps: BotDeps, events: unknown[]): Promise<void> {
  for (const raw of events) {
    const parsed = event.safeParse(raw);
    if (!parsed.success) continue;
    try {
      const reply = await answer(deps, parsed.data);
      if (reply.length) await deps.line.reply(parsed.data.replyToken, reply);
    } catch (error) {
      console.error(`LINE ${parsed.data.type} event failed:`, error instanceof Error ? error.name : "unknown error");
    }
  }
}

const one = async (message: Promise<LineMessage | null> | LineMessage | null): Promise<LineMessage[]> => {
  const m = await message;
  return m ? [m] : [];
};

/** Group text the bot stays silent on (SUC-36): not the link command, a help word or a keyword. */
function isGroupChatter(e: BotEvent): boolean {
  if (e.type !== "message" || e.message.type !== "text" || e.source.type !== "group") return false;
  const text = e.message.text.trim();
  return !LINK_COMMAND.test(text) && !isHelp(text) && !commandOf(text);
}

/**
 * SUC-52: a LINE user past BOT_EVENTS_PER_MINUTE is skipped with no reply, so a flood is never
 * amplified. Chatter the bot ignores anyway isn't counted, and an event with no user (a join) isn't either.
 * SUC-60: an image in a group from a sender LINE doesn't name is counted per group instead, before
 * anything is downloaded.
 */
async function withinBotLimit(deps: BotDeps, e: BotEvent): Promise<boolean> {
  const userId = e.source.userId;
  if (!userId && e.source.type === "group" && e.type === "message" && e.message.type === "image") {
    return checkLimit(deps.db, "bot-group-image", e.source.groupId, { perMinute: GROUP_IMAGES_WITHOUT_USER_PER_MINUTE });
  }
  if (!userId || isGroupChatter(e)) return true;
  return checkLimit(deps.db, "bot", userId, { perMinute: BOT_EVENTS_PER_MINUTE });
}

/**
 * SUC-30: a 1:1 message or button press is answered in the sender's language; anything in a group stays
 * Thai, because a group mixes people. Looked up only after the limit check, so a flood costs no reads.
 */
async function answer(deps: BotDeps, e: BotEvent): Promise<LineMessage[]> {
  if (!(await withinBotLimit(deps, e))) return [];
  if (e.source.type !== "user") return replyInGroup(deps, e);
  return inLanguage(await deps.localeOf(e.source.userId), () => respond(deps, e));
}

// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
function replyInGroup(deps: BotDeps, e: BotEvent, locale: Locale = "th"): Promise<LineMessage[]> {
  return inLanguage(locale, () => respond(deps, e));
}

async function respond(deps: BotDeps, e: BotEvent): Promise<LineMessage[]> {
  if (e.type === "join") return one(e.source.type === "group" ? joinedMessage({ newTrip: deps.links.newTrip(), linkTrip: deps.links.linkTrip() }) : null);
  if (e.type === "follow") return one(e.source.type === "user" ? followMessage({ trips: deps.links.trips() }) : null);
  if (e.type === "postback") return slipPostbackReply(deps, e.source, e.postback.data);
  if (e.message.type === "image") return slipImageReply(deps, e.source, e.message.id);
  const text = e.message.text.trim();
  if (e.source.type === "group") {
    const link = LINK_COMMAND.exec(text);
    if (link) return one(linkThisGroup(deps, e.source, link[1]!));
    if (isHelp(text)) return one(groupHelp(deps, e.source));
    const command = commandOf(text);
    return command ? one(groupCommand(deps, e.source, command)) : [];
  }
  const actor = await deps.findActor(e.source.userId);
  if (!actor) return one(signInMessage(deps.links.signIn("/")));
  if (isHelp(text)) return one(myHelp(deps, actor));
  const command = commandOf(text);
  if (command === "app") return one(myTrips(deps, actor));
  if (command) return myMoney(deps, actor, command);
  return one(unknownMessage({ trips: deps.links.trips() }));
}

const senderOf = (deps: BotDeps, s: Source) => (s.userId ? deps.findActor(s.userId) : Promise.resolve(null));

async function linkThisGroup(deps: BotDeps, s: Extract<Source, { type: "group" }>, code: string): Promise<LineMessage> {
  const actor = await senderOf(deps, s);
  if (!actor) return signInMessage(deps.links.signIn("/"));
  const found = await findTripByLinkCode(deps.db, code);
  if (!found) return badCodeMessage();
  if (found.trip.creatorUserId !== actor.userId) {
    // Only a Member of that Trip may learn its name; anyone else gets the plain "code doesn't work".
    if (!(await isMember(deps.db, found.trip.id, actor.userId))) return badCodeMessage();
    const minutesLeft = Math.max(1, Math.ceil((found.expiresAt.getTime() - Date.now()) / 60_000));
    return notCreatorMessage(found.trip.name, minutesLeft);
  }
  try {
    const result = await linkGroup.execute({ actor, db: deps.db }, { code, groupId: s.groupId });
    if (result.status === "taken") return takenMessage(result.tripName);
    // Reply with what is stored, not what this request wrote: a link made at the same moment may have won.
    const stored = await findLinkedTrip(deps.db, s.groupId);
    if (stored?.id !== result.trip.id) return stored ? takenMessage(await takenTripNameFor(deps.db, actor.userId, stored)) : badCodeMessage();
    return linkedMessage(result.trip, { trip: deps.links.trip(result.trip.id) });
  } catch (error) {
    // The code was used or expired between the lookup and the link.
    if (error instanceof ForbiddenError) return badCodeMessage();
    throw error;
  }
}

/** A keyword in a group: about the linked Trip, for its Members only. */
async function groupCommand(deps: BotDeps, s: Extract<Source, { type: "group" }>, command: Command): Promise<LineMessage | null> {
  const [actor, trip] = await Promise.all([senderOf(deps, s), findLinkedTrip(deps.db, s.groupId)]);
  if (!trip) {
    // No Trip, so nothing to name: the generic "not linked", at most once a day per group.
    return (await claimUnlinkedNotice(deps.db, s.groupId)) ? slipReply({ kind: "notLinked", where: "group", signInUrl: deps.links.trips() }) : null;
  }
  if (trip.archivedAt) {
    // Archived (SUC-46): one line for its Members, naming no Trip and no money; nobody else hears it.
    return actor && (await isMember(deps.db, trip.id, actor.userId)) ? { type: "text", text: botStrings().tripLifecycle.bot.archived } : null;
  }
  if (!actor) return signInMessage(deps.links.signIn(command === "app" ? `/trips/${trip.id}` : "/"));
  if (command !== "app") return moneyReply(deps, { actor, tripId: trip.id, command, audience: "group" });
  // Only a Member may learn the Trip's name and dates. The group never reads who the Money holder is (SUC-77).
  return (await isMember(deps.db, trip.id, actor.userId)) ? tripApp(deps, trip, "group") : null;
}

/**
 * The help word in a group (SUC-49), for anyone in it: no money and no names, so no sign-in or Member
 * check. A group with no linked Trip gets the welcome card, and an asked-for answer isn't held to the
 * once-a-day not-linked notice.
 */
async function groupHelp(deps: BotDeps, s: Extract<Source, { type: "group" }>): Promise<LineMessage | null> {
  const trip = await findLinkedTrip(deps.db, s.groupId);
  if (!trip) return joinedMessage({ newTrip: deps.links.newTrip(), linkTrip: deps.links.linkTrip() });
  if (trip.archivedAt) {
    // Archived (SUC-46): the same one line as any keyword, for its Members only; nothing to offer anyone else.
    const actor = await senderOf(deps, s);
    return actor && (await isMember(deps.db, trip.id, actor.userId)) ? { type: "text", text: botStrings().tripLifecycle.bot.archived } : null;
  }
  return helpMessage({ audience: "group", isNoPool: !hasPool(trip), links: { trip: deps.links.trip(trip.id) } });
}

/** The help word in 1:1 (SUC-49). Someone with no Trip yet gets the "no Trip" list instead. */
async function myHelp(deps: BotDeps, actor: Actor): Promise<LineMessage> {
  const trips = await listTripsFor({ actor, db: deps.db });
  if (!trips.length) return myTrips(deps, actor);
  return helpMessage({ audience: "chat", links: { trips: deps.links.trips() } });
}

/**
 * A money keyword in 1:1: about the person's open Trip nearest today. With several open Trips, a line
 * first says which one it is.
 */
async function myMoney(deps: BotDeps, actor: Actor, command: MoneyCommand): Promise<LineMessage[]> {
  const trips = await listTripsFor({ actor, db: deps.db });
  const trip = nearestOpenTrip(trips);
  if (!trip) return one(myTrips(deps, actor));
  const reply = await moneyReply(deps, { actor, tripId: trip.id, command, audience: "user" });
  if (!reply) return [];
  const open = trips.filter((t) => !t.closed && !t.archived).length;
  return open > 1 ? [forTripMessage(trip.name, open), reply] : [reply];
}

async function tripApp(deps: BotDeps, trip: Pick<TripRecord, "id" | "name" | "look" | "startDate" | "endDate"> & { moneyMode?: TripRecord["moneyMode"] }, audience: "group" | "user") {
  const [memberCount, moneyHolderName] = await Promise.all([
    countMembers(deps.db, trip.id),
    // Nobody holds money on a no-pool Trip (SUC-113).
    audience === "user" && !trip.moneyMode ? getMoneyHolderName(deps.db, trip.id) : null,
  ]);
  return appMessage(
    { ...trip, dates: formatDateRange(trip.startDate, trip.endDate, botLocale()), memberCount, ...(audience === "user" ? { moneyHolderName } : {}) },
    { trip: deps.links.trip(trip.id) },
  );
}

async function myTrips(deps: BotDeps, actor: Actor): Promise<LineMessage> {
  const trips = await listTripsFor({ actor, db: deps.db });
  if (trips.length === 1) return tripApp(deps, trips[0]!, "user");
  const phase = botStrings().trip.phase;
  return tripsMessage(
    trips.slice(0, 10).map((trip) => ({
      name: trip.name,
      look: trip.look,
      sub: `${formatDateRange(trip.startDate, trip.endDate, botLocale())} · ${phase[trip.closed ? "closed" : trip.phase]}`,
      url: deps.links.trip(trip.id),
    })),
    { trips: deps.links.trips() },
  );
}
