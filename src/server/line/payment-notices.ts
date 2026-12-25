import "server-only";
import type { TablesDB } from "node-appwrite";
import { collectionName } from "@/domain/collection-name";
import { formatBaht, type Satang } from "@/domain/money";
import { tablesDb } from "@/server/data/db";
import { lineUserLocale } from "@/server/data/locale-pref";
import {
  advanceRepaidFacts,
  sidePaymentAnsweredFacts,
  sidePaymentSentFacts,
  slipConfirmedFacts,
  slipRejectedFacts,
  slipSentFacts,
  transferReceivedFacts,
  transferSentFacts,
  type NoticePerson,
} from "@/server/data/payment-notice-facts";
import type { TripRecord } from "@/server/data/trips";
import { readAppOriginEnv, readLineBotEnv } from "@/server/env";
import { checkLimit } from "@/server/limits";
import { format } from "@/strings";
import type { Locale } from "@/strings/locale";
import { paymentNoticeCard, type PaymentNoticeInput } from "./cards/payment-notice";
import { createLineClient, type LineClient } from "./client";
import { appLinks, type AppLinks } from "./links";
import { tripThemeKey } from "./messages";
import { sendDirectPush, type DirectPushResult } from "./push";
import { botStrings, inLanguage } from "./reply-language";

/**
 * SUC-116 (owner, 25 Dec 2026: "People pay me but there's no notification"): the bot tells the person being
 * paid that someone says they paid, and tells the payer when that is confirmed or refused.
 *
 * - To the receiver, for all four ways of being paid: a Slip (the Money holder it was sent to), a Side
 *   payment, a Settlement transfer, an Advance paid back from the Pool wallet. When the receiver is a
 *   Name-only Member, the Trip creator hears it, if they are the one who confirms (SUC-82).
 * - To the payer: a Slip confirmed or rejected (with the reason), a Side payment confirmed or not received,
 *   a Settlement transfer received.
 *
 * 1:1 ONLY, never a group: each has a name and an amount (SUC-77). push.ts refuses these types in a group.
 * Never to the person who did it. The words say what someone reported: only the receiver knows whether money
 * arrived, and the one button only opens the app, where they sign in and decide.
 *
 * Sent after the change is saved (`after` in the actions, the bot's webhook, the AI app's tools) and never
 * throws: the payment is the record and the app shows it whether or not a message went out. LINE says nothing
 * when the person never added the bot, so "sent" isn't "seen".
 *
 * Each event is told once (`once`, a fixed push_log row ID), so undo and "sent" again is quiet. After "not
 * received", sending again is news and is told. Logs the kind and the reason only: never a name, an amount, a
 * reject reason or a LINE user ID.
 */

export type NoticeDeps = { db: TablesDB; line: LineClient; links: AppLinks; localeOf: (lineUserId: string) => Promise<Locale> };
/** What came of it. `nobody`: no such record now, the receiver has no account, or it is the person who did it. */
export type NoticeOutcome = DirectPushResult | { sent: false; reason: "nobody" | "limit" };

/**
 * One person can't use up the month's pushes, or fill someone's chat, by marking payments again and again:
 * past these in a Bangkok day the notice is skipped and the change itself is untouched. A payer rarely sends
 * more than a few in a day; a Money holder clears a whole group's Slips at one sitting.
 */
export const PAID_NOTICES_PER_PAYER_PER_DAY = 10;
export const ANSWER_NOTICES_PER_DECIDER_PER_DAY = 40;

const NOBODY: NoticeOutcome = { sent: false, reason: "nobody" };

type Spec = {
  type: "payment-sent" | "slip-confirmed" | "slip-rejected";
  once: string;
  trip: Pick<TripRecord, "name" | "look">;
  /** Who did it, for the limit. */
  by: NoticePerson;
  to: NoticePerson;
  card: () => Omit<PaymentNoticeInput, "kicker" | "themeKey">;
};

