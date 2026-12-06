/**
 * What a LINE group may be told: the one place for the rule (SUC-77, owner decision 6 Dec 2026).
 *
 * Strict rule: nothing that lands in a LINE group carries a Member's name or a ฿ figure, at any group
 * size. That covers the bot's replies and pushes, and the share cards a person sends with LIFF
 * shareTargetPicker, their alt text and the share link's text included. A group sees counts
 * ("จ่ายแล้ว 4 จาก 6 คน"), dates and a button into the app; names and amounts stay in the app and the
 * 1:1 chat. The Money holder is "คนถือเงิน", never a name.
 *
 * Names Members typed for a Trip or a Collection may show (owner, Jira 12266), with one limit:
 * `groupCollectionName`.
 *
 * How it holds: the group inputs of the card builders are their own types with no field for a name or
 * an amount, and `groupLeaks` is what the sweep test (src/server/line/group-strict-rule.test.ts) runs
 * over every message a group can get. 1:1 chats and the app screens are not covered here: only Members
 * see those.
 */

/** A group card speaks about one Collection only when at least this many Members owe on it. */
export const OWING_MEMBERS_MIN_FOR_GROUP = 2;

/**
 * True when a group may be told about a Collection that `owingCount` Members owe on (exempt Members left
 * out): its typed name, or a celebration card for it. With one, the news is about that one Member.
 */
export function groupMayAnnounce(owingCount: number): boolean {
  return owingCount >= OWING_MEMBERS_MIN_FOR_GROUP;
}

/**
 * SUC-64: the typed name a group card may show for a Collection that `owingCount` Members owe
 * (exempt Members left out), or null, and the card shows the default name ("เก็บเงินรอบที่ N"). With one
 * Member owing, a name like "ค่าห้องเดี่ยวของกาย" next to "0 of 1 paid" would tell the group who owes.
 */
export function groupCollectionName(name: string | null, owingCount: number): string | null {
  return groupMayAnnounce(owingCount) ? name : null;
}

/**
 * A ฿ figure in words a group reads: the sign itself, a number with บาท, baht or THB, or a bare number
 * with thousands commas ("10,000"): counts, dates and years carry no comma, so that is an amount.
 */
const BAHT_FIGURE = /฿|\d[\d,.]*\s*(?:บาท|baht|thb)|\d{1,3}(?:,\d{3})+/i;
/** Message fields that are addresses or button data, not words: never read for a name. */
const NOT_WORDS = new Set(["uri", "url", "data"]);

/** The fewest characters of a Member's name that, cut short with "…", still count as the name. One could end any word. */
const CUT_NAME_MIN = 2;
/** A no-break space reads as a space: the card code swaps one in to keep a name on one line. */
const spaced = (value: string) => value.replace(/\u00A0/g, " ");

/**
 * How `name` shows in `words`: whole, cut short with "…" (as the card code clips a long label, dropping
 * a space left at the cut), or not at all. A no-break space and a space are the same on both sides.
 */
function nameIn(words: string, name: string): "whole" | "cut" | null {
  const text = spaced(words);
  const plain = spaced(name);
  if (text.includes(plain)) return "whole";
  for (let length = plain.length - 1; length >= CUT_NAME_MIN; length--) {
    const start = plain.slice(0, length).trimEnd();
    if (start.length >= CUT_NAME_MIN && text.includes(`${start}…`)) return "cut";
  }
  return null;
}

/**
 * Every way `message` (a LINE message, or a list of them) breaks the strict rule, as short lines for a
 * test to print; empty when it is clean. Reads every string in it, alt text and button labels included.
 * `memberNames` are the Trip's Member display names; one written with a no-break space, or cut short
 * with "…", is still that name (SUC-91).
 */
export function groupLeaks(message: unknown, memberNames: readonly string[]): string[] {
  const leaks: string[] = [];
  const read = (value: unknown, key: string): void => {
    if (typeof value === "string") {
      if (BAHT_FIGURE.test(value)) leaks.push(`฿ figure in ${key}: ${value}`);
      if (NOT_WORDS.has(key)) return;
      for (const name of memberNames) {
        const shown = name ? nameIn(value, name) : null;
        if (shown) leaks.push(`Member name “${name}”${shown === "cut" ? " cut short" : ""} in ${key}: ${value}`);
      }
    } else if (Array.isArray(value)) {
      for (const item of value) read(item, key);
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) read(v, k);
    }
  };
  read(message, "message");
  return leaks;
}
