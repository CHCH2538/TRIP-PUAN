import "server-only";
import { bahtParts, formatBaht, splitSatang, type Satang } from "@/domain/money";
import { formatDate, formatTime } from "@/domain/dates";
import { overlay, resolveTripColors, type TripColors } from "@/domain/trip-theme";
import { format } from "@/strings";
import type { LineMessage } from "../client";
import { botLocale, botStrings } from "../reply-language";

/**
 * The bot's money replies (SUC-18) as Flex Messages, built like docs/design/bot-replies-v1.html builds
 * them: A pool card, B status (who has paid), C Balance. Pure: a typed view in, a LINE message out.
 * Fixed hex colours (LINE draws Flex on white in dark mode too), sizes in px, nothing under 13px,
 * status always in words. Every URL is an input; dev builds them with links.ts.
 *
 * Group rule (SUC-77, src/domain/group-disclosure.ts): a group reply carries no Member name and no ฿
 * figure of any kind. The group inputs are their own types with no field for either, so a group card
 * can't be handed one:
 * - poolCard group: the paid count and a bar for the head, whether anything was spent, and Pool log
 *   rows that say only that a Member paid which Collection, and when.
 * - statusReply group: each open Collection by its paid count. Who paid is in the app.
 * - balanceReply group: no amount field at all.
 */

type Flex = Record<string, unknown>;

const C = {
  navy: "#0A0F2C",
  muted: "#4A4F66",
  rule: "#E6E1D6",
  white: "#FFFFFF",
  tomato: "#FF5A3C",
  sun: "#FFD84D",
};

const t = () => botStrings().botMoney;

// ---------------------------------------------------------------- parts (as in the design file)

const filler = (): Flex => ({ type: "filler" });
const text = (value: string, o: Flex = {}): Flex => ({ type: "text", text: value, size: "14px", color: C.navy, wrap: true, ...o });
const span = (value: string, o: Flex = {}): Flex => ({ type: "span", text: value, ...o });
const spans = (contents: Flex[], o: Flex = {}): Flex => ({ type: "text", contents, size: "14px", color: C.navy, ...o });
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
const linkButton = (label: string, uri: string): Flex => ({
  type: "button",
  style: "link",
  color: C.navy,
  height: "sm",
  action: { type: "uri", label, uri },
});
const body = (contents: Flex[]): Flex => vbox(contents, { paddingAll: "16px", paddingBottom: "8px" });
const foot = (...contents: Flex[]): Flex => vbox(contents, { paddingAll: "16px", paddingTop: "4px" });
const bubble = (size: string, parts: Flex): Flex => ({ type: "bubble", size, ...parts });
/** altText is at most 400 characters (Messaging API limit); a longer one ends in an ellipsis. */
const flex = (altText: string, contents: Flex): LineMessage => ({
  type: "flex",
  altText: altText.length > 400 ? `${altText.slice(0, 399)}…` : altText,
  contents,
});
/** Thai wraps between any two words: keep a Trip name on one line. */
const noBreak = (name: string) => name.replace(/ /g, "\u00A0");

/** The head in the Trip's colour: kicker, title, optional extra rows, one disc cut off the corner. */
function head(tripName: string, title: string, colors: TripColors, extra: Flex[] = []): Flex {
  return vbox(
    [
      disc(84, -24, colors.ac),
      text(format(t().kicker, { name: noBreak(tripName) }), { size: "13px", color: colors.fg, wrap: false }),
      text(title, { size: "17px", weight: "bold", color: colors.fg, margin: "2px" }),
      ...extra,
    ],
    { backgroundColor: colors.bg, paddingAll: "16px" },
  );
}

/** The big amount: ฿ smaller, as a span; the sign is a true minus or, with `plus`, a plus. */
function bigAmount(satang: Satang, o: { big?: string; cur?: string; plus?: boolean; color?: string } = {}): Flex {
  const big = o.big ?? "44px";
  const { sign, digits } = bahtParts(satang, { plus: o.plus ?? false });
  return spans([...(sign ? [span(sign, { size: big })] : []), span("฿", { size: o.cur ?? "24px" }), span(digits, { size: big })], {
    size: big,
    weight: "bold",
    color: o.color ?? C.navy,
    wrap: false,
  });
}

/** A section: 2px navy rule on top, heading left, an optional muted value right. */
const section = (left: string, right: string | null, first = false): Flex[] => [
  rule2(first ? undefined : "20px"),
  hbox(
    [
      text(left, { weight: "bold", flex: 0, wrap: false }),
      right ? text(right, { size: "13px", color: C.muted, align: "end", gravity: "center", wrap: false }) : filler(),
    ],
    { margin: "8px" },
  ),
];

/** A navy bar on a #E6E1D6 track. `share` is 0–1. */
const bar = (share: number, margin = "10px"): Flex =>
  vbox(
    share > 0
      ? [vbox([filler()], { width: `${Math.max(2, Math.min(100, Math.round(share * 100)))}%`, height: "10px", backgroundColor: C.navy, cornerRadius: "5px" })]
      : [filler()],
    { height: "10px", backgroundColor: C.rule, cornerRadius: "5px", margin },
  );

/** From this many Members the count bar is one continuous bar: segments would be too thin to read. */
export const COUNT_BAR_MAX_SEGMENTS = 12;

/**
 * The count bar (SUC-77, designer 12277): one segment per Member who owes, the paid ones filled. Always
 * drawn from the count, never from ฿. From 13 Members it is one continuous bar of the same share.
 */
