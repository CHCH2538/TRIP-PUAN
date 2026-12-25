import "server-only";
import type { TablesDB } from "node-appwrite";
import { formatDayTime } from "@/domain/dates";
import { tablesDb } from "@/server/data/db";
import { readAppOriginEnv, readLineBotEnv } from "@/server/env";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { lineUserLocale } from "@/server/data/locale-pref";
import { receivingAccountNoticeFacts, type ReceivingAccountNoticeFacts } from "@/server/data/pool-wallets";
import { format } from "@/strings";
import type { Locale } from "@/strings/locale";
import { receivingAccountNoticeCard } from "./cards/receiving-account-notice";
import { createLineClient, type LineClient, type LineMessage } from "./client";
import { appLinks, type AppLinks } from "./links";
import { tripThemeKey } from "./messages";
import { sendDirectPush, sendPush, type DirectPushResult } from "./push";
import { botLocale, botStrings, inLanguage } from "./reply-language";

/**
 * SUC-62 PR C (security 12188, PM 12189, copy 12208 §5): the bot tells people when where Pool money goes
 * changes. Sent after the change is committed, from the server action, and never throws: a blocked bot,
 * no linked group or a refused push is skipped quietly (sendPush / sendDirectPush log the reason only),
 * and the app's banner and the 12-hour wait don't depend on any of it.
 *
 * Who gets what:
 * - A receiving-account change: one 1:1 message each to the Money holder and the Trip creator (one if
 *   they are the same person), and ONE message to the linked group with no digits at all and no name:
 *   the group reads "คนถือเงิน" (SUC-77).
 * - A new Money holder accepting: the same, with no wait.
 * - Someone replacing their own Personal account (not the first save): 1:1 to them only (ADR 0008 §6),
 *   saying it changed, or that the new one waits.
 * - SUC-96: the same person's waiting change cancelled, or the Personal account removed: 1:1 to them only,
 *   so someone holding their unlocked phone can't do either unseen. No group message, no account named.
 *
 * Every notice here is the one push type "receiving-account" (toPerson / toGroup), so a rule about
 * receiving-account notices (SUC-95's reserve above 250) is one test on that type, and they all share
 * its quota check and push_log row.
 *
 * What never goes in one: more than the last 4 digits of any account and, for a bank account, the bank's
 * short name (none of it in the group), the account's name or its owner's, a QR, an amount, a payment
 * prompt, or any code or link that acts without signing in.
 * The one button only opens the app. 1:1 messages are in the person's own language; the group's in Thai.
 */

export type NoticeDeps = { db: TablesDB; line: LineClient; links: AppLinks; localeOf: (lineUserId: string) => Promise<Locale> };

/** Who a notice went to, and what happened. `to` is a role, never a LINE user ID. */
export type NoticeSent = { to: "group" | "holder" | "creator" | "me"; result: DirectPushResult };

const GROUP_LOCALE: Locale = "th";

function tripCard(deps: NoticeDeps, facts: ReceivingAccountNoticeFacts, lines: { title: string; body?: string; next?: string }): LineMessage {
  const t = botStrings();
  return receivingAccountNoticeCard({
    kicker: format(t.bot.kicker, { name: facts.trip.name }),
    themeKey: tripThemeKey(facts.trip.look),
    ...lines,
    button: { label: t.botReceivingAccount.open, uri: deps.links.trip(facts.trip.id) },
  });
}

async function toPerson(deps: NoticeDeps, to: NoticeSent["to"], userId: string, build: () => LineMessage): Promise<NoticeSent> {
  const message = inLanguage(await deps.localeOf(userId), build);
  // SUC-95: "me" is a person's own Personal account notice, capped per person per day (push.ts). Every
  // own-account notice goes through here, so the cap holds for each one. Trip account notices are not capped.
  return { to, result: await sendDirectPush(deps, { to: userId, type: "receiving-account", messages: [message], ownAccount: to === "me" }) };
}

async function toGroup(deps: NoticeDeps, tripId: string, build: () => LineMessage): Promise<NoticeSent> {
  const message = inLanguage(GROUP_LOCALE, build);
  return { to: "group", result: await sendPush(deps, { tripId, type: "receiving-account", messages: [message] }) };
}

