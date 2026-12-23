/**
 * Trip colours (SUC-34). A Trip is a poster in one colour: 36 themes in 6 families, or any colour from
 * the mixer (hue × สด/พาสเทล/เข้ม). Every theme is four fixed colours, the same in light and dark
 * (a Trip's poster, tile and LINE card look the same everywhere):
 *   bg  the field
 *   fg  text on it: navy or cream, whichever contrasts more; always ≥ 4.5:1 on bg
 *   mg  the giant place code (display size, so large-text 3:1 applies)
 *   ac  accent discs and the primary button's offset block (decorative)
 * Source: docs/design/ui-v1.html (LOOK_TH, thv(), TONES). The rule is written up in docs/design/system/README.md.
 *
 * Store and pass a palette key, never a colour: a theme id ("mint") or a mixer key ("mix-200-sod").
 * resolveTripColors() maps the key to colours computed here, so no colour string from data ever
 * reaches a CSS variable or style attribute.
 */
/** A Trip's four colours: field, text on it, accent discs and button shadow, the giant code. */
export type TripColors = {
  bg: string;
  fg: string;
  ac: string;
  mg: string;
};

const NAVY = "#0A0F2C";
const CREAM = "#F4EFE6";
const SUN = "#FFD84D";
const TOMATO = "#FF5A3C";
const COBALT = "#1F4BFF";
const PINK = "#FF9EC7";
const MINT = "#3ED6A6";

/** WCAG 2 relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const x = parseInt(hex.slice(i, i + 2), 16) / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** HSL (degrees, percent, percent) to #RRGGBB. */
export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

/** Text on a Trip colour must reach this (WCAG AA body text). */
export const MIN_TEXT_CONTRAST = 4.5;
/** The giant code is display-size type: WCAG AA large text. */
export const MIN_CODE_CONTRAST = 3;

const betterText = (bg: string) => (contrastRatio(bg, NAVY) >= contrastRatio(bg, CREAM) ? NAVY : CREAM);

/**
 * Picks fg, mg and ac for a background (ui-v1's thv()), with one addition: if neither navy nor cream
 * reaches 4.5:1, the background's lightness moves away from the text colour in 0.5% steps until it does.
 * ui-v1 left a few mid-tone reds, teals, blues and purples at 4.1–4.5:1.
 */
export function themeFromBackground(background: string): TripColors {
  let bg = background.toUpperCase();
  let fg = betterText(bg);
  if (contrastRatio(bg, fg) < MIN_TEXT_CONTRAST) {
    const [h, s, l0] = hexToHsl(bg);
    const step = fg === NAVY ? 0.5 : -0.5; // navy text: lighten the field; cream text: darken it
    for (let l = l0 + step; l >= 0 && l <= 100; l += step) {
      bg = hslToHex(h, s, l);
      if (contrastRatio(bg, fg) >= MIN_TEXT_CONTRAST) break;
    }
  }
  fg = betterText(bg);
  const mgCandidates = fg === CREAM ? [SUN, PINK, CREAM] : [COBALT, TOMATO, NAVY];
  const mg = mgCandidates.find((c) => contrastRatio(bg, c) >= MIN_CODE_CONTRAST) ?? fg;
  const ac = [SUN, TOMATO, COBALT, PINK, MINT]
    .filter((c) => c !== mg)
    .sort((a, b) => contrastRatio(bg, b) - contrastRatio(bg, a))[0] ?? SUN;
  return { bg, fg, ac, mg };
}

/**
 * The main button on a Trip's own colour: the field's text colour as a solid block, with the opposite of
 * the two text colours on it (cream on navy, or navy on cream), so it stands out on every Trip colour.
 */
export function buttonOnTrip(colors: TripColors): { bg: string; text: string } {
  return { bg: colors.fg, text: colors.fg === NAVY ? CREAM : NAVY };
}

export type ThemeFamily = "red" | "yellow" | "green" | "blue" | "pink" | "neutral";

export type TripTheme = {
  id: TripThemeId;
  family: ThemeFamily;
  colors: TripColors;
};

/** The six families, in picker order. */
export const THEME_FAMILIES: ReadonlyArray<ThemeFamily> = ["red", "yellow", "green", "blue", "pink", "neutral"];

// Twelve themes are hand-set in ui-v1 (their CSS classes); the rest come from themeFromBackground().
const set = (bg: string, fg: string, ac: string, mg: string): TripColors => ({ bg, fg, ac, mg });

