import "server-only";
import { Account, Users } from "node-appwrite";
import { defaultLocale, LOCALE_PREF, parseLocale, type Locale } from "@/strings/locale";
import { createAdminClient, createSessionClient } from "../appwrite";

// SUC-30: the person's language lives in their own Appwrite account prefs (`locale`): no table, no schema.

/** The slice of Appwrite's Account service (as the signed-in person) this needs. */
export type PrefsApi = {
  getPrefs(): Promise<Record<string, unknown>>;
  updatePrefs(params: { prefs: Record<string, unknown> }): Promise<unknown>;
};

/** Saves the language in the person's prefs, keeping every other pref (Appwrite replaces the whole object). */
export async function saveLocalePref(account: PrefsApi, locale: Locale): Promise<void> {
  const prefs = await account.getPrefs();
  if (prefs[LOCALE_PREF] === locale) return;
  await account.updatePrefs({ prefs: { ...prefs, [LOCALE_PREF]: locale } });
}

/** Saves it as the signed-in person (their session, never the API key), so it can only change their own prefs. */
export function saveMyLocale(sessionSecret: string, locale: Locale): Promise<void> {
  return saveLocalePref(new Account(createSessionClient(sessionSecret)), locale);
}

/** The slice of Appwrite's Users service (API key) the bot needs: read one account's prefs. */
export type UserPrefsApi = { getPrefs(params: { userId: string }): Promise<Record<string, unknown>> };

/**
 * The language a person chose, for the bot's 1:1 replies. Thai when nothing valid is saved, or when
 * Appwrite can't be read: a reply in Thai beats no reply.
 */
export async function readLocalePref(users: UserPrefsApi, userId: string): Promise<Locale> {
  try {
    return parseLocale((await users.getPrefs({ userId }))[LOCALE_PREF]);
  } catch {
    return defaultLocale;
  }
}

/** For the bot: a LINE user's chosen language. Their account ID is their LINE user ID. Read-only. */
export function lineUserLocale(lineUserId: string): Promise<Locale> {
  return readLocalePref(new Users(createAdminClient()), lineUserId);
}
