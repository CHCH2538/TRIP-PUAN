import "server-only";
import { createHash } from "node:crypto";
import type { TablesDB } from "node-appwrite";
import { bangkokToday } from "@/domain/trip-phase";
import { countRateLimitHit, deleteRateLimitRowsBefore, readRateLimitCount } from "../data/rate-limits";

/**
 * Abuse limits (SUC-40, SUC-52, SUC-60): every number that stops one person or one script from filling
 * storage or flooding the app, and the one limiter (per minute or per day). Callers: runAction (every
 * Server Action write), the LINE webhook, createTrip, the Slip and Receipt uploads, receiveSlip, and
 * later the MCP connection (SUC-29).
 */

// ---------------------------------------------------------------- the numbers

/**
 * Server Action writes per person per minute. Filling a form or tapping through approvals is a few a
 * minute; 30 is one every two seconds for a whole minute, which only a script keeps up.
 */
export const WRITES_PER_MINUTE = 30;

/**
 * LINE events the bot handles per LINE user per minute. Chatter the bot ignores in a group isn't
 * counted; a keyword, a 1:1 message, a Slip image or a button is. Over it, the bot stays silent.
 */
export const BOT_EVENTS_PER_MINUTE = 20;

/**
 * Downloads of my data per person per minute (SUC-54). Each reads every Trip the person is in; a person
 * needs one, and a retry or two at most.
 */
export const EXPORTS_PER_MINUTE = 3;

/**
 * Show / copy of a receiver's whole account number, per person per minute (SUC-87, ADR 0008 §7). A payer
 * copies one number for each person they pay, with a retry or two; 10 covers a whole Trip's transfers
 * and stops a script from asking over and over. The action refuses when the counter can't be reached.
 */
export const ACCOUNT_REVEALS_PER_MINUTE = 10;

/**
 * A person creates at most this many Trips in any hour (SUC-40), counted from the Trips they created,
 * Closed, archived or being deleted too: closing or deleting one does not free a create. One organiser
 * rarely makes more than one or two at a sitting; 5 leaves room for mistakes and redoing one, and caps a
 * script at 120 Trips a day, where the open-Trip cap alone would let it close and refill 20 again and again.
 */
export const MAX_TRIPS_CREATED_PER_HOUR = 5;

/**
 * LINE sign-in starts per network address per minute (SUC-60). Each start saves a login request row, so
 * this caps how fast one script fills that table. Generous because many phones share one address on
 * Thai mobile networks (carrier NAT): a person taps it once or twice, a busy shared address a few dozen.
 */
export const SIGN_IN_STARTS_PER_MINUTE = 60;

/**
 * Images from a LINE group whose sender LINE doesn't name (no user ID), per group per minute (SUC-60).
 * Counted before anything is downloaded. A linked group of friends sends a Slip now and then; 10 a
 * minute is far past that, and caps what a script in a group can make the bot download and scan.
 */
export const GROUP_IMAGES_WITHOUT_USER_PER_MINUTE = 10;

/**
 * Slip images stored per Trip per Bangkok day (SUC-60), from the app and the bot together, drafts with
 * an unreadable QR included. A group is rarely over 20 people: each sending a Slip and a retake for two
 * Collections in one day is 80. Over it, receiveSlip refuses (`slip` / `too_many_today`) until tomorrow.
 */
export const SLIP_IMAGES_PER_TRIP_PER_DAY = 100;

/** A person can be a Member of at most this many Trips that are not Closed or archived (SUC-40). */
export const MAX_OPEN_TRIPS = 20;

/**
 * The largest Slip or Receipt photo the server takes (SUC-12, SUC-21). The browser compresses first
 * (src/lib/slip-image.ts), so a real photo arrives well under it.
 */
export const IMAGE_UPLOAD_MAX_BYTES = 1.5 * 1024 * 1024;

// ---------------------------------------------------------------- race-safe row IDs

/**
 * A row ID made from a hash of `parts` (at most Appwrite's 36 characters). The same parts always give
 * the same ID, so two writes racing for one slot collide on it and the second gets a 409.
 */
