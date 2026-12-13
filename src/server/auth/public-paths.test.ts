import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it.each(["/sign-in", "/auth/line/start", "/auth/line/callback", "/api/health", "/api/line/webhook", "/stickers/emoji-airplane.webp", "/cards/all-paid-v1.png", "/brand/trip-puan-wordmark-on-dark.svg", "/icon.svg", "/apple-icon.png", "/manifest.webmanifest", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp", "/.well-known/oauth-authorization-server", "/api/oauth/token", "/api/oauth/revoke", "/account-deleted", "/welcome", "/privacy"])("%s is public", (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  it.each(["/", "/trips/1", "/join/abc", "/sign-in-evil", "/apix", "/api", "/auth", "/stickers", "/stickersx/a.webp", "/cards", "/cardsx/a.png", "/brand", "/brandx/a.svg", "/icon.svg/x", "/icon", "/manifest.webmanifestx", "/oauth/authorize", "/account/claude", "/.well-known", "/.well-knownx/a", "/account", "/account/promptpay", "/account-deletedx", "/welcomex", "/privacyx"])("%s needs sign-in", (path) => {
    expect(isPublicPath(path)).toBe(false);
  });
});
