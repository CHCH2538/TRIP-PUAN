// No "use client" and no "server-only": components that render on either side read their text here.
//
// SUC-108: no catalogue is imported here, so a page's client bundle carries only the Thai areas its
// components import themselves (`@/strings/th/<area>`), never the whole catalogue.
//
// - In a client component (browser or SSR), React has createContext: the StringsProvider the root layout
//   puts at the top (client.tsx) gives the language, and the catalogue for any language but Thai.
// - In a server component, React's server build has no context. The page above already awaited
//   getLocale() (src/server/locale.ts), which put this request's language and catalogue in a per-request
//   cell (React cache: one object per server render, never shared between requests).
import * as React from "react";
import type { Strings } from ".";
import { keepCatalogueTogether } from "./keep-together";
import { defaultLocale, type Locale } from "./locale";
import type { th } from "./th";

/**
 * `strings` is null for Thai in the browser: each component brings its own Thai areas. `join` says whether
 * those get word joiners (SUC-99): yes under the StringsProvider, no with no provider (as before SUC-108).
 */
export type Current = { locale: Locale; strings: Strings | null; join?: boolean };
/** What a server render reads: `strings` is joined for display (SUC-99), `raw` is the catalogue as written. */
export type RequestCell = Current & { raw: Strings | null };

/** One area of the Thai catalogue, as written in `src/strings/th/<area>.ts`. */
export type ThaiArea<K extends keyof Strings> = (typeof th)[K];

/** Null in React's server build, which has no context. */
export const StringsContext =
  "createContext" in React && typeof React.createContext === "function"
    ? React.createContext<Current>({ locale: defaultLocale, strings: null })
    : null;

/** This request's language on the server, set by getLocale(). Outside a server render: Thai. */
export const requestCell = React.cache((): RequestCell => ({ locale: defaultLocale, strings: null, raw: null }));

function useCurrent(): Current {
  return StringsContext ? React.use(StringsContext) : requestCell();
}

/** The person's language, in any component. */
export function useLocale(): Locale {
  return useCurrent().locale;
}

/**
 * One area of the UI text in the person's language, in any component. Pass the Thai area imported from
 * `@/strings/th/<area>`: it is what Thai readers see, and the only text the bundle carries.
 *
 *   import { poolLog as thPoolLog } from "@/strings/th/pool-log";
 *   const t = useText("poolLog", thPoolLog);
 */
export function useText<K extends keyof Strings>(area: K, thai: ThaiArea<K>): Strings[K] {
  const { strings, join } = useCurrent();
  if (strings) return strings[area];
  return join ? keepCatalogueTogether(thai as Strings[K]) : (thai as Strings[K]); // SUC-99: glossary terms never wrap
}
