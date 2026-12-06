import { en } from "./en";
import { th } from "./th";

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** The shape every locale must match. */
export type Strings = Widen<typeof th>;

export const locales = { th, en } as const satisfies Record<string, Strings>;
export type Locale = keyof typeof locales;
export const defaultLocale: Locale = "th";

// SUC-30: these live in small modules client code imports directly (this file holds every catalogue).
export { format } from "./format";
export { languageLabel, localeNames } from "./locale";

export function getStrings(locale: Locale = defaultLocale): Strings {
  return locales[locale];
}
