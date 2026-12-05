import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/pool-wallets", () => ({ acceptMoneyHolder: { name: "acceptMoneyHolder" } }));
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => later.push(fn) }));
const afterMoneyHolderAccepted = vi.fn();
vi.mock("@/server/line/receiving-account-notices", () => ({ afterMoneyHolderAccepted: (id: string) => afterMoneyHolderAccepted(id) }));

const { acceptMoneyHolderAction } = await import("./actions");

beforeEach(() => {
  runAction.mockReset();
  afterMoneyHolderAccepted.mockReset();
  later.length = 0;
});

describe("acceptMoneyHolderAction (SUC-62)", () => {
  it("has the bot tell people once the new Money holder is saved", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: undefined });
    expect(await acceptMoneyHolderAction({ tripId: "t1", promptPayId: "0822222222" })).toEqual({ ok: true, data: undefined });
    expect(later).toHaveLength(1);
    later[0]!();
    expect(afterMoneyHolderAccepted).toHaveBeenCalledWith("t1");
  });

  it("tells nobody when accepting was refused", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    expect(await acceptMoneyHolderAction({ tripId: "t1", promptPayId: "0822222222" })).toMatchObject({ ok: false });
    expect(later).toHaveLength(0);
  });
});
