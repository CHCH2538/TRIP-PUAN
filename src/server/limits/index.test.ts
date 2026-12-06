import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { checkLimit, countedToday, deleteOldLimitWindows, IMAGE_UPLOAD_MAX_BYTES, readImageUpload } from "./index";

// Obviously fake LINE user IDs.
const ANN = "U0123456789abcdef0123456789abcdef";
const BEN = "Ufedcba9876543210fedcba9876543210";
const AT = new Date("2027-01-10T03:00:10.000Z");
const later = (ms: number) => new Date(AT.getTime() + ms);

afterEach(() => {
  vi.useRealTimers();
});

describe("checkLimit", () => {
  it("allows up to the limit in one minute and refuses a burst over it", async () => {
    const { db } = fakeTablesDb();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await checkLimit(db, "write", ANN, { perMinute: 3 }, later(i * 1000)));
    expect(results).toEqual([true, true, true, false]);
  });

  it("counts a burst of calls at the same moment exactly, the first ones in the minute included", async () => {
    const { db } = fakeTablesDb();
    const results = await Promise.all(Array.from({ length: 8 }, () => checkLimit(db, "write", ANN, { perMinute: 5 }, AT)));
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("starts again in the next minute", async () => {
    const { db } = fakeTablesDb();
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, later(1000))).toBe(false);
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, later(60_000))).toBe(true);
  });

  it("counts each person and each scope on its own", async () => {
    const { db } = fakeTablesDb();
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "write", BEN, { perMinute: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "bot", ANN, { perMinute: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, AT)).toBe(false);
  });

  it("keeps no LINE user ID in the stored row", async () => {
    const fake = fakeTablesDb();
    await checkLimit(fake.db, "write", ANN, { perMinute: 1 }, AT);
    expect(JSON.stringify(fake.tables("rate_limits"))).not.toContain(ANN);
  });

  it("lets the action through and logs the error name only when the counter can't be reached", async () => {
    const { db } = fakeTablesDb({ failOnCreate: (tableId) => tableId === "rate_limits" });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await checkLimit(db, "write", ANN, { perMinute: 1 }, AT)).toBe(true);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain(ANN);
  });

  it("failClosed: refuses instead when the counter can't be reached (SUC-29: Claude's calls)", async () => {
    const { db } = fakeTablesDb({ failOnCreate: (tableId) => tableId === "rate_limits" });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await checkLimit(db, "mcp-read", ANN, { perMinute: 1, failClosed: true }, AT)).toBe(false);
    expect(log).toHaveBeenCalledOnce();
  });
});

describe("checkLimit per day (SUC-60)", () => {
  // 2027-01-10 in Bangkok runs from 2027-01-09T17:00Z to 2027-01-10T17:00Z.
  const bangkok = (iso: string) => new Date(iso);

  it("allows up to the limit in one Bangkok day, then refuses until the next one", async () => {
    const { db } = fakeTablesDb();
    const day = [
      await checkLimit(db, "slip-images", "trip-1", { perDay: 2 }, bangkok("2027-01-09T17:00:00.000Z")),
      await checkLimit(db, "slip-images", "trip-1", { perDay: 2 }, bangkok("2027-01-10T09:00:00.000Z")),
      await checkLimit(db, "slip-images", "trip-1", { perDay: 2 }, bangkok("2027-01-10T16:59:59.999Z")),
    ];
    expect(day).toEqual([true, true, false]);
    expect(await checkLimit(db, "slip-images", "trip-1", { perDay: 2 }, bangkok("2027-01-10T17:00:00.000Z"))).toBe(true);
  });

  it("counts each key and keeps day and minute counters apart", async () => {
    const { db } = fakeTablesDb();
    expect(await checkLimit(db, "slip-images", "trip-1", { perDay: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "slip-images", "trip-2", { perDay: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "slip-images", "trip-1", { perMinute: 1 }, AT)).toBe(true);
    expect(await checkLimit(db, "slip-images", "trip-1", { perDay: 1 }, later(60 * 60_000))).toBe(false);
  });
});

describe("countedToday (SUC-90)", () => {
  it("says whether a key has a hit today in Bangkok, and never counts one itself", async () => {
    const { db, tables } = fakeTablesDb();
    expect(await countedToday(db, "once", ANN, AT)).toBe(false);
    expect(await countedToday(db, "once", ANN, AT)).toBe(false);
    expect(tables("rate_limits")).toEqual([]);
    await checkLimit(db, "once", ANN, { perDay: 1 }, AT);
    expect(await countedToday(db, "once", ANN, later(60 * 60_000))).toBe(true);
    expect(tables("rate_limits")[0]!.count).toBe(1);
    // Another key, another scope, a minute counter of the same name, and the next day: not counted.
    expect(await countedToday(db, "once", BEN, AT)).toBe(false);
    expect(await countedToday(db, "twice", ANN, AT)).toBe(false);
    await checkLimit(db, "minute", ANN, { perMinute: 1 }, AT);
    expect(await countedToday(db, "minute", ANN, AT)).toBe(false);
    expect(await countedToday(db, "once", ANN, later(24 * 60 * 60_000))).toBe(false);
  });

  it("is false, and logs the error name only, when the counter can't be read: the caller goes on to count", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db } = fakeTablesDb();
    await checkLimit(db, "once", ANN, { perDay: 1 }, AT);
    db.getRow = async () => {
      throw new Error(`down for ${ANN}`);
    };
    expect(await countedToday(db, "once", ANN, AT)).toBe(false);
    expect(error).toHaveBeenCalledWith("Rate limit once unavailable:", "Error");
    error.mockRestore();
  });
});

