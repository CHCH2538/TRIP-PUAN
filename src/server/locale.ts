import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { locales, type Strings } from "@/strings";
import { LOCALE_COOKIE, parseLocale, type Locale } from "@/strings/locale";
import { setRequestLocale } from "@/strings/use-strings";

// SUC-30: the person's language. Saved in their Appwrite account prefs (data/locale-pref.ts) and
// mirrored in the tp_locale cookie, so a page knows it without asking Appwrite. No URL carries it:
// LINE, LIFF and invite links stay as they are. Anything but "th" or "en" is Thai.

export { getRawRequestStrings, getRequestStrings } from "@/strings/use-strings";

/** The catalogue for a language; Thai for one whose catalogue isn't in `locales` (yet). */
export function stringsFor(locale: Locale): Strings {
  return (locales as Partial<Record<Locale, Strings>>)[locale] ?? locales.th;
}

/** About 400 days, the longest a browser keeps a cookie. */
const LOCALE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

/** Keeps a language on this device: the language switch, and sign-in restoring the saved one. Route handlers and actions only. */
export async function setLocaleCookie(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, locale, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
  });
}

/**
 * Marks a language picked while signed out (the switch on Sign in). Signing in within about 10 minutes
 * saves it to the person's prefs over the saved one (sign-in-locale.ts); after that it lapses, so an old
 * cookie on a shared device never overrides anyone's saved language. Name only, never a secret.
 */
export const LOCALE_CHOSEN_COOKIE = "tp_locale_chosen";

export async function markSignedOutChoice(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_CHOSEN_COOKIE, locale, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });
}

/**
 * The language for this request, from the tp_locale cookie. Every page, layout and loading screen
 * awaits it first, so the components under it (useStrings) and server helpers (getRequestStrings)
 * get this language. Outside a request (tests, scripts) it is Thai.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  let value: string | undefined;
  try {
    value = (await headers()).get("x-walk-lang") ?? (await cookies()).get(LOCALE_COOKIE)?.value;
  } catch {
    value = undefined; // no request scope
  }
  const locale = parseLocale(value);
  setRequestLocale(locale, stringsFor(locale));
  return locale;
});