async function send(deps: NoticeDeps, spec: Spec): Promise<NoticeOutcome> {
  const { to, by } = spec;
  if (!to.userId || to.memberId === by.memberId || to.userId === by.userId) return NOBODY;
  const [scope, perDay] = spec.type === "payment-sent" ? (["paid-notices", PAID_NOTICES_PER_PAYER_PER_DAY] as const) : (["answer-notices", ANSWER_NOTICES_PER_DECIDER_PER_DAY] as const);
  if (!(await checkLimit(deps.db, scope, by.userId ?? by.memberId, { perDay }))) {
    console.warn(`Payment notice skipped: ${scope} limit for the day`);
    return { sent: false, reason: "limit" };
  }
  const message = inLanguage(await deps.localeOf(to.userId), () =>
    paymentNoticeCard({ kicker: format(botStrings().bot.kicker, { name: spec.trip.name }), themeKey: tripThemeKey(spec.trip.look), ...spec.card() }),
  );
  return sendDirectPush(deps, { to: to.userId, type: spec.type, messages: [message], once: spec.once });
}

const t = () => botStrings().botPayment;
const forWhat = (value: string) => ({ label: t().forWhat, value });
const sideExpenses = (n: number) => format(t().sideExpenses, { n });
const collectionWords = (c: { number: number; name: string | null } | null) => (c ? collectionName(c.name, c.number, botStrings()) : t().noCollection);

// ---------------------------------------------------------------- to the person being paid

/** A Slip reached its Money holder. No big amount: what they sent isn't known until the Slip is checked. */
export async function noticeSlipSent(deps: NoticeDeps, tripId: string, slipId: string): Promise<NoticeOutcome> {
  const f = await slipSentFacts(deps.db, tripId, slipId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "payment-sent",
    once: `slip|${slipId}`,
    trip: f.trip,
    by: f.payer,
    to: f.to,
    card: () => {
      const s = t().slip;
      const values = { name: f.payer.name, what: collectionWords(f.collection) };
      return {
        title: format(s.title, values),
        rows: [forWhat(values.what), ...(f.owedSatang === null ? [] : [{ label: t().toPay, value: formatBaht(f.owedSatang) }])],
        body: s.body,
        altText: format(s.alt, values),
        button: { label: s.button, uri: deps.links.approvals(tripId) },
      };
    },
  });
}

/** What a direct payment looks like to its receiver, or to the Trip creator who confirms for them. */
function directSent(f: { payer: NoticePerson; onBehalfOf: string | null; amountSatang: Satang }, what: string, uri: string): ReturnType<Spec["card"]> {
  const s = f.onBehalfOf === null ? t().sent : t().sentOnBehalf;
  const values = { name: f.payer.name, receiver: f.onBehalfOf ?? "", amount: formatBaht(f.amountSatang) };
  return { title: format(s.title, values), satang: f.amountSatang, rows: [forWhat(what)], body: format(s.body, values), altText: format(s.alt, values), button: { label: t().sent.button, uri } };
}

/** `round`: markSideExpensePaymentSent's, so "sent" after "not received" is told again and an undo isn't. */
export async function noticeSidePaymentSent(deps: NoticeDeps, tripId: string, paymentId: string, round: string): Promise<NoticeOutcome> {
  const f = await sidePaymentSentFacts(deps.db, tripId, paymentId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "payment-sent",
    once: `side|${paymentId}|${round}`,
    trip: f.trip,
    by: f.payer,
    to: f.to,
    card: () => directSent(f, sideExpenses(f.itemCount), deps.links.sidePayment(tripId, paymentId)),
  });
}

/** `rowId`: the heads-up's row. A transfer worked out again at another amount is another event. */
export async function noticeTransferSent(deps: NoticeDeps, tripId: string, rowId: string): Promise<NoticeOutcome> {
  const f = await transferSentFacts(deps.db, tripId, rowId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "payment-sent",
    once: `transfer|${rowId}|${f.amountSatang}`,
    trip: f.trip,
    by: f.payer,
    to: f.to,
    card: () => directSent(f, t().settlement, deps.links.settlementTransfer(tripId, f.transferId)),
  });
}