export function countBar(paid: number, count: number, look: { fill: string; track: string; height?: number; margin?: string } = { fill: C.navy, track: C.rule }): Flex {
  const height = `${look.height ?? 10}px`;
  const radius = `${(look.height ?? 10) / 2}px`;
  const margin = look.margin ?? "10px";
  if (count < 1 || count > COUNT_BAR_MAX_SEGMENTS) {
    const share = count > 0 ? paid / count : 0;
    return vbox(
      share > 0 ? [vbox([filler()], { width: `${Math.max(2, Math.min(100, Math.round(share * 100)))}%`, height, backgroundColor: look.fill, cornerRadius: radius })] : [filler()],
      { height, backgroundColor: look.track, cornerRadius: radius, margin },
    );
  }
  return hbox(
    Array.from({ length: count }, (_, i) => vbox([filler()], { flex: 1, height, backgroundColor: i < paid ? look.fill : look.track, cornerRadius: radius })),
    { spacing: "4px", margin },
  );
}

type ChipKind = "unpaid" | "wait" | "paid" | "owed";
/** Status pill: always a word; the colour only supports it. */
const CHIP: Record<ChipKind, { bg: string; fg: string; border: string }> = {
  unpaid: { bg: C.tomato, fg: C.navy, border: C.tomato },
  wait: { bg: C.white, fg: C.navy, border: C.navy },
  paid: { bg: C.navy, fg: C.white, border: C.navy },
  owed: { bg: C.sun, fg: C.navy, border: C.sun },
};
const chip = (label: string, kind: ChipKind): Flex =>
  hbox([text(label, { size: "13px", weight: "bold", color: CHIP[kind].fg, wrap: false, flex: 0 })], {
    flex: 0,
    backgroundColor: CHIP[kind].bg,
    borderWidth: "1px",
    borderColor: CHIP[kind].border,
    cornerRadius: "14px",
    paddingStart: "10px",
    paddingEnd: "10px",
    paddingTop: "3px",
    paddingBottom: "3px",
  });

/** Key on the left in muted, value bold on the right. */
const kv = (key: string, value: string, o: { margin?: string; size?: string } = {}): Flex =>
  hbox(
    [
      text(key, { color: C.muted, flex: 0, wrap: false }),
      text(value, { weight: "bold", align: "end", ...(o.size ? { size: o.size } : {}) }),
    ],
    { spacing: "md", ...(o.margin ? { margin: o.margin } : {}) },
  );
const kvList = (rows: Array<[string, string]>, firstMargin: string): Flex[] =>
  rows.flatMap(([key, value], i) => (i ? [sep("8px"), kv(key, value, { margin: "8px" })] : [kv(key, value, { margin: firstMargin })]));

const paidWords = (paid: number, count: number) => format(paid === count && count > 0 ? t().paidAll : t().paidCount, { paid, count });
/** "ภายใน 15 ม.ค." while open, "ครบกำหนด 15 ม.ค." once the day has passed. No "overdue" in a group. */
const dueWords = (dueDate: string, today: string) => format(dueDate < today ? t().duePassed : t().dueOpen, { date: formatDate(dueDate, botLocale()) });

// ---------------------------------------------------------------- A: pool card

/** A Pool log row in a 1:1 chat: the word tag, the title, the date and the amount, always positive; the direction gives the sign. */
export type PoolLogRow = {
  direction: "in" | "out";
  /** "นุ่น จ่ายรอบที่ 1", "ตั๋วสกายทรี". */
  title: string;
  /** "YYYY-MM-DD". */
  date: string;
  satang: Satang;
};

/**
 * A Pool log row as a group sees it (SUC-77): no Member name and no amount. The card writes the words
 * from these fields, so nothing else can ride in on a title.
 */
export type PoolLogRowGroup = { /** "YYYY-MM-DD". */ date: string } & (
  | { /** Payments of one Collection on one day: "จ่ายรอบที่ 2 · 1 คน". */ kind: "payment"; collectionNumber: number; payerCount: number }
  | { /** A Pool expense: the word "รายจ่าย" alone. Never its typed title, its category or its amount. */ kind: "expense" }
  | { /** An Advance paid back from the Pool wallet. No field for who got it. */ kind: "payBack" }
);

function groupRowView(row: PoolLogRowGroup): { direction: "in" | "out"; title: string; date: string } {
  const s = t().pool;
  if (row.kind === "expense") return { direction: "out", title: s.expenseRow, date: row.date };
  if (row.kind === "payBack") return { direction: "out", title: s.payBack, date: row.date };
  return { direction: "in", title: format(s.paidRow, { number: row.collectionNumber, count: row.payerCount }), date: row.date };
}

/** What the Pool wallet has collected, as one block. */
export type PoolCollect =
  | {
      /** Pre-trip: the open Collection with the earliest due date. */
      kind: "open";
      label: string;
      /** "YYYY-MM-DD". */
      dueDate: string;
      collectedSatang: Satang;
      targetSatang: Satang;
      paidCount: number;
      memberCount: number;
    }
  | {
      /** No Collection open: every Collection added up. */
      kind: "all";
      collectedSatang: Satang;
      targetSatang: Satang;
      paidCount: number;
      memberCount: number;
    }
  | { kind: "none" };

/** A Collection as a group card shows it: its label, due date and paid count. No amount field. */
export type GroupCollectionCount = { label: string; /** "YYYY-MM-DD". */ dueDate: string; paidCount: number; memberCount: number };

/** What a group sees of the Collections: paid counts, never an amount. */
export type PoolCollectGroup =
  | { /** Open Collections, earliest due first: the first is the head, the others are rows. Never empty. */ kind: "open"; collections: GroupCollectionCount[] }
  | { /** No Collection open: the latest one's count. */ kind: "all"; paidCount: number; memberCount: number }
  | { kind: "none" };

