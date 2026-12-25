import "server-only";

import { findLinkedTrip } from "../data/group-links";
import { InvalidInputError, type Actor } from "../data/mutation";
import { createSlipPick, dropSlipPick, findSlipPick, getSlipPick, takeSlipPick } from "../data/slip-picks";
import { getSlipRow, receiveSlip, sendUnreadableSlip, type SlipOutcome } from "../data/slips";
import { getTripHomeFor, type HomeCollectionView, type TripHomeView } from "../data/trip-home";
import { acceptsChanges, getTripRecord, listTripsFor, rowId } from "../data/trips";
import type { SlipCheck } from "../slip-check";
import { IMAGE_UPLOAD_MAX_BYTES } from "../limits";
import { cleanSlipImage } from "../slip-image";
import { parseSlipPostback, slipReply, type SlipTrip } from "./cards/slip-replies";
import type { LineMessage } from "./client";
import { signInMessage, tripColors } from "./messages";
import { forTripMessage, groupLabel, nearestOpenTrip } from "./money-replies";
import type { BotDeps } from "./webhook";
import { botStrings } from "./reply-language";

/**
 * Slips sent to the bot (SUC-17), through the shared intake `receiveSlip`.
 *
 * - Who sent it: only the signature-checked source userId, mapped to the person's account and then to
 *   their Member row in the Trip. Never anything in the message or in postback data.
 * - 1:1: every image is a Slip, for the person's open Trip nearest today. Group: only in a group linked
 *   to a Trip, from one of its Members, and only an image with a Slip QR; every other photo is ignored.
 *   An unlinked group's photos are never downloaded.
 * - The Collection: the one open Collection the sender owes; with several, the sender taps which (the
 *   image waits server-side as a pick, the button carries only its ID, and only the sender's own tap
 *   counts); with none, the Slip goes with no Collection and adds to their Balance once confirmed.
 * - Group replies carry no Member name (the sender's and the Money holder's included), no amount, no
 *   Balance and no rejection: the group card inputs have no field for them (SUC-77). Every answer is a
 *   reply, never a push. The Money holder is told 1:1 by `deps.slipSent` (SUC-116).
 *
 * Never log the image, its QR or an amount: errors reach handleLineEvents and are logged by name only.
 */

type Where = "dm" | "group";
type ChatSource = { type: "user"; userId: string } | { type: "group"; groupId: string; userId?: string };
/** The sender, placed as a Member of the Trip, and where the reply goes. */
type Sender = { actor: Actor; home: TripHomeView; where: Where };
type Refusal = "no_pool" | "settling" | "holder_changing" | "no_account" | "already_waiting" | "nothing_owed" | "not_image" | "too_big" | "too_many_today";
/** A downloaded image, cleaned and its QR read once (receiveSlip reuses the check). */
type Fetched = { ok: true; jpeg: Uint8Array; check: SlipCheck } | { ok: false; code: "not_image" | "too_big" };

const REFUSALS = new Set<string>(["settling", "holder_changing", "no_account", "already_waiting", "nothing_owed", "not_image", "too_big", "too_many_today"]);

// ---------------------------------------------------------------- an image arrives

/** The reply to an image message: in 1:1 always a Slip, in a group only one with a Slip QR. */
export async function slipImageReply(deps: BotDeps, source: ChatSource, messageId: string): Promise<LineMessage[]> {
  return source.type === "group" ? groupImage(deps, source, messageId) : dmImage(deps, source.userId, messageId);
}

async function dmImage(deps: BotDeps, userId: string, messageId: string): Promise<LineMessage[]> {
  const actor = await deps.findActor(userId);
  if (!actor) return [slipReply({ kind: "unknownSender", where: "dm", signInUrl: deps.links.signIn("/") })];
  const trips = await listTripsFor({ actor, db: deps.db });
  const trip = nearestOpenTrip(trips);
  const home = trip && (await getTripHomeFor({ actor, db: deps.db }, trip.id));
  if (!home) return [slipReply({ kind: "notMember", where: "dm", signInUrl: deps.links.trips() })];
  // A Left member sends no Slips (SUC-26): told so, and the image is never fetched.
  if (home.viewer.isLeft) return [leftMemberMessage()];
  const reply = await memberImage(deps, { actor, home, where: "dm" }, () => fetchSlip(deps, messageId));
  if (!reply) return [];
  const open = trips.filter((t) => !t.closed && !t.archived).length;
  return open > 1 ? [forTripMessage(home.trip.name, open), reply] : [reply];
}

