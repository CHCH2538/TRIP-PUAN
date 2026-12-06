import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ runAction: (...args: unknown[]) => runAction(...args) }));
vi.mock("@/server/data/account-delete", () => ({ deleteAccount: { name: "deleteAccount" } }));
const endSession = vi.fn();
vi.mock("@/server/auth/session", () => ({ endSession: () => endSession() }));

const { deleteAccountAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  redirect.mockClear();
  endSession.mockClear();
});

describe("deleteAccountAction (SUC-54)", () => {
  it("sends only the typed phrase, then signs out and shows the deleted screen", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: undefined });
    await expect(deleteAccountAction(null, form({ confirm: "ลบบัญชี", userId: "U2" }))).rejects.toThrow("redirect /account-deleted");
    expect(runAction).toHaveBeenCalledWith({ name: "deleteAccount" }, { confirm: "ลบบัญชี" });
    expect(endSession).toHaveBeenCalledOnce();
  });

  it("sends someone whose sign-in went stale back to the sheet, which asks for a fresh LINE sign-in", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    await expect(deleteAccountAction(null, form({ confirm: "ลบบัญชี" }))).rejects.toThrow("redirect /account?delete=1");
    expect(endSession).not.toHaveBeenCalled();
  });

  it("returns a refusal as it is, still signed in", async () => {
    const refusal = { ok: false, error: "forbidden" };
    runAction.mockResolvedValueOnce(refusal);
    expect(await deleteAccountAction(null, form({}))).toEqual(refusal);
    expect(runAction).toHaveBeenCalledWith({ name: "deleteAccount" }, { confirm: "" });
    expect(endSession).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
