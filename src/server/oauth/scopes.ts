/**
 * Every scope of an AI app connection (SUC-29, SUC-89; ADR 0007 sections 4 and 6), and the only place a
 * scope's name is written. No "server-only" here: it holds names only, so the consent page's types can
 * come from it.
 */

/** Looking: the read tools. Every connection has it. */
export const READ_SCOPE = "trips:read";

/** The consent page's write boxes for a known app, in the order the page shows them. Each box is one scope. */
export const WRITE_BOXES = ["itinerary", "money", "members"] as const;
export type WriteBox = (typeof WRITE_BOXES)[number];

/**
 * The scope each box grants. A write tool names its box (tools.ts), so no write tool can sit outside a
 * box, and a box's text on the consent page describes every tool under it.
 */
export const WRITE_SCOPE = {
  /** Write the Itinerary. */
  itinerary: "trips:itinerary",
  /** Record money: Collections, Pool expenses, Side expenses and Advances, plus Slips and the Settlement. */
  money: "trips:money",
  /** Manage Members and Invite links. */
  members: "trips:members",
} as const satisfies Record<WriteBox, string>;

export type Scope = typeof READ_SCOPE | (typeof WRITE_SCOPE)[WriteBox];

/** Every scope a connection can hold, in the order they are stored and shown. */
export const SCOPES: readonly Scope[] = [READ_SCOPE, ...WRITE_BOXES.map((box) => WRITE_SCOPE[box])];

/**
 * The single write scope before SUC-89. It is not in SCOPES, so nothing honours it: no tool has it, a
 * connection that still holds it can only read, and a request that names it gets nothing for it. The
 * person ticks the new boxes to get writes back (ADR 0007 section 6).
 */
export const RETIRED_WRITE_SCOPE = "trips:write";

/** The scopes in a stored or sent space-separated list that still count, in SCOPES order. Anything else is dropped. */
export const scopesIn = (list: string): Scope[] => {
  const names = list.split(" ");
  return SCOPES.filter((scope) => names.includes(scope));
};

/** The write boxes a set of scopes covers, in the order the consent page shows them. */
export const boxesOf = (scopes: readonly Scope[]): WriteBox[] => WRITE_BOXES.filter((box) => scopes.includes(WRITE_SCOPE[box]));
