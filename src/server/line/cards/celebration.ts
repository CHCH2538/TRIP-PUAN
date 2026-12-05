import "server-only";
import { resolveTripColors, type TripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { LineMessage } from "../client";
import type { Locale } from "@/strings/locale";
import { botStrings, inLanguage } from "../reply-language";

/**
 * Celebration cards (SUC-45, owner pick 5 Dec 2026). The bot pushes one into the Trip's linked LINE
 * group when a confirmation makes a Collection fully paid, or the bigger "all paid" card when it makes
 * every Collection fully paid. When the push quota is used up, the Money holder sends the same message
 * with shareTargetPicker, so:
 * - the only action is a uri button (shareTargetPicker refuses postback);
 * - the words never say the bot sent it;
 * - the hero image, when there is one, is an absolute HTTPS URL.
 *
 * Built like reminder.ts (C3): fixed hex colours (LINE draws Flex on white in dark mode too), the
 * Trip's colours only where the card is decoration, sizes in px, nothing under 13px.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): the Collection name, "ครบ N คน" and the round
 * count. No Member name, no ฿ figure (the Pool total included) and no Trip name (it may name a place).
 * The inputs carry nothing else.
 */

type Flex = Record<string, unknown>;

const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6", cobalt: "#1F4BFF" };

const filler = (): Flex => ({ type: "filler" });
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });
const hbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "horizontal", contents, ...o });

/** A decorative shape: an empty box placed by offsets. Flex can't rotate, so shapes stay square to the card. */
const shape = (size: number, place: Flex, look: Flex): Flex =>
  vbox([filler()], { position: "absolute", width: `${size}px`, height: `${size}px`, ...place, ...look });
const disc = (size: number, place: Flex, color: string): Flex =>
  shape(size, place, { cornerRadius: `${size / 2}px`, backgroundColor: color });
const outlineSquare = (size: number, place: Flex, color: string): Flex =>
  shape(size, place, { borderWidth: "4px", borderColor: color });

const button = (label: string, uri: string): Flex => ({
  type: "button",
  style: "primary",
  color: C.navy,
  height: "md",
  action: { type: "uri", label, uri },
});

/** Label, title, thank-you line and the two facts. Read alone, it is the whole message. */
function body(label: string, title: string, thanks: string, facts: Array<[string, string]>): Flex {
  return vbox(
    [
      text(label, { size: "13px", weight: "bold", color: C.cobalt }),
      text(title, { size: "20px", weight: "bold", margin: "4px" }),
      text(thanks, { size: "15px", color: C.muted, margin: "6px" }),
      { type: "separator", margin: "14px", color: C.rule },
      ...facts.map(([key, value], i) =>
        hbox(
          [
            text(key, { color: C.muted, flex: 0, wrap: false }),
            text(value, { weight: "bold", align: "end", wrap: false }),
          ],
          { spacing: "md", margin: i === 0 ? "12px" : "6px" },
        ),
      ),
    ],
    { paddingAll: "16px", paddingBottom: "8px" },
  );
}

const footer = (uri: string): Flex =>
  vbox([button(botStrings().botCelebration.open, uri)], { paddingAll: "16px", paddingTop: "4px" });

function wholeCount(value: number, min: number, what: string): void {
  if (!Number.isInteger(value) || value < min) throw new RangeError(`${what} is a whole number, ${min} or more; got ${value}`);
}

/** Card A's hero: Bauhaus shapes in the Trip's colours, big "ครบแล้ว" and a full bar. No image at all. */
function shapesHero(colors: TripColors): Flex {
  return vbox(
    [
      disc(150, { offsetTop: "-52px", offsetEnd: "-44px" }, colors.ac),
      outlineSquare(30, { offsetTop: "20px", offsetStart: "20px" }, colors.fg),
      disc(64, { offsetBottom: "-34px", offsetEnd: "70px" }, colors.mg),
      text(botStrings().botCelebration.collection.hero, { size: "36px", weight: "bold", color: colors.fg, wrap: false }),
      // Full: everyone has paid. The words in the body carry the count.
      vbox([filler()], { height: "10px", backgroundColor: colors.ac, cornerRadius: "5px", margin: "14px" }),
    ],
    { backgroundColor: colors.bg, paddingAll: "20px", paddingTop: "64px" },
  );
}

