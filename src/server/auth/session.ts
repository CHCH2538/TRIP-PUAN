import "server-only";
import { cookies, headers } from "next/headers";
import { PEOPLE, type Who } from "@/walk/sample-db";
import { redirect } from "next/navigation";
import { cache } from "react";
import { Account, Users } from "node-appwrite";
import { createAdminClient, createSessionClient } from "../appwrite";
import { tablesDb } from "../data/db";
import type { Actor } from "../data/mutation";
import { hasFreshSession, recordFreshSession } from "../data/sign-ins";
import { findLineActor, signInLineProfile } from "./account";
import { isFreshSignIn } from "./fresh-sign-in";
import { settleSignInLocale } from "./sign-in-locale";
import { SESSION_COOKIE } from "./cookies";
import type { LineProfile } from "./line";

/**
 * Opens a session for a verified LINE profile and stores it in an httpOnly cookie. `fresh`: the callback
 * proved a forced LINE login (fresh-sign-in.ts), so the session is recorded as fresh. If that record
 * can't be written the person is still signed in, just not fresh (logged by error name only).
 */
export async function startSession(profile: LineProfile, options: { fresh: boolean }): Promise<void> {
  const session = await signInLineProfile(profile, new Users(createAdminClient()));
  if (options.fresh) {
    await recordFreshSession(tablesDb(), session.id, profile.lineUserId).catch((error: unknown) => {
      console.error("Fresh session not recorded:", error instanceof Error ? error.name : "unknown error");
    });
  }
  (await cookies()).set(SESSION_COOKIE, session.secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: session.expiresAt,
  });
  // SUC-30: a language picked on Sign in is saved; else the one they saved comes back (sign-in-locale.ts).
  await settleSignInLocale(session);
}

/** Our own LINE sign-in opens sessions with the server API (`users.createSession`): provider "server". */
const OUR_SESSION_PROVIDER = "server";

/**
 * The signed-in person for this request, or null. Checked with Appwrite once per request; the session
 * itself is read in parallel. `signedInAt` (when the session opened, for fresh-sign-in.ts) is set only
 * for a session our server opened (provider "server") AND recorded as fresh by the callback (SUC-59).
 * The record is looked up only while the session is under 10 minutes old, so most requests skip it.
 * If those reads fail the person stays signed in, just never fresh.
 */
export const getActor = cache(async (): Promise<Actor | null> => {
  // THROWAWAY (UI walk branch, never merge): one of the invented people, picked by the page address.
  const h = await headers();
  const who = h.get("x-walk-as") ?? "ton";
  if (who === "none") return null;
  const person = PEOPLE[who as Who] ?? PEOPLE.ton;
  return { ...person, ...(h.get("x-walk-stale") ? {} : { signedInAt: new Date().toISOString() }) };
});

/** For the LINE bot: the person behind a LINE user ID from a signature-checked event, or null. */
export function findBotActor(lineUserId: string): Promise<Actor | null> {
  return findLineActor(new Users(createAdminClient()), lineUserId);
}

/** For pages: the signed-in person, or a redirect to sign-in that comes back to `returnTo`. */
export async function requireActor(returnTo: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/sign-in?${new URLSearchParams({ returnTo })}`);
  return actor;
}

/** Ends the Appwrite session (best effort) and clears the cookie. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const secret = jar.get(SESSION_COOKIE)?.value;
  jar.delete(SESSION_COOKIE);
  if (!secret) return;
  try {
    await new Account(createSessionClient(secret)).deleteSession({ sessionId: "current" });
  } catch {
    // Already expired or revoked: nothing left to end.
  }
}