async function groupImage(deps: BotDeps, s: Extract<ChatSource, { type: "group" }>, messageId: string): Promise<LineMessage[]> {
  const [actor, trip] = await Promise.all([s.userId ? deps.findActor(s.userId) : null, findLinkedTrip(deps.db, s.groupId)]);
  // No linked Trip (or a closed one): silent, and the image is never fetched. Anyone can add the bot
  // to a group, so no photo there is downloaded or scanned (security, #77). "Not linked" is said only
  // to a keyword.
  if (!trip || !acceptsChanges(trip)) return [];
  const home = actor ? await getTripHomeFor({ actor, db: deps.db }, trip.id) : null;
  // Signed in but not a Member, or a Left member (SUC-26): silent, as for a keyword, and their image is never fetched.
  if (actor && (!home || home.viewer.isLeft)) return [];
  const fetched = await fetchSlip(deps, messageId);
  if (!fetched.ok || fetched.check.qr !== "ok") return [];
  // Never signed in: the generic sign-in, naming no Trip. Nothing is kept.
  if (!actor || !home) return [signInMessage(deps.links.signIn("/"))];
  const reply = await memberImage(deps, { actor, home, where: "group" }, async () => fetched);
  return reply ? [reply] : [];
}

/** Downloads at once (LINE deletes content after a while), cleans the image and reads its QR. */
async function fetchSlip(deps: BotDeps, messageId: string): Promise<Fetched> {
  const bytes = await deps.line.content(messageId, IMAGE_UPLOAD_MAX_BYTES);
  if (bytes === "too_big") return { ok: false, code: "too_big" };
  const cleaned = await cleanSlipImage(bytes);
  if (!cleaned.ok) return cleaned;
  return { ok: true, jpeg: cleaned.jpeg, check: await deps.slips.check(cleaned.jpeg) };
}

/** The open Collections the sender still has to pay, earliest due first. One waiting a Slip isn't. */
const owedCollections = (home: TripHomeView) =>
  home.collections.filter((c) => c.viewer.status === "unpaid" || c.viewer.status === "partial");

async function memberImage(deps: BotDeps, sender: Sender, fetch: () => Promise<Fetched>): Promise<LineMessage | null> {
  const { home } = sender;
  // SUC-86: no Trip account yet, so there was nowhere to pay and there is no Slip to take. Said in one
  // line, before anything more is read or kept (in 1:1 the image is never even downloaded).
  // SUC-113: on a no-pool Trip there is nobody to pay. In a group a Slip photo is then just friends paying each other.
  if (home.noPool) return sender.where === "dm" ? refusalReply("no_pool") : null;
  if (home.noTripAccount) return refusalReply("no_account");
  const owed = owedCollections(home);
  const memberId = home.viewer.memberId;
  const waiting = await findSlipPick(deps.db, deps.slips.images, memberId);
  if (waiting) {
    // A pick is still unanswered: ask about it again rather than take a second Slip.
    if (owed.length > 1) return pickReply(deps, sender, waiting.$id, owed);
    // Its choice went away (Collections paid since); this image replaces it.
    await dropSlipPick(deps.db, deps.slips.images, waiting.$id);
  }
  const fetched = await fetch();
  if (!fetched.ok) return refusalReply(fetched.code);
  if (owed.length > 1) {
    const pick = await createSlipPick(deps.db, deps.slips.images, { tripId: home.trip.tripId, memberId, jpeg: fetched.jpeg });
    // Two images at once: the other one's pick is the one to answer.
    const pickId = pick?.$id ?? (await findSlipPick(deps.db, deps.slips.images, memberId))?.$id;
    return pickId ? pickReply(deps, sender, pickId, owed) : null;
  }
  return send(deps, sender, owed[0] ?? null, fetched);
}

// ---------------------------------------------------------------- a button is tapped

