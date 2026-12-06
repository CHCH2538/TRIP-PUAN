// No "use client" and no "server-only": components that render on either side read their text here.
//
// - In a client component (browser or SSR), React has createContext: the text comes from the
//   StringsProvider the root layout puts at the top (src/strings/client.tsx).
// - In a server component, React's server build has no context. The page above already awaited
//   getLocale() (src/server/locale.ts), which put this request's language in a per-request cell
//   (React cache: one object per server render, never shared between requests).
//
// Only Thai is imported here, so a client bundle carries no other catalogue: another language comes
// from the provider (browser) or from getLocale() (server).
import * as React from "react";
import type { Strings } from ".";
import { keepCatalogueTogether } from "./keep-together";
import { defaultLocale, type Locale } from "./locale";
import { th } from "./th";

type Current = { locale: Locale; strings: Strings };

/** Null in React's server build, which has no context. */
export const StringsContext =
  "createContext" in React && typeof React.createContext === "function"
    ? React.createContext<Current>({ locale: defaultLocale, strings: th })
    : null;

/** This request's language on the server, set by getLocale(). Outside a server render: Thai. */
const requestCell = React.cache((): Current => ({ locale: defaultLocale, strings: th }));

/** Server only, from getLocale(): the language and catalogue for the rest of this render. */
export function setRequestLocale(locale: Locale, strings: Strings): void {
  Object.assign(requestCell(), { locale, strings: keepCatalogueTogether(strings) }); // SUC-99: glossary terms never wrap
}

/** The person's language, in any component. */
export function useLocale(): Locale {
  return StringsContext ? React.use(StringsContext).locale : requestCell().locale;
}

/** The UI text in the person's language, in any component. */
export function useStrings(): Strings {
  return StringsContext ? React.use(StringsContext).strings : requestCell().strings;
}

/**
 * The same text for server code that isn't a component (share text, data-layer fallbacks), run while a
 * page renders, after it awaited getLocale(). Thai outside a server render.
 */
export function getRequestStrings(): Strings {
  return requestCell().strings;
}