/** An Advance paid back from the Pool wallet: nothing to confirm, so the receiver is told whom to ask. */
export async function noticeAdvanceRepaid(deps: NoticeDeps, tripId: string, repaymentId: string): Promise<NoticeOutcome> {
  const f = await advanceRepaidFacts(deps.db, tripId, repaymentId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "payment-sent",
    once: `repaid|${repaymentId}`,
    trip: f.trip,
    by: f.payer,
    to: f.to,
    card: () => {
      const s = t().paidBack;
      const values = { name: f.payer.name, amount: formatBaht(f.amountSatang), what: f.title };
      return {
        title: format(s.title, values),
        satang: f.amountSatang,
        rows: [forWhat(f.title)],
        body: format(s.body, values),
        altText: format(s.alt, values),
        button: { label: t().openInApp, uri: deps.links.advance(tripId, f.expenseId) },
      };
    },
  });
}

// ---------------------------------------------------------------- to the payer

function confirmedCard(by: NoticePerson, amountSatang: Satang, what: string, uri: string, body: string, leftSatang: Satang = 0): ReturnType<Spec["card"]> {
  const s = t().confirmed;
  const values = { name: by.name, amount: formatBaht(amountSatang), what, left: formatBaht(leftSatang) };
  return {
    title: format(s.title, values),
    satang: amountSatang,
    rows: [forWhat(what), ...(leftSatang > 0 ? [{ label: t().left, value: values.left }] : [])],
    body: leftSatang > 0 ? s.partly : body,
    altText: format(leftSatang > 0 ? s.altPartly : s.alt, values),
    button: { label: t().openInApp, uri },
  };
}

/** S10 for a Slip of a Collection; one with none has no screen of its own. */
const slipScreen = (deps: NoticeDeps, tripId: string, collection: { id: string } | null) => (collection ? deps.links.slip(tripId, collection.id) : deps.links.trip(tripId));

export async function noticeSlipConfirmed(deps: NoticeDeps, tripId: string, slipId: string): Promise<NoticeOutcome> {
  const f = await slipConfirmedFacts(deps.db, tripId, slipId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "slip-confirmed",
    once: `confirmed|slip|${slipId}`,
    trip: f.trip,
    by: f.by,
    to: f.to,
    card: () => confirmedCard(f.by, f.amountSatang, collectionWords(f.collection), slipScreen(deps, tripId, f.collection), f.collection ? t().confirmed.paid : t().confirmed.toBalance, f.leftSatang),
  });
}

/** The reason goes to the Slip's sender only: the one person who may read it (slip-review.ts). */
export async function noticeSlipRejected(deps: NoticeDeps, tripId: string, slipId: string): Promise<NoticeOutcome> {
  const f = await slipRejectedFacts(deps.db, tripId, slipId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "slip-rejected",
    once: `rejected|slip|${slipId}`,
    trip: f.trip,
    by: f.by,
    to: f.to,
    card: () => {
      const s = t().rejected;
      const values = { name: f.by.name, reason: f.reason };
      return {
        title: s.title,
        rows: [forWhat(collectionWords(f.collection)), { label: format(s.reason, values), value: f.reason }],
        body: f.collection ? s.body : s.bodyNoCollection,
        altText: format(f.canResend ? s.alt : s.altFinal, values),
        button: { label: t().openInApp, uri: slipScreen(deps, tripId, f.collection) },
      };
    },
  });
}

export async function noticeSidePaymentConfirmed(deps: NoticeDeps, tripId: string, paymentId: string): Promise<NoticeOutcome> {
  const f = await sidePaymentAnsweredFacts(deps.db, tripId, paymentId, "confirmed");
  if (!f) return NOBODY;
  return send(deps, {
    type: "slip-confirmed",
    once: `confirmed|side|${paymentId}`,
    trip: f.trip,
    by: f.by,
    to: f.to,
    card: () => confirmedCard(f.by, f.amountSatang, sideExpenses(f.itemCount), deps.links.sidePayment(tripId, paymentId), t().confirmed.paid),
  });
}

