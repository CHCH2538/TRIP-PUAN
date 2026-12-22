import "server-only";
import { mixKey, resolveTripColors, type TripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { TripLook } from "../data/trips";
import type { LineMessage } from "./client";
import { botStrings } from "./reply-language";

/**
 * The bot's replies as Flex Messages, built like docs/design/bot-replies-v1.html (SUC-36) builds them:
 * E group link, F sign-in, G "app" and unknown message. Fixed hex colours (LINE draws Flex on white in
 * dark mode too), the system font, sizes in px, nothing under 13px, status always in words.
 * Group replies carry no money amounts (decided 4 Dec 2026).
 */

type Flex = Record<string, unknown>;

const C = { navy: "#0A0F2C", muted: "#4A4F66", rule: "#E6E1D6", white: "#FFFFFF", sun: "#FFD84D" };
const BRAND: TripColors = { bg: C.navy, fg: C.white, ac: C.sun, mg: C.white };

const t = () => botStrings().bot;
/** The words the bot answers today, in the order the design lists them. */
const keywords = () => Object.values(t().keywords);
/** [a, b, c, d, e] as [[a, b], [c, d], [e]]. */
const pairs = (items: string[]): string[][] => items.flatMap((item, i) => (i % 2 ? [] : [items.slice(i, i + 2)]));

// ---------------------------------------------------------------- parts (as in the design file)

const filler = (): Flex => ({ type: "filler" });
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const vbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "vertical", contents, ...o });
const hbox = (contents: Flex[], o: Flex = {}): Flex => ({ type: "box", layout: "horizontal", contents, ...o });
const sep = (margin = "8px"): Flex => ({ type: "separator", margin, color: C.rule });
const rule2 = (margin?: string): Flex => vbox([filler()], { height: "2px", backgroundColor: C.navy, ...(margin ? { margin } : {}) });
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
const body = (contents: Flex[]): Flex => vbox(contents, { paddingAll: "16px", paddingBottom: "8px" });
const foot = (...contents: Flex[]): Flex => vbox(contents, { paddingAll: "16px", paddingTop: "4px" });
const bubble = (size: string, parts: Flex): Flex => ({ type: "bubble", size, ...parts });
/** altText is at most 400 characters (Messaging API limit). */
const flex = (altText: string, contents: Flex): LineMessage => ({ type: "flex", altText: altText.slice(0, 400), contents });
const messageAction = (word: string) => ({ type: "message", label: word, text: word });
/** Thai wraps between any two words: keep a Trip name in a title on one line. */
const noBreak = (name: string) => name.replace(/ /g, " ");

