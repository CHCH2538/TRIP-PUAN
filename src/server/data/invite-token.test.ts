import { describe, expect, it } from "vitest";
import { inviteLinkUrl, inviteToken, newInviteToken } from "./invite-token";

// Obviously fake values only (the repo is public).
const CHANNEL = "1650000000";
const LIFF_ID = `${CHANNEL}-AbCd1234`;
const TOKEN = "K7Q2abcdefghijklmnopqrstuvwxyz_-";
const ORIGIN = "https://trippuan.example";
const OFF = { APP_ORIGIN: ORIGIN, NEXT_PUBLIC_LIFF_ID: LIFF_ID, LINE_LOGIN_CHANNEL_ID: CHANNEL, LINE_LOGIN_CHANNEL_SECRET: "fake-secret" };
const ON = { ...OFF, LIFF_SIGN_IN: "on" };

describe("inviteLinkUrl (SUC-44, ADR 0005 Links)", () => {
  it("switch off: exactly today's link, APP_ORIGIN/join/<token>, even with a LIFF ID set", () => {
    expect(inviteLinkUrl(TOKEN, OFF)).toBe(`${ORIGIN}/join/${TOKEN}`);
    expect(inviteLinkUrl(TOKEN, { ...OFF, LIFF_SIGN_IN: "On" })).toBe(`${ORIGIN}/join/${TOKEN}`);
    expect(inviteLinkUrl(TOKEN, { ...OFF, LIFF_SIGN_IN: "" })).toBe(`${ORIGIN}/join/${TOKEN}`);
  });

  it("switch off: the default origin when APP_ORIGIN is unset, as today", () => {
    expect(inviteLinkUrl(TOKEN, {})).toBe(`https://trippuan.vercel.app/join/${TOKEN}`);
  });

  it("switch on: the LIFF URL, so LINE opens it signed in through LIFF", () => {
    expect(inviteLinkUrl(TOKEN, ON)).toBe(`https://liff.line.me/${LIFF_ID}/join/${TOKEN}`);
  });

  it("switch 'on' but the LIFF ID is blank, malformed or on another channel: counts as off, today's link", () => {
    for (const NEXT_PUBLIC_LIFF_ID of [undefined, "", "not-a-liff-id", `1650000001-AbCd1234`]) {
      expect(inviteLinkUrl(TOKEN, { ...ON, NEXT_PUBLIC_LIFF_ID })).toBe(`${ORIGIN}/join/${TOKEN}`);
    }
  });

  it("the token and the /join/<token> path are the same either way: only the host part changes", () => {
    const token = newInviteToken();
    expect(inviteToken.safeParse(token).success).toBe(true);
    expect(new URL(inviteLinkUrl(token, ON)).pathname).toBe(`/${LIFF_ID}/join/${token}`);
    expect(new URL(inviteLinkUrl(token, OFF)).pathname).toBe(`/join/${token}`);
  });
});
