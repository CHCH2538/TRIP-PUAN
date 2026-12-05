import "server-only";
import { formatBaht, type Satang } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import type { TripColors } from "@/domain/trip-theme";
import { format, getStrings } from "@/strings";
import type { LineMessage } from "../client";
import { botLocale, botStrings } from "../reply-language";

/**
 * The bot's replies to a Slip sent in LINE (SUC-17), built like docs/design/bot-replies-v1.html entry D.
 * Pure: a typed outcome in, one Messaging API message out. Every URL arrives as an input.
 *
 * - ADR 0001: never an instant "confirmed", and no claim that the amount or account matches. The
 *   normal outcome is "sent to the Money holder", who confirms in the app.
 * - Group replies carry no amount at all, and the shapes below make that a type error.
 * - When the bot can't place the sender in a Trip (group not linked, never signed in, not a Member),
 *   the input carries no Trip data at all, only an optional sign-in URL.
 * - Fixed hex colours (LINE draws Flex on white in dark mode too), sizes in px, nothing under 13px,
 *   status always in words.
 */

type Flex = Record<string, unknown>;

const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6", white: "#FFFFFF", sun: "#FFD84D" };
const BRAND: TripColors = { bg: C.navy, fg: C.white, ac: C.sun, mg: C.white };

const t = () => botStrings().botSlip;

// ---------------------------------------------------------------- inputs

/** The Trip's look for the card head: pass `tripColors(trip.look)` from messages.ts. */
export type SlipTrip = { name: string; colors: TripColors };

/** A Collection a Member could be paying with this Slip (1:1 "which Collection" only). */
export type SlipCollectionChoice = {
  collectionId: string;
  number: number;
  /** "เก็บเงินรอบที่ 1", or the custom name. */
  name: string;
  /** What this Member still owes on it. */
  owed: Satang;
  /** "YYYY-MM-DD", or null when there is no due date. */
  due: string | null;
  /** Shown under the name only when the choices span more than one Trip. */
  tripName: string;
};

/**
 * A Collection in the group's "which Collection" question. No `owed`: a group never sees an amount.
 * Every Member sees the buttons; the webhook acts only on the Slip sender's tap.
 */
export type SlipGroupCollectionChoice = {
  collectionId: string;
  number: number;
  /** "เก็บเงินรอบที่ 1", or the custom name. */
  name: string;
  /** "YYYY-MM-DD", or null. Added to a label only when two labels would read the same. */
  due: string | null;
};

/** Where the Slip was used before. Another Trip is never named. */
export type SlipUsedIn = { trip: "same"; on: string; collectionName: string } | { trip: "other" };

export type SlipReplyInput =
  /** 1. The Slip is with the Money holder for checking. */
  | {
      kind: "received";
      where: "dm";
      trip: SlipTrip;
      holderName: string;
      collection: { name: string; owed: Satang };
      /** False after "send it anyway": the QR couldn't be read, so reuse wasn't checked. */
      reuseChecked: boolean;
      links: { slip: string };
    }
  | { kind: "received"; where: "group"; trip: SlipTrip; collection: { name: string } }
  /** 2. The Member owes more than one open Collection. Amounts only in 1:1. */
  | { kind: "pickCollection"; where: "dm"; slipId: string; choices: SlipCollectionChoice[] }
  | {
      kind: "pickCollection";
      where: "group";
      trip: SlipTrip;
      slipId: string;
      choices: SlipGroupCollectionChoice[];
      /** "เลือกในแอป", for when the quick replies are gone: dev points it at the Trip home. */
      links: { pick: string };
    }
  /** The Member owes no open Collection. Still queued; once confirmed it counts toward their Balance. */
  | { kind: "noOpenCollection"; where: "dm"; trip: SlipTrip; holderName: string; links: { slip: string } }
  /** No sender name (M6): a payment with no Collection adds to the Pool total, so a name would pin that amount on them. */
  | { kind: "noOpenCollection"; where: "group"; trip: SlipTrip }
  /** 3. QR unreadable. 1:1 only: in a group an unreadable image gets no reply. */
  | { kind: "unreadable"; where: "dm"; slipId: string; holderName: string | null }
  /** 4. The Slip was used before. */
  | { kind: "used"; where: "dm"; usedIn: SlipUsedIn }
  | { kind: "used"; where: "group"; trip: SlipTrip; usedIn: SlipUsedIn }
  /** 5. The bot can't place the sender. No Trip data on purpose. */
  | { kind: "notLinked"; where: "group"; signInUrl?: string }
  | { kind: "unknownSender"; where: "dm" | "group"; signInUrl?: string }
  | { kind: "notMember"; where: "dm" | "group"; signInUrl?: string };

