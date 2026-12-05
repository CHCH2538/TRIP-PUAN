/**
 * The destination search on Create trip (SUC-68): airports from the bundled OurAirports list
 * (src/domain/airports.json, built by scripts/make-airports.mjs), with Thai names joined from the trip
 * code table. Runs in the browser only; nothing is sent anywhere.
 */
import { AIRPORT_NAMES, COUNTRY_NAMES, PLACES } from "./trip-code";

/** [IATA code, English city, English airport name, country code, 1 large / 0 medium]. */
export type AirportRow = [code: string, city: string, name: string, country: string, large: number];
export type AirportList = { countries: Readonly<Record<string, string>>; airports: ReadonlyArray<AirportRow> };

/**
 * One result row. `label` is line 1 ("โอซาก้า, ญี่ปุ่น", the text a pick puts in the field). `airport`
 * is the Thai airport name ("คันไซ") on a Thai row, or the full English name on an English one.
 */
export type PlaceMatch = { code: string; label: string; airport: string; thai: boolean };

type Kind = "place" | "airport" | "country" | "code";
type Name = { key: string; kind: Kind; place?: string };
type Entry = {
  code: string;
  large: boolean;
  /** Position of the trip code table's place this airport serves; unknown places rank after. */
  rank: number;
  /** The airport the table names for its place (KIX for Osaka, not ITM). */
  main: boolean;
  latin: { city: string; country: string; airport: string; names: Name[] };
  thai: { city: string; country: string | null; airport: string; names: Name[] } | null;
};
export type PlaceIndex = ReadonlyArray<Entry>;

const ROWS = 5;
const THAI = /[฀-๿]/;
/** Thai tone marks, mai taikhu and thanthakhat: people leave them out or type them differently. */
const THAI_MARKS = /[็-์]/;
const LATIN_MARKS = /[̀-ͯ]/;

/** One character as the search sees it: no accents or tone marks, lower case, commas as spaces. */
const foldChar = (c: string) =>
  THAI_MARKS.test(c) ? "" : c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[,\s]/, " ");

/** The search form of a text: folded, with spaces and commas run together and trimmed. */
export const searchKey = (text: string) => Array.from(text, foldChar).join("").replace(/ +/g, " ").trim();