type PoolCardTrip = { name: string; /** The Trip's colour key ("tomato", "mix-200-sod"). */ themeKey: string };
/** A group (SUC-77): counts only. No field holds an amount, a Member's name or a typed expense title. */
export type PoolCardGroupInput = {
  audience: "group";
  trip: PoolCardTrip;
  collect: PoolCollectGroup;
  /** How many approved Pool expenses. No category and no amount (owner, SUC-77). */
  expenseCount: number;
  /** True while more was spent than collected. The card says so in words, never by how much. */
  isShort: boolean;
  /** Newest first; the first 5 show. */
  log: PoolLogRowGroup[];
  /** Bangkok today, "YYYY-MM-DD". */
  today: string;
  links: { /** S12 Pool log. */ log: string };
};
export type PoolCardUserInput = {
  audience: "user";
  trip: PoolCardTrip;
  /** Collected minus spent. Below zero is a Shortfall. */
  poolSatang: Satang;
  collect: PoolCollect;
  /** Approved Pool expenses by category (SUC-20). Absent or empty until Stage 2: "ยังไม่มีรายจ่าย". */
  spending?: Array<{ label: string; satang: Satang }>;
  /** Newest first; the first 5 show. */
  log: PoolLogRow[];
  /** Bangkok today, "YYYY-MM-DD". */
  today: string;
  links: { /** S12 Pool log. */ log: string };
};
export type PoolCardInput = PoolCardGroupInput | PoolCardUserInput;

type SpendRow = { label: string; satang: Satang; sub?: string; folded?: boolean };

/** Top 3 categories by amount, the rest folded into "อีก n หมวด" with their names under it. */
function spendRows(spending: Array<{ label: string; satang: Satang }>): { rows: SpendRow[]; total: Satang } {
  const sorted = spending.filter((c) => c.satang > 0).sort((a, b) => b.satang - a.satang);
  const rows: SpendRow[] = sorted.slice(0, 3).map((c) => ({ label: c.label, satang: c.satang }));
  const rest = sorted.slice(3);
  if (rest.length) {
    rows.push({
      label: format(t().pool.moreCategories, { count: rest.length }),
      satang: rest.reduce((sum, c) => sum + c.satang, 0),
      sub: rest.map((c) => c.label).join(", "),
      folded: true,
    });
  }
  return { rows, total: sorted.reduce((sum, c) => sum + c.satang, 0) };
}

function spendBlock(rows: SpendRow[]): Flex[] {
  // Percents of spent, by largest remainder, so they always add up to 100.
  const percents = splitSatang(100, rows.map((r) => r.satang));
  const max = Math.max(...rows.map((r) => r.satang));
  return rows.map((r, i) =>
    vbox(
      [
        hbox([
          vbox([text(r.label, { wrap: false }), ...(r.sub ? [text(r.sub, { size: "13px", color: C.muted, wrap: false })] : [])], { flex: 1 }),
          spans([span(formatBaht(r.satang), { weight: "bold" }), span(`  ${percents[i]}%`, { color: C.muted })], {
            align: "end",
            flex: 0,
            wrap: false,
          }),
        ]),
        vbox(
          [
            vbox([filler()], {
              width: `${Math.max(2, Math.round((r.satang / max) * 100))}%`,
              height: "8px",
              // The folded row is outlined, so it never reads as one category.
              ...(r.folded ? { borderWidth: "2px", borderColor: C.navy } : { backgroundColor: C.navy }),
            }),
          ],
          { height: "8px", backgroundColor: C.rule, margin: "4px" },
        ),
      ],
      { margin: "10px" },
    ),
  );
}

/** Pool log row: square word tag (เข้า solid sun, ออก navy outline), title and date, and in 1:1 the signed amount. */
function logRow(row: { direction: "in" | "out"; title: string; date: string }, satang: Satang | null): Flex {
  const s = t().pool;
  const isIn = row.direction === "in";
  return hbox(
    [
      vbox([text(isIn ? s.in : s.out, { size: "13px", weight: "bold", align: "center", wrap: false })], {
        width: "40px",
        flex: 0,
        paddingTop: "2px",
        paddingBottom: "2px",
        backgroundColor: isIn ? C.sun : C.white,
        borderWidth: "1px",
        borderColor: isIn ? C.sun : C.navy,
      }),
      // Up to 2 lines (SUC-67): on one, a long name beside the 1:1 amount was cut ("นุ่น จ่ายรอ…"). In 1:1 the
      // amount narrows the column, and a long name plus the no-break "จ่ายรอบที่ N" still lost its end: 3 there (SUC-83).
      vbox([text(row.title, { maxLines: satang === null ? 2 : 3 }), text(formatDate(row.date, botLocale()), { size: "13px", color: C.muted, wrap: false })], {
        flex: 1,
        paddingStart: "10px",
      }),
      ...(satang === null
        ? []
        : [text(formatBaht(isIn ? satang : -satang, { plus: true }), { weight: "bold", align: "end", flex: 0, wrap: false, gravity: "center" })]),
    ],
    { margin: "12px", alignItems: "center" },
  );
}

/**
 * A: the pool card ("กองกลาง"). In 1:1: the Pool wallet amount large on the Trip's colour, collected
 * against target, spending by category, the last 5 Pool log rows, and a button into the Pool log. Shows no
 * Balance. A group gets the count card instead (poolCardGroup).
 */
