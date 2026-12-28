import "server-only";
import { ID, Query, type Models } from "node-appwrite";
import { z } from "zod";
import type { Satang } from "@/domain/money";
import { isHolderChangeFlagged, mayOpenSlip } from "@/domain/slips";
import { bangkokDay } from "@/domain/thai-date";
import { bangkokToday } from "@/domain/trip-phase";
import { checkLimit, SLIP_IMAGES_PER_TRIP_PER_DAY } from "../limits";
import type { SlipCheck, SlipChecker } from "../slip-check";
import { cleanSlipImage } from "../slip-image";
import { actorMemberRow, getCollectionRow, isLeftMember, listMemberRows, owedSatangOf, standingOf, writerMemberRow } from "./collections";
import { keptName } from "./member-name";
import { defineMutation, ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { DATABASE_ID, TABLES } from "./schema";
import { acceptsSlips } from "./settlement";
import type { SlipImages } from "./slip-images";
import { hasTripAccount } from "./receiving-account";
import { acceptsChanges, getTripRecord, hasPool, rowId } from "./trips";

/**
 * Slips (SUC-12, SUC-13; ADR 0001). A Member sends a Slip for a Collection, or with no Collection open
 * (the bot); the server cleans the image, reads its QR and refuses one whose transfer was used before,
 * in any Trip. A new Slip waits for the Money holder, who checks their bank app and confirms the amount
 * received or rejects it with a reason (slip-review.ts). Nothing counts until then, and a rejected Slip
 * never counts: only its sender sees the rejection. App and bot (SUC-17) both send through `receiveSlip`.
 *
 * Never log anything from a Slip: not the image, the QR, its reference, nor an amount tied to a Member.
 */

type Ctx = Pick<MutationContext, "actor" | "db">;
type Db = Ctx["db"];

type SlipStatus = "draft" | "waiting" | "confirmed" | "rejected";
/** Shared with slip-review.ts. */
export type SlipRow = Models.Row & {
  tripId: string;
  /** Null: sent with no Collection open. Confirmed, it only adds to the Member's Balance. */
  collectionId: string | null;
  memberId: string;
  status: SlipStatus;
  qrStatus: "ok" | "unreadable";
  qrKey: string | null;
  holderMemberId: string;
  holderChanged: boolean;
  sentAt: string | null;
  paymentId: string | null;
  decidedByMemberId: string | null;
  /** Their name when they decided (older rows: null). */
  decidedByName?: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
};
export type PaymentRow = Models.Row & { memberId: string; amountSatang: number; status: "waiting" | "confirmed" };
type WalletRow = Models.Row & { moneyHolderMemberId: string; promptPayId: string; pendingHolderMemberId?: string | null; holderSince?: string | null };

/** A draft (unreadable, not sent) lives this long before the daily cleanup deletes it and its image. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const SLIP_LIMIT = 500;

export const slipImageSrc = (tripId: string, slipId: string) =>
  `/api/trips/${encodeURIComponent(tripId)}/slips/${encodeURIComponent(slipId)}/image`;

const invalid = (mutation: string, path: string, code: string) => new InvalidInputError(mutation, [{ path, code }]);
const isConflict = (error: unknown) => (error as { code?: number }).code === 409;

// ---------------------------------------------------------------- rows

export async function getSlipRow(db: Db, slipId: string): Promise<SlipRow | null> {
  try {
    return await db.getRow<SlipRow>({ databaseId: DATABASE_ID, tableId: TABLES.slips, rowId: slipId });
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/** Every Slip of a Trip, sent or not, in one read (as the other Trip-wide lists, up to 5,000 rows). */
const TRIP_SLIP_LIMIT = 5000;

/**
 * SUC-65: every Slip of the Trip, so the Trip home's Slip queue (waiting ones) and the viewer's own
 * rejected Slips share one read. Callers pick their rows in memory: nothing is shown by this alone.
 */
export async function listTripSlipRows(db: Db, tripId: string): Promise<SlipRow[]> {
  const { rows } = await db.listRows<SlipRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.slips,
    queries: [Query.equal("tripId", tripId), Query.limit(TRIP_SLIP_LIMIT)],
    total: false,
  });
  return rows;
}

