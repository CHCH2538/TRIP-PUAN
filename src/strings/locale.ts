// The languages Trip Puan speaks (SUC-30). Pure: no catalogues here, so client code can import it.

export const LOCALES = ["th", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Thai everywhere a person hasn't chosen: signed out, no cookie, or a value we don't know. */
export const defaultLocale: Locale = "th";

/** Each language's name in itself, for the language switch: someone who can't read the current one still finds theirs. */
export const localeNames: Record<Locale, string> = { th: "ไทย", en: "English" };
/** The language switch's name, in every language at once. */
export const languageLabel = "ภาษา · Language";

/** Plain cookie mirroring the person's choice (their Appwrite prefs hold the saved one). Name only. */
export const LOCALE_COOKIE = "tp_locale";

/** Key in the Appwrite account prefs. */
export const LOCALE_PREF = "locale";

export function isLocale(value: unknown): value is Locale {
  return value === "th" || value === "en";
}

/** Strict: exactly "th" or "en", else Thai. Cookies and prefs are client-editable, so never trust them more. */
export function parseLocale(value: unknown): Locale {
  return isLocale(value) ? value : defaultLocale;
}
