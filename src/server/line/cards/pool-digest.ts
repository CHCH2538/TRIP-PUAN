import "server-only";
import { resolveTripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { Locale } from "@/strings/locale";
import type { LineMessage } from "../client";
import { botStrings, inLanguage } from "../reply-language";

/**
 * The daily Pool digest (SUC-84, ADR 0009 section 7; words: designer, Jira 12353): the bot pushes it into
 * the Trip's linked LINE group at 20:00 Bangkok on a day money left the Pool wallet. Built like the other
 * cards: fixed hex colours (LINE draws Flex on white in dark mode too), the Trip's colours in the head,
 * nothing under 13px.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): counts only. The input has one number and no
 * field for a name or an amount: not a Member, an expense, a category, a ฿ figure, nor the counts by kind.
 * The Trip's name is allowed (owner, Jira 12266). The button opens the Pool log, which needs sign-in.
 */

type Flex = Record<string, unknown>;

const C = { navy: "#0A0F2C", muted: "#4A4F66" };
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });

export type PoolDigestInput = {
  tripName: string;
  /** The Trip's stored colour key ("mint", "mix-200-sod"); unknown keys draw tomato. */
  themeKey: string;
  /** How many times money left the Pool wallet in the window: a whole number above 0. Never what or who. */
  outflowCount: number;
  /** Opens the Pool log on the same 20:00 to 20:00 window. */
  poolLogUrl: string;
};

/** "Money out of the pool": the total in a big line, the window under it, one button into the app. */
// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
export function poolDigestCard(input: PoolDigestInput, locale: Locale = "th"): LineMessage {
  if (!Number.isInteger(input.outflowCount) || input.outflowCount < 1) {
    throw new RangeError(`outflowCount is a whole number, 1 or more; got ${input.outflowCount}`);
  }
  return inLanguage(locale, () => digestCard(input));
}

function digestCard(input: PoolDigestInput): LineMessage {
  const { bot, botDigest: t } = botStrings();
  const colors = resolveTripColors(input.themeKey);
  const n = input.outflowCount;
  return {
    type: "flex",
    // Messaging API limit.
    altText: format(t.alt, { n }).slice(0, 400),
    contents: {
      type: "bubble",
      size: "kilo",
      header: vbox(
        [
          text(format(bot.kicker, { name: input.tripName }), { size: "13px", color: colors.fg, wrap: false }),
          text(t.title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
        ],
        { backgroundColor: colors.bg, paddingAll: "16px" },
      ),
      body: vbox(
        [
          text(format(t.count, { n }), { size: "24px", weight: "bold" }),
          text(t.window, { size: "13px", color: C.muted, margin: "2px" }),
          text(t.inApp, { size: "13px", color: C.muted, margin: "10px" }),
        ],
        { paddingAll: "16px", paddingBottom: "8px" },
      ),
      footer: vbox(
        [{ type: "button", style: "primary", color: C.navy, height: "md", action: { type: "uri", label: t.open, uri: input.poolLogUrl } }],
        { paddingAll: "16px", paddingTop: "4px" },
      ),
    },
  };
}
