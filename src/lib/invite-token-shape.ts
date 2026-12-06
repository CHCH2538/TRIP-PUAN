/**
 * The Invite token's shape: 24 random bytes (192 bits) as base64url, 32 characters. The one copy of the
 * rule: the server's token check (src/server/data/invite-token.ts) and the LIFF endpoint's `/join/<token>`
 * target (src/lib/liff-state.ts) both use it. Browser-safe: no server imports.
 */
export const INVITE_TOKEN_SHAPE = /^[A-Za-z0-9_-]{32}$/;
