// The daily Pool digest card (SUC-84, ADR 0009 section 7; words: designer, Jira 12353 section 4): the bot
// pushes it into the Trip's linked LINE group at 20:00 Bangkok on a day money left the Pool. The kicker
// is bot.kicker. One total, no rows by kind. The window is 20:00 to 20:00, so the card never says "today".
// Group rule (SUC-77): no Member name and no ฿ figure; the amounts and receipts are behind the button.
import type { Strings } from "@/strings";

export const botDigest = {
  title: "Money out of the pool",
  /** The one total: how many times money left the Pool wallet in the window. */
  count: "{n} {n|item|items}",
  window: "in the last 24 hours",
  /** In place of any amount: the app shows them, to Members only. */
  inApp: "See amounts and receipts in the app",
  open: "See in the app",
  alt: "{n} {n|item|items} left the pool in the last 24 hours · See in the app",
} as const satisfies Strings["botDigest"];