export async function listSlipRows(db: Db, queries: string[]): Promise<SlipRow[]> {
  const { rows } = await db.listRows<SlipRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.slips,
    queries: [...queries, Query.limit(SLIP_LIMIT)],
    total: false,
  });
  return rows;
}

/** SUC-116: every Slip ever sent for one Collection, whatever became of it, drafts included. */
export const listCollectionSlipRows = (db: Db, collectionId: string): Promise<SlipRow[]> => listSlipRows(db, [Query.equal("collectionId", collectionId)]);

/**
 * SUC-116, for the 20:00 job only: the Slips sent in [start, end), of every Trip, in one read, so no Trip is
 * read unless someone sent one. By `$createdAt`, which Appwrite indexes: a Slip is sent when it is made, or up
 * to DRAFT_TTL_MS later from a draft.
 */
export async function listSlipRowsSentIn(db: Db, { start, end }: { start: Date; end: Date }): Promise<SlipRow[]> {
  const rows = await listSlipRows(db, [
    Query.greaterThan("$createdAt", new Date(start.getTime() - DRAFT_TTL_MS).toISOString()),
    Query.lessThan("$createdAt", end.toISOString()),
  ]);
  return rows.filter((s) => s.status !== "draft" && s.sentAt !== null && Date.parse(s.sentAt) >= start.getTime() && Date.parse(s.sentAt) < end.getTime());
}

type MemberRow = Models.Row & { tripId: string; name: string; leftAt?: string | null };

/** The Member, only when they belong to this Trip. */
async function memberRowIn(db: Db, tripId: string, memberId: string): Promise<MemberRow | null> {
  try {
    const row = await db.getRow<MemberRow>({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: memberId });
    return row.tripId === tripId ? row : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export async function getWalletRow(db: Db, tripId: string): Promise<WalletRow | null> {
  const { rows } = await db.listRows<WalletRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.poolWallets,
    queries: [Query.equal("tripId", tripId), Query.limit(1)],
    total: false,
  });
  return rows[0] ?? null;
}

async function myPayments(db: Db, collectionId: string, memberId: string): Promise<PaymentRow[]> {
  const { rows } = await db.listRows<PaymentRow>({
    databaseId: DATABASE_ID,
    tableId: TABLES.payments,
    queries: [Query.equal("collectionId", collectionId), Query.equal("memberId", memberId), Query.limit(100)],
    total: false,
  });
  return rows;
}