/** The Money holder, then the Trip creator when they are someone else. Name-only or removed: nobody to send to. */
function people(facts: ReceivingAccountNoticeFacts): { to: "holder" | "creator"; userId: string; isHolder: boolean }[] {
  const list: { to: "holder" | "creator"; userId: string; isHolder: boolean }[] = [];
  if (facts.holder.userId) list.push({ to: "holder", userId: facts.holder.userId, isHolder: true });
  if (facts.creator.userId && facts.creator.userId !== facts.holder.userId) list.push({ to: "creator", userId: facts.creator.userId, isHolder: false });
  return list;
}

/** Sends in turn: one refused push never stops the next. */
async function each<T>(items: readonly T[], send: (item: T) => Promise<NoticeSent>): Promise<NoticeSent[]> {
  const sent: NoticeSent[] = [];
  for (const item of items) sent.push(await send(item));
  return sent;
}

/** After changeReceivingAccount: the wait's notice when the new account waits, the change's otherwise. */
export async function noticeReceivingAccountChange(deps: NoticeDeps, tripId: string): Promise<NoticeSent[]> {
  const facts = await receivingAccountNoticeFacts(deps.db, tripId);
  if (!facts) return [];
  const { waiting } = facts;
  const name = facts.holder.name;
  const trip = facts.trip.name;
  if (waiting) {
    const when = () => formatDayTime(waiting.effectiveAt, botLocale());
    const sent = await each(people(facts), (p) =>
      // The Money holder is the one who asked: the "you" form.
      toPerson(deps, p.to, p.userId, () => {
        const t = botStrings().botReceivingAccount.waiting;
        return tripCard(deps, facts, {
          title: p.isHolder ? format(t.titleYou, { trip }) : format(t.title, { name, trip }),
          body: format(t.body, { last4: waiting.last4, oldLast4: waiting.oldLast4, when: when() }),
          next: format(p.isHolder ? t.nextYou : t.next, { when: when() }),
        });
      }),
    );
    sent.push(await toGroup(deps, tripId, () => tripCard(deps, facts, { title: format(botStrings().botReceivingAccount.waiting.group, { when: when() }) })));
    return sent;
  }
  const last4 = facts.last4;
  if (!last4) return [];
  const sent = await each(people(facts), (p) =>
    toPerson(deps, p.to, p.userId, () => {
      const t = botStrings().botReceivingAccount.changed;
      return tripCard(deps, facts, { title: format(t.title, { name, trip }), body: format(t.body, { last4 }), next: t.next });
    }),
  );
  sent.push(await toGroup(deps, tripId, () => tripCard(deps, facts, { title: botStrings().botReceivingAccount.changed.group })));
  return sent;
}

/** After acceptMoneyHolder: the new Money holder ("you"), the Trip creator, and the group. No wait. */
export async function noticeMoneyHolderAccepted(deps: NoticeDeps, tripId: string): Promise<NoticeSent[]> {
  const facts = await receivingAccountNoticeFacts(deps.db, tripId);
  const last4 = facts?.last4;
  if (!facts || !last4) return [];
  const name = facts.holder.name;
  const trip = facts.trip.name;
  const sent = await each(people(facts), (p) =>
    toPerson(deps, p.to, p.userId, () => {
      const t = botStrings().botReceivingAccount.accepted;
      return tripCard(deps, facts, {
        title: p.isHolder ? format(t.titleYou, { trip }) : format(t.title, { name }),
        body: format(t.body, { last4 }),
        next: t.next,
      });
    }),
  );
  sent.push(await toGroup(deps, tripId, () => tripCard(deps, facts, { title: botStrings().botReceivingAccount.accepted.group })));
  return sent;
}

/**
 * After setMyPersonalAccount replaced (not first saved) someone's own Receiving method: to them only
 * (security 12172, ADR 0008 §6). The wait's notice when the new one waits, the change's otherwise. An
 * account is named by its last 4 digits, and a bank account by the bank's short name too: never more.
 */