export function poolCard(input: PoolCardInput): LineMessage {
  if (input.audience === "group") return poolCardGroup(input);
  const s = t().pool;
  const colors = resolveTripColors(input.trip.themeKey);
  const shortfall = input.poolSatang < 0;
  const spend = spendRows(input.spending ?? []);
  const hasSpending = spend.rows.length > 0;
  const label = shortfall ? s.now : hasSpending ? s.left : s.nowCollecting;
  const log = input.log.slice(0, 5).map((row) => logRow(row, row.satang));
  const c = input.collect;

  const collectBlock: Flex[] =
    c.kind === "none"
      ? [...section(s.collect, null, !shortfall), text(s.collectNone, { color: C.muted, margin: "8px" })]
      : [
          ...section(s.collect, c.kind === "open" ? s.collectOpen : formatBaht(c.targetSatang), !shortfall),
          hbox(
            [
              text(c.kind === "open" ? c.label : s.collectAll, { flex: 1, wrap: false }),
              text(c.kind === "open" ? dueWords(c.dueDate, input.today) : s.collectDone, {
                size: "13px",
                color: C.muted,
                align: "end",
                flex: 0,
                wrap: false,
                gravity: "center",
              }),
            ],
            { margin: "10px" },
          ),
          bar(c.targetSatang > 0 ? c.collectedSatang / c.targetSatang : 0),
          hbox(
            [
              text(paidWords(c.paidCount, c.memberCount), { weight: "bold", flex: 0, wrap: false }),
              spans(
                [span(formatBaht(c.collectedSatang), { weight: "bold" }), span(format(s.ofTarget, { amount: formatBaht(c.targetSatang) }), { color: C.muted })],
                { size: "13px", align: "end", gravity: "center", wrap: false },
              ),
            ],
            { margin: "6px" },
          ),
        ];

  const contents: Flex[] = [
    ...(shortfall
      ? [
          hbox(
            [
              vbox([text("!", { size: "14px", weight: "bold", color: C.white, align: "center", wrap: false })], {
                width: "24px",
                height: "24px",
                flex: 0,
                backgroundColor: C.navy,
                justifyContent: "center",
              }),
              vbox(
                [
                  text(format(s.shortfallTitle, { amount: formatBaht(-input.poolSatang) }), {
                    size: "15px",
                    weight: "bold",
                  }),
                  text(s.shortfallBody, { size: "13px", margin: "2px" }),
                ],
                { paddingStart: "10px" },
              ),
            ],
            { backgroundColor: C.tomato, paddingAll: "12px", alignItems: "flex-start" },
          ),
        ]
      : []),
    ...collectBlock,
    ...section(s.spent, hasSpending ? formatBaht(spend.total) : null),
    ...(hasSpending ? spendBlock(spend.rows) : [text(s.noSpending, { color: C.muted, margin: "8px" })]),
    ...section(s.log, log.length ? format(s.logCount, { count: log.length }) : null),
    ...(log.length ? log : [text(s.logEmpty, { color: C.muted, margin: "8px" })]),
  ];

  const alt = [
    shortfall
      ? format(s.altShortfall, { amount: formatBaht(-input.poolSatang) })
      : format(s.altHead, { name: input.trip.name, label, amount: formatBaht(input.poolSatang) }),
    c.kind === "none"
      ? s.collectNone
      : format(s.altCollect, {
          label: c.kind === "open" ? c.label : s.collectAll,
          count: paidWords(c.paidCount, c.memberCount),
          collected: formatBaht(c.collectedSatang),
          target: formatBaht(c.targetSatang),
        }),
    hasSpending ? format(s.altSpent, { amount: formatBaht(spend.total) }) : s.noSpending,
  ].join(" · ");

  return flex(
    alt,
    bubble("mega", {
      header: head(input.trip.name, s.title, colors, [text(label, { size: "14px", color: colors.fg, margin: "12px" }), bigAmount(input.poolSatang, { color: colors.fg })]),
      body: body(contents),
      footer: foot(button(t().openInApp, input.links.log)),
    }),
  );
}

/**
 * A in a group (SUC-77, designer 12277): no Member name and no ฿ figure. The head names the open
 * Collection due first with "จ่ายแล้ว N จาก M คน" and the count bar; the body lists any other open
 * Collection by count, how many Pool expenses, and the last 5 Pool log rows in words.
 */
function poolCardGroup(input: PoolCardGroupInput): LineMessage {
  const s = t().pool;
  const colors = resolveTripColors(input.trip.themeKey);
  const c = input.collect;
  const hero = c.kind === "open" ? c.collections[0]! : null;
  const others = c.kind === "open" ? c.collections.slice(1) : [];
  // "จ่ายแล้ว 0 จาก 6 คน", not "nobody paid": paidCount counts Members paid in full, so 0 can hide part payments.
  const counts = hero ?? (c.kind === "all" ? c : null);
  const countWords = counts ? paidWords(counts.paidCount, counts.memberCount) : s.collectNone;
  const heroLabel = hero ? format(s.heroLabel, { collection: hero.label, due: dueWords(hero.dueDate, input.today) }) : c.kind === "all" ? format(s.heroDone, { label: s.collectAll, done: s.collectDone }) : null;
  const log = input.log.slice(0, 5).map((row) => logRow(groupRowView(row), null));
  const { expenseCount } = input;

  const contents: Flex[] = [
    ...(input.isShort
      ? [
          // A tomato rule on the left; the words carry the news, never an amount.
          hbox([
            vbox([filler()], { width: "4px", flex: 0, backgroundColor: C.tomato }),
            vbox([text(s.shortTitle, { size: "15px", weight: "bold" }), text(s.shortBody, { size: "13px", margin: "2px" })], { paddingStart: "10px" }),
          ]),
        ]
      : []),
    ...(others.length
      ? [
          ...section(s.collect, s.collectOpen, !input.isShort),
          ...others.map((o) => text(format(s.otherOpen, { collection: o.label, count: paidWords(o.paidCount, o.memberCount) }), { margin: "8px" })),
        ]
      : []),
    ...section(s.spent, expenseCount > 0 ? format(s.logCount, { count: expenseCount }) : null, !input.isShort && others.length === 0),
    ...(expenseCount > 0 ? [] : [text(s.noSpending, { color: C.muted, margin: "8px" })]),
    ...section(s.log, log.length ? format(s.logCount, { count: log.length }) : null),
    ...(log.length ? log : [text(s.logEmpty, { color: C.muted, margin: "8px" })]),
  ];

  const alt = [
    format(s.altGroupHead, { name: input.trip.name }),
    hero ? `${hero.label} ${countWords}` : c.kind === "all" ? `${s.collectAll} ${countWords}` : s.collectNone,
    input.isShort ? s.altShort : expenseCount > 0 ? format(s.altExpenses, { count: expenseCount }) : s.noSpending,
  ].join(" · ");

  return flex(
    alt,
    bubble("mega", {
      header: head(input.trip.name, s.title, colors, [
        ...(heroLabel ? [text(heroLabel, { size: "14px", color: colors.fg, margin: "12px" })] : []),
        text(countWords, { size: "26px", weight: "bold", color: colors.fg, margin: heroLabel ? "2px" : "12px" }),
        // On the Trip's colour: its text colour, on a track of that colour at 30% (SUC-63).
        ...(counts ? [countBar(counts.paidCount, counts.memberCount, { fill: colors.fg, track: overlay(colors.fg, 0.3, colors.bg), height: 12, margin: "12px" })] : []),
      ]),
      body: body(contents),
      footer: foot(button(t().openInApp, input.links.log)),
    }),
  );
}

