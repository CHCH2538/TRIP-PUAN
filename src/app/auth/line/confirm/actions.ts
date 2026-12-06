"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { PENDING_SIGN_IN_COOKIE, PENDING_SIGN_IN_COOKIE_PATH } from "@/server/auth/login-request";
import { isSameOriginRequest } from "@/server/auth/request-headers";
import { confirmPendingSignIn, declinePendingSignIn } from "@/server/auth/web-login";

/**
 * Server Actions (POST). Next refuses a cross-origin action; this checks Origin against Host again, as
 * the one way into a session without the /start cookie. The pending ID comes only from the httpOnly
 * cookie the callback set in this browser, never from the form, and the cookie is cleared either way.
 */
async function takePendingCookie(): Promise<string | undefined> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  const pendingId = jar.get(PENDING_SIGN_IN_COOKIE)?.value;
  jar.delete({ name: PENDING_SIGN_IN_COOKIE, path: PENDING_SIGN_IN_COOKIE_PATH });
  return isSameOriginRequest(h) ? pendingId : undefined;
}

export async function confirmSignIn() {
  const returnTo = await confirmPendingSignIn(await takePendingCookie());
  redirect(returnTo ?? "/sign-in?error=failed");
}

export async function declineSignIn() {
  await declinePendingSignIn(await takePendingCookie());
  redirect("/sign-in?error=cancelled");
}
