"use client";

import type { Strings } from ".";
import type { Locale } from "./locale";
import { keepCatalogueTogether } from "./keep-together";
import { th } from "./th";
import { StringsContext } from "./use-strings";

export { useLocale, useStrings } from "./use-strings";

/**
 * Set once by the root layout, for every client component. `strings` is left out for Thai, which the
 * bundle already has, so only another language's catalogue crosses to the browser. Glossary terms are kept
 * whole across a line wrap (SUC-99, keep-together.ts).
 */
export function StringsProvider({ locale, strings, children }: { locale: Locale; strings?: Strings; children: React.ReactNode }) {
  // Always set in the browser and in SSR; only React's server build lacks context, and this is a client module.
  const Context = StringsContext!;
  return <Context value={{ locale, strings: keepCatalogueTogether(strings ?? th) }}>{children}</Context>;
}