// ---------------------------------------------------------------- B: status

export type StatusMemberState = "unpaid" | "rejected" | "waiting" | "paid";

/** One open Collection. Never what one Member owes or paid: only the shared amount, when it is shared. */
export type StatusCollection = {
  label: string;
  /** The amount every Member owes, only when it is the same for all; null shows "ยอดต่อคนไม่เท่ากัน". */
  perPersonSatang: Satang | null;
  /**
   * The Collection's total collected so far; shows once everyone has paid ("เก็บได้ ฿60,000"). Null hides
   * it: in a group where Members owe different amounts it could be one Member's own payment.
   */
  collectedSatang: Satang | null;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** Display names, in the order the app lists them. rejected = the latest Slip was not accepted. */
  members: Array<{
    name: string;
    state: StatusMemberState;
    /** True on the asker's own row in a 1:1 reply: they see their own rejected Slip. Ignored in a group. */
    isViewer?: boolean;
  }>;
  /** The latest confirmed Payment: who confirmed, whose, when (ISO timestamp). */
  latestConfirmation: { by: string; name: string; at: string } | null;
  /** S08 Collection detail. */
  url: string;
};

type StatusBase = {
  trip: { name: string; themeKey: string };
  /** For the "none open" card: the most recent Collection, if any. */
  lastCollection: { label: string; paidCount: number; memberCount: number } | null;
  /** Bangkok today, "YYYY-MM-DD". */
  today: string;
  links: { /** S06 Trip home, for the "none open" card. */ trip: string };
};
/**
 * An open Collection as a group sees it (SUC-77): the label, due date, "จ่ายแล้ว N จาก M คน" and how many
 * Slips wait for the Money holder. No names and no amount field.
 */
export type StatusCountCollection = GroupCollectionCount & {
  /** Slips sent and not yet confirmed: "รอคนถือเงินตรวจ 1 สลิป". */
  waitingCount: number;
  /** S08 Collection detail. */
  url: string;
};
/** A group: counts only (SUC-77). No Member name, no amount, no pendingApprovals. */
export type StatusGroupInput = StatusBase & {
  audience: "group";
  /** Open Collections; earliest due first, at most 12 show (one bubble each). */
  collections: StatusCountCollection[];
};
/** A 1:1 chat. pendingApprovals only when the asker is the current Money holder. */
export type StatusUserInput = StatusBase & {
  audience: "user";
  /** The Money holder's display name: "รอแพรตรวจ". */
  moneyHolderName: string;
  /** Open Collections; earliest due first, at most 12 show (one bubble each). */
  collections: StatusCollection[];
  pendingApprovals?: {
    /** Everything waiting in S14. The box shows only when this is above 0. */
    count: number;
    /** Whose Slips wait, by display name. */
    slipsFrom: string[];
    /** Pool expenses waiting too (Stage 2). */
    expenseCount?: number;
    /** S14 Approvals. */
    url: string;
  };
};
export type StatusReplyInput = StatusGroupInput | StatusUserInput;

const STATUS_ORDER: Array<{ state: StatusMemberState; chip: ChipKind }> = [
  { state: "unpaid", chip: "unpaid" },
  { state: "rejected", chip: "unpaid" },
  { state: "waiting", chip: "wait" },
  { state: "paid", chip: "paid" },
];

/**
 * Members grouped by state, in the fixed order. A rejected Slip shows as "สลิปไม่ผ่าน ส่งใหม่ได้" only in
 * 1:1: to the Money holder for everyone (ownQueue), and to any Member for their own row (isViewer).
 * Anywhere else it would tell people whose Slip was rejected, so it folds into ยังไม่จ่าย, in the
 * Members' own order.
 */
function statusGroups(c: StatusCollection, ownQueue: boolean) {
  const seesRejection = (m: StatusCollection["members"][number]) => ownQueue || m.isViewer === true;
  const shown = (m: StatusCollection["members"][number]): StatusMemberState =>
    m.state === "rejected" && !seesRejection(m) ? "unpaid" : m.state;
  return STATUS_ORDER.map((g) => ({ ...g, names: c.members.filter((m) => shown(m) === g.state).map((m) => m.name) })).filter(
    (g) => g.names.length,
  );
}

function statusLabel(state: StatusMemberState, holderName: string, ownQueue: boolean): string {
  const s = t().status;
  if (state === "waiting") return ownQueue ? s.waitingMine : format(s.waiting, { name: holderName });
  return s[state];
}

