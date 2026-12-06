// No "use client" and no "server-only": the screens' text seams and the LINE bot's both use it.
//
// SUC-99: Thai has no spaces, so a line can break between any two dictionary words, and กองกลาง (the Pool
// wallet) breaks into "กอง / กลาง", which reads as two words. Glossary terms are kept whole by putting
// U+2060 WORD JOINER between their words: invisible, and no line break is allowed next to it. It is
// added where the catalogue is read for display (StringsProvider, setRequestLocale) and where a LINE card
// is sent (server/line/client.ts), never in the catalogue files, so the strings stay as written and every
// open change to them still applies.

const WORD_JOINER = "\u2060";

/**
 * The glossary terms that must not wrap, each as the words a line breaker splits it into (a test checks
 * them against Intl.Segmenter). Add a term here and every screen and LINE card keeps it whole.
 *
 * Checked in SUC-99 and left out: ทริป, สมาชิก, สลิป, ยอด, ลิงก์เชิญ (one word, or split into words that
 * stand alone), and the phase names, which are phrases that may wrap between their words.
 */
export const KEEP_TOGETHER_TERMS: readonly (readonly string[])[] = [
  ["กอง", "กลาง"], // Pool wallet
  ["คน", "ถือ", "เงิน"], // Money holder
  ["สำรอง", "จ่าย"], // Advance
  ["รอบ", "เก็บ", "เงิน"], // Collection
  ["ราย", "จ่าย"], // Pool expense
  ["เคลียร์", "เงิน"], // Settlement
  ["ใบ", "เสร็จ"], // Receipt
];

const JOINED = new Map(KEEP_TOGETHER_TERMS.map((words) => [words.join(""), words.join(WORD_JOINER)]));
const TERM = new RegExp([...JOINED.keys()].join("|"), "g");

/** The text with every word joiner taken out: for anything that is saved, compared, copied or sent as plain text. */
export function stripJoiners(text: string): string {
  return text.replaceAll(WORD_JOINER, "");
}

/** The text with each protected term's words joined. Text that already holds a joined term is unchanged. */
export function keepTogether(text: string): string {
  return text.replace(TERM, (term) => JOINED.get(term)!);
}

const joinedCatalogues = new WeakMap<object, unknown>();

/**
 * A copy of a catalogue with `keepTogether` applied to every string, made once per catalogue object (a
 * pure function of an immutable value, so sharing it between requests is safe). Same keys, same shape.
 */
export function keepCatalogueTogether<T>(catalogue: T): T {
  if (typeof catalogue === "string") return keepTogether(catalogue) as T;
  if (catalogue === null || typeof catalogue !== "object") return catalogue;
  const known = joinedCatalogues.get(catalogue);
  if (known) return known as T;
  const copy: unknown = Array.isArray(catalogue)
    ? catalogue.map(keepCatalogueTogether)
    : Object.fromEntries(Object.entries(catalogue).map(([key, value]) => [key, keepCatalogueTogether(value)]));
  joinedCatalogues.set(catalogue, copy);
  return copy as T;
}
