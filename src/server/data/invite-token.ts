import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { INVITE_TOKEN_SHAPE } from "@/lib/invite-token-shape";
import { isLiffSignInOn } from "../auth/liff-sign-in";
import { readAppOriginEnv } from "../env";

// The Invite link's token, kept apart from invites.ts so trips.ts can make the first link without an
// import cycle (invites.ts imports from trips.ts). A bearer secret: never log it.

/** 24 random bytes (192 bits) as base64url: 32 characters. */
export const inviteToken = z.string().regex(INVITE_TOKEN_SHAPE);

export const newInviteToken = (): string => randomBytes(24).toString("base64url");

/**
 * The Invite link people open (ADR 0005, Links). Switch off: APP_ORIGIN (fixed config, never a request
 * header) + /join/<token>, exactly as before. Switch on (`LIFF_SIGN_IN`, read per call through the one
 * switch module): the LIFF URL, https://liff.line.me/<LIFF ID>/join/<token>, so a friend opening it in
 * LINE is signed in by the LIFF step. Links already sent keep working: /join/<token> doesn't change.
 */
export function inviteLinkUrl(token: string, source: Record<string, string | undefined> = process.env): string {
  const path = `/join/${token}`;
  if (isLiffSignInOn(source)) return `https://liff.line.me/${source.NEXT_PUBLIC_LIFF_ID}${path}`;
  return new URL(path, readAppOriginEnv(source).APP_ORIGIN).toString();
}
