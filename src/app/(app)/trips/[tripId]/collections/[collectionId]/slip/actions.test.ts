import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
/** What `after` was given: the work that runs once the response is out. */
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (task: () => unknown) => void later.push(task) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/slip-images", () => ({ appwriteSlipImages: () => ({}) }));
vi.mock("@/server/data/slips", () => ({ sendSlip: () => ({ name: "sendSlip" }), sendUnreadableSlip: { name: "sendUnreadableSlip" } }));
vi.mock("@/server/slip-check", () => ({ inAppSlipCheck: async () => ({ qr: "unreadable" }) }));
vi.mock("@/server/limits", () => ({ readImageUpload: async () => ({ ok: true, bytes: new Uint8Array([1]) }) }));
const afterSlipSent = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
vi.mock("@/server/line/payment-notices", () => ({ afterSlipSent: (...args: unknown[]) => afterSlipSent(...args) }));

const { sendSlipAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  revalidatePath.mockReset();
  afterSlipSent.mockClear();
  later.length = 0;
});

// SUC-116: the Money holder hears that a Slip came in, after the response.
describe("the LINE message to the Money holder", () => {
  it.each([
    ["a new Slip", form({ slip: "file" })],
    ["a draft sent anyway", form({ intent: "send_unreadable", slipId: "s1" })],
  ])("goes out once %s has reached them", async (_what, data) => {
    runAction.mockResolvedValue({ ok: true, data: { outcome: "sent", sentAt: "2027-01-01T03:00:00.000Z", slipId: "s1" } });
    expect(await sendSlipAction("t1", "c1", null, data)).toMatchObject({ ok: true, data: { outcome: "sent" } });
    expect(revalidatePath).toHaveBeenCalled();
    expect(afterSlipSent).not.toHaveBeenCalled();
    expect(later).toHaveLength(1);
    await later[0]!();
    expect(afterSlipSent).toHaveBeenCalledWith("t1", "s1");
  });

  it.each([
    [{ ok: true, data: { outcome: "unreadable", slipId: "s1" } }],
    [{ ok: true, data: { outcome: "used" } }],
    [{ ok: false, error: "forbidden" }],
  ])("doesn't go out for %j", async (result) => {
    runAction.mockResolvedValue(result);
    await sendSlipAction("t1", "c1", null, form({ slip: "file" }));
    expect(later).toHaveLength(0);
  });
});
