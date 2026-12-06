"use server";

import { headers } from "next/headers";
import { signInWithLiffToken, type LiffSignInResult } from "@/server/auth/liff-sign-in";

/**
 * The LIFF sign-in's one POST (SUC-44, ADR 0005). Next refuses a cross-origin action; the check itself
 * (switch, Origin again, limit, LINE, freshness, single use) is all in liff-sign-in.ts. The ID token comes
 * only in this body: never a URL, cookie or log line. Any unexpected failure is logged by name only.
 */
export async function signInWithLiff(idToken: unknown, returnTo: unknown): Promise<LiffSignInResult> {
  try {
    return await signInWithLiffToken({ idToken, returnTo, headers: await headers() });
  } catch (error) {
    console.error("LIFF sign-in failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false };
  }
}
