"use client";

import type { Strings } from ".";
import { keepCatalogueTogether } from "./keep-together";
import type { Locale } from "./locale";
import { StringsContext } from "./text";

export { useLocale, useText } from "./text";

/**
 * Set once by the root layout, for every client component. `strings` is left out for Thai: each component
 * imports the Thai areas it reads (SUC-108), so only another language's catalogue crosses to the browser.
 * Glossary terms are kept whole across a line wrap (SUC-99, keep-together.ts).
 */
export function StringsProvider({ locale, strings, children }: { locale: Locale; strings?: Strings; children: React.ReactNode }) {
  // Always set in the browser and in SSR; only React's server build lacks context, and this is a client module.
  const Context = StringsContext!;
  return <Context value={{ locale, strings: strings ? keepCatalogueTogether(strings) : null, join: true }}>{children}</Context>;
}
