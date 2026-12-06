import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { getStrings, type Strings } from "@/strings";
import { defaultLocale, type Locale } from "@/strings/locale";

/**
 * The language of the bot reply being built (SUC-30). The webhook runs each 1:1 or postback reply
 * inside `inLanguage(<the sender's saved language>)`. Everything else is Thai: group replies, and pushes
 * (reminders, celebrations), because a group mixes people. Card and message builders read
 * `botStrings()` / `botLocale()` instead of the Thai-only `getStrings()`.
 */
const current = new AsyncLocalStorage<Locale>();

export function inLanguage<T>(locale: Locale, reply: () => T): T {
  return current.run(locale, reply);
}

export function botLocale(): Locale {
  return current.getStore() ?? defaultLocale;
}

export function botStrings(): Strings {
  return getStrings(botLocale());
}
