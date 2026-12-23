import { describe, expect, it } from "vitest";
import {
  MIN_CODE_CONTRAST,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  THEME_FAMILIES,
  TONES,
  TRIP_THEMES,
  buttonOnTrip,
  contrastRatio,
  getTripTheme,
  hslToHex,
  isTripThemeKey,
  mixKey,
  mixTheme,
  overlay,
  resolveTripColors,
  switcherLens,
  themeFromBackground,
  type Tone,
  type TripColors,
} from "./trip-theme";

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // tokens.json: ink on surface is 16:1
    expect(contrastRatio("#0A0F2C", "#F4EFE6")).toBeGreaterThan(16);
  });
});

describe("TRIP_THEMES", () => {
  it("has 36 themes, 6 in each of 6 families, with unique ids", () => {
    expect(TRIP_THEMES).toHaveLength(36);
    expect(new Set(TRIP_THEMES.map((t) => t.id)).size).toBe(36);
    for (const family of THEME_FAMILIES) {
      expect(TRIP_THEMES.filter((t) => t.family === family)).toHaveLength(6);
    }
  });

  it.each(TRIP_THEMES.map((t) => [t.id, t] as const))("%s: text ≥ 4.5:1 and code ≥ 3:1 on its colour", (_id, theme) => {
    const { bg, fg, mg } = theme.colors;
    expect(contrastRatio(bg, fg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio(bg, mg)).toBeGreaterThanOrEqual(MIN_CODE_CONTRAST);
  });

  it.each(TRIP_THEMES.map((t) => [t.id, t] as const))("%s: the main button stands out on it, and its words on the button", (_id, theme) => {
    const button = buttonOnTrip(theme.colors);
    expect(contrastRatio(theme.colors.bg, button.bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio(button.bg, button.text)).toBeGreaterThan(15);
  });

  it("falls back to tomato for an unknown id", () => {
    expect(getTripTheme("nope").id).toBe("tomato");
    expect(getTripTheme("forest").colors.bg).toBe("#0F6B47");
  });
});

describe("mixTheme", () => {
  const tones = Object.keys(TONES) as Tone[];
  it.each(tones)("%s: every hue gives text ≥ 4.5:1 and code ≥ 3:1", (tone) => {
    for (let hue = 0; hue < 360; hue++) {
      const { bg, fg, mg, ac } = mixTheme(hue, tone);
      const where = `hue ${hue} ${tone} ${bg}`;
      expect(contrastRatio(bg, fg), where).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(bg, mg), where).toBeGreaterThanOrEqual(MIN_CODE_CONTRAST);
      expect(ac, where).not.toBe(mg);
    }
  });

  it("keeps the ui-v1 colour when it already passes", () => {
    expect(mixTheme(200, "pastel").bg).toBe(hslToHex(200, 85, 82));
  });

  it("wraps hues outside 0–359", () => {
    expect(mixTheme(-160, "sod")).toEqual(mixTheme(200, "sod"));
  });
});

describe("themeFromBackground", () => {
  it("picks navy text on light colours and cream on dark ones", () => {
    expect(themeFromBackground("#FFE89A").fg).toBe("#0A0F2C");
    expect(themeFromBackground("#111111").fg).toBe("#F4EFE6");
  });
});

describe("resolveTripColors", () => {
  it("maps theme ids and mixer keys to colours computed in code", () => {
    expect(resolveTripColors("mint")).toEqual(getTripTheme("mint").colors);
    expect(resolveTripColors(mixKey(200, "sod"))).toEqual(mixTheme(200, "sod"));
    expect(mixKey(-160, "khem")).toBe("mix-200-khem");
  });

  it.each(["#ff0000", "red; background:url(x)", "mix-400-sod", "mix-20-neon", "", "MINT"])(
    "never passes a stored string through: %j falls back to tomato",
    (key) => {
      expect(isTripThemeKey(key)).toBe(false);
      expect(resolveTripColors(key)).toEqual(getTripTheme("tomato").colors);
    },
  );
});

/** Every colour a Trip can have: the 36 themes and every mixer hue in every tone. */
const EVERY_TRIP_COLOUR: Array<[string, TripColors]> = [
  ...TRIP_THEMES.map((t) => [t.id, t.colors] as [string, TripColors]),
  ...(Object.keys(TONES) as Tone[]).flatMap((tone) =>
    Array.from({ length: 360 }, (_, hue) => [mixKey(hue, tone), mixTheme(hue, tone)] as [string, TripColors]),
  ),
];

describe("controls on a Trip colour (S06 hero header)", () => {
  // The Trip colours are the same in light and dark mode, so one pass covers both.
  it("the focus ring (.tp-on-trip sets --focus to fg) and the gear on its field-coloured plate are ≥ 3:1", () => {
    // Both are fg drawn on bg: the ring 3px out on the field, the gear and its inset ring on a plate of the
    // field that sits over the accent disc.
    for (const [key, { bg, fg }] of EVERY_TRIP_COLOUR) {
      expect(contrastRatio(fg, bg), key).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
    }
  });

  it("the Trip name on the switcher's lens stays ≥ 4.5:1", () => {
    for (const [key, colors] of EVERY_TRIP_COLOUR) {
      const { tint, alpha } = switcherLens(colors);
      const lens = overlay(tint, alpha, colors.bg);
      expect(contrastRatio(colors.fg, lens), key).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });
});

describe("overlay", () => {
  it("composites in sRGB", () => {
    expect(overlay("#FFFFFF", 0.5, "#000000")).toBe("#808080");
    expect(overlay("#0A0F2C", 1, "#FFFFFF")).toBe("#0A0F2C");
    expect(overlay("#0A0F2C", 0, "#FFFFFF")).toBe("#FFFFFF");
  });
});

describe("TabBar lens (tp-glass--dense, 82% surface-raised)", () => {
  // Worst case is the backdrop furthest from the lens: pure black under Paper, pure white under Night.
  it("keeps the 13px labels ≥ 4.5:1 whatever scrolls under it", () => {
    const paper = overlay("#FFFFFF", 0.82, "#000000");
    const night = overlay("#161C3F", 0.82, "#FFFFFF");
    expect(contrastRatio("#0A0F2C", paper)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio("#F4EFE6", night)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });
});
