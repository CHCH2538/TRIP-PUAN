import { parseBaht, type Satang } from "./money";

export type PartAmountError = "empty" | "not_number" | "too_small";

/**
 * SUC-105: the baht a payer typed for part of what they owe, as satang: at most 2 decimals, finite, more
 * than ฿0. The browser runs it to answer faster; the server runs it again and decides. A minus sign is
 * "too small" (a number, but not above ฿0), not "not a number". SUC-106: `allowZero` lets ฿0 through (the
 * Trip creator lowering one Member to nothing); a minus sign is still too small.
 */
export function parsePartAmount(text: string, { allowZero = false }: { allowZero?: boolean } = {}): { ok: true; satang: Satang } | { ok: false; error: PartAmountError } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: "empty" };
  const negative = trimmed.startsWith("-");
  const satang = parseBaht(negative ? trimmed.slice(1) : trimmed);
  if (satang === null) return { ok: false, error: "not_number" };
  if (negative || satang < (allowZero ? 0 : 1)) return { ok: false, error: "too_small" };
  return { ok: true, satang };
}
