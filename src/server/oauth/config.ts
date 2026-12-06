import "server-only";
import { readAppOriginEnv } from "../env";

/**
 * The Claude connection (SUC-29): this app is both the OAuth authorization server and the MCP resource.
 * Both URLs come from APP_ORIGIN (fixed config), never from request headers, which the caller controls.
 */

export const CODE_TTL_MS = 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;

/** The authorization server's issuer: the site's origin, no path, no trailing slash. */
export const issuer = (): string => new URL(readAppOriginEnv().APP_ORIGIN).origin;

/** The canonical MCP resource URI. Every token is bound to it (its audience). */
export const mcpResource = (): string => `${issuer()}/api/mcp`;
