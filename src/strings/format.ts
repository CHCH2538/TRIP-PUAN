// SUC-30: its own module, so client code can fill placeholders without bundling every catalogue
// (src/strings/index.ts holds them all). The index re-exports it.

/**
 * Fills `{name}` placeholders: format("เหตุผลจาก{name}", { name: "แพร" }). Unknown keys stay as written.
 * `{count|item|items}` picks a word by a number (English plurals, SUC-30): the first form when the value
 * is 1, the second otherwise. Thai never needs it.
 */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(
    /\{(\w+)(?:\|([^|{}]*)\|([^|{}]*))?\}/g,
    (match, key: string, one: string | undefined, other: string | undefined, at: number) => {
      if (!(key in values)) return match;
      const value = values[key]!;
      if (one === undefined) return thaiSeam(template[at - 1], String(value), template[at + match.length]);
      return Number(String(value).replaceAll(",", "")) === 1 ? one : (other ?? one);
    },
  );
}

/** Thai letters, vowels and tone marks: not ฿ (U+0E3F), Thai digits or Thai punctuation. */
const THAI_LETTER = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;
const LATIN_OR_DIGIT = /[A-Za-z0-9]/;

/**
 * SUC-63: Thai runs a Thai name into the words around it ("บันทึกว่านุ่นจ่าย"), but a Latin name or a
 * number needs a space on each side where it meets Thai ("บันทึกว่า Aaaaaa จ่าย", "บัญชี PONGPUBATE").
 * Only the seam between the template and the value changes; the value itself never does.
 */
function thaiSeam(before: string | undefined, value: string, after: string | undefined): string {
  if (value === "") return value;
  const lead = before !== undefined && THAI_LETTER.test(before) && LATIN_OR_DIGIT.test(value[0]!) ? " " : "";
  const tail = after !== undefined && THAI_LETTER.test(after) && LATIN_OR_DIGIT.test(value[value.length - 1]!) ? " " : "";
  return lead + value + tail;
}
