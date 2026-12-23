import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}), runAction: (...args: unknown[]) => runAction(...args) }));
const isClosedTripFor = vi.fn(async () => false);
vi.mock("@/server/data/pool-expenses", () => ({ isClosedTripFor: () => isClosedTripFor() }));
vi.mock("@/server/data/side-expenses", () => ({
  deleteSideExpense: { name: "deleteSideExpense" },
  recordSideExpense: { name: "recordSideExpense" },
  updateSideExpense: { name: "updateSideExpense" },
}));

vi.mock("@/server/data/trip-money", () => ({ setMyBudget: { name: "setMyBudget" } }));

const { setMyBudgetAction, deleteSideExpenseAction, recordSideExpenseAction, updateSideExpenseAction } = await import("./actions");

const form = (entries: Array<[string, string]>) => {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  isClosedTripFor.mockResolvedValue(false);
});

describe("Side expense actions", () => {
  it("sends the two switches of a no-pool Trip's form only when the form has them (SUC-113)", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [] });
    await recordSideExpenseAction("t1", null, form([["amount", "100"], ["payBack", "0"]]));
    expect(runAction.mock.lastCall![1]).toMatchObject({ payBack: "0" });
    expect(runAction.mock.lastCall![1]).not.toHaveProperty("hide");
    await recordSideExpenseAction("t1", null, form([["amount", "100"], ["hide", "owner"]]));
    expect(runAction.mock.lastCall![1]).toMatchObject({ hide: "owner" });
    expect(runAction.mock.lastCall![1]).not.toHaveProperty("payBack");
  });

  it("saves the person's own budget and goes back to รายจ่าย (SUC-113)", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await expect(setMyBudgetAction("t1", null, form([["amount", "5,000"]]))).rejects.toThrow("redirect /trips/t1/side-expenses?budgetSaved=1");
    expect(runAction).toHaveBeenCalledWith({ name: "setMyBudget" }, { tripId: "t1", amount: "5,000" });
  });

  it("sends the form as text with every chosen Member, and nothing about who paid or the shares", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [] });
    await recordSideExpenseAction(
      "t1",
      null,
      form([
        ["amount", "1,500"],
        ["title", "ค่านวด"],
        ["spentOn", "2027-01-01"],
        ["categoryId", "food"],
        ["note", ""],
        ["member", "m1"],
        ["member", "m3"],
        ["paidByMemberId", "m9"],
        ["share", "999"],
      ]),
    );
    expect(runAction).toHaveBeenCalledWith(
      { name: "recordSideExpense" },
      { tripId: "t1", title: "ค่านวด", amount: "1,500", spentOn: "2027-01-01", categoryId: "food", note: "", chargedTo: "some", member: ["m1", "m3"] },
    );
  });

  it("always sends the chosen Members as they are: a `chargedTo` from the browser is ignored", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [] });
    await recordSideExpenseAction("t1", null, form([["chargedTo", "all"]]));
    expect(runAction).toHaveBeenLastCalledWith({ name: "recordSideExpense" }, expect.objectContaining({ chargedTo: "some", member: [] }));
  });

  it("binds the Side expense on edit and delete", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await updateSideExpenseAction("t1", "s1", null, form([["amount", "5"]]));
    expect(runAction).toHaveBeenLastCalledWith({ name: "updateSideExpense" }, expect.objectContaining({ tripId: "t1", sideExpenseId: "s1", amount: "5" }));
    await deleteSideExpenseAction("t1", "s1");
    expect(runAction).toHaveBeenLastCalledWith({ name: "deleteSideExpense" }, { tripId: "t1", sideExpenseId: "s1" });
  });

  it("says the Trip is Closed when that is why it was refused; otherwise keeps the refusal", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await deleteSideExpenseAction("t1", "s1")).toEqual({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValue(true);
    expect(await deleteSideExpenseAction("t1", "s1")).toEqual({ ok: false, error: "closed" });
  });

  it("goes back with a one-time toast: recorded and deleted to the list, edited to the Side expense", async () => {
    runAction.mockResolvedValue({ ok: true, data: { sideExpenseId: "s1" } });
    await expect(recordSideExpenseAction("t1", null, form([]))).rejects.toThrow(/^redirect \/trips\/t1\/side-expenses\?added=1$/);
    await expect(updateSideExpenseAction("t1", "s1", null, form([]))).rejects.toThrow(/^redirect \/trips\/t1\/side-expenses\/s1\?edited=1$/);
    runAction.mockResolvedValue({ ok: true, data: undefined });
    await expect(deleteSideExpenseAction("t1", "s1")).rejects.toThrow(/^redirect \/trips\/t1\/side-expenses\?deletedSide=1$/);
  });
});
