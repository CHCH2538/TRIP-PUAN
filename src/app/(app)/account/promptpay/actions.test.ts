import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidatePath(path) }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({
  runAction: (...args: unknown[]) => runAction(...args),
  getDataContext: async () => ({ actor: { userId: "U-me", name: "แพร" }, db: {} }),
}));
const later: Array<() => unknown> = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => later.push(fn) }));
const afterOwnAccountChanged = vi.fn();
const afterOwnAccountCancelled = vi.fn();
const afterOwnAccountRemoved = vi.fn();
vi.mock("@/server/line/receiving-account-notices", () => ({
  afterOwnAccountChanged: (id: string) => afterOwnAccountChanged(id),
  afterOwnAccountCancelled: (id: string) => afterOwnAccountCancelled(id),
  afterOwnAccountRemoved: (id: string) => afterOwnAccountRemoved(id),
}));
vi.mock("@/server/data/account-promptpay", () => ({
  setMyPersonalAccount: { name: "setMyPersonalAccount" },
  removeMyPersonalAccount: { name: "removeMyPersonalAccount" },
  cancelMyPersonalAccountChange: { name: "cancelMyPersonalAccountChange" },
}));

const { cancelMyPersonalAccountChangeAction, removeMyPromptPayAction, setMyPromptPayAction } = await import("./actions");

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  redirect.mockClear();
  revalidatePath.mockClear();
  afterOwnAccountChanged.mockReset();
  afterOwnAccountCancelled.mockReset();
  afterOwnAccountRemoved.mockReset();
  later.length = 0;
});

describe("setMyPromptPayAction (SUC-38)", () => {
  it("has the bot tell the signed-in person after a change, never after a first save (SUC-62)", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "saved" });
    await expect(setMyPromptPayAction(undefined, null, form({ promptPayId: "0898765432" }))).rejects.toThrow("redirect");
    expect(later).toHaveLength(0);

    runAction.mockResolvedValueOnce({ ok: true, data: "changed" });
    await expect(setMyPromptPayAction(undefined, null, form({ promptPayId: "0898765432", userId: "U-someone" }))).rejects.toThrow("redirect");
    expect(later).toHaveLength(1);
    later[0]!();
    expect(afterOwnAccountChanged).toHaveBeenCalledWith("U-me");
  });

  it("a replace that waits (ADR 0008): the bot tells them, and they land on this screen", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "waiting" });
    await expect(setMyPromptPayAction("t1", null, form({ promptPayId: "0898765432" }))).rejects.toThrow("redirect /account/promptpay?from=t1&promptPay=waiting");
    expect(later).toHaveLength(1);
    later[0]!();
    expect(afterOwnAccountChanged).toHaveBeenCalledWith("U-me");
  });

  it("sends only the typed ID or the QR text, leaving out blanks and anything else, then lands with the toast", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "saved" });
    await expect(setMyPromptPayAction("t1", null, form({ promptPayId: "", promptPayQr: "000201...", userId: "U2" }))).rejects.toThrow(
      "redirect /trips/t1/members?promptPay=saved",
    );
    expect(runAction).toHaveBeenCalledWith({ name: "setMyPersonalAccount" }, { promptPayId: undefined, promptPayQr: "000201..." });
  });

  it("SUC-87: sends a bank account's three fields as typed, with the method; the mutation checks them", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "saved" });
    // Fake values only.
    const sent = form({ receivingMethod: "bank", bankCode: "004", bankAccountNumber: "123-456-7890", bankAccountName: "บุญมา สมใจ", userId: "U2", memberId: "m2" });
    await expect(setMyPromptPayAction(undefined, null, sent)).rejects.toThrow("redirect /account/promptpay?promptPay=saved");
    expect(runAction).toHaveBeenCalledWith(
      { name: "setMyPersonalAccount" },
      { receivingMethod: "bank", promptPayId: undefined, promptPayQr: undefined, bankCode: "004", bankAccountNumber: "123-456-7890", bankAccountName: "บุญมา สมใจ" },
    );
  });

  it("says changed after a change, on this screen when not opened from a Trip", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "changed" });
    await expect(setMyPromptPayAction(undefined, null, form({ promptPayId: "0898765432" }))).rejects.toThrow(
      "redirect /account/promptpay?promptPay=changed",
    );
  });

  it("returns a refusal as it is, without leaving the screen", async () => {
    const refusal = { ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "same" }] };
    runAction.mockResolvedValueOnce(refusal);
    expect(await setMyPromptPayAction("t1", null, form({ promptPayId: "0898765432" }))).toEqual(refusal);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends a change on a sign-in too old back to this screen, which asks for a fresh one (SUC-48)", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    await expect(setMyPromptPayAction("t1", null, form({ promptPayId: "0898765432" }))).rejects.toThrow("redirect /account/promptpay?from=t1&reauth=1");
  });
});

