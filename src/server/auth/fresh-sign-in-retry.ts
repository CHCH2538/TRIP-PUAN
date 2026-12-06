import "server-only";
import { cookies, headers } from "next/headers";
import { clientKindOf, FRESH_NOT_PROVEN_COOKIE, freshSignInPasswordHref } from "./fresh-sign-in";

/**
 * Which FreshSignIn panel shows besides the one-tap one (SUC-62), with the password route back to the
 * same screen. `fallback`: a phone whose last one-tap try came back unproven. `desktop`: a computer,
 * always (LINE's auto login never answers there), leading with the QR code.
 */
export type FreshSignInRetry = { panel: "fallback" | "desktop"; passwordUrl: string };

/**
 * Undefined for the one-tap panel: a phone, with no unproven try in the last 10 minutes (the callback's
 * httpOnly cookie, set from the verified result). Display only: the user agent and the cookie pick what
 * the screen shows and grant nothing; the callback's proof rule is the same on every route.
 */
export async function freshSignInRetryFor(screenHref: string): Promise<FreshSignInRetry | undefined> {
  const passwordUrl = freshSignInPasswordHref(screenHref);
  if (clientKindOf((await headers()).get("user-agent")) === "desktop") return { panel: "desktop", passwordUrl };
  if ((await cookies()).get(FRESH_NOT_PROVEN_COOKIE)?.value !== "1") return undefined;
  return { panel: "fallback", passwordUrl };
}