export async function noticeOwnAccountChanged(deps: NoticeDeps, lineUserId: string): Promise<NoticeSent[]> {
  const mine = await getMyPersonalAccountFor({ actor: { userId: lineUserId, name: "" }, db: deps.db });
  const waiting = mine?.waiting ?? null;
  const inUse = mine?.method ?? null;
  if (!waiting && !inUse) return [];
  return [
    await toPerson(deps, "me", lineUserId, () => {
      const t = botStrings();
      const n = t.botReceivingAccount;
      const named = (method: MaskedReceivingMethod) =>
        method.kind === "bank"
          ? format(n.ownAccount.bank, { bank: t.banks[method.account.bankCode], last4: method.account.last4 })
          : format(n.ownAccount.promptPay, { last4: method.last4 });
      const when = () => formatDayTime(waiting!.effectiveAt, botLocale());
      const lines = waiting
        ? {
            title: n.ownAccount.waiting.title,
            body: format(n.ownAccount.waiting.body, { account: named(waiting.method), when: when() }),
            next: format(n.ownAccount.waiting.next, { when: when() }),
          }
        : inUse!.kind === "bank"
          ? { title: n.ownAccount.changed.title, body: format(n.ownAccount.changed.body, { account: named(inUse!) }), next: n.ownPromptPay.next }
          : { title: n.ownPromptPay.title, body: format(n.ownPromptPay.body, { last4: inUse!.last4 }), next: n.ownPromptPay.next };
      return receivingAccountNoticeCard({
        kicker: t.app.name,
        themeKey: "",
        ...lines,
        button: { label: n.open, uri: deps.links.myPromptPay() },
      });
    }),
  ];
}

/**
 * SUC-96: after cancelMyPersonalAccountChange cancelled a waiting change: to that person only. It names no
 * account (the one in use carries on), only that the waiting change is gone.
 */
export const noticeOwnAccountCancelled = (deps: NoticeDeps, lineUserId: string) => ownAccountNotice(deps, lineUserId, "cancelled");

/** SUC-96: after removeMyPersonalAccount removed the account (and any waiting one): to that person only. */
export const noticeOwnAccountRemoved = (deps: NoticeDeps, lineUserId: string) => ownAccountNotice(deps, lineUserId, "removed");

async function ownAccountNotice(deps: NoticeDeps, lineUserId: string, which: "cancelled" | "removed"): Promise<NoticeSent[]> {
  return [
    await toPerson(deps, "me", lineUserId, () => {
      const t = botStrings();
      const n = t.botReceivingAccount;
      return receivingAccountNoticeCard({
        kicker: t.app.name,
        themeKey: "",
        ...n.ownAccount[which],
        altTextIsTitle: true,
        button: { label: n.open, uri: deps.links.myPromptPay() },
      });
    }),
  ];
}

// ---------------------------------------------------------------- from the server actions

function defaultDeps(): NoticeDeps {
  return {
    db: tablesDb(),
    line: createLineClient({ channelAccessToken: readLineBotEnv().channelAccessToken }),
    links: appLinks({ liffId: readLineBotEnv().liffId, origin: readAppOriginEnv().APP_ORIGIN }),
    localeOf: lineUserLocale,
  };
}

/** Never throws: a notice that can't go out must not fail the change it is about. Logs the error's name only. */
async function quietly(what: string, send: (deps: NoticeDeps) => Promise<unknown>): Promise<void> {
  try {
    await send(defaultDeps());
  } catch (error) {
    console.error(`Receiving-account notice failed (${what}):`, error instanceof Error ? error.name : "unknown error");
  }
}

export const afterReceivingAccountChange = (tripId: string) => quietly("change", (deps) => noticeReceivingAccountChange(deps, tripId));
export const afterMoneyHolderAccepted = (tripId: string) => quietly("holder", (deps) => noticeMoneyHolderAccepted(deps, tripId));
export const afterOwnAccountChanged = (lineUserId: string) => quietly("own", (deps) => noticeOwnAccountChanged(deps, lineUserId));
export const afterOwnAccountCancelled = (lineUserId: string) => quietly("cancelled", (deps) => noticeOwnAccountCancelled(deps, lineUserId));
export const afterOwnAccountRemoved = (lineUserId: string) => quietly("removed", (deps) => noticeOwnAccountRemoved(deps, lineUserId));