// ---------------------------------------------------------------- postback data

/**
 * What the bot's postback buttons send back, as `URLSearchParams` text (LINE allows 300 characters).
 * `a=slip_send_unchecked&slip={slipId}`: send an unreadable Slip to the Money holder anyway.
 * `a=slip_collection&slip={slipId}&c={collectionId}`: this Slip pays that Collection.
 * The webhook must still check that the Slip is the sender's and the Collection is one they owe.
 */
export type SlipPostback = { a: "slip_send_unchecked"; slipId: string } | { a: "slip_collection"; slipId: string; collectionId: string };

export function slipPostbackData(p: SlipPostback): string {
  const params = new URLSearchParams({ a: p.a, slip: p.slipId });
  if (p.a === "slip_collection") params.set("c", p.collectionId);
  return params.toString();
}

/** The postback data back into its shape, or null when it isn't a Slip postback. */
export function parseSlipPostback(data: string): SlipPostback | null {
  const params = new URLSearchParams(data);
  const slipId = params.get("slip");
  if (!slipId) return null;
  const a = params.get("a");
  if (a === "slip_send_unchecked") return { a, slipId };
  const collectionId = params.get("c");
  if (a === "slip_collection" && collectionId) return { a, slipId, collectionId };
  return null;
}

// ---------------------------------------------------------------- parts (as in the design file)

const filler = (): Flex => ({ type: "filler" });
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });
const hbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "horizontal", contents, ...o });
const sep = (margin = "8px"): Flex => ({ type: "separator", margin, color: C.rule });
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

