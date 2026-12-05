import "server-only";

/**
 * Every number ADR 0007 sets for the AI connection by kind of app (SUC-90), each in one named constant.
 * A known app is one in KNOWN_CLIENTS; an unknown ("unverified") app is any other that passed the
 * unknown-app rules. Known apps keep the lifetimes in config.ts and the per-grant limits in
 * mcp/registry.ts.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// ---------------------------------------------------------------- unknown apps: tokens (ADR section 5)

/** An unknown app's access token. */
export const UNKNOWN_ACCESS_TTL_MS = 15 * MINUTE_MS;
/** An unknown app's refresh token, rotated at every use. */
export const UNKNOWN_REFRESH_TTL_MS = 7 * DAY_MS;
/** An unknown app's connection ends this long after Allow, whatever happens. Connecting again is a new consent. */
export const UNKNOWN_GRANT_MAX_AGE_MS = 30 * DAY_MS;
/** At most this many unknown-app connections per person. */
export const MAX_UNKNOWN_CONNECTIONS = 3;

// ---------------------------------------------------------------- per app, across all its users

/** Read calls per unknown app per minute, across everyone who connected it: one app can't sweep many accounts. */
export const UNKNOWN_APP_READS_PER_MINUTE = 60;
/** New connections per unknown app per Bangkok day, across everyone. */
export const UNKNOWN_APP_NEW_GRANTS_PER_DAY = 20;
/** Read calls per known app's client ID per minute, across everyone: set high, only to stop a runaway loop. */
export const KNOWN_APP_READS_PER_MINUTE = 500;

// ---------------------------------------------------------------- the metadata fetch (ADR section 3)

/** Client metadata documents fetched from unknown hosts per minute, by the whole site. */
export const UNKNOWN_HOST_FETCHES_PER_MINUTE = 30;
/** A failed fetch from an unknown host is remembered this long: nothing on that host is fetched again meanwhile. */
export const UNKNOWN_FETCH_FAILURE_CACHE_MS = 10 * MINUTE_MS;
/** The whole fetch, from the DNS answer to the last byte. */
export const METADATA_FETCH_TIMEOUT_MS = 5_000;
/** The largest document read. */
export const METADATA_MAX_BYTES = 10 * 1024;

// ---------------------------------------------------------------- the consent page

/** The longest `client_name` shown for an unknown app (designer, SUC-90 comment 12325). */
export const CLAIMED_NAME_MAX_LENGTH = 40;
/** A request stored for the fresh sign-in step is good this long (the sign-in itself has 10 minutes). */
export const STORED_REQUEST_TTL_MS = 15 * MINUTE_MS;
/** Requests one person can have stored per minute (each is a row). */
export const STORED_REQUESTS_PER_MINUTE = 5;
