// Pure URL helpers for the Pool log's filters, shared by the page (server) and the filter bar (client).
import type { PoolLogFilters } from "./types";

/** Paging: 30 entries, 30 more per "ดูเพิ่ม", at most 300. */
export const POOL_LOG_LIMIT = { start: 30, step: 30, max: 300 } as const;

const Q_MAX = 50;
const ID = /^[A-Za-z0-9._-]{1,64}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function isCalendarDay(value: string): boolean {
  const m = DAY.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * Shape-checks raw searchParams. Trims `q` (drops it when empty, cuts it at 50 characters), keeps
 * ids that look like ids, a real `date`, `dir` as "in" or "out", and a whole `limit` clamped to
 * 30–300. Whether an id exists in the Trip is the page's job.
 */
export function readPoolLogFilters(params: RawParams): PoolLogFilters {
  const filters: PoolLogFilters = {};
  const q = first(params.q)?.normalize("NFC").trim();
  if (q) filters.q = Array.from(q).slice(0, Q_MAX).join("").trim();
  const member = first(params.member);
  if (member && ID.test(member)) filters.member = member;
  const collection = first(params.collection);
  if (collection && ID.test(collection)) filters.collection = collection;
  const windowDay = first(params.window);
  if (windowDay && isCalendarDay(windowDay)) filters.window = windowDay;
  const date = first(params.date);
  if (date && isCalendarDay(date)) filters.date = date;
  const dir = first(params.dir);
  if (dir === "in" || dir === "out") filters.dir = dir;
  const category = first(params.category);
  if (category && ID.test(category)) filters.category = category;
  const limit = first(params.limit);
  if (limit && /^\d{1,4}$/.test(limit)) {
    const n = Math.min(Math.max(Number(limit), POOL_LOG_LIMIT.start), POOL_LOG_LIMIT.max);
    if (n !== POOL_LOG_LIMIT.start) filters.limit = n;
  }
  return filters;
}

/** True when a search or filter is on (paging alone is not a filter). */
export function isFiltered(filters: PoolLogFilters): boolean {
  return Boolean(filters.q || filters.member || filters.collection || filters.date || filters.window || filters.dir || filters.category);
}

const ORDER = ["q", "dir", "member", "collection", "category", "date", "window", "limit"] as const;

/**
 * `basePath` with the filters as search params, always in the same order. `patch` sets keys, or
 * clears them with `undefined`. The default limit (30) is left out.
 */
export function poolLogHref(basePath: string, filters: PoolLogFilters, patch: Partial<PoolLogFilters> = {}): string {
  const merged: PoolLogFilters = { ...filters, ...patch };
  const params = new URLSearchParams();
  for (const key of ORDER) {
    const value = merged[key];
    if (value === undefined || value === "") continue;
    if (key === "limit" && value === POOL_LOG_LIMIT.start) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** The "ดูเพิ่ม" link: the same filters, 30 more entries (at most 300). */
export function poolLogMoreHref(basePath: string, filters: PoolLogFilters): string {
  const limit = Math.min((filters.limit ?? POOL_LOG_LIMIT.start) + POOL_LOG_LIMIT.step, POOL_LOG_LIMIT.max);
  return poolLogHref(basePath, filters, { limit });
}
