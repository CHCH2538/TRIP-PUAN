import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/pool-wallets", () => ({ changeReceivingAccount: { name: "changeReceivingAccount" } }));
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => later.push(fn) }));
const afterReceivingAccountChange = vi.fn();
vi.mock("@/server/line/receiving-account-notices", () => ({ afterReceivingAccountChange: (id: string) => afterReceivingAccountChange(id) }));

const { changeReceivingAccountAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  afterReceivingAccountChange.mockReset();
  later.length = 0;
});

describe("changeReceivingAccountAction (SUC-48)", () => {
  it("sends the typed ID or the QR text, leaving out blanks, then goes back with the toast", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { effectiveAt: null } });
    await expect(changeReceivingAccountAction("t1", undefined, null, form({ promptPayId: "", promptPayQr: "000201..." }))).rejects.toThrow(
      "redirect /trips/t1/members?accountChanged=1",
    );
    expect(runAction.mock.calls[0]![1]).toEqual({ tripId: "t1", promptPayId: undefined, promptPayQr: "000201..." });
  });

  it("goes back to Trip settings when opened from there", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { effectiveAt: null } });
    await expect(changeReceivingAccountAction("t1", "settings", null, form({ promptPayId: "0898765432" }))).rejects.toThrow(
      "redirect /trips/t1/settings?accountChanged=1",
    );
  });

  it("says the new account waits when it does (SUC-62): the page reads when from the Trip, not the link", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { effectiveAt: "2027-01-01T15:00:00.000Z" } });
    await expect(changeReceivingAccountAction("t1", undefined, null, form({ promptPayId: "0898765432" }))).rejects.toThrow(
      "redirect /trips/t1/members?accountChanged=waiting",
    );
  });

  it("returns a refusal as it is, without leaving the screen", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    expect(await changeReceivingAccountAction("t1", undefined, null, form({ promptPayId: "0898765432" }))).toEqual({ ok: false, error: "forbidden" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends a sign-in too old for a change back to this screen, which asks for a fresh one (SUC-48)", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    await expect(changeReceivingAccountAction("t1", "settings", null, form({ promptPayId: "0898765432" }))).rejects.toThrow(
      "redirect /trips/t1/promptpay?from=settings",
    );
  });

  it("has the bot tell people after the change is saved (SUC-62), and only then", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { effectiveAt: "2027-01-01T15:00:00.000Z" } });
    await expect(changeReceivingAccountAction("t1", undefined, null, form({ promptPayId: "0898765432" }))).rejects.toThrow("redirect");
    expect(later).toHaveLength(1);
    later[0]!();
    expect(afterReceivingAccountChange).toHaveBeenCalledWith("t1");

    later.length = 0;
    runAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    await changeReceivingAccountAction("t1", undefined, null, form({ promptPayId: "0898765432" }));
    expect(later).toHaveLength(0);
  });
});
