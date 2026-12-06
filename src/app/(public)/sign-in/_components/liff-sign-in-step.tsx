"use client";

import { useEffect } from "react";
import { getLiffIdToken } from "@/lib/liff";
import { signInWithLiff } from "../actions";

/** Set in this tab before the POST: a later visit to the sign-in page skips the LIFF step (no loop). */
const TRIED_KEY = "tp:liff-sign-in-tried";
/** The whole step's deadline; past it, the redirect sign-in takes over. */
const DEADLINE_MS = 5_000;

export type LiffSignInStepDeps = {
  /** Leaves the page (location.replace). */
  go(url: string): void;
  getIdToken(): Promise<string | null>;
  signIn(idToken: string, returnTo: string): Promise<{ ok: true; returnTo: string } | { ok: false }>;
};

const browserDeps: LiffSignInStepDeps = {
  go: (url) => window.location.replace(url),
  getIdToken: getLiffIdToken,
  signIn: signInWithLiff,
};

function tried(): boolean {
  try {
    return window.sessionStorage.getItem(TRIED_KEY) !== null;
  } catch {
    // No storage: count it as tried, so there is never a loop.
    return true;
  }
}

function markTried(): void {
  try {
    window.sessionStorage.setItem(TRIED_KEY, "1");
  } catch {
    // tried() already counts no storage as tried.
  }
}

/**
 * Signs in with the LIFF ID token (ADR 0005), or falls back to the redirect sign-in (`startUrl`) on any
 * failure, a refusal, or after 5 seconds. Goes exactly once. Exported for tests.
 */
export async function runLiffSignIn(startUrl: string, returnTo: string, deps: LiffSignInStepDeps = browserDeps): Promise<void> {
  let left = false;
  const go = (url: string) => {
    if (left) return;
    left = true;
    deps.go(url);
  };
  if (tried()) return go(startUrl);
  const deadline = setTimeout(() => go(startUrl), DEADLINE_MS);
  try {
    const idToken = await deps.getIdToken();
    if (!idToken) return go(startUrl);
    markTried();
    const result = await deps.signIn(idToken, returnTo);
    go(result.ok ? result.returnTo : startUrl);
  } catch {
    go(startUrl);
  } finally {
    clearTimeout(deadline);
  }
}

/** Once per page load, even when React runs effects twice. */
let started = false;

/**
 * The LIFF step on the sign-in page, inside LINE with LIFF_SIGN_IN on. Shows nothing: the usual sign-in
 * screen stays underneath with its LINE button, which works with no JavaScript at all.
 */
export function LiffSignInStep({ startUrl, returnTo }: { startUrl: string; returnTo: string }) {
  useEffect(() => {
    if (started) return;
    started = true;
    void runLiffSignIn(startUrl, returnTo);
  }, [startUrl, returnTo]);
  return null;
}