export type CollectionPaidInput = {
  /** The Trip's stored colour key ("mint", "mix-200-sod"); unknown keys draw tomato. */
  themeKey: string;
  collectionNumber: number;
  /** The custom name, when there is one; otherwise the card says "เก็บเงินรอบที่ N". */
  collectionName?: string;
  /** Members who owed more than ฿0 on this Collection, all now paid. The trigger sends nothing under 2. */
  memberCount: number;
  /** Opens the Collection in the app (a LIFF URL). */
  appUrl: string;
};

/** Card A, "รอบเก็บเงินนี้ครบแล้ว": one Collection fully paid. Flex shapes only, no image. */
// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
export function collectionPaidCard(input: CollectionPaidInput, locale: Locale = "th"): LineMessage {
  return inLanguage(locale, () => collectionPaid(input));
}

function collectionPaid(input: CollectionPaidInput): LineMessage {
  wholeCount(input.collectionNumber, 1, "collectionNumber");
  wholeCount(input.memberCount, 2, "memberCount");
  const t = botStrings().botCelebration.collection;
  const defaultName = format(botStrings().collections.defaultName, { number: input.collectionNumber });
  const collection = input.collectionName?.trim() || defaultName;
  const paid = format(t.paidValue, { count: input.memberCount });

  return {
    type: "flex",
    altText: format(t.alt, { collection, count: input.memberCount }).slice(0, 400),
    contents: {
      type: "bubble",
      size: "mega",
      hero: shapesHero(resolveTripColors(input.themeKey)),
      body: body(t.label, collection, t.body, [[t.paidLabel, paid]]),
      footer: footer(input.appUrl),
    },
  };
}

export type AllCollectionsPaidInput = {
  /** How many Collections the Trip has, all fully paid. */
  collectionCount: number;
  /** Members who owed more than ฿0 on at least one Collection, all now paid. The trigger sends nothing under 2. */
  memberCount: number;
  /**
   * Absolute HTTPS URL of the stamped boarding-pass APNG (1:1, plays once, under 300 KB). Its default
   * image is the finished, stamped frame, so a phone that can't animate still shows "done".
   */
  heroImageUrl: string;
  /** Opens the Trip in the app (a LIFF URL). */
  appUrl: string;
};

/** The pass art is cobalt; this fills the hero while the image loads, or if it never does. */
const HERO_FIELD = C.cobalt;

/** Card C, "ครบทุกรอบแล้ว": every Collection fully paid. Animated APNG hero; the Flex text reads whole without it. */
// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
export function allCollectionsPaidCard(input: AllCollectionsPaidInput, locale: Locale = "th"): LineMessage {
  return inLanguage(locale, () => allCollectionsPaid(input));
}

function allCollectionsPaid(input: AllCollectionsPaidInput): LineMessage {
  wholeCount(input.collectionCount, 1, "collectionCount");
  wholeCount(input.memberCount, 2, "memberCount");
  if (!/^https:\/\/[^\s]+$/.test(input.heroImageUrl)) throw new TypeError("heroImageUrl must be an absolute https:// URL");
  const t = botStrings().botCelebration.all;
  const values = { rounds: input.collectionCount, count: input.memberCount };

  return {
    type: "flex",
    altText: format(t.alt, values).slice(0, 400),
    contents: {
      type: "bubble",
      size: "mega",
      hero: vbox(
        [{ type: "image", url: input.heroImageUrl, size: "full", aspectRatio: "1:1", aspectMode: "cover", animated: true }],
        { backgroundColor: HERO_FIELD, paddingAll: "0px" },
      ),
      body: body(t.label, t.title, t.body, [[t.roundsLabel, format(t.roundsValue, values)]]),
      footer: footer(input.appUrl),
    },
  };
}