/** The reply to a Slip postback, or nothing when it isn't one or the tap isn't the sender's. */
export async function slipPostbackReply(deps: BotDeps, source: ChatSource, data: string): Promise<LineMessage[]> {
  const postback = parseSlipPostback(data);
  if (!postback || !source.userId || !rowId.safeParse(postback.slipId).success) return [];
  if (postback.a === "slip_collection" && !rowId.safeParse(postback.collectionId).success) return [];
  const actor = await deps.findActor(source.userId);
  if (!actor) return [];
  const where: Where = source.type === "group" ? "group" : "dm";
  const reply =
    postback.a === "slip_collection"
      ? await collectionPicked(deps, actor, where, postback.slipId, postback.collectionId)
      : await sendAnyway(deps, actor, where, postback.slipId);
  return reply ? [reply] : [];
}

/** "This Slip pays that Collection": only from the Member who sent the image. */
async function collectionPicked(deps: BotDeps, actor: Actor, where: Where, pickId: string, collectionId: string) {
  const pick = await getSlipPick(deps.db, pickId);
  if (!pick) return gone(where);
  const [home, trip] = await Promise.all([getTripHomeFor({ actor, db: deps.db }, pick.tripId), getTripRecord(deps.db, pick.tripId)]);
  // Someone else's tap on the sender's buttons (anyone in a group sees them) is ignored.
  if (!home || home.viewer.memberId !== pick.memberId) return null;
  // A stale tap on a Closed or archived Trip: refused before the pick is touched; the daily cleanup drops it (SUC-57 I3).
  if (!trip || !acceptsChanges(trip)) return null;
  // A pick from before they left: nothing is sent; the daily cleanup drops it.
  if (home.viewer.isLeft) return leftMemberReply(where);
  const collection = home.collections.find((c) => c.collectionId === collectionId);
  if (!collection) return null;
  const jpeg = await takeSlipPick(deps.db, deps.slips.images, pick);
  if (!jpeg) return gone(where);
  return send(deps, { actor, home, where }, collection, { jpeg, check: null });
}

/** "Send it anyway" for an unreadable QR: only the sender's own draft (sendUnreadableSlip checks). */
async function sendAnyway(deps: BotDeps, actor: Actor, where: Where, slipId: string) {
  const draft = await getSlipRow(deps.db, slipId);
  if (!draft) return gone(where);
  const ctx = { actor, db: deps.db };
  const home = await getTripHomeFor(ctx, draft.tripId);
  if (!home || home.viewer.memberId !== draft.memberId) return null;
  if (home.viewer.isLeft) return leftMemberReply(where);
  const collection = home.collections.find((c) => c.collectionId === draft.collectionId) ?? null;
  try {
    const outcome = await sendUnreadableSlip.execute(ctx, { tripId: draft.tripId, collectionId: draft.collectionId, slipId });
    if (outcome.outcome === "sent") deps.slipSent(draft.tripId, outcome.slipId);
    return outcomeReply(deps, { actor, home, where }, collection, outcome, false);
  } catch (error) {
    if (error instanceof InvalidInputError && error.issues.some((i) => i.path === "slipId")) return gone(where);
    const code = refusalOf(error);
    if (code) return refusalReply(code);
    throw error;
  }
}

/** The pick or draft expired or was already used. Said in 1:1 only; a group hears nothing. */
const gone = (where: Where): LineMessage | null =>
  where === "dm" ? { type: "text", text: botStrings().slip.issues.slipId.invalid } : null;

/** SUC-26: the sender is a Left member, who sends no Slips. Names no Trip and no person. */
function leftMemberMessage(): LineMessage {
  return { type: "text", text: botStrings().leftMember.bot.noSlip };
}

/** Said in 1:1 only; a group hears nothing. */
const leftMemberReply = (where: Where): LineMessage | null => (where === "dm" ? leftMemberMessage() : null);

// ---------------------------------------------------------------- sending and the replies

/** Sends through receiveSlip. A Collection paid in the meantime: the Slip goes with no Collection. */
async function send(
  deps: BotDeps,
  sender: Sender,
  collection: HomeCollectionView | null,
  image: { jpeg: Uint8Array; check: SlipCheck | null },
): Promise<LineMessage | null> {
  const { home } = sender;
  const check = image.check;
  const slipDeps = { images: deps.slips.images, check: check ? async () => check : deps.slips.check };
  try {
    const outcome = await receiveSlip(
      deps.db,
      { tripId: home.trip.tripId, collectionId: collection?.collectionId ?? null, memberId: home.viewer.memberId, bytes: new Uint8Array(image.jpeg), now: new Date() },
      slipDeps,
    );
    if (outcome.outcome === "sent") deps.slipSent(home.trip.tripId, outcome.slipId);
    return outcomeReply(deps, sender, collection, outcome, true);
  } catch (error) {
    const code = refusalOf(error);
    if (code === "nothing_owed" && collection) return send(deps, sender, null, image);
    if (code) return refusalReply(code);
    throw error;
  }
}