describe("deleteOldLimitWindows", () => {
  it("deletes counters older than a day and keeps the recent ones", async () => {
    const fake = fakeTablesDb();
    vi.useFakeTimers({ now: AT, toFake: ["Date"] });
    await checkLimit(fake.db, "write", ANN, { perMinute: 5 }, AT);
    vi.setSystemTime(later(25 * 60 * 60_000));
    await checkLimit(fake.db, "write", BEN, { perMinute: 5 }, later(25 * 60 * 60_000));
    expect(await deleteOldLimitWindows(fake.db, later(25 * 60 * 60_000))).toBe(1);
    expect(fake.tables("rate_limits")).toHaveLength(1);
  });

  it("keeps a day counter until its day is over, so a sweep never resets a daily cap", async () => {
    const fake = fakeTablesDb();
    const morning = new Date("2027-01-09T17:30:00.000Z"); // 00:30 in Bangkok
    vi.useFakeTimers({ now: morning, toFake: ["Date"] });
    expect(await checkLimit(fake.db, "slip-images", "trip-1", { perDay: 1 }, morning)).toBe(true);
    const evening = new Date("2027-01-10T16:30:00.000Z"); // 23:30 in Bangkok, the same day
    expect(await deleteOldLimitWindows(fake.db, evening)).toBe(0);
    expect(await checkLimit(fake.db, "slip-images", "trip-1", { perDay: 1 }, evening)).toBe(false);
  });
});

const jpeg = async () => sharp({ create: { width: 20, height: 20, channels: 3, background: "#fafafa" } }).jpeg().toBuffer();

describe("readImageUpload", () => {
  it("takes a JPEG, PNG or WebP by its bytes", async () => {
    const bytes = new Uint8Array(await jpeg());
    expect(await readImageUpload(new File([bytes], "slip.jpg", { type: "image/jpeg" }))).toEqual({ ok: true, bytes });
  });

  it("refuses a file that is too large, before reading it", async () => {
    const big = new File([new Uint8Array(IMAGE_UPLOAD_MAX_BYTES + 1)], "slip.jpg", { type: "image/jpeg" });
    const read = vi.spyOn(big, "arrayBuffer");
    expect(await readImageUpload(big)).toEqual({ ok: false, code: "too_big" });
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses a file of the wrong type, whatever its name and MIME type say", async () => {
    const pdf = new File(["%PDF-1.7 not an image"], "slip.jpg", { type: "image/jpeg" });
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], "slip.png", { type: "image/png" });
    expect(await readImageUpload(pdf)).toEqual({ ok: false, code: "not_image" });
    expect(await readImageUpload(svg)).toEqual({ ok: false, code: "not_image" });
  });

  it("refuses a missing or empty field, or text in place of a file", async () => {
    expect(await readImageUpload(null)).toEqual({ ok: false, code: "required" });
    expect(await readImageUpload("slip.jpg")).toEqual({ ok: false, code: "required" });
    expect(await readImageUpload(new File([], "slip.jpg"))).toEqual({ ok: false, code: "required" });
  });
});