export async function noticeSidePaymentNotReceived(deps: NoticeDeps, tripId: string, paymentId: string): Promise<NoticeOutcome> {
  const f = await sidePaymentAnsweredFacts(deps.db, tripId, paymentId, "not_received");
  if (!f) return NOBODY;
  return send(deps, {
    type: "slip-rejected",
    once: `not-received|side|${paymentId}|${f.notReceivedAt}`,
    trip: f.trip,
    by: f.by,
    to: f.to,
    card: () => {
      const s = t().notReceived;
      const values = { name: f.by.name, receiver: f.onBehalfOf ?? "", amount: formatBaht(f.amountSatang) };
      return {
        title: format(f.onBehalfOf === null ? s.title : s.titleOnBehalf, values),
        satang: f.amountSatang,
        rows: [forWhat(sideExpenses(f.itemCount))],
        body: s.body,
        altText: format(s.alt, values),
        button: { label: t().openInApp, uri: deps.links.sidePayment(tripId, paymentId) },
      };
    },
  });
}

export async function noticeTransferReceived(deps: NoticeDeps, tripId: string, rowId: string): Promise<NoticeOutcome> {
  const f = await transferReceivedFacts(deps.db, tripId, rowId);
  if (!f) return NOBODY;
  return send(deps, {
    type: "slip-confirmed",
    once: `confirmed|transfer|${rowId}`,
    trip: f.trip,
    by: f.by,
    to: f.to,
    card: () => confirmedCard(f.by, f.amountSatang, t().settlement, deps.links.settlementTransfer(tripId, rowId), t().confirmed.paid),
  });
}

// ---------------------------------------------------------------- from the server actions, the webhook and the AI app's tools

function defaultDeps(): NoticeDeps {
  const env = readLineBotEnv();
  return {
    db: tablesDb(),
    line: createLineClient({ channelAccessToken: env.channelAccessToken }),
    links: appLinks({ liffId: env.liffId, origin: readAppOriginEnv().APP_ORIGIN }),
    localeOf: lineUserLocale,
  };
}

/** Never throws: a message that can't go out must not fail the payment it is about. Logs the error's name only. */
async function quietly(what: string, notice: (deps: NoticeDeps) => Promise<NoticeOutcome>): Promise<void> {
  try {
    await notice(defaultDeps());
  } catch (error) {
    console.error(`Payment notice failed (${what}):`, error instanceof Error ? error.name : "unknown error");
  }
}

export const afterSlipSent = (tripId: string, slipId: string) => quietly("slip", (deps) => noticeSlipSent(deps, tripId, slipId));
export const afterSidePaymentSent = (tripId: string, paymentId: string, round: string) => quietly("side payment", (deps) => noticeSidePaymentSent(deps, tripId, paymentId, round));
export const afterTransferSent = (tripId: string, rowId: string) => quietly("transfer", (deps) => noticeTransferSent(deps, tripId, rowId));
export const afterAdvanceRepaid = (tripId: string, repaymentId: string) => quietly("advance", (deps) => noticeAdvanceRepaid(deps, tripId, repaymentId));
export const afterSlipConfirmed = (tripId: string, slipId: string) => quietly("slip confirmed", (deps) => noticeSlipConfirmed(deps, tripId, slipId));
export const afterSlipRejected = (tripId: string, slipId: string) => quietly("slip rejected", (deps) => noticeSlipRejected(deps, tripId, slipId));
export const afterSidePaymentConfirmed = (tripId: string, paymentId: string) => quietly("side payment confirmed", (deps) => noticeSidePaymentConfirmed(deps, tripId, paymentId));
export const afterSidePaymentNotReceived = (tripId: string, paymentId: string) => quietly("side payment not received", (deps) => noticeSidePaymentNotReceived(deps, tripId, paymentId));
export const afterTransferReceived = (tripId: string, rowId: string) => quietly("transfer received", (deps) => noticeTransferReceived(deps, tripId, rowId));