export async function getPaymentRow(db: Db, paymentId: string | null): Promise<PaymentRow | null> {
  if (!paymentId) return null;
  try {
    return await db.getRow<PaymentRow>({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: paymentId });
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

// ---------------------------------------------------------------- sending (SUC-12)

/**
 * Everything a send needs, read on the server just before writing: the sender is a Member of an open
 * Trip, no Money holder change is pending, nothing of theirs waits already, and something is owed. The
 * amount the Slip stands for is what the records say is still owed, never anything from the request.
 * With no Collection (collectionId null) nothing is owed: the Money holder types what arrived.
 */
async function sendingFacts(db: Db, mutation: string, { tripId, collectionId, memberId }: Sender) {
  const [trip, me, collection, wallet, isAccepting] = await Promise.all([
    getTripRecord(db, tripId),
    memberRowIn(db, tripId, memberId),
    collectionId === null ? null : getCollectionRow(db, tripId, collectionId),
    getWalletRow(db, tripId),
    acceptsSlips(db, tripId),
  ]);
  // The bot's intake comes here with a memberId, not through `authorize`: a Left member is refused here too.
  if (!trip || !acceptsChanges(trip) || !me || isLeftMember(me) || (collectionId !== null && !collection) || !wallet) throw new ForbiddenError(mutation);
  // Once the Settlement has started, its transfers are paid instead (SUC-56 M4).
  if (!isAccepting) throw invalid(mutation, "slip", "settling");
  // Whose account the QR paid is unknown while a new Money holder is asked (security, SUC-9).
  if (wallet.pendingHolderMemberId) throw invalid(mutation, "slip", "holder_changing");
  // SUC-86: with no Trip account there was nowhere to pay, so there is no Slip to take (ADR 0008 section 5).
  if (!hasTripAccount(wallet.promptPayId) || !hasPool(trip)) throw invalid(mutation, "slip", "no_account");
  if (!collection) {
    const waiting = await listSlipRows(db, [Query.equal("tripId", tripId), Query.equal("memberId", me.$id), Query.equal("status", "waiting")]);
    if (waiting.some((s) => !s.collectionId)) throw invalid(mutation, "slip", "already_waiting");
    return { me, collection, wallet, remainingSatang: 0 };
  }
  const [owedSatang, payments] = await Promise.all([owedSatangOf(db, collection, me.$id), myPayments(db, collection.$id, me.$id)]);
  if (payments.some((p) => p.status === "waiting")) throw invalid(mutation, "slip", "already_waiting");
  const { remainingSatang } = standingOf(owedSatang, payments);
  if (remainingSatang === 0) throw invalid(mutation, "slip", "nothing_owed");
  return { me, collection, wallet, remainingSatang };
}

type Sender = { tripId: string; collectionId: string | null; memberId: string };
type Facts = Awaited<ReturnType<typeof sendingFacts>>;

/**
 * The holder the Slip is for, and whether it may have paid an earlier holder's QR. Server-side only.
 * With no Collection the question is whether the holder ever changed since the Pool wallet was made.
 */
function holderFacts({ wallet, collection }: Facts, check: SlipCheck) {
  return {
    holderMemberId: wallet.moneyHolderMemberId,
    holderChanged: isHolderChangeFlagged({
      holderSince: wallet.holderSince ?? null,
      collectionCreatedAt: (collection ?? wallet).$createdAt,
      ...(check.qr === "ok" && { verifiedTransferAt: check.verifiedTransferAt, receiver: check.receiver }),
    }),
  };
}

/**
 * Marks the Slip waiting and, for a Collection, adds the waiting payment it stands for, in one
 * transaction. With no Collection there is no amount to hold yet: confirming makes the payment.
 */
async function sendForChecking(
  db: Db,
  input: { tripId: string },
  facts: Facts,
  slip: { slipId: string; create: Omit<Partial<SlipRow>, keyof Models.Row> | null; update: Partial<SlipRow> },
  now: Date,
): Promise<string> {
  const sentAt = now.toISOString();
  const paymentId = facts.collection ? ID.unique() : null;
  const fields = { ...slip.update, status: "waiting" as const, sentAt, paymentId };
  const { $id: transactionId } = await db.createTransaction();
  try {
    if (slip.create) {
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.slips, rowId: slip.slipId, data: { ...slip.create, ...fields }, transactionId });
    } else {
      await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.slips, rowId: slip.slipId, data: fields, transactionId });
    }
    if (facts.collection && paymentId) {
      await db.createRow({
        databaseId: DATABASE_ID,
        tableId: TABLES.payments,
        rowId: paymentId,
        data: {
          tripId: input.tripId,
          collectionId: facts.collection.$id,
          memberId: facts.me.$id,
          amountSatang: facts.remainingSatang,
          status: "waiting",
          via: "slip",
          receivedDate: bangkokToday(now),
          slipId: slip.slipId,
        },
        transactionId,
      });
    }
    await db.updateTransaction({ transactionId, commit: true });
  } catch (error) {
    await db.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
    throw error;
  }
  return sentAt;
}

/**
 * "YYYY-MM-DD" of the earlier use and the Collection it was for (the bot names it), only when it was in
 * this Trip (another Trip names nothing).
 */
async function usedOutcome(db: Db, tripId: string, qrKey: string): Promise<SlipOutcome> {
  const [earlier] = await listSlipRows(db, [Query.equal("qrKey", qrKey)]);
  if (!earlier || earlier.tripId !== tripId) return { outcome: "used" };
  return { outcome: "used", usedOn: bangkokDay(earlier.sentAt ?? earlier.$createdAt), usedForCollectionId: earlier.collectionId };
}

/** What intake reports. Unreadable and used are results for the Member, not input errors. */
export type SlipOutcome =
  /** slipId: for the message to the Money holder (SUC-116). */
  | { outcome: "sent"; sentAt: string; slipId: string }
  | { outcome: "unreadable"; slipId: string }
  /** usedForCollectionId: with usedOn only; null when the earlier Slip had no Collection. */
  | { outcome: "used"; usedOn?: string; usedForCollectionId?: string | null };

export type SlipDeps = { images: SlipImages; check: SlipChecker };

const receiveInput = z.object({
  tripId: rowId,
  collectionId: rowId.nullable(),
  memberId: rowId,
  bytes: z.instanceof(Uint8Array),
  now: z.date(),
});

