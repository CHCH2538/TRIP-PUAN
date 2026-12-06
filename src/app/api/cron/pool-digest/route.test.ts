import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// SUC-84, ADR 0009 section 7 and test 30: the digest route sits behind CRON_SECRET, as the reminders route
// does. The real isCronRequest runs; only the job and the database are stand-ins.
const job = vi.hoisted(() => vi.fn(async () => ({ sent: 1, skipped: 0 })));
vi.mock("@/server/data/db", () => ({ tablesDb: () => ({}) }));
vi.mock("@/server/line/pool-digest", async (original) => {
  const real = await original<typeof import("@/server/line/pool-digest")>();
  return { ...real, receivePoolDigestCron: (request: Request) => real.receivePoolDigestCron(request, job) };
});

const { GET } = await import("./route");
// A made-up secret of the minimum length. The test never prints it.
const SECRET = "test-only-cron-secret-0123456789abcdef";
const call = (authorization?: string) =>
  GET(new Request("https://example.test/api/cron/pool-digest", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => {});
  job.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/cron/pool-digest (test 30)", () => {
  it("runs the job for the right secret and returns its counts", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: 1, skipped: 0 });
    expect(job).toHaveBeenCalledTimes(1);
  });

  it("answers 401 and runs nothing with no header", async () => {
    expect((await call()).status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("answers 401 and runs nothing with a wrong secret, and one without the Bearer word", async () => {
    expect((await call("Bearer not-the-secret-not-the-secret-not-the-secret")).status).toBe(401);
    expect((await call(SECRET)).status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("with no CRON_SECRET set, nothing ever runs", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).not.toBe(200);
    expect(job).not.toHaveBeenCalled();
    vi.stubEnv("CRON_SECRET", undefined as unknown as string);
    expect((await call("Bearer ")).status).not.toBe(200);
    expect(job).not.toHaveBeenCalled();
  });
});
