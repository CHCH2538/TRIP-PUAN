"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth/cookies";
import { saveMyLocale } from "@/server/data/locale-pref";
import { markSignedOutChoice, setLocaleCookie } from "@/server/locale";
import { isLocale } from "@/strings/locale";

/**
 * The language switch (SUC-30): `<button name="locale" value="th|en">` posts here (Server Action, so
 * Next's same-origin check applies). Only "th" or "en" is accepted; anything else changes nothing.
 * Sets the cookie on this device, saves to the person's own Appwrite prefs when signed in (as them,
 * never with the API key), or when signed out marks the choice for their sign-in, then re-renders the
 * page in the new language.
 */
export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;

  await setLocaleCookie(locale);

  const secret = (await cookies()).get(SESSION_COOKIE)?.value;
  if (secret) {
    try {
      await saveMyLocale(secret, locale);
    } catch {
      // The cookie already keeps it on this device; other devices pick it up next time it saves.
      console.error("Couldn't save the language to Appwrite prefs; kept it in the cookie only");
    }
  } else {
    // Signed out (Sign in): signing in soon saves this choice over the one in their prefs.
    await markSignedOutChoice(locale);
  }
  refresh();
}