function head(title: string, colors: TripColors, kicker: string): Flex {
  return vbox(
    [
      disc(84, -24, colors.ac),
      text(kicker, { size: "13px", color: colors.fg, wrap: false }),
      text(title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
    ],
    { backgroundColor: colors.bg, paddingAll: "16px" },
  );
}

/** A compact white card with a "!" badge: errors and one-line answers. */
function compact(title: string, lines: string[], footer?: Flex): Flex {
  const mark = vbox([text("!", { weight: "bold", color: C.white, align: "center", wrap: false })], {
    width: "24px",
    height: "24px",
    flex: 0,
    backgroundColor: C.navy,
    justifyContent: "center",
  });
  return bubble("kilo", {
    body: vbox(
      [
        hbox([...(footer ? [] : [mark]), text(title, { size: "16px", weight: "bold", gravity: "center" })], {
          spacing: "md",
          alignItems: "center",
        }),
        ...lines.map((line, i) => text(line, { size: i ? "13px" : "14px", color: i ? C.muted : C.navy, margin: i ? "4px" : "10px" })),
      ],
      { paddingAll: "16px", ...(footer ? { paddingBottom: "8px" } : {}) },
    ),
    ...(footer ? { footer: foot(footer) } : {}),
  });
}

/** The stored colour key the card builders take ("tomato", "mix-200-sod"). */
export function tripThemeKey(look: TripLook): string {
  const theme = look.theme;
  return theme.kind === "preset" ? theme.id : mixKey(theme.hue, theme.tone);
}

export function tripColors(look: TripLook): TripColors {
  return resolveTripColors(tripThemeKey(look));
}

// ---------------------------------------------------------------- E: group link

const step = (n: number, value: string): Flex =>
  hbox(
    [
      vbox([text(String(n), { size: "13px", weight: "bold", color: C.white, align: "center", wrap: false })], {
        width: "24px",
        height: "24px",
        flex: 0,
        backgroundColor: C.navy,
        cornerRadius: "12px",
        justifyContent: "center",
      }),
      text(value, { flex: 1 }),
    ],
    { spacing: "md", margin: "12px" },
  );

/**
 * E_join: the bot was added to a group. Two equal choices side by side (SUC-47, owner 5 Dec 2026):
 * "สร้างทริป" for a group with no Trip yet, "ผูกทริป" for one whose Trip exists. Neither link says which
 * group the button was pressed in: linking stays the one-time code typed in the group.
 */
export function joinedMessage(links: { newTrip: string; linkTrip: string }): LineMessage {
  const s = t().join;
  return flex(
    s.alt,
    bubble("kilo", {
      header: head(s.title, BRAND, t().brand),
      body: body([
        text(s.lead, { size: "15px", weight: "bold" }),
        step(1, s.create),
        step(2, s.link),
        step(3, s.step3),
        text(t().help.tell, { size: "13px", color: C.muted, margin: "12px" }),
      ]),
      footer: foot(hbox([button(t().newTrip, links.newTrip), button(t().linkTrip, links.linkTrip)], { spacing: "md" })),
    }),
  );
}

const bullet = (value: string): Flex =>
  hbox([vbox([filler()], { width: "8px", height: "8px", flex: 0, backgroundColor: C.navy, offsetTop: "7px" }), text(value, { flex: 1 })], {
    spacing: "md",
    margin: "8px",
  });

const keywordChip = (word: string): Flex =>
  vbox([text(word, { weight: "bold", align: "center", wrap: false })], {
    flex: 1,
    height: "40px",
    justifyContent: "center",
    borderWidth: "2px",
    borderColor: C.navy,
    cornerRadius: "20px",
    action: messageAction(word),
  });

/** E_linked: the group is now linked to the Trip. Trip cover head: its colour, giant code and disc. */
export function linkedMessage(trip: { name: string; look: TripLook; moneyMode?: string | null }, links: { trip: string }): LineMessage {
  const s = t().linked;
  const colors = tripColors(trip.look);
  return flex(
    format(s.alt, { name: trip.name, keywords: keywords().join(", ") }),
    bubble("mega", {
      header: vbox(
        [
          disc(110, -30, colors.ac),
          text(trip.look.code, {
            size: "76px",
            weight: "bold",
            color: colors.mg,
            wrap: false,
            position: "absolute",
            offsetStart: "12px",
            offsetBottom: "-16px",
          }),
          text(format(t().kicker, { name: trip.name }), { size: "13px", color: colors.fg, wrap: false }),
          text(format(s.title, { name: noBreak(trip.name) }), { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
        ],
        { backgroundColor: colors.bg, paddingAll: "16px", paddingEnd: "84px", height: "156px" },
      ),
      body: body([
        text(s.lead, { weight: "bold" }),
        // SUC-113: a no-pool Trip has no due dates and no Slips.
        ...(trip.moneyMode ? [bullet(botStrings().noPool.bot.linked)] : [bullet(s.remind), bullet(s.slips)]),
        bullet(s.answer),
        rule2("20px"),
        hbox(
          [
            text(s.askTitle, { weight: "bold", flex: 0, wrap: false }),
            text(s.askHint, { size: "13px", color: C.muted, align: "end", gravity: "center", wrap: false }),
          ],
          { margin: "8px" },
        ),
        // Two chips a row, as the design's E_linked, so a long keyword never squeezes the others.
        ...pairs(keywords()).map((row, i) => hbox(row.map(keywordChip), { spacing: "md", margin: i ? "8px" : "10px" })),
        text(t().help.tell, { size: "13px", color: C.muted, margin: "12px" }),
      ]),
      footer: foot(button(t().openTrip, links.trip)),
    }),
  );
}

/** E_badcode: wrong, used or expired code. */
export function badCodeMessage(): LineMessage {
  const s = t().badCode;
  return flex(s.alt, compact(s.title, [s.body, s.next]));
}

/**
 * E_taken: this group is linked to another Trip. Names that Trip only when the sender is one of its
 * Members (SUC-57 L4: `tripName` from takenTripNameFor); null says the same with no name.
 */
export function takenMessage(tripName: string | null): LineMessage {
  const s = t().taken;
  if (tripName === null) return flex(s.unnamed.alt, compact(s.title, [s.unnamed.body, s.unnamed.next]));
  return flex(format(s.alt, { name: tripName }), compact(s.title, [format(s.body, { name: tripName }), format(s.next, { name: tripName })]));
}

/** E_notcreator: someone other than the Trip creator typed the code. */
export function notCreatorMessage(tripName: string, minutesLeft: number): LineMessage {
  const s = t().notCreator;
  return flex(
    format(s.alt, { name: tripName }),
    compact(s.title, [format(s.body, { name: tripName }), format(s.minutesLeft, { minutes: minutesLeft })]),
  );
}

// ---------------------------------------------------------------- F: sign-in

/** F_signin: the sender never signed in, so the bot doesn't know who they are. */
export function signInMessage(signInUrl: string): LineMessage {
  const s = t().signIn;
  return flex(s.alt, compact(s.title, [s.body, s.next], button(s.button, signInUrl)));
}

/** SUC-113: a Pool wallet or Collection word on a Trip that collects no money. The same card in 1:1 and in a group: no name, no amount. */
export function noPoolMessage(links: { spending: string }): LineMessage {
  const s = botStrings().noPool.bot;
  return flex(s.alt, compact(s.title, [s.body], button(s.button, links.spending)));
}

// ---------------------------------------------------------------- G: app and unknown

const kv = (key: string, value: string, margin?: string): Flex =>
  hbox([text(key, { color: C.muted, flex: 0, wrap: false }), text(value, { weight: "bold", align: "end" })], {
    spacing: "md",
    ...(margin ? { margin } : {}),
  });

/**
 * G_app: one Trip, opened in the app. No money in it. `moneyHolderName` is for a 1:1 chat only: a group
 * card names no Member (SUC-77), so the group caller passes none and the row is left out.
 */
export function appMessage(
  trip: { name: string; look: TripLook; dates: string; memberCount: number; moneyHolderName?: string | null },
  links: { trip: string },
): LineMessage {
  const s = t().app;
  const count = format(s.memberCount, { count: trip.memberCount });
  const rows = [kv(s.dates, trip.dates), sep("8px"), kv(s.members, count, "8px")];
  if (trip.moneyHolderName) rows.push(sep("8px"), kv(s.moneyHolder, trip.moneyHolderName, "8px"));
  return flex(
    format(s.alt, { name: trip.name, dates: trip.dates, count: trip.memberCount }),
    bubble("kilo", {
      header: head(s.title, tripColors(trip.look), format(t().kicker, { name: trip.name })),
      body: body(rows),
      footer: foot(button(t().openTrip, links.trip)),
    }),
  );
}

/** G_trips: "app" in a 1:1 chat from someone with several Trips (or none). */
export function tripsMessage(
  trips: Array<{ name: string; look: TripLook; sub: string; url: string }>,
  links: { trips: string },
): LineMessage {
  const s = t().trips;
  const rows = trips.flatMap((trip, i) => [
    ...(i ? [sep("4px")] : []),
    hbox(
      [
        vbox([filler()], { width: "28px", height: "28px", flex: 0, backgroundColor: tripColors(trip.look).bg }),
        vbox(
          [text(trip.name, { size: "15px", weight: "bold", wrap: false }), text(trip.sub, { size: "13px", color: C.muted, wrap: false })],
          { flex: 1, paddingStart: "12px" },
        ),
      ],
      { alignItems: "center", paddingTop: "8px", paddingBottom: "8px", action: { type: "uri", label: trip.name.slice(0, 40), uri: trip.url } },
    ),
  ]);
  return flex(
    trips.length ? format(s.alt, { count: trips.length, names: trips.map((trip) => trip.name).join(", ") }) : s.altNone,
    bubble("kilo", {
      header: head(s.title, BRAND, t().brand),
      body: body(rows.length ? rows : [text(s.none)]),
      footer: foot(button(s.all, links.trips)),
    }),
  );
}

type KeywordKey = keyof ReturnType<typeof t>["keywordHelp"];

/** The words the bot answers as tappable rows: the word, then what it shows. */
function keywordRows(hint: (key: KeywordKey) => string): Flex[] {
  return (Object.keys(t().keywords) as KeywordKey[]).flatMap((key, i) => {
    const word = t().keywords[key];
    return [
      ...(i ? [sep("0px")] : []),
      hbox(
        [
          text(word, { size: "15px", weight: "bold", flex: 0, wrap: false }),
          text(hint(key), { size: "13px", color: C.muted, align: "end", gravity: "center" }),
        ],
        { spacing: "md", paddingTop: "10px", paddingBottom: "10px", action: messageAction(word) },
      ),
    ];
  });
}

/** G_unknown: any other text in a 1:1 chat. Lists the words the bot answers, as tappable rows. */
export function unknownMessage(links: { trips: string }): LineMessage {
  const s = t().unknown;
  return flex(
    format(s.alt, { keywords: keywords().join(", ") }),
    bubble("mega", {
      body: body([
        text(s.title, { size: "16px", weight: "bold" }),
        text(s.hint, { size: "13px", color: C.muted, margin: "2px" }),
        rule2("12px"),
        ...keywordRows((key) => t().keywordHelp[key]),
        rule2("4px"),
      ]),
      footer: foot(button(t().openApp, links.trips)),
    }),
  );
}

/**
 * G_help (SUC-49): someone typed the help word. The G_unknown list, with what each word does where
 * it was asked, and that a Slip photo goes to the Money holder. In a linked group it opens the Trip; in
 * a 1:1 chat it opens the app. No money amount and no Member's name, so it answers anyone.
 */
export function helpMessage(
  input: { audience: "group"; isNoPool?: boolean; links: { trip: string } } | { audience: "chat"; links: { trips: string } },
): LineMessage {
  const s = t().help;
  const group = input.audience === "group";
  const balance = group ? s.balanceGroup : s.balanceChat;
  const alt = input.audience === "group" && input.isNoPool ? botStrings().noPool.bot.helpAlt : s.alt;
  return flex(
    format(alt, { keywords: keywords().join(", ") }),
    bubble("mega", {
      body: body([
        text(s.title, { size: "16px", weight: "bold" }),
        text(s.hint, { size: "13px", color: C.muted, margin: "2px" }),
        rule2("12px"),
        ...keywordRows((key) => (key === "balance" ? balance : t().keywordHelp[key])),
        rule2("4px"),
        bullet(input.audience === "group" ? (input.isNoPool ? botStrings().noPool.bot.linked : s.slipGroup) : s.slipChat),
      ]),
      footer: foot(input.audience === "group" ? button(t().openTrip, input.links.trip) : button(t().openApp, input.links.trips)),
    }),
  );
}

/**
 * The first message in the 1:1 chat (SUC-69), on follow: added as a friend or unblocked. The help card's
 * layout cut to three lines; the keywords and the help word ride as quick replies, My Balance first
 * because it is this chat's main job. No Trip, no Member's name and no amount: the person may not be a
 * Member yet.
 */
export function followMessage(links: { trips: string }): LineMessage {
  const s = t().follow;
  const { balance, pool, status, app } = t().keywords;
  const words = [balance, pool, status, app, t().help.word];
  return {
    ...flex(
      s.alt,
      bubble("mega", {
        body: body([text(s.title, { size: "16px", weight: "bold" }), bullet(s.balance), bullet(t().help.slipChat), bullet(s.app)]),
        footer: foot(button(t().openApp, links.trips)),
      }),
    ),
    quickReply: { items: words.map((word) => ({ type: "action", action: messageAction(word) })) },
  };
}
