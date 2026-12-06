import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/data/mutation";
import { EXPORTS_PER_MINUTE } from "@/server/limits";
import { fakeTablesDb } from "@/test/fake-tables-db";

let fake = fakeTablesDb();
let actor: Actor | null = null;
vi.mock("@/server/data", () => ({ getDataContext: async () => ({ actor, db: fake.db }) }));

const { GET } = await import("./route");

const ME: Actor = { userId: "U11111111111111111111111111111111", name: "กาย" };

beforeEach(() => {
  fake = fakeTablesDb();
  actor = null;
});
afterEach(() => vi.useRealTimers());

describe("GET my data (SUC-54, SUC-81)", () => {
  it("signed out: a bare 401, never cached", async () => {
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.text()).toBe("");
  });

  it("signed in: their own data as one JSON file, private and never cached", async () => {
    actor = ME;
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect((await response.json()).profile).toEqual({ lineUserId: ME.userId, name: "กาย", promptPayId: null, bankAccount: null, waitingAccount: null });
  });

  it("too many in a minute: a bare 429 that says when to retry, never cached, with no data in it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-06T03:00:10.000Z"), toFake: ["Date"] });
    actor = ME;
    for (let n = 0; n < EXPORTS_PER_MINUTE; n += 1) expect((await GET()).status).toBe(200);
    const response = await GET();
    expect(response.status).toBe(429);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(await response.text()).toBe("");
  });

  it("names the file with the date in Thailand, not UTC: 01:30 on 6 Dec in Bangkok is still 5 Dec in UTC", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-05T18:30:00.000Z"), toFake: ["Date"] });
    actor = ME;
    const response = await GET();
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="trip-puan-my-data-2026-12-06.json"');
  });
});
