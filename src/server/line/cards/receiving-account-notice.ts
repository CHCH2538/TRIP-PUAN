import "server-only";
import { resolveTripColors } from "@/domain/trip-theme";
import type { LineMessage } from "../client";

/**
 * SUC-62 notice card (designer 12208 §5): the Trip as its kicker, a title, an optional body and next
 * step, and one button that only opens the app. Built like the other cards: fixed hex colours (LINE
 * draws Flex on white in dark mode too), the Trip's colours in the head, nothing under 13px.
 * What may go in it (at most 4 digits of an account, none in a group) is receiving-account-notices.ts's rule.
 */

type Flex = Record<string, unknown>;
const C = { navy: "#0A0F2C", muted: "#4A4F66" };
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });

export type NoticeCardInput = {
  kicker: string;
  /** The Trip's stored colour key; unknown keys draw tomato. */
  themeKey: string;
  title: string;
  body?: string;
  next?: string;
  /** SUC-96: the push preview text is the title alone; otherwise the title and the lines. */
  altTextIsTitle?: boolean;
  button: { label: string; uri: string };
};

export function receivingAccountNoticeCard(input: NoticeCardInput): LineMessage {
  const colors = resolveTripColors(input.themeKey);
  const lines = [input.body, input.next].filter((line): line is string => Boolean(line));
  return {
    type: "flex",
    // Messaging API limit.
    altText: (input.altTextIsTitle ? input.title : [input.title, ...lines].join(" ")).slice(0, 400),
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
      ...(lines.length > 0
        ? {
            body: vbox(
              [
                ...(input.body ? [text(input.body)] : []),
                ...(input.next ? [text(input.next, { size: "13px", color: C.muted, margin: input.body ? "10px" : "none" })] : []),
              ],
              { paddingAll: "16px", paddingBottom: "8px" },
            ),
          }
        : {}),
      footer: vbox(
        [{ type: "button", style: "primary", color: C.navy, height: "md", action: { type: "uri", label: input.button.label, uri: input.button.uri } }],
        { paddingAll: "16px", paddingTop: "4px" },
      ),
    },
  };
}
