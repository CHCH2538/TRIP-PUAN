import "server-only";
import { formatDate } from "@/domain/dates";
import { resolveTripColors, type TripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { LineMessage } from "../client";
import type { Locale } from "@/strings/locale";
import { botLocale, botStrings, inLanguage } from "../reply-language";
import { countBar } from "./money";

/**
 * C3 payment reminder (SUC-37, docs/design/ui-v1.html cardDef('C3')): the bot pushes it into the Trip's
 * linked LINE group 3 days and 1 day before a Collection's due date, while someone is unpaid.
 * Built like messages.ts and share-cards.ts: fixed hex colours (LINE draws Flex on white in dark mode
 * too), the Trip's colours in the head, sizes in px, nothing under 13px, status always in words.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): no Member name and no ฿ figure. The card counts
 * who has paid and who hasn't; each Member sees their own amount behind the Pay button. The input has no
 * field for a name or an amount, and no LINE user ID is ever in the message.
 */

type Flex = Record<string, unknown>;

const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6" };

const filler = (): Flex => ({ type: "filler" });
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });
/** The one cut-off accent disc in the head's corner. */
const disc = (d: number, off: number, color: string): Flex =>
  vbox([filler()], {
    position: "absolute",
    width: `${d}px`,
    height: `${d}px`,
    cornerRadius: `${d / 2}px`,
    backgroundColor: color,
    offsetTop: `${off}px`,
    offsetEnd: `${off}px`,
  });
const button = (label: string, uri: string): Flex => ({
  type: "button",
  style: "primary",
  color: C.navy,
  height: "md",
  action: { type: "uri", label, uri },
});
function head(tripName: string, title: string, colors: TripColors): Flex {
  return vbox(
    [
      disc(84, -24, colors.ac),
      text(format(botStrings().bot.kicker, { name: tripName }), { size: "13px", color: colors.fg, wrap: false }),
      text(title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
    ],
    { backgroundColor: colors.bg, paddingAll: "16px" },
  );
}

export type CollectionReminderInput = {
  tripName: string;
  /** The Trip's stored colour key ("mint", "mix-200-sod"); unknown keys draw tomato. */
  themeKey: string;
  collectionNumber: number;
  /** Shown above the lead when it is a custom name, not "เก็บเงินรอบที่ 1" (as on C2). */
  collectionName?: string;
  /** Whole days from today (Bangkok) to the due date, computed by the server: 3 and 1 are sent. */
  daysLeft: number;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** Members who owe on this Collection (exempt Members left out), and how many of them have paid. */
  paidCount: number;
  memberCount: number;
  /** How many Members still owe on it (part-paid counts as unpaid). Never who. */
  unpaidCount: number;
  /** Opens S09 Pay. */
  payUrl: string;
};

function title(daysLeft: number): string {
  const t = botStrings().botReminder;
  if (!Number.isInteger(daysLeft) || daysLeft < 0) throw new RangeError(`daysLeft is a whole number of days, 0 or more; got ${daysLeft}`);
  if (daysLeft === 0) return t.titleToday;
  if (daysLeft === 1) return t.titleTomorrow;
  return format(t.titleDays, { days: daysLeft });
}

/** C3 "Payment reminder": days left, the paid count with the count bar, how many are still unpaid; one Pay button. */
// SUC-30: groups are Thai; a per-Trip group language would pass its own `locale`.
export function collectionReminderCard(input: CollectionReminderInput, locale: Locale = "th"): LineMessage {
  return inLanguage(locale, () => reminderCard(input));
}

function reminderCard(input: CollectionReminderInput): LineMessage {
  const t = botStrings().botReminder;
  const heading = title(input.daysLeft);
  const date = formatDate(input.dueDate, botLocale());
  const collection = format(botStrings().collections.defaultName, { number: input.collectionNumber });
  const customName = input.collectionName?.trim();
  const isCustomName = customName !== undefined && customName !== "" && customName !== collection;
  const paid = format(t.paidCount, { paid: input.paidCount, count: input.memberCount });
  const altText = format(t.alt, { trip: input.tripName, title: heading, collection, date, paid, count: input.unpaidCount });

  const body: Flex[] = [
    ...(isCustomName ? [text(customName, { size: "15px", weight: "bold" })] : []),
    text(format(t.lead, { collection, date }), { size: "13px", color: C.muted, ...(isCustomName ? { margin: "2px" } : {}) }),
    text(paid, { weight: "bold", margin: "10px" }),
    countBar(input.paidCount, input.memberCount, { fill: C.navy, track: C.rule, margin: "6px" }),
    text(format(t.unpaid, { count: input.unpaidCount }), { margin: "8px" }),
    text(t.amountInApp, { size: "13px", color: C.muted, margin: "4px" }),
  ];

  return {
    type: "flex",
    // Messaging API limit.
    altText: altText.slice(0, 400),
    contents: {
      type: "bubble",
      size: "kilo",
      header: head(input.tripName, heading, resolveTripColors(input.themeKey)),
      body: vbox(body, { paddingAll: "16px", paddingBottom: "8px" }),
      footer: vbox([button(t.pay, input.payUrl)], { paddingAll: "16px", paddingTop: "4px" }),
    },
  };
}