describe("removeMyPromptPayAction (SUC-38)", () => {
  it("removes the actor's own, sending nothing from the form", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: undefined });
    await expect(removeMyPromptPayAction("t1")).rejects.toThrow("redirect /trips/t1/members?promptPay=removed");
    expect(runAction).toHaveBeenCalledWith({ name: "removeMyPersonalAccount" }, {});
  });

  it("returns a failure as it is", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "failed" });
    expect(await removeMyPromptPayAction(undefined)).toEqual({ ok: false, error: "failed" });
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("cancelMyPersonalAccountChangeAction (ADR 0008 §6)", () => {
  it("cancels the signed-in person's own waiting change, reading nothing from the browser", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "cancelled" });
    expect(await cancelMyPersonalAccountChangeAction()).toEqual({ ok: true, data: "cancelled" });
    expect(runAction).toHaveBeenCalledWith({ name: "cancelMyPersonalAccountChange" }, {});
    expect(revalidatePath).toHaveBeenCalledWith("/account/promptpay");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns a refusal as it is", async () => {
    runAction.mockResolvedValueOnce({ ok: false, error: "failed" });
    expect(await cancelMyPersonalAccountChangeAction()).toEqual({ ok: false, error: "failed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("the 1:1 notices after a cancel or a remove (SUC-96)", () => {
  it("a waiting change cancelled: the bot tells the signed-in person after the change, not when there was nothing to cancel or it failed", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "nothing" });
    await cancelMyPersonalAccountChangeAction();
    runAction.mockResolvedValueOnce({ ok: false, error: "failed" });
    await cancelMyPersonalAccountChangeAction();
    expect(later).toHaveLength(0);

    runAction.mockResolvedValueOnce({ ok: true, data: "cancelled" });
    await cancelMyPersonalAccountChangeAction();
    expect(later).toHaveLength(1);
    expect(afterOwnAccountCancelled).not.toHaveBeenCalled();
    later[0]!();
    expect(afterOwnAccountCancelled).toHaveBeenCalledWith("U-me");
  });

  it("the account removed: the bot tells the signed-in person after the change, not when there was nothing to remove or it failed", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "nothing" });
    await expect(removeMyPromptPayAction("t1")).rejects.toThrow("redirect");
    runAction.mockResolvedValueOnce({ ok: false, error: "failed" });
    await removeMyPromptPayAction("t1");
    expect(later).toHaveLength(0);

    runAction.mockResolvedValueOnce({ ok: true, data: "removed" });
    await expect(removeMyPromptPayAction("t1")).rejects.toThrow("redirect");
    expect(later).toHaveLength(1);
    expect(afterOwnAccountRemoved).not.toHaveBeenCalled();
    later[0]!();
    expect(afterOwnAccountRemoved).toHaveBeenCalledWith("U-me");
  });

  it("one remove that also cancels a waiting change sends only the removed notice, never both", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: "removed" });
    await expect(removeMyPromptPayAction("t1")).rejects.toThrow("redirect");
    expect(later).toHaveLength(1);
    later[0]!();
    expect(afterOwnAccountRemoved).toHaveBeenCalledTimes(1);
    expect(afterOwnAccountCancelled).not.toHaveBeenCalled();
  });
});