function statusBubble(
  c: StatusCollection,
  input: StatusUserInput,
  approvals: StatusUserInput["pendingApprovals"] | undefined,
): Flex {
  const s = t().status;
  const ownQueue = approvals !== undefined;
  const count = c.members.length;
  const paid = c.members.filter((m) => m.state === "paid").length;
  const allPaid = count > 0 && paid === count;
  const per = c.perPersonSatang === null ? s.perPersonVaries : format(s.perPerson, { amount: formatBaht(c.perPersonSatang) });
  const groups = statusGroups(c, ownQueue);
  const showBox = approvals !== undefined && approvals.count > 0;

  return bubble("mega", {
    header: head(input.trip.name, s.title, resolveTripColors(input.trip.themeKey)),
    body: body([
      ...(showBox
        ? [
            vbox(
              [
                text(format(s.approvals, { count: approvals.count }), { size: "16px", weight: "bold" }),
                text(
                  approvals.expenseCount
                    ? format(s.approvalsMixed, { slips: approvals.slipsFrom.length, expenses: approvals.expenseCount })
                    : format(s.approvalsSlips, { names: approvals.slipsFrom.join(", ") }),
                  { size: "13px", color: C.muted, margin: "2px" },
                ),
                { ...button(t().openInApp, approvals.url), margin: "10px" },
              ],
              { borderWidth: "2px", borderColor: C.navy, paddingAll: "12px" },
            ),
          ]
        : []),
      hbox(
        [
          text(c.label, { size: "15px", weight: "bold", flex: 1 }),
          text(per, { size: "13px", color: C.muted, align: "end", flex: 0, wrap: false, gravity: "center" }),
        ],
        showBox ? { margin: "16px" } : {},
      ),
      text(allPaid && c.collectedSatang !== null ? format(s.collected, { amount: formatBaht(c.collectedSatang) }) : dueWords(c.dueDate, input.today), {
        size: "13px",
        color: C.muted,
        margin: "2px",
      }),
      bar(count ? paid / count : 0),
      text(paidWords(paid, count), { weight: "bold", margin: "6px" }),
      ...(c.latestConfirmation
        ? [
            text(
              format(s.latest, {
                by: c.latestConfirmation.by,
                name: c.latestConfirmation.name,
                time: formatTime(c.latestConfirmation.at, input.today, botLocale()),
              }),
              { size: "13px", color: C.muted, margin: "2px" },
            ),
          ]
        : []),
      ...groups.flatMap((g) => [
        sep("14px"),
        hbox([chip(format(s.groupCount, { label: statusLabel(g.state, input.moneyHolderName, ownQueue), count: g.names.length }), g.chip), filler()], {
          margin: "12px",
        }),
        // Names wrap as plain text: no @mentions, no "late" labels on people.
        text(g.names.join(", "), { size: "15px", margin: "6px" }),
      ]),
    ]),
    // With the approvals box on top, the footer steps down to a link so there is one primary button.
    footer: foot(showBox ? linkButton(s.openCollection, c.url) : button(t().openInApp, c.url)),
  });
}

function statusAlt(c: StatusCollection, input: StatusUserInput, ownQueue: boolean): string {
  const s = t().status;
  const paid = c.members.filter((m) => m.state === "paid").length;
  const per = c.perPersonSatang === null ? s.perPersonVaries : format(s.perPerson, { amount: formatBaht(c.perPersonSatang) });
  const parts = [format(s.alt, { label: c.label, per, due: dueWords(c.dueDate, input.today), count: paidWords(paid, c.members.length) })];
  if (c.latestConfirmation) {
    parts.push(
      format(s.altLatest, {
        by: c.latestConfirmation.by,
        name: c.latestConfirmation.name,
        time: formatTime(c.latestConfirmation.at, input.today, botLocale()),
      }),
    );
  }
  for (const g of statusGroups(c, ownQueue)) parts.push(`${statusLabel(g.state, input.moneyHolderName, ownQueue)} ${g.names.join(", ")}`);
  return parts.join(" · ");
}

/** A Collection in a group: the paid count and its bar, the Slips waiting, and the button to who paid. */
function statusCountBubble(c: StatusCountCollection, input: StatusGroupInput): Flex {
  const s = t().status;
  return bubble("mega", {
    header: head(input.trip.name, s.title, resolveTripColors(input.trip.themeKey)),
    body: body([
      text(c.label, { size: "15px", weight: "bold" }),
      text(dueWords(c.dueDate, input.today), { size: "13px", color: C.muted, margin: "2px" }),
      text(paidWords(c.paidCount, c.memberCount), { weight: "bold", margin: "10px" }),
      countBar(c.paidCount, c.memberCount, { fill: C.navy, track: C.rule, margin: "6px" }),
      ...(c.waitingCount > 0 ? [text(format(s.waitingSlips, { count: c.waitingCount }), { size: "13px", color: C.muted, margin: "6px" })] : []),
    ]),
    footer: foot(button(s.namesInApp, c.url)),
  });
}

const statusCountAlt = (c: StatusCountCollection, input: StatusGroupInput): string =>
  [
    format(t().status.altCount, { label: c.label, due: dueWords(c.dueDate, input.today), count: paidWords(c.paidCount, c.memberCount) }),
    ...(c.waitingCount > 0 ? [format(t().status.waitingSlips, { count: c.waitingCount })] : []),
  ].join(" · ");

/**
 * B: status ("ใครจ่ายแล้ว" / "สถานะ"). One bubble per open Collection (a carousel when more than one). In
 * 1:1: members grouped ยังไม่จ่าย / รอ…ตรวจ / จ่ายแล้ว with counts; the Money holder (pendingApprovals set)
 * also sees "สลิปไม่ผ่าน ส่งใหม่ได้" for everyone and the "N รออนุมัติ" box; any other Member sees it on
 * their own row only (isViewer). No Balance anywhere. A group gets each Collection's paid count only (SUC-77).
 */