const titleCase = (name: string) => name.replace(/(^|[ '-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
const labelOf = (place: string, country: string | null) => (country && searchKey(country) !== searchKey(place) ? `${place}, ${country}` : place);

/** Builds the search over the airport list once, when the list has loaded. */
export function placeIndex(list: AirportList): PlaceIndex {
  const countryOf = new Map(list.airports.map((a) => [a[0], a[3]]));
  const byCode = new Map<string, number>();
  const byCity = new Map<string, number>();
  const latinCountries = new Map<string, string[]>();
  const thaiCountries = new Map<string, string[]>();
  PLACES.forEach(([code, names], i) => {
    byCode.set(code, i);
    const country = countryOf.get(code);
    if (!country) return;
    for (const name of names) {
      if (COUNTRY_NAMES.has(name)) {
        const into = THAI.test(name) ? thaiCountries : latinCountries;
        into.set(country, [...(into.get(country) ?? []), name]);
      } else if (!THAI.test(name)) byCity.set(`${country}|${searchKey(name)}`, i);
    }
  });

  return list.airports.map(([code, city, name, country, large]) => {
    const place = byCode.get(code) ?? byCity.get(`${country}|${searchKey(city)}`);
    const allNames = place === undefined ? [] : PLACES[place]![1];
    const tableNames = allNames.filter((n) => !COUNTRY_NAMES.has(n));
    const countryName = list.countries[country] ?? country;

    const latinPlaces = [city, ...tableNames.filter((n) => !THAI.test(n) && searchKey(n) !== searchKey(city)).map(titleCase)];
    const latinCountryNames = [countryName, ...(latinCountries.get(country) ?? [])];
    const latin = {
      city,
      country: countryName,
      airport: name,
      names: [
        { key: code.toLowerCase(), kind: "code" as const },
        ...places(latinPlaces, latinCountryNames),
        { key: searchKey(name), kind: "airport" as const },
        ...latinCountryNames.map((n) => ({ key: searchKey(n), kind: "country" as const })),
      ],
    };

    const thaiPlaces = tableNames.filter((n) => THAI.test(n));
    const thaiCountryNames = thaiCountries.get(country) ?? [];
    // As tripCodeAirport: the first Thai name, a country's when the table has no city (มัลดีฟส์).
    const thaiCity = thaiPlaces[0] ?? allNames.find((n) => THAI.test(n));
    const thai = thaiCity
      ? {
          city: thaiCity,
          country: thaiCountryNames[0] ?? null,
          airport: AIRPORT_NAMES[code] ?? thaiCity,
          names: [
            ...places(thaiPlaces, thaiCountryNames),
            ...(AIRPORT_NAMES[code] ? [{ key: searchKey(AIRPORT_NAMES[code]), kind: "airport" as const }] : []),
            ...thaiCountryNames.map((n) => ({ key: searchKey(n), kind: "country" as const })),
          ],
        }
      : null;

    return { code, large: large === 1, rank: place ?? Infinity, main: place !== undefined && PLACES[place]![0] === code, latin, thai };
  });
}

/** A place's names, alone and followed by its country ("osaka japan"), so a typed "Osaka, Japan" finds it. */
function places(names: string[], countries: string[]): Name[] {
  return names.flatMap((place) => [
    { key: searchKey(place), kind: "place" as const, place },
    ...countries.map((country) => ({ key: searchKey(`${place} ${country}`), kind: "place" as const, place })),
  ]);
}

/**
 * 0: the name starts with the text; 1: it only holds it; -1: no. An airport's name counts at a word
 * start and never as 0: the row shows the city, so a city starting with the text goes first.
 */
function position(name: Name, query: string): number {
  if (name.kind === "code") return name.key === query ? 0 : -1;
  if (name.kind === "airport") return ` ${name.key}`.includes(` ${query}`) ? 1 : -1;
  if (name.key.startsWith(query)) return 0;
  return name.key.includes(query) ? 1 : -1;
}

/**
 * Up to 5 airports for the typed text, in the typed script. Order: a city (or airport, or code) beats
 * a country, as in the trip code rule; a name starting with the text beats one that only contains it;
 * places in the trip code table come first, the main airport of a place before its others; then large
 * airports before medium ones.
 */
export function searchPlaces(index: PlaceIndex, text: string, limit = ROWS): PlaceMatch[] {
  const query = searchKey(text);
  if (!query) return [];
  const thai = THAI.test(query);
  const found: { entry: Entry; tier: number; at: number; row: PlaceMatch }[] = [];
  for (const entry of index) {
    const names = thai ? entry.thai : entry.latin;
    if (!names) continue;
    let best: { name: Name; tier: number; at: number } | null = null;
    for (const name of names.names) {
      const at = position(name, query);
      if (at < 0) continue;
      const tier = name.kind === "country" ? 1 : 0;
      if (!best || tier < best.tier || (tier === best.tier && at < best.at)) best = { name, tier, at };
    }
    if (!best) continue;
    const place = best.name.place ?? names.city;
    found.push({ entry, tier: best.tier, at: best.at, row: { code: entry.code, label: labelOf(place, names.country), airport: names.airport, thai } });
  }
  found.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.at - b.at ||
      a.entry.rank - b.entry.rank ||
      Number(b.entry.main) - Number(a.entry.main) ||
      Number(b.entry.large) - Number(a.entry.large) ||
      a.row.label.localeCompare(b.row.label) ||
      a.entry.code.localeCompare(b.entry.code),
  );
  return found.slice(0, limit).map((f) => f.row);
}

/**
 * The label split around the typed text, for showing that part in bold: [before, match, after]. The
 * label keeps its own tone marks and accents. Null when the label doesn't hold the text.
 */
export function highlightMatch(label: string, text: string): [string, string, string] | null {
  const query = searchKey(text);
  if (!query) return null;
  // The folded label, and where each folded character came from in the label.
  const chars = Array.from(label);
  let folded = "";
  const from: number[] = [];
  let offset = 0;
  for (const c of chars) {
    for (const f of foldChar(c)) {
      folded += f;
      from.push(offset);
    }
    offset += c.length;
  }
  const at = folded.indexOf(query);
  if (at < 0) return null;
  const start = from[at]!;
  let end = from[at + query.length - 1]! + 1;
  // Take the marks sitting on the last matched letter along with it (ก้ stays whole).
  while (end < label.length && (THAI_MARKS.test(label[end]!) || LATIN_MARKS.test(label[end]!))) end++;
  return [label.slice(0, start), label.slice(start, end), label.slice(end)];
}

let loading: Promise<PlaceIndex> | null = null;

/** Loads the airport list (its own chunk, only when the destination field is focused) and indexes it once. */
export function loadPlaceIndex(): Promise<PlaceIndex> {
  // JSON rows type as plain arrays; scripts/make-airports.mjs writes the AirportRow shape.
  loading ??= import("./airports.json").then((list) => placeIndex(list.default as unknown as AirportList));
  // A failed load (offline) can be tried again on the next focus.
  loading.catch(() => (loading = null));
  return loading;
}
