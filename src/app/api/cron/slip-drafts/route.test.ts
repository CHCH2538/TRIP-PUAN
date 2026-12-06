import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// SUC-57 L3: the daily cleanup. Each job runs on its own: one failing never stops the Trip delete sweep.
vi.mock("@/server/cron-auth", () => ({ isCronRequest: () => true }));
vi.mock("@/server/data/db", () => ({ tablesDb: () => ({}) }));
vi.mock("@/server/data/receipt-images", () => ({ appwriteReceiptImages: () => ({}) }));
vi.mock("@/server/data/slip-images", () => ({ appwriteSlipImages: () => ({}) }));
const jobs = {
  drafts: vi.fn(async () => 1),
  picks: vi.fn(async () => 1),
  signIns: vi.fn(async () => 1),
  tripDeletions: vi.fn(async () => 1),
  limits: vi.fn(async () => 1),
  oauth: vi.fn(async () => 1),
};
vi.mock("@/server/data/claude-grants", () => ({ deleteExpiredOAuthRows: () => jobs.oauth() }));
vi.mock("@/server/data/slips", () => ({ deleteExpiredSlipDrafts: () => jobs.drafts() }));
vi.mock("@/server/data/slip-picks", () => ({ deleteExpiredSlipPicks: () => jobs.picks() }));
vi.mock("@/server/data/sign-ins", () => ({ deleteExpiredSignIns: () => jobs.signIns() }));
vi.mock("@/server/data/trip-lifecycle", () => ({ finishPendingTripDeletions: () => jobs.tripDeletions() }));
vi.mock("@/server/limits", () => ({ deleteOldLimitWindows: () => jobs.limits() }));

const { GET } = await import("./route");
const call = () => GET(new Request("https://example.test/api/cron/slip-drafts"));

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("daily cleanup cron (SUC-57 L3)", () => {
  it("runs every job and adds up what they deleted", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 6 });
  });

  it("still sweeps pending Trip deletes (and the rest) when the jobs before them fail", async () => {
    jobs.drafts.mockRejectedValueOnce(Object.assign(new TypeError("boom U0123"), { code: 500 }));
    jobs.picks.mockRejectedValueOnce(new Error("timeout"));
    jobs.signIns.mockRejectedValueOnce(new Error("timeout"));
    const response = await call();
    expect(jobs.tripDeletions).toHaveBeenCalled();
    expect(jobs.limits).toHaveBeenCalled();
    expect(jobs.oauth).toHaveBeenCalled();
    // A failed run shows as failed in the cron log, with what the others managed.
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ deleted: 3 });
    // Which job and the error's name only, never its message (it could echo a row).
    expect(console.error).toHaveBeenCalledWith("Cron cleanup failed: slip drafts", "TypeError");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("U0123");
  });
});