export function statusReply(input: StatusReplyInput): LineMessage {
  const s = t().status;
  const approvals = input.audience === "user" ? input.pendingApprovals : undefined;
  const ownQueue = approvals !== undefined;
  const open = (
    input.audience === "group"
      ? input.collections.map((c) => ({
          dueDate: c.dueDate,
          bubble: () => statusCountBubble(c, input),
          alt: () => statusCountAlt(c, input),
        }))
      : input.collections.map((c) => ({
          dueDate: c.dueDate,
          bubble: (a: typeof approvals) => statusBubble(c, input, a),
          alt: () => statusAlt(c, input, ownQueue),
        }))
  )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 12);

  if (open.length === 0) {
    const last = input.lastCollection;
    return flex(
      last
        ? [s.altNone, format(s.altLast, { label: last.label, count: paidWords(last.paidCount, last.memberCount) })].join(" · ")
        : s.altNone,
      bubble("kilo", {
        header: head(input.trip.name, s.title, resolveTripColors(input.trip.themeKey)),
        body: body([
          text(s.none, { size: "15px", weight: "bold" }),
          ...(last
            ? kvList(
                [
                  [s.last, last.label],
                  [s.lastPaid, format(s.lastPaidValue, { paid: last.paidCount, count: last.memberCount })],
                ],
                "12px",
              )
            : []),
        ]),
        footer: foot(button(t().openInApp, input.links.trip)),
      }),
    );
  }

  const alt = [
    ...(approvals && approvals.count > 0 ? [format(s.altApprovals, { count: approvals.count })] : []),
    ...(open.length > 1 ? [format(s.altMany, { count: open.length })] : []),
    ...open.map((c) => c.alt()),
  ].join(" · ");

  // The approvals box sits on the first bubble only: it is about the Money holder's queue, not one Collection.
  const bubbles = open.map((c, i) => c.bubble(i === 0 ? approvals : approvals && { ...approvals, count: 0 }));
  return flex(alt, bubbles.length === 1 ? bubbles[0]! : { type: "carousel", contents: bubbles });
}

// ---------------------------------------------------------------- C: Balance

/** A group: no amount field at all. The button opens /me, the Balance of whoever taps. */
export type BalanceGroupInput = {
  audience: "group";
  links: { /** LIFF /t/{tripId}/me. */ me: string };
};

/** The sender's Balance and how it adds up (from SUC-24). Every amount in satang. */
export type BalanceFigures = {
  /** Paid in + Advances + Side expenses − share + Settlement transfers. Above 0: ได้คืน; below: ต้องจ่าย; 0: เคลียร์แล้ว. */
  satang: Satang;
  /** "YYYY-MM-DD": the day the figures are from. */
  asOf: string;
  paidInSatang: Satang;
  /** Pool expenses this Member paid with their own money (approved Advances), less what was paid back early. */
  advancesSatang: Satang;
  /** Side expenses this Member paid, less their own share: what the others owe them. */
  sideExpensesSatang: Satang;
  /** Their share of costs, as a positive amount; shown with a minus. */
  shareSatang: Satang;
  /** Settlement transfers, signed: + what they sent, − what they received. 0 before Settlement. */
  settlementSatang: Satang;
  /** "YYYY-MM-DD" once their Settlement is complete, else null. */
  settledOn: string | null;
};

/** A 1:1 chat: the sender's own figures. */
export type BalanceUserInput = {
  audience: "user";
  trip: { name: string; themeKey: string };
  /** The sender's display name: the title says whose Balance it is. */
  memberName: string;
  /** Null until the Trip has a Pool expense (Stage 1): the card shows what they paid in instead. */
  balance: BalanceFigures | null;
  /** Used when balance is null: what they paid in so far. */
  paidInSatang: Satang;
  /** Used when balance is null: their Collections, each with its amount for them. */
  collections: Array<{
    label: string;
    /** "YYYY-MM-DD". */
    dueDate: string;
    /**
     * rejected = their latest Slip for it was not accepted; it still counts as unpaid.
     * waiting = a Slip was sent and the Money holder has not confirmed it yet (the app's "waiting"): not asked to pay.
     */
    state: "paid" | "unpaid" | "rejected" | "waiting";
    satang: Satang;
  }>;
  links: {
    /** S16, this Member's Balance. */
    member: string;
    /** S09 Pay for their next unpaid Collection; the footer button when balance is null. */
    pay?: string;
    /** S10 for their rejected Slip, where the reason is. The footer button when a Collection is rejected. */
    slip?: string;
  };
};
export type BalanceReplyInput = BalanceGroupInput | BalanceUserInput;

function balanceGroup(input: BalanceGroupInput): LineMessage {
  const s = t().balance;
  return flex(
    s.groupAlt,
    bubble("kilo", {
      body: vbox(
        [
          text(s.groupTitle, { size: "16px", weight: "bold" }),
          text(s.groupBody, { margin: "10px" }),
          text(s.groupHint, { size: "13px", color: C.muted, margin: "4px" }),
        ],
        { paddingAll: "16px", paddingBottom: "8px" },
      ),
      footer: foot(button(t().openInApp, input.links.me)),
    }),
  );
}

