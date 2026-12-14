import "server-only";
import { z } from "zod";
import { parseBaht, type Satang } from "@/domain/money";
import { bangkokToday, isCalendarDate } from "@/domain/trip-phase";
import { MAX_SATANG } from "./schema";

/**
 * Form fields the money screens share (S03 collections, S07, S08 record). Each failure names the code the
 * form shows (params.code, see defineMutation): required, invalid, too_small, past, future, too_long.
 */

function fail(ctx: z.RefinementCtx, code: string): typeof z.NEVER {
  ctx.addIssue({ code: "custom", message: code, params: { code } });
  return z.NEVER;
}

/** Typed baht → satang, once, at the boundary: more than ฿0. */
export const bahtAmount = z.string().transform((text, ctx) => {
  if (!text.trim()) return fail(ctx, "required");
  const satang = parseBaht(text);
  if (satang === null || satang > MAX_SATANG) return fail(ctx, "invalid");
  if (satang < 1) return fail(ctx, "too_small");
  return satang;
});

/** One Member's own amount in a Collection: 0 or more (0 = they don't pay this time). */
export const memberBahtAmount = z.string().transform((text, ctx) => {
  const satang = parseBaht(text);
  if (satang === null || satang > MAX_SATANG) return fail(ctx, "invalid");
  return satang;
});

/** A due date: a calendar day, today or later on the Bangkok calendar. */
export const dueDate = z.string().transform((text, ctx) => {
  if (!text) return fail(ctx, "required");
  if (!isCalendarDate(text)) return fail(ctx, "invalid");
  if (text < bangkokToday()) return fail(ctx, "past");
  return text;
});

/** The day money arrived: a calendar day, today or earlier on the Bangkok calendar. */
export const receivedDate = z.string().transform((text, ctx) => {
  if (!isCalendarDate(text)) return fail(ctx, "invalid");
  if (text > bangkokToday()) return fail(ctx, "future");
  return text;
});

/** The day a Pool expense was spent: required, a calendar day, today or earlier on the Bangkok calendar. */
export const spentOn = z.string().transform((text, ctx) => {
  if (!text) return fail(ctx, "required");
  if (!isCalendarDate(text)) return fail(ctx, "invalid");
  if (text > bangkokToday()) return fail(ctx, "future");
  return text;
});

/** Required text: NFC, trimmed, 1 to `max` characters (code points, as the database counts them). */
export const requiredText = (max: number) =>
  z.string().transform((text, ctx) => {
    const value = text.normalize("NFC").trim();
    if (!value) return fail(ctx, "required");
    if (Array.from(value).length > max) return fail(ctx, "too_long");
    return value;
  });

/** An optional name: trimmed, empty means none (null). */
export const optionalName = (max: number) =>
  z
    .string()
    .optional()
    .transform((text, ctx) => {
      const name = text?.trim() ?? "";
      if (name.length > max) return fail(ctx, "too_long");
      return name || null;
    });

/** Required choice from a fixed list: anything else is "required". */
export const choice = <const T extends readonly [string, ...string[]]>(options: T) =>
  z.unknown().transform((value, ctx): T[number] => {
    if (typeof value === "string" && (options as readonly string[]).includes(value)) return value;
    return fail(ctx, "required");
  });

// ADR 0012 / SUC-111: the two stops of a repeating plan, on S07 and on the Create trip money step.

/** The last due date: empty means none (null), otherwise a calendar day. */
export const untilDate = z
  .string()
  .optional()
  .transform((text, ctx) => {
    if (!text) return null;
    if (!isCalendarDate(text)) return fail(ctx, "invalid");
    return text;
  });

/** The target per Member: empty means none (null), otherwise more than ฿0. */
export const targetAmount = z
  .string()
  .optional()
  .transform((text, ctx): Satang | null => {
    if (!text?.trim()) return null;
    const satang = parseBaht(text);
    if (satang === null || satang > MAX_SATANG) return fail(ctx, "invalid");
    if (satang < 1) return fail(ctx, "too_small");
    return satang;
  });
