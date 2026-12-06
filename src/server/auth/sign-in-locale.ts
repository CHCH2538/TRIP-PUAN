import "server-only";
import { cookies } from "next/headers";
import { isLocale, type Locale } from "@/strings/locale";
import { saveMyLocale } from "../data/locale-pref";
import { LOCALE_CHOSEN_COOKIE, setLocaleCookie } from "../locale";

/**
 * SUC-30, at sign-in: which language this device shows from now on.
 * - Picked on Sign in just before (the tp_locale_chosen marker): that wins, and is saved to the person's
 *   prefs as them (only the `locale` key; every other pref kept). The marker goes either way.
 * - Otherwise the language they saved comes back. With none saved, the cookie stays as it is.
 */
export async function settleSignInLocale(session: { secret: string; savedLocale: Locale | null }): Promise<void> {
  const jar = await cookies();
  const chosen = jar.get(LOCALE_CHOSEN_COOKIE)?.value;
  if (chosen !== undefined) jar.delete(LOCALE_CHOSEN_COOKIE);

  if (isLocale(chosen)) {
    await setLocaleCookie(chosen);
    try {
      await saveMyLocale(session.secret, chosen);
    } catch {
      // This device keeps it; their other devices pick it up the next time it saves.
      console.error("Couldn't save the language picked on Sign in to Appwrite prefs");
    }
    return;
  }
  if (session.savedLocale) await setLocaleCookie(session.savedLocale);
}