/**
 * The one Slip intake (S09 upload, S10), shared by the app's Server Action and the LINE bot (SUC-17).
 * `memberId` must come from a verified identity (the session, or a signature-checked webhook), never
 * from anything the sender typed. `collectionId: null`: no Collection is open (the bot); the Slip still
 * goes to the Money holder, and confirmed it only adds to the Member's Balance. `bytes`: the image as
 * received. It is cleaned (type from its bytes, no metadata), its QR read, stored privately, and the
 * Slip then waits for the Money holder, is refused as used, or waits as a draft for "send anyway".
 * Refusals throw like a mutation: ForbiddenError, or InvalidInputError with `slip` codes
 * settling, holder_changing, already_waiting, nothing_owed, not_image, too_big or too_many_today (the
 * Trip's daily cap on stored Slip images, SUC-60).
 */
export async function receiveSlip(db: Db, rawInput: z.input<typeof receiveInput>, deps: SlipDeps): Promise<SlipOutcome> {
  const parsed = receiveInput.safeParse(rawInput);
  if (!parsed.success) {
    throw new InvalidInputError("receiveSlip", parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })));
  }
  const input = parsed.data;
  const facts = await sendingFacts(db, "receiveSlip", input);
  const cleaned = await cleanSlipImage(input.bytes);
  if (!cleaned.ok) throw invalid("receiveSlip", "slip", cleaned.code);
  const check = await deps.check(cleaned.jpeg);
  if (check.qr === "ok" && (await listSlipRows(db, [Query.equal("qrKey", check.qrKey)])).length > 0) {
    return usedOutcome(db, input.tripId, check.qrKey);
  }

  const slipId = ID.unique();
  const create = {
    tripId: input.tripId,
    collectionId: input.collectionId,
    memberId: facts.me.$id,
    qrStatus: check.qr,
    qrKey: check.qr === "ok" ? check.qrKey : null,
    ...holderFacts(facts, check),
  };
  // SUC-60: counted just before an image is stored, so one Trip can't fill storage in a day.
  if (!(await checkLimit(db, "slip-images", input.tripId, { perDay: SLIP_IMAGES_PER_TRIP_PER_DAY }, input.now))) {
    throw invalid("receiveSlip", "slip", "too_many_today");
  }
  await deps.images.put(slipId, cleaned.jpeg);
  try {
    if (check.qr === "unreadable") {
      await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.slips, rowId: slipId, data: { ...create, status: "draft" } });
      return { outcome: "unreadable", slipId };
    }
    const sentAt = await sendForChecking(db, input, facts, { slipId, create, update: {} }, input.now);
    return { outcome: "sent", sentAt, slipId };
  } catch (error) {
    await deps.images.remove(slipId).catch(() => undefined);
    // The same transfer was sent at the same moment (the unique qrKey index decided).
    if (check.qr === "ok" && isConflict(error)) return usedOutcome(db, input.tripId, check.qrKey);
    throw error;
  }
}

/** A Member of an open Trip who hasn't left, and the Collection is the Trip's (null: no Collection, the bot's Slip). */
const memberOfOpenTripCollection = async (ctx: MutationContext, input: { tripId: string; collectionId: string | null }) => {
  const [trip, me, collection] = await Promise.all([
    getTripRecord(ctx.db, input.tripId),
    writerMemberRow(ctx, input.tripId),
    input.collectionId === null ? null : getCollectionRow(ctx.db, input.tripId, input.collectionId),
  ]);
  return trip !== null && acceptsChanges(trip) && me !== null && (input.collectionId === null || collection !== null);
};

/** The app's send (S09): the signed-in Member's Slip for a Collection, through `receiveSlip`. */
export function sendSlip(deps: SlipDeps) {
  return defineMutation({
    name: "sendSlip",
    input: z.object({ tripId: rowId, collectionId: rowId, image: z.instanceof(Uint8Array) }),
    authorize: memberOfOpenTripCollection,
    run: async (ctx, input): Promise<SlipOutcome> => {
      const me = await writerMemberRow(ctx, input.tripId);
      if (!me) throw new ForbiddenError("sendSlip");
      const sender = { tripId: input.tripId, collectionId: input.collectionId, memberId: me.$id };
      return receiveSlip(ctx.db, { ...sender, bytes: input.image, now: new Date() }, deps);
    },
  });
}

