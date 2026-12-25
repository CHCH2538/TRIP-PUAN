import "server-only";
import type { Countdown } from "@/domain/countdown";
import { resolveTripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { Locale } from "@/strings/locale";
import type { LineMessage } from "../client";
import { botStrings, inLanguage } from "../reply-language";
import { countBar } from "./money";

/**
 * The Countdown card (SUC-116, owner's pick from pictures, 25 Dec 2026): how many Members sent a Slip today
 * and how many are left. Built like reminder.ts (C3): fixed hex colours (LINE draws Flex on white in dark
 * mode too), the Trip's colours in the head, nothing under 13px. The ghost is decoration: the words say it all.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): no Member name and no ฿ figure. The input has no field
 * for either. It says "sent", never "paid" or "confirmed", so a rejected Slip can't be read from it.
 */

type Flex = Record<string, unknown>;
const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6" };
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });

/** The ghost, served from public/cards. A new picture gets a new name: LINE keeps a copy of the old one. */
export const COUNTDOWN_IMAGE_PATH = "/cards/countdown-v1.png";

export type CountdownCardInput = {
  tripName: string;
  /** The Trip's stored colour key; unknown keys draw tomato. */
  themeKey: string;
  collectionNumber: number;
  /** The typed name, when a group may read it (groupCollectionName); otherwise the card says "เก็บเงินรอบที่ N". */
  collectionName?: string;
  countdown: Countdown;
  /** Absolute HTTPS URL of the ghost. */
  imageUrl: string;
  /** Opens the Collection in the app. */
  appUrl: string;
};

// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
export function countdownCard(input: CountdownCardInput, locale: Locale = "th"): LineMessage {
  return inLanguage(locale, () => card(input));
}

function card(input: CountdownCardInput): LineMessage {
  if (!/^https:\/\/[^\s]+$/.test(input.imageUrl)) throw new TypeError("imageUrl must be an absolute https:// URL");
  const t = botStrings().botCountdown;
  const colors = resolveTripColors(input.themeKey);
  const { newCount, leftCount, sentCount, memberCount } = input.countdown;
  const collection = input.collectionName?.trim() || format(botStrings().collections.defaultName, { number: input.collectionNumber });
  const values = { n: newCount, left: leftCount, sent: sentCount, total: memberCount, collection };
  return {
    type: "flex",
    // Messaging API limit.
    altText: format(t.alt, values).slice(0, 400),
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "horizontal",
        spacing: "md",
        backgroundColor: colors.bg,
        paddingAll: "16px",
        contents: [
          vbox(
            [
              text(format(botStrings().bot.kicker, { name: input.tripName }), { size: "13px", color: colors.fg, wrap: false }),
              text(format(t.title, values), { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
            ],
            { flex: 1, justifyContent: "center" },
          ),
          vbox([{ type: "image", url: input.imageUrl, size: "full", aspectRatio: "1:1", aspectMode: "fit" }], { width: "64px", flex: 0, justifyContent: "center" }),
        ],
      },
      body: vbox(
        [
          text(format(t.left, values), { size: "28px", weight: "bold" }),
          countBar(sentCount, memberCount, { fill: C.navy, track: C.rule, margin: "8px" }),
          text(format(t.count, values), { size: "13px", color: C.muted, margin: "6px" }),
          text(t.body, { margin: "12px" }),
        ],
        { paddingAll: "16px", paddingBottom: "8px" },
      ),
      footer: vbox(
        [{ type: "button", style: "primary", color: C.navy, height: "md", action: { type: "uri", label: t.open, uri: input.appUrl } }],
        { paddingAll: "16px", paddingTop: "4px" },
      ),
    },
  };
}
