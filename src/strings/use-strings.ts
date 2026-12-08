// No "use client" and no "server-only": server components and server code read the whole catalogue here.
//
// SUC-108: this module imports every Thai area, so client code never reaches it (client-bundle.test.ts).
// A client component reads one area at a time with `useText(area, thai)` from `@/strings/text`.
import * as React from "react";
import type { Strings } from ".";
import { keepCatalogueTogether } from "./keep-together";
import type { Locale } from "./locale";
import { requestCell, StringsContext } from "./text";
import { th } from "./th";

export { useLocale, useText } from "./text";

/** Server only, from getLocale(): the language and catalogue for the rest of this render. */
export function setRequestLocale(locale: Locale, strings: Strings): void {
  Object.assign(requestCell(), { locale, strings: keepCatalogueTogether(strings), raw: strings }); // SUC-99: glossary terms never wrap
}

/** The whole UI text in the person's language, for a server component. Client code uses `useText`. */
export function useStrings(): Strings {
  const { strings, join } = StringsContext ? React.use(StringsContext) : requestCell();
  // Thai in the browser (the design preview, src/app/dev): joined under the provider, as written without one.
  return strings ?? (join ? keepCatalogueTogether(th) : th);
}

/**
 * The same text for server code that isn't a component (share text, data-layer fallbacks), run while a
 * page renders, after it awaited getLocale(). Thai outside a server render.
 */
export function getRequestStrings(): Strings {
  return requestCell().strings ?? th;
}

/**
 * SUC-99: the same text exactly as written, with no word joiners. getRequestStrings() is for what a screen
 * draws; anything that is saved, compared, searched, shared, copied or sent (the data layer, share text)
 * reads this one.
 */
export function getRawRequestStrings(): Strings {
  return requestCell().raw ?? th;
}