function balancePre(input: BalanceUserInput): LineMessage {
  const s = t().balance;
  const unpaid = input.collections.filter((c) => c.state === "unpaid");
  const rejected = input.collections.filter((c) => c.state === "rejected");
  const waiting = input.collections.filter((c) => c.state === "waiting");
  const chipLabel = (c: BalanceUserInput["collections"][number]): string => {
    switch (c.state) {
      case "paid":
        return s.collectionPaid;
      case "rejected":
        return s.collectionRejected;
      case "waiting":
        return s.collectionWaiting;
      case "unpaid":
        return format(s.collectionOwes, { amount: formatBaht(c.satang) });
    }
  };
  const chipKind = (c: BalanceUserInput["collections"][number]): ChipKind =>
    c.state === "paid" ? "paid" : c.state === "waiting" ? "wait" : "unpaid";
  // Paid and waiting have nothing left to do by a date, so no due line.
  const showDue = (c: BalanceUserInput["collections"][number]) => c.state === "unpaid" || c.state === "rejected";
  const rows = input.collections.flatMap((c, i) => [
    ...(i ? [sep("8px")] : []),
    hbox(
      [
        vbox([text(c.label), ...(showDue(c) ? [text(format(t().dueOpen, { date: formatDate(c.dueDate, botLocale()) }), { size: "13px", color: C.muted })] : [])], {
          flex: 1,
        }),
        // The reason never shows here: it lives in the app (S10), behind the footer button.
        chip(chipLabel(c), chipKind(c)),
      ],
      { margin: i ? "8px" : "10px", alignItems: "center", spacing: "md" },
    ),
  ]);
  const alt = [
    format(s.altPre, { name: input.memberName, trip: input.trip.name, amount: formatBaht(input.paidInSatang) }),
    ...rejected.map((c) => format(s.altPreRejected, { label: c.label })),
    ...waiting.map((c) => format(s.altPreWaiting, { label: c.label })),
    ...unpaid.map((c) => format(s.altPreOwes, { label: c.label, amount: formatBaht(c.satang), date: formatDate(c.dueDate, botLocale()) })),
  ].join(" · ");
  // One primary: the rejected Slip first (S10, where they can see why and send again), else Pay, else the app.
  // With a rejected Slip on top, Pay for another unpaid Collection steps down to a link.
  const footer =
    input.links.slip && rejected.length
      ? [button(s.viewSlip, input.links.slip), ...(input.links.pay && unpaid.length ? [linkButton(s.pay, input.links.pay)] : [])]
      : [input.links.pay && unpaid.length ? button(s.pay, input.links.pay) : button(t().openInApp, input.links.member)];
  return flex(
    alt,
    bubble("kilo", {
      header: head(input.trip.name, format(s.title, { name: input.memberName }), resolveTripColors(input.trip.themeKey)),
      body: body([
        text(s.paidInSoFar, { size: "13px", color: C.muted }),
        bigAmount(input.paidInSatang, { big: "36px", cur: "20px" }),
        text(s.noExpenses, { size: "13px", color: C.muted, margin: "4px" }),
        ...(rows.length ? [rule2("14px"), ...rows] : []),
      ]),
      footer: foot(...footer),
    }),
  );
}

function balanceUser(input: BalanceUserInput, b: BalanceFigures): LineMessage {
  const s = t().balance;
  const word = b.satang < 0 ? s.owe : b.satang > 0 ? s.owed : s.clear;
  const kind: ChipKind = b.satang < 0 ? "unpaid" : b.satang > 0 ? "owed" : "paid";
  const plus = (satang: Satang) => formatBaht(satang, { plus: true });
  const rows: Array<[string, string]> = [
    [s.paidIn, plus(b.paidInSatang)],
    ...(b.advancesSatang ? [[s.advances, plus(b.advancesSatang)] as [string, string]] : []),
    ...(b.sideExpensesSatang ? [[s.sideExpenses, plus(b.sideExpensesSatang)] as [string, string]] : []),
    [format(s.share, { name: input.memberName }), plus(-b.shareSatang)],
    ...(b.settlementSatang ? [[s.settlement, plus(b.settlementSatang)] as [string, string]] : []),
  ];
  const sub = b.settledOn ? format(s.settledOn, { date: formatDate(b.settledOn, botLocale()) }) : format(s.asOf, { date: formatDate(b.asOf, botLocale()) });
  const alt =
    b.satang === 0
      ? `${format(s.altClear, { name: input.memberName, trip: input.trip.name })} (${sub})`
      : format(s.alt, {
          name: input.memberName,
          trip: input.trip.name,
          amount: plus(b.satang),
          word,
          rows: rows.map(([k, v]) => `${k} ${v}`).join(" · "),
        });
  return flex(
    alt,
    bubble("kilo", {
      header: head(input.trip.name, format(s.title, { name: input.memberName }), resolveTripColors(input.trip.themeKey)),
      body: body([
        hbox([{ ...bigAmount(b.satang, { big: "36px", cur: "20px", plus: true }), flex: 0 }, vbox([chip(word, kind)], { flex: 0, justifyContent: "center", paddingStart: "10px" }), filler()], {
          alignItems: "center",
        }),
        text(sub, { size: "13px", color: C.muted, margin: "4px" }),
        rule2("14px"),
        ...kvList(rows, "10px"),
        sep("8px"),
        kv(s.total, plus(b.satang), { margin: "8px", size: "15px" }),
      ]),
      footer: foot(button(t().openInApp, input.links.member)),
    }),
  );
}

/**
 * C: Balance ("ยอดของฉัน"). In a 1:1 chat, the sender's own Balance, signed, with ได้คืน / ต้องจ่าย /
 * เคลียร์แล้ว and how it adds up; before any Pool expense, what they paid in and their Collections.
 * In a group, never an amount: a short reply and a "เปิดในแอป" button.
 */
export function balanceReply(input: BalanceReplyInput): LineMessage {
  if (input.audience === "group") return balanceGroup(input);
  return input.balance === null ? balancePre(input) : balanceUser(input, input.balance);
}
