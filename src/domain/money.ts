/**
 * Money rules (docs/architecture: Money rule). Money is an integer number of satang everywhere:
 * storage, domain and props (1 baht = 100 satang). Only display divides by 100.
 * Pure: no react, next or server imports.
 */

/** An amount in integer satang (฿10,000 is 1000000). */
export type Satang = number;

/** A true minus sign, never a hyphen. */
export const MINUS = "−";

/** True for a safe integer: the only valid amount of satang. */
export function isSatang(value: number): value is Satang {
  return Number.isSafeInteger(value);
}

/** Throws a TypeError unless the value is a whole number of satang. */
export function assertSatang(value: number): asserts value is Satang {
  if (!isSatang(value)) throw new TypeError(`Amounts are whole satang; got ${value}`);
}

export type FormatBahtOptions = {
  /** Show + on positive amounts (money in, being owed). */
  plus?: boolean;
};

/**
 * The sign and the digits of an amount, for layouts that style the ฿ apart (<Amount>).
 * Whole baht show no decimals (10,000); an amount with satang shows two (10,000.50, as on a Slip).
 */
export function bahtParts(satang: Satang, { plus = false }: FormatBahtOptions = {}): { sign: string; digits: string } {
  assertSatang(satang);
  const sign = satang < 0 ? MINUS : plus && satang > 0 ? "+" : "";
  const abs = Math.abs(satang);
  const baht = Math.trunc(abs / 100);
  const rest = abs % 100;
  const digits = baht.toLocaleString("en-US") + (rest ? `.${String(rest).padStart(2, "0")}` : "");
  return { sign, digits };
}

/** `฿10,000`, `−฿770`, `+฿1,200`, `฿10,000.50`, from integer satang: baht sign first, comma thousands. */
/**
 * An amount as a bank app's amount field takes it when pasted (SUC-87): digits and two decimals, with no
 * ฿ and no commas ("1250.00"). Whole satang in, so no rounding happens here.
 */
export function bahtForPaste(satang: Satang): string {
  assertSatang(satang);
  const abs = Math.abs(satang);
  return `${satang < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatBaht(satang: Satang, options: FormatBahtOptions = {}): string {
  const { sign, digits } = bahtParts(satang, options);
  return `${sign}฿${digits}`;
}

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const BAHT_TEXT = /^(?<baht>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?<satang>\d{1,2}))?$/;

/**
 * Typed baht to satang, once, at the input boundary: `"1,250.5"` → 125050. Accepts a leading ฿,
 * spaces around the number, comma thousands (grouped by three) and Thai digits. At most two decimals.
 * Returns null for anything else, including negatives, blanks and amounts too large to be safe.
 */
export function parseBaht(text: string): Satang | null {
  const cleaned = text
    .trim()
    .replace(/^฿\s*/, "")
    .replace(/[๐-๙]/g, (digit) => String(THAI_DIGITS.indexOf(digit)));
  const match = BAHT_TEXT.exec(cleaned);
  if (!match?.groups) return null;
  const baht = BigInt(match.groups.baht!.replaceAll(",", ""));
  const satang = BigInt((match.groups.satang ?? "").padEnd(2, "0"));
  const total = baht * 100n + satang;
  return total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : null;
}

/**
 * Splits `total` across shares by weight (largest remainder), so the parts always add up to `total`.
 * Leftover satang go to the largest fractional parts; ties go to the earlier share, so pass Members
 * in a stable order. Equal split: `splitSatang(total, members.map(() => 1))`. A negative total splits
 * its absolute value and every part is negated.
 */
export function splitSatang(total: Satang, weights: readonly number[]): Satang[] {
  assertSatang(total);
  if (weights.length === 0) throw new RangeError("splitSatang needs at least one share");
  if (!weights.every((weight) => Number.isSafeInteger(weight) && weight >= 0)) {
    throw new RangeError("Share weights are whole numbers, zero or more");
  }
  const weightSum = BigInt(weights.reduce((sum, weight) => sum + weight, 0));
  if (weightSum === 0n) throw new RangeError("At least one share weight must be above zero");

  const amount = BigInt(Math.abs(total));
  const parts = weights.map((weight, index) => {
    const exact = amount * BigInt(weight);
    return { index, floor: exact / weightSum, remainder: exact % weightSum };
  });
  let left = amount - parts.reduce((sum, part) => sum + part.floor, 0n);
  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of byRemainder) {
    if (left === 0n) break;
    part.floor += 1n;
    left -= 1n;
  }
  const sign = total < 0 ? -1 : 1;
  return parts.map((part) => sign * Number(part.floor) || 0);
}