/**
 * S10 unreadable → "send anyway": the draft from sendSlip goes to the Money holder, flagged "reuse not
 * checked". Only the sender's own draft for this Collection, within 24 hours (`slipId: invalid` otherwise).
 * The bot's "send anyway" (SUC-17) also sends a draft with no Collection (`collectionId: null`).
 */
export const sendUnreadableSlip = defineMutation({
  name: "sendUnreadableSlip",
  input: z.object({ tripId: rowId, collectionId: rowId.nullable(), slipId: rowId }),
  authorize: memberOfOpenTripCollection,
  run: async (ctx, input): Promise<SlipOutcome> => {
    const me = await writerMemberRow(ctx, input.tripId);
    if (!me) throw new ForbiddenError("sendUnreadableSlip");
    const facts = await sendingFacts(ctx.db, "sendUnreadableSlip", { ...input, memberId: me.$id });
    const draft = await getSlipRow(ctx.db, input.slipId);
    const isUsable =
      draft !== null &&
      draft.status === "draft" &&
      draft.tripId === input.tripId &&
      draft.collectionId === input.collectionId &&
      draft.memberId === facts.me.$id &&
      Date.now() - Date.parse(draft.$createdAt) < DRAFT_TTL_MS;
    if (!isUsable) throw invalid("sendUnreadableSlip", "slipId", "invalid");
    const sentAt = await sendForChecking(ctx.db, input, facts, {
      slipId: input.slipId,
      create: null,
      update: holderFacts(facts, { qr: "unreadable" }),
    }, new Date());
    return { outcome: "sent", sentAt, slipId: input.slipId };
  },
});

// ---------------------------------------------------------------- reads

/** The viewer's latest sent Slip for a Collection (the S10 states). Matches the UI's SlipState. */
export type MemberSlipState =
  | { status: "none" }
  | { status: "waiting"; sentAt: string; isUnchecked: boolean; imageSrc: string }
  | { status: "confirmed"; slipId: string; confirmedAt: string; satang: Satang; remainingSatang: Satang }
  /** byName: who rejected it, "{name} (ออกจากทริปแล้ว)" after they left, "" when no name is known. */
  | { status: "rejected"; rejectedAt: string; reason: string; byName: string };

export type SlipPageView = {
  collection: { number: number; name: string | null };
  holderName: string;
  /** What the viewer still owes for this Collection, from the records. */
  remainingSatang: Satang;
  isHolderChanging: boolean;
  /** SUC-26: a Left member sends no Slip (sendSlip refuses them); the Money holder records what they pay. */
  viewOnly: boolean;
  slip: MemberSlipState;
};

const latest = (slips: SlipRow[]) =>
  slips
    .filter((s) => s.status !== "draft" && s.sentAt)
    .reduce<SlipRow | undefined>((last, s) => (!last || s.sentAt! > last.sentAt! ? s : last), undefined);

/** S10 for the viewer's own Slips. Members only (null otherwise). */
export async function getSlipPageFor(ctx: Ctx, tripId: string, collectionId: string): Promise<SlipPageView | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(collectionId).success) return null;
  const { db } = ctx;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return null;
  const [collection, wallet, members] = await Promise.all([getCollectionRow(db, tripId, collectionId), getWalletRow(db, tripId), listMemberRows(db, tripId)]);
  if (!collection || !wallet) return null;
  const [owedSatang, payments, slips] = await Promise.all([
    owedSatangOf(db, collection, me.$id),
    myPayments(db, collectionId, me.$id),
    listSlipRows(db, [Query.equal("collectionId", collectionId), Query.equal("memberId", me.$id)]),
  ]);
  const { remainingSatang } = standingOf(owedSatang, payments);
  const last = latest(slips);
  let slip: MemberSlipState = { status: "none" };
  if (last?.status === "waiting") {
    slip = { status: "waiting", sentAt: last.sentAt!, isUnchecked: last.qrStatus === "unreadable", imageSrc: slipImageSrc(tripId, last.$id) };
  } else if (last?.status === "confirmed") {
    const paid = payments.find((p) => p.$id === last.paymentId);
    slip = { status: "confirmed", slipId: last.$id, confirmedAt: last.decidedAt!, satang: paid?.amountSatang ?? 0, remainingSatang };
  } else if (last?.status === "rejected") {
    const byName = deciderName(last, members);
    slip = { status: "rejected", rejectedAt: last.decidedAt!, reason: last.rejectReason ?? "", byName };
  }
  return {
    collection: { number: collection.number, name: collection.name },
    holderName: members.find((m) => m.$id === wallet.moneyHolderMemberId)?.name ?? "",
    remainingSatang,
    isHolderChanging: Boolean(wallet.pendingHolderMemberId),
    viewOnly: isLeftMember(me),
    slip,
  };
}