function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof InvalidInputError)) return null;
  const issue = error.issues.find((i) => i.path === "slip" && REFUSALS.has(i.code));
  return (issue?.code as Refusal | undefined) ?? null;
}

/**
 * A refusal as plain text (#56 has no card for these): the app's words where they read right in a
 * chat, the bot's own otherwise. Nothing here names an amount, so the same text serves 1:1 and group.
 */
function refusalReply(code: Refusal): LineMessage {
  const s = botStrings();
  const text =
    code === "settling"
      ? s.botSlip.refusal.settling
      : code === "holder_changing"
        ? s.botSlip.refusal.holderChanging
        : code === "no_pool"
          ? s.noPool.bot.noSlip
        : code === "no_account"
          ? s.noTripAccount.bot
          : code === "not_image"
          ? s.botSlip.refusal.notImage
          : code === "nothing_owed"
            ? s.slip.issues.other
            : s.slip.issues.slip[code];
  return { type: "text", text };
}

const slipTrip = (home: TripHomeView): SlipTrip => ({ name: home.trip.name, colors: tripColors(home.trip.look) });

function outcomeReply(
  deps: BotDeps,
  { home, where }: Sender,
  collection: HomeCollectionView | null,
  outcome: SlipOutcome,
  reuseChecked: boolean,
): LineMessage | null {
  const tripId = home.trip.tripId;
  const trip = slipTrip(home);
  const holderName = home.moneyHolderName;
  switch (outcome.outcome) {
    case "sent":
      if (!collection) {
        // No Collection, so no S10 screen for it: the button goes to the Trip home.
        return where === "dm"
          ? slipReply({ kind: "noOpenCollection", where, trip, holderName, links: { slip: deps.links.trip(tripId) } })
          : slipReply({ kind: "noOpenCollection", where, trip });
      }
      return where === "dm"
        ? slipReply({
            kind: "received",
            where,
            trip,
            holderName,
            collection: { name: collection.name, owed: collection.viewer.remainingSatang },
            reuseChecked,
            links: { slip: deps.links.slip(tripId, collection.collectionId) },
          })
        : slipReply({ kind: "received", where, trip, collection: { name: groupLabel(collection) } });
    case "unreadable":
      // In a group an unreadable image gets no reply (its draft expires in 24 hours).
      return where === "dm" ? slipReply({ kind: "unreadable", where, slipId: outcome.slipId, holderName }) : null;
    case "used": {
      const usedFor = home.collections.find((c) => c.collectionId === outcome.usedForCollectionId);
      const usedIn = outcome.usedOn
        ? {
            trip: "same" as const,
            on: outcome.usedOn,
            // An earlier Slip with no Collection was for the Trip as a whole. In a group, SUC-64's default name.
            collectionName: usedFor ? (where === "group" ? groupLabel(usedFor) : usedFor.name) : home.trip.name,
          }
        : { trip: "other" as const };
      return where === "dm" ? slipReply({ kind: "used", where, usedIn }) : slipReply({ kind: "used", where, trip, usedIn });
    }
  }
}

function pickReply(deps: BotDeps, { home, where }: Sender, pickId: string, owed: HomeCollectionView[]): LineMessage {
  if (where === "dm") {
    return slipReply({
      kind: "pickCollection",
      where,
      slipId: pickId,
      choices: owed.map((c) => ({
        collectionId: c.collectionId,
        number: c.collectionNumber,
        name: c.name,
        owed: c.viewer.remainingSatang,
        due: c.dueDate,
        tripName: home.trip.name,
      })),
    });
  }
  return slipReply({
    kind: "pickCollection",
    where,
    trip: slipTrip(home),
    slipId: pickId,
    // No names, no amounts: a group never sees what one Member owes. SUC-64: nor the typed name of one only they owe.
    choices: owed.map((c) => ({ collectionId: c.collectionId, number: c.collectionNumber, name: groupLabel(c), due: c.dueDate })),
    links: { pick: deps.links.trip(home.trip.tripId) },
  });
}