/** Quick reply and button labels: LINE cuts at 20 characters, so cut first and end with "…". */
const LABEL_MAX = 20;
function clip(value: string, max = LABEL_MAX): string {
  if (value.length <= max) return value;
  let out = "";
  for (const ch of value) {
    if (out.length + ch.length > max - 1) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}
/** A pill stays on one line inside a kilo bubble: about 24 Thai characters at 13px. */
const PILL_MAX = 24;
/** "ส่งให้{holder}ดูเอง" within 20 characters: the name is what gets cut. */
function fitName(template: string, name: string, max = LABEL_MAX): string {
  const room = max - format(template, { holder: "" }).length;
  return format(template, { holder: clip(name, room) });
}

const uriButton = (label: string, uri: string): Flex => ({
  type: "button",
  style: "primary",
  color: C.navy,
  height: "md",
  action: { type: "uri", label: clip(label), uri },
});
/** A text-style button: still 52px tall (height md), for the quieter second action. */
const postbackButton = (label: string, data: string, displayText: string): Flex => ({
  type: "button",
  style: "link",
  color: C.navy,
  height: "md",
  action: { type: "postback", label: clip(label), data, displayText },
});

/**
 * Kicker, title and the one disc, on the Trip's colour (or the brand's navy). The text stops short
 * of the disc (paddingEnd), so a long name never sits on the accent colour, where white fails contrast.
 */
function head(title: string, colors: TripColors, kicker: string): Flex {
  return vbox(
    [
      disc(84, -24, colors.ac),
      text(kicker, { size: "13px", color: colors.fg, wrap: false }),
      text(title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
    ],
    { backgroundColor: colors.bg, paddingAll: "16px", paddingEnd: "64px" },
  );
}
/** Thai wraps between any two words: keep a Trip name in a title on one line. */
const noBreak = (name: string) => name.replace(/ /g, "\u00A0");
const tripHead = (title: string, trip: SlipTrip) => head(title, trip.colors, format(t().kicker, { name: noBreak(trip.name) }));
const brandHead = (title: string) => head(title, BRAND, t().brand);

/** The status pill: white with a navy ring, a word, never colour alone. */
const pill = (value: string): Flex =>
  hbox([text(value, { size: "13px", weight: "bold", wrap: false, flex: 0 })], {
    flex: 0,
    backgroundColor: C.white,
    borderWidth: "1px",
    borderColor: C.navy,
    cornerRadius: "14px",
    paddingStart: "10px",
    paddingEnd: "10px",
    paddingTop: "3px",
    paddingBottom: "3px",
  });
const pillRow = (value: string, o: Flex = {}): Flex => hbox([pill(value), filler()], o);

/** Key on the left in muted, value bold on the right; rows split by a rule. */
const kvList = (rows: Array<[string, string]>, firstMargin?: string): Flex[] =>
  rows.flatMap(([k, v], i) => {
    const margin = i ? "8px" : firstMargin;
    return [
      ...(i ? [sep()] : []),
      hbox([text(k, { color: C.muted, flex: 0, wrap: false }), text(v, { weight: "bold", align: "end" })], {
        spacing: "md",
        ...(margin ? { margin } : {}),
      }),
    ];
  });

/** A square "!" badge: the compact card's mark, never an emoji. */
const mark = (): Flex =>
  vbox([text("!", { weight: "bold", color: C.white, align: "center", wrap: false })], {
    width: "24px",
    height: "24px",
    flex: 0,
    backgroundColor: C.navy,
    justifyContent: "center",
  });

const body = (contents: Flex[], withFooter: boolean): Flex =>
  vbox(contents, { paddingAll: "16px", ...(withFooter ? { paddingBottom: "8px" } : {}) });
const foot = (...contents: Flex[]): Flex => vbox(contents, { paddingAll: "16px", paddingTop: "4px" });

type QuickItem = { type: "action"; action: Flex };
const quickStatus = (): QuickItem => ({ type: "action", action: { type: "message", label: t().status, text: t().status } });

/** altText is at most 400 characters (Messaging API limit); quick replies at most 13. */
function message(altText: string, bubble: Flex, quick?: QuickItem[]): LineMessage {
  return {
    type: "flex",
    altText: altText.slice(0, 400),
    contents: bubble,
    ...(quick?.length ? { quickReply: { items: quick.slice(0, 13) } } : {}),
  };
}
const bubble = (parts: { header?: Flex; body: Flex; footer?: Flex }, size = "kilo"): Flex => ({ type: "bubble", size, ...parts });

// ---------------------------------------------------------------- the replies

/** One reply for each Slip outcome. See SlipReplyInput for who may see what. */
export function slipReply(input: SlipReplyInput): LineMessage {
  switch (input.kind) {
    case "received":
      return input.where === "dm" ? receivedDm(input) : receivedGroup(input);
    case "pickCollection":
      return input.where === "dm" ? pickDm(input) : pickGroup(input);
    case "unreadable":
      return unreadable(input);
    case "used":
      return used(input);
    case "noOpenCollection":
      return input.where === "dm" ? noOpenDm(input) : noOpenGroup(input);
    case "notLinked":
      return notLinked(input.signInUrl);
    case "unknownSender":
      return input.where === "group" ? queued(t().queuedUnknown, input.signInUrl, t().signIn) : signInFirst(input.signInUrl);
    case "notMember":
      return input.where === "group" ? queued(t().queuedNotMember, input.signInUrl, t().openApp) : noTrip(input.signInUrl);
  }
}

type Of<K extends SlipReplyInput["kind"], W extends string> = Extract<SlipReplyInput, { kind: K; where: W }>;

/** D_sent: pill, Collection and what's owed on it, what happens next, "ดูในแอป" to S10. */
function receivedDm(input: Of<"received", "dm">): LineMessage {
  const s = t().received;
  const holder = input.holderName;
  const amount = formatBaht(input.collection.owed);
  return message(
    format(s.alt, { holder, collection: input.collection.name, amount }),
    bubble({
      header: tripHead(format(s.title, { holder }), input.trip),
      body: body(
        [
          pillRow(fitName(s.pill, holder, PILL_MAX)),
          ...kvList(
            [
              [s.kvCollection, input.collection.name],
              [s.kvOwed, amount],
            ],
            "12px",
          ),
          ...(input.reuseChecked ? [] : [text(format(s.unchecked, { holder }), { size: "13px", color: C.muted, margin: "12px" })]),
          text(format(s.body, { holder }), { size: "15px", margin: "14px" }),
          text(t().noResend, { size: "15px", weight: "bold", margin: "4px" }),
        ],
        true,
      ),
      footer: foot(uriButton(t().openInApp, input.links.slip)),
    }),
    [quickStatus()],
  );
}

/**
 * D_sent_group (SUC-77): names nobody. The Money holder is "คนถือเงิน"; the Collection (a typed name may
 * show) sits above the body so a long name wraps. No amount, no button.
 */
function receivedGroup(input: Of<"received", "group">): LineMessage {
  const s = t().receivedGroup;
  return message(
    format(s.alt, { collection: input.collection.name }),
    bubble({
      header: tripHead(s.title, input.trip),
      body: body([text(input.collection.name, { size: "15px", weight: "bold" }), text(s.body, { size: "13px", color: C.muted, margin: "6px" })], false),
    }),
    [quickStatus()],
  );
}

/** Which Collection, 1:1: one tappable row per Collection in the card, and the same as quick replies. */
function pickDm(input: Of<"pickCollection", "dm">): LineMessage {
  const s = t().pick;
  const trips = new Set(input.choices.map((c) => c.tripName));
  const oneTrip = trips.size === 1 ? [...trips][0]! : null;
  const action = (c: SlipCollectionChoice): Flex => ({
    type: "postback",
    label: clip(choiceLabel(c)),
    data: slipPostbackData({ a: "slip_collection", slipId: input.slipId, collectionId: c.collectionId }),
    displayText: format(s.picked, { number: c.number }),
  });
  const rows = input.choices.flatMap((c, i) => {
    const sub = [...(oneTrip ? [] : [c.tripName]), ...(c.due ? [format(s.due, { date: formatDate(c.due, botLocale()) })] : [])].join(" · ");
    return [
      ...(i ? [sep("0px")] : []),
      hbox(
        [
          vbox([text(c.name, { size: "15px", weight: "bold" }), ...(sub ? [text(sub, { size: "13px", color: C.muted })] : [])], {
            flex: 1,
          }),
          text(formatBaht(c.owed), { size: "15px", weight: "bold", align: "end", gravity: "center", flex: 0, wrap: false }),
          text("›", { size: "17px", weight: "bold", gravity: "center", flex: 0, wrap: false }),
        ],
        { spacing: "md", paddingTop: "12px", paddingBottom: "12px", alignItems: "center", action: action(c) },
      ),
    ];
  });
  const alt = format(s.alt, { choices: input.choices.map(choiceLabel).join(", ") });
  return message(
    alt,
    bubble(
      {
        header: head(s.title, BRAND, oneTrip ? format(t().kicker, { name: noBreak(oneTrip) }) : t().brand),
        body: body(
          [
            text(format(s.lead, { count: input.choices.length }), { size: "14px" }),
            vbox([filler()], { height: "2px", backgroundColor: C.navy, margin: "12px" }),
            ...rows,
          ],
          false,
        ),
      },
      "mega",
    ),
    input.choices.map((c) => ({ type: "action", action: action(c) })),
  );
}

/** "รอบที่ 1 · ฿10,000" if it fits in 20 characters, else "รอบที่ 1". */
function choiceLabel(c: SlipCollectionChoice): string {
  const full = format(t().pick.choice, { number: c.number, amount: formatBaht(c.owed) });
  return full.length <= LABEL_MAX ? full : format(t().pick.choiceShort, { number: c.number });
}

/**
 * Which Collection, group: the same postback quick replies as 1:1, labelled without amounts
 * ("รอบที่ 1" or the custom name), and a "เลือกในแอป" button for when they are gone. Names nobody
 * (SUC-77): "คนส่งสลิป" picks, "คนถือเงิน" checks.
 */
function pickGroup(input: Of<"pickCollection", "group">): LineMessage {
  const s = t().pickGroup;
  const labels = groupChoiceLabels(input.choices);
  const quick = input.choices.map(
    (c, i): QuickItem => ({
      type: "action",
      action: {
        type: "postback",
        label: labels[i]!,
        // No displayText: a tap by anyone but the sender then posts nothing in the group, and the
        // bot's reply to the sender's tap confirms the choice.
        data: slipPostbackData({ a: "slip_collection", slipId: input.slipId, collectionId: c.collectionId }),
      },
    }),
  );
  return message(
    format(s.alt, { choices: labels.join(", ") }),
    bubble({
      header: tripHead(s.title, input.trip),
      body: body([text(s.body)], true),
      footer: foot(uriButton(s.button, input.links.pick)),
    }),
    quick,
  );
}

/** "รอบที่ 1", or the custom name, within 20 characters; with the due date when two would clash. */
function groupChoiceLabels(choices: SlipGroupCollectionChoice[]): string[] {
  const base = choices.map((c) => {
    // Stored default names are Thai, whatever the reply's language (SUC-30).
    const isDefault = c.name === format(getStrings().collections.defaultName, { number: c.number });
    return isDefault ? format(t().pick.choiceShort, { number: c.number }) : c.name;
  });
  return base.map((label, i) => {
    const due = choices[i]!.due;
    const clash = base.some((other, j) => j !== i && clip(other) === clip(label));
    if (!clash || !due) return clip(label);
    const date = formatDate(due, botLocale());
    const room = LABEL_MAX - format(t().pickGroup.choiceDue, { label: "", date }).length;
    return format(t().pickGroup.choiceDue, { label: clip(label, room), date });
  });
}

/** D_unread: compact "!" card. Retake by quick reply; "send it anyway" by quick reply and button. */
function unreadable(input: Of<"unreadable", "dm">): LineMessage {
  const s = t().unreadable;
  const holder = input.holderName ?? t().holder;
  const data = slipPostbackData({ a: "slip_send_unchecked", slipId: input.slipId });
  const sendAnyway = format(s.sendAnyway, { holder });
  const label = fitName(s.sendAnyway, holder);
  return message(
    format(s.alt, { holder }),
    bubble({
      body: body(
        [
          hbox([mark(), text(s.title, { size: "16px", weight: "bold", gravity: "center" })], { spacing: "md", alignItems: "center" }),
          text(s.body, { margin: "10px" }),
          text(format(s.anyway, { holder }), { size: "13px", color: C.muted, margin: "4px" }),
        ],
        true,
      ),
      footer: foot(postbackButton(label, data, sendAnyway)),
    }),
    [
      { type: "action", action: { type: "cameraRoll", label: s.pickAgain } },
      { type: "action", action: { type: "camera", label: s.retake } },
      { type: "action", action: { type: "postback", label, data, displayText: sendAnyway } },
    ],
  );
}

/** D_used: when and for what, or "ทริปอื่น". The group hears "ส่งไปแล้ว" and no sender name. */
function used(input: Of<"used", "dm"> | Of<"used", "group">): LineMessage {
  const u = input.usedIn;
  if (input.where === "dm") {
    const s = t().used;
    const rows: Array<[string, string]> =
      u.trip === "same"
        ? [
            [s.kvWhen, formatDate(u.on, botLocale())],
            [s.kvFor, u.collectionName],
          ]
        : [[s.kvFor, s.elsewhere]];
    const alt = u.trip === "same" ? format(s.alt, { date: formatDate(u.on, botLocale()), collection: u.collectionName }) : s.altElsewhere;
    return message(alt, bubble({ header: brandHead(s.title), body: body([...kvList(rows), text(s.body, { margin: "14px" })], false) }));
  }
  const s = t().usedGroup;
  if (u.trip === "other") {
    return message(s.altElsewhere, bubble({ header: tripHead(s.titleElsewhere, input.trip), body: body([text(t().used.body)], false) }));
  }
  const date = formatDate(u.on, botLocale());
  return message(
    format(s.alt, { date, collection: u.collectionName }),
    bubble({
      header: tripHead(s.title, input.trip),
      body: body(
        [
          ...kvList([
            [s.kvWhen, date],
            [t().used.kvFor, u.collectionName],
          ]),
          text(s.body, { margin: "14px" }),
        ],
        false,
      ),
    }),
  );
}

/** No open Collection, 1:1: queued for the Money holder; "ดูในแอป" to the Slip (S10). */
function noOpenDm(input: Of<"noOpenCollection", "dm">): LineMessage {
  const s = t().noOpenCollection;
  const holder = input.holderName;
  return message(
    format(s.alt, { holder }),
    bubble({
      header: tripHead(format(s.title, { holder }), input.trip),
      body: body(
        [
          pillRow(fitName(t().received.pill, holder, PILL_MAX)),
          text(format(s.body, { holder }), { size: "15px", margin: "14px" }),
          text(t().noResend, { size: "15px", weight: "bold", margin: "4px" }),
        ],
        true,
      ),
      footer: foot(uriButton(t().openInApp, input.links.slip)),
    }),
    [quickStatus()],
  );
}

/** No open Collection, group (SUC-77): short, names nobody ("คนถือเงิน"), no amount, no button. */
function noOpenGroup(input: Of<"noOpenCollection", "group">): LineMessage {
  const s = t().noOpenCollectionGroup;
  return message(s.alt, bubble({ header: tripHead(s.title, input.trip), body: body([text(s.body, { size: "13px", color: C.muted })], false) }), [quickStatus()]);
}

/** A compact white card with the "!" mark when there is no button, as messages.ts draws errors. */
function compact(title: string, lines: string[], footer?: Flex): Flex {
  return bubble({
    body: body(
      [
        hbox([...(footer ? [] : [mark()]), text(title, { size: "16px", weight: "bold", gravity: "center" })], {
          spacing: "md",
          alignItems: "center",
        }),
        ...lines.map((line, i) => text(line, { size: i ? "13px" : "14px", color: i ? C.muted : C.navy, margin: i ? "4px" : "10px" })),
      ],
      !!footer,
    ),
    ...(footer ? { footer: foot(footer) } : {}),
  });
}

/** Unlinked group: generic, plus how the Trip creator links it, in bot E's words (bot.join). */
function notLinked(signInUrl?: string): LineMessage {
  const s = t().notLinked;
  const join = botStrings().bot.join;
  const steps = [join.step1, join.step2].map((step, i) => format(s.step, { number: i + 1, text: step }));
  return message(s.alt, compact(s.title, [s.body, s.howTo, ...steps], signInUrl ? uriButton(t().openApp, signInUrl) : undefined));
}

function signInFirst(signInUrl?: string): LineMessage {
  const s = t().signInFirst;
  return message(s.alt, compact(s.title, [s.body, s.next], signInUrl ? uriButton(t().signIn, signInUrl) : undefined));
}

function noTrip(signInUrl?: string): LineMessage {
  const s = t().noTrip;
  return message(s.alt, compact(s.title, [s.body, s.next], signInUrl ? uriButton(t().openApp, signInUrl) : undefined));
}

/** D_unknown, generic: queued for the Money holder, with the brand head and no Trip or names. */
function queued(
  s: { alt: string; title: string; pill: string; body: string; next: string },
  url: string | undefined,
  buttonLabel: string,
): LineMessage {
  return message(
    s.alt,
    bubble({
      header: brandHead(s.title),
      body: body(
        [pillRow(s.pill), text(s.body, { margin: "12px" }), text(s.next, { size: "13px", color: C.muted, margin: "4px" })],
        !!url,
      ),
      ...(url ? { footer: foot(uriButton(buttonLabel, url)) } : {}),
    }),
  );
}
