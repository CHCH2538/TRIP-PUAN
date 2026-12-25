import "server-only";
import { bahtParts, type Satang } from "@/domain/money";
import { resolveTripColors } from "@/domain/trip-theme";
import type { LineMessage } from "../client";

/**
 * SUC-116: the bot's 1:1 card about one payment (owner's picks from pictures, 25 Dec 2026). The Trip as its
 * kicker, a title, the amount when money was said to have moved, what it was for, one line on what to do, and
 * one button that only opens the app. Built like the other cards: fixed hex colours (LINE draws Flex on white
 * in dark mode too), the Trip's colours in the head, nothing under 13px, no meaning by colour alone.
 *
 * 1:1 ONLY: it carries a Member's name and a ฿ figure (SUC-77). push.ts refuses its push types in a group.
 */

type Flex = Record<string, unknown>;
const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6" };
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });

export type PaymentNoticeInput = {
  kicker: string;
  /** The Trip's stored colour key; unknown keys draw tomato. */
  themeKey: string;
  title: string;
  /** Big, only when someone said this much moved. A Slip's amount isn't known until it is checked. */
  satang?: Satang;
  /** Label and value, one under the other with a line between. */
  rows: Array<{ label: string; value: string }>;
  body: string;
  altText: string;
  button: { label: string; uri: string };
};

/** A label and a value this long together don't fit side by side on a small bubble: the value goes under. */
const ONE_LINE_MAX = 28;

function row({ label, value }: { label: string; value: string }, margin: string): Flex {
  if (label.length + value.length > ONE_LINE_MAX) {
    return vbox([text(label, { size: "13px", color: C.muted }), text(value, { weight: "bold", margin: "2px" })], { margin });
  }
  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    margin,
    contents: [text(label, { color: C.muted, flex: 0, wrap: false }), text(value, { weight: "bold", align: "end" })],
  };
}

function bigAmount(satang: Satang): Flex {
  const span = (value: string, size: string): Flex => ({ type: "span", text: value, size });
  const { digits } = bahtParts(satang);
  // "1,234,567.89" at full size is wider than the bubble.
  const [big, small] = digits.length > 9 ? ["24px", "16px"] : ["34px", "20px"];
  return {
    type: "text",
    contents: [span("฿", small!), span(digits, big!)],
    size: big,
    weight: "bold",
    color: C.navy,
    wrap: false,
  };
}

export function paymentNoticeCard(input: PaymentNoticeInput): LineMessage {
  const colors = resolveTripColors(input.themeKey);
  const rows = input.rows.flatMap((r, i) =>
    i > 0 ? [{ type: "separator", margin: "8px", color: C.rule }, row(r, "8px")] : [row(r, input.satang === undefined ? "none" : "8px")],
  );
  return {
    type: "flex",
    // Messaging API limit.
    altText: input.altText.length > 400 ? `${input.altText.slice(0, 399)}…` : input.altText,
    contents: {
      type: "bubble",
      size: "kilo",
      header: vbox(
        [
          text(input.kicker, { size: "13px", color: colors.fg, wrap: false }),
          text(input.title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
        ],
        { backgroundColor: colors.bg, paddingAll: "16px" },
      ),
      body: vbox([...(input.satang === undefined ? [] : [bigAmount(input.satang)]), ...rows, text(input.body, { margin: "14px" })], { paddingAll: "16px", paddingBottom: "8px" }),
      footer: vbox(
        [{ type: "button", style: "primary", color: C.navy, height: "md", action: { type: "uri", label: input.button.label, uri: input.button.uri } }],
        { paddingAll: "16px", paddingTop: "4px" },
      ),
    },
  };
}