export function hashedRowId(prefix: string, parts: readonly unknown[]): string {
  const digest = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  return `${prefix}-${digest.slice(0, 35 - prefix.length)}`;
}

// ---------------------------------------------------------------- the limiter

const MINUTE_MS = 60_000;

/** How many hits a window takes: per clock minute, or per Bangkok day (SUC-60). */
export type Limit = { perMinute: number } | { perDay: number };

const dayWindow = (now: Date) => `day-${bangkokToday(now)}`;
const windowRowId = (scope: string, key: string, window: string | number) => hashedRowId("rl", [scope, key, window]);

/**
 * Counts one hit for `key` (a person's ID, a grant's ID, a Trip's ID) in `scope` and says whether it is
 * within the limit for the current window: the minute, or the day in Bangkok. True: go on. False: refuse.
 *
 * A fixed window, in the `rate_limits` table so it holds across Vercel instances. The count only goes up
 * by Appwrite's atomic increment, so a burst at one moment is counted exactly. The key is hashed into
 * the row ID and never stored. If the counter can't be reached the hit is let through (and logged by
 * name): a limiter outage must not stop every write in the app. With `failClosed` it is refused instead,
 * for callers that must stay limited even then (SUC-29: Claude's calls).
 */
export async function checkLimit(
  db: TablesDB,
  scope: string,
  key: string,
  limit: Limit & { failClosed?: boolean },
  now: Date = new Date(),
): Promise<boolean> {
  const [window, max] = "perDay" in limit ? [dayWindow(now), limit.perDay] : [Math.floor(now.getTime() / MINUTE_MS), limit.perMinute];
  try {
    return (await countRateLimitHit(db, scope, windowRowId(scope, key, window))) <= max;
  } catch (error) {
    console.error(`Rate limit ${scope} unavailable:`, error instanceof Error ? error.name : "unknown error");
    return !limit.failClosed;
  }
}

/**
 * Whether `key` already has a hit in `scope` today (Bangkok), without counting one: for a rule that
 * counts something once a day (SUC-90). The hit itself is a `perDay` checkLimit with the same scope and
 * key. False when the counter can't be read (logged by name), so the caller goes on to count.
 */
export async function countedToday(db: TablesDB, scope: string, key: string, now: Date = new Date()): Promise<boolean> {
  try {
    return (await readRateLimitCount(db, windowRowId(scope, key, dayWindow(now)))) > 0;
  } catch (error) {
    console.error(`Rate limit ${scope} unavailable:`, error instanceof Error ? error.name : "unknown error");
    return false;
  }
}

/**
 * For the daily cron: deletes counters more than a day old. Returns how many went. A day's counter is
 * created during its day, so it is never swept before that day is over.
 */
export async function deleteOldLimitWindows(db: TablesDB, now: Date = new Date()): Promise<number> {
  return deleteRateLimitRowsBefore(db, new Date(now.getTime() - 24 * 60 * MINUTE_MS).toISOString());
}

// ---------------------------------------------------------------- uploads

export type ImageType = "jpeg" | "png" | "webp";

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

/** JPEG, PNG or WebP by the file's own first bytes (never its name or MIME type), or null. */
export function imageTypeOf(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}

export type ImageUpload = { ok: true; bytes: Uint8Array } | { ok: false; code: "required" | "too_big" | "not_image" };

/**
 * A photo sent in a form field (a Slip, a Receipt): refused when missing, over IMAGE_UPLOAD_MAX_BYTES
 * (checked before the bytes are read) or not a JPEG, PNG or WebP by its bytes. The image step
 * (cleanSlipImage) still decodes and re-encodes whatever passes.
 */
export async function readImageUpload(value: FormDataEntryValue | null): Promise<ImageUpload> {
  if (!(value instanceof File) || value.size === 0) return { ok: false, code: "required" };
  if (value.size > IMAGE_UPLOAD_MAX_BYTES) return { ok: false, code: "too_big" };
  const bytes = new Uint8Array(await value.arrayBuffer());
  return imageTypeOf(bytes) ? { ok: true, bytes } : { ok: false, code: "not_image" };
}