/**
 * Who decided a Slip: their name now, or, after they left the Trip, the name they had then, marked
 * as left (PM decision 9, as the Change history shows it). "" only when neither is known: the screen
 * then names nobody, never the current Money holder.
 */
function deciderName(slip: SlipRow, members: ReadonlyArray<{ $id: string; name: string }>): string {
  const now = members.find((m) => m.$id === slip.decidedByMemberId)?.name;
  if (now) return now;
  return slip.decidedByName ? keptName(slip.decidedByName) : "";
}

/** A rejection the viewer should see on the Trip home: who rejected it, why and when. */
export type MyRejection = { byName: string; reason: string; rejectedAt: string };

/**
 * Trip home `rejection`, per Collection: the viewer's own latest Slip there was rejected and nothing
 * newer was sent. Only ever the viewer's own Slips: everyone else sees that Member as unpaid.
 */
export async function myRejectionsFor(ctx: Ctx, tripId: string): Promise<Map<string, MyRejection>> {
  const rejections = new Map<string, MyRejection>();
  if (!ctx.actor || !rowId.safeParse(tripId).success) return rejections;
  const me = await actorMemberRow(ctx, tripId);
  if (!me) return rejections;
  const [slips, members] = await Promise.all([listTripSlipRows(ctx.db, tripId), listMemberRows(ctx.db, tripId)]);
  const byCollection = Map.groupBy(
    slips.filter((s) => s.memberId === me.$id),
    (s) => s.collectionId ?? "",
  );
  for (const [collectionId, mine] of byCollection) {
    const last = latest(mine);
    if (!collectionId || last?.status !== "rejected") continue;
    const byName = deciderName(last, members);
    rejections.set(collectionId, { byName, reason: last.rejectReason ?? "", rejectedAt: last.decidedAt! });
  }
  return rejections;
}

/**
 * A Slip's image for the image route: only the Member who sent it and the current Money holder
 * (mayOpenSlip, SUC-117: not the Trip creator); a draft only for its sender. Null for anyone else and for
 * anything missing (a 404).
 */
export async function getSlipImageFor(ctx: Ctx, images: SlipImages, tripId: string, slipId: string): Promise<Uint8Array | null> {
  if (!ctx.actor || !rowId.safeParse(tripId).success || !rowId.safeParse(slipId).success) return null;
  const [trip, me, wallet, slip] = await Promise.all([
    getTripRecord(ctx.db, tripId),
    actorMemberRow(ctx, tripId),
    getWalletRow(ctx.db, tripId),
    getSlipRow(ctx.db, slipId),
  ]);
  if (!trip || !me || !slip || slip.tripId !== tripId) return null;
  const isSender = slip.memberId === me.$id;
  if (slip.status === "draft" && !isSender) return null;
  if (!mayOpenSlip({ viewerMemberId: me.$id, senderMemberId: slip.memberId, holderMemberId: wallet?.moneyHolderMemberId ?? null })) return null;
  return images.get(slipId);
}

/** The daily cleanup: drafts (unreadable, never sent) older than 24 hours go, with their images. */
export async function deleteExpiredSlipDrafts(db: Db, images: SlipImages, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DRAFT_TTL_MS).toISOString();
  const drafts = await listSlipRows(db, [Query.equal("status", "draft"), Query.lessThan("$createdAt", cutoff), Query.select(["$id"])]);
  for (const draft of drafts) {
    await images.remove(draft.$id);
    // Already gone (a Trip delete or another run got there first) is fine: the rest still go.
    await db.deleteRow({ databaseId: DATABASE_ID, tableId: TABLES.slips, rowId: draft.$id }).catch((error: unknown) => {
      if ((error as { code?: number }).code !== 404) throw error;
    });
  }
  return drafts.length;
}