const RAW = [
  ["tomato", "red", set(TOMATO, NAVY, SUN, NAVY)],
  ["tangerine", "red", set("#FF8A1F", NAVY, COBALT, NAVY)],
  ["coral", "red", "#FF7A6B"],
  ["scarlet", "red", "#E8202A"],
  ["brick", "red", "#A8361F"],
  ["peach", "red", "#FFB38A"],
  ["sun", "yellow", set(SUN, NAVY, TOMATO, COBALT)],
  ["lime", "yellow", set("#C6F432", NAVY, COBALT, NAVY)],
  ["mustard", "yellow", "#E3A812"],
  ["butter", "yellow", "#FFE89A"],
  ["olive", "yellow", "#5E6A12"],
  ["cocoa", "yellow", "#5A3A22"],
  ["mint", "green", set(MINT, NAVY, COBALT, NAVY)],
  ["forest", "green", set("#0F6B47", CREAM, SUN, SUN)],
  ["emerald", "green", "#00A36C"],
  ["sage", "green", "#A9C8A0"],
  ["teal", "green", "#0E7C7B"],
  ["seafoam", "green", "#9FE7D3"],
  ["cobalt", "blue", set(COBALT, "#FFFFFF", SUN, SUN)],
  ["navy", "blue", set(NAVY, CREAM, TOMATO, SUN)],
  ["sky", "blue", set("#8FD3FF", NAVY, TOMATO, COBALT)],
  ["ocean", "blue", "#0B5FA5"],
  ["turquoise", "blue", "#22C3D6"],
  ["ice", "blue", "#CFE9FF"],
  ["pink", "pink", set(PINK, NAVY, COBALT, NAVY)],
  ["grape", "pink", set("#6A3FD8", CREAM, PINK, SUN)],
  ["berry", "pink", set("#B3123F", CREAM, SUN, PINK)],
  ["magenta", "pink", "#E0218A"],
  ["lilac", "pink", "#C9B3FF"],
  ["blush", "pink", "#FFD3DE"],
  ["ink", "neutral", "#111111"],
  ["charcoal", "neutral", "#3A3D46"],
  ["stone", "neutral", "#B9B2A5"],
  ["sand", "neutral", "#E6D3B3"],
  ["silver", "neutral", "#D7DCE3"],
  ["cream", "neutral", "#FFFDF7"],
] as const satisfies ReadonlyArray<readonly [id: string, family: ThemeFamily, colors: TripColors | string]>;

/** All 36 Trip themes, in picker order (6 families × 6). */
export const TRIP_THEMES: ReadonlyArray<TripTheme> = RAW.map(([id, family, colors]) => ({
  id,
  family,
  colors: typeof colors === "string" ? themeFromBackground(colors) : colors,
}));

export type TripThemeId = (typeof RAW)[number][0];

const BY_ID = new Map<string, TripTheme>(TRIP_THEMES.map((t) => [t.id, t]));

/** A theme by id; falls back to tomato for unknown ids (e.g. one removed later). */
export function getTripTheme(id: string): TripTheme {
  return BY_ID.get(id) ?? (BY_ID.get("tomato") as TripTheme);
}

/** The mixer's three tones: saturation and lightness per tone, from ui-v1. */
export const TONES = {
  sod: { s: 90, l: 55 },
  pastel: { s: 85, l: 82 },
  khem: { s: 70, l: 28 },
} as const;

export type Tone = keyof typeof TONES;

/** Any colour from the mixer: a hue (0–359) in one of three tones, with fg/ac/mg picked for contrast. */
export function mixTheme(hue: number, tone: Tone): TripColors {
  const { s, l } = TONES[tone];
  const h = ((Math.round(hue) % 360) + 360) % 360;
  return themeFromBackground(hslToHex(h, s, l));
}

/** A stored Trip colour: a theme id, or a mixer key `mix-<hue 0–359>-<tone>`. */
export type TripThemeKey = TripThemeId | `mix-${number}-${Tone}`;

const MIX_KEY = /^mix-(\d{1,3})-(sod|pastel|khem)$/;

/** The key to store for a mixer colour. */
export function mixKey(hue: number, tone: Tone): TripThemeKey {
  const h = ((Math.round(hue) % 360) + 360) % 360;
  return `mix-${h}-${tone}`;
}

/** True when a stored string is a key this code knows. */
export function isTripThemeKey(key: string): key is TripThemeKey {
  if (BY_ID.has(key)) return true;
  const match = MIX_KEY.exec(key);
  return match !== null && Number(match[1]) < 360;
}

/**
 * Colours for a stored key. Unknown or malformed keys fall back to tomato, so whatever is in the
 * database, only colours computed in this file are ever rendered.
 */
export function resolveTripColors(key: string): TripColors {
  const theme = BY_ID.get(key);
  if (theme) return theme.colors;
  const match = MIX_KEY.exec(key);
  if (match && Number(match[1]) < 360) return mixTheme(Number(match[1]), match[2] as Tone);
  return getTripTheme("tomato").colors;
}

/** Non-text parts on a Trip colour (focus ring, icons) must reach this (WCAG 1.4.11). */
export const MIN_UI_CONTRAST = 3;

/** A #RRGGBB colour laid over another at `alpha` (0–1), as the browser composites it in sRGB. */
export function overlay(top: string, alpha: number, under: string): string {
  const channel = (i: number) => {
    const value = parseInt(top.slice(i, i + 2), 16) * alpha + parseInt(under.slice(i, i + 2), 16) * (1 - alpha);
    return Math.round(value).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`.toUpperCase();
}

/**
 * The Trip switcher's glass lens on the Trip home hero (S06): a white tint over light Trip colours and
 * a navy smoke over dark ones, so the lens pushes the field away from the text colour instead of toward
 * it, and the Trip name on it stays at least 4.5:1 (C-5; trip-theme.test.ts checks every colour). The
 * lens sits on the plain field: the hero keeps it clear of the accent disc.
 */
export function switcherLens(colors: TripColors): { tint: string; alpha: number } {
  return colors.fg === NAVY ? { tint: "#FFFFFF", alpha: 0.3 } : { tint: NAVY, alpha: 0.16 };
}
