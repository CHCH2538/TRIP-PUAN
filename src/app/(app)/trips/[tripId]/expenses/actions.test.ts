import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
const runAction = vi.fn();
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}), runAction: (...args: unknown[]) => runAction(...args) }));
const isClosedTripFor = vi.fn(async () => false);
vi.mock("@/server/data/pool-expenses", () => ({
  addExpenseCategory: { name: "addExpenseCategory" },
  deletePoolExpense: { name: "deletePoolExpense" },
  recordPoolExpense: { name: "recordPoolExpense" },
  updatePoolExpense: { name: "updatePoolExpense" },
  isClosedTripFor: () => isClosedTripFor(),
}));
const removeReceiptFile = vi.fn(async () => undefined);
const receiptImages = { put: vi.fn(), get: vi.fn(), remove: removeReceiptFile };
vi.mock("@/server/data/receipt-images", () => ({ appwriteReceiptImages: () => receiptImages }));
vi.mock("@/server/data/receipts", () => ({
  attachReceipt: (deps: unknown) => ({ name: "attachReceipt", deps }),
  waiveReceipt: { name: "waiveReceipt" },
}));

const {
  addExpenseCategoryAction,
  attachReceiptAction,
  deletePoolExpenseAction,
  recordPoolExpenseAction,
  updatePoolExpenseAction,
  waiveReceiptAction,
} = await import("./actions");

const form = (entries: Array<[string, string]>) => {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
};

beforeEach(() => {
  runAction.mockReset();
  removeReceiptFile.mockClear();
  isClosedTripFor.mockResolvedValue(false);
});

describe("Pool expense actions", () => {
  it("sends the form as text, with every chosen Member, and nothing about shares", async () => {
    runAction.mockResolvedValue({ ok: false, error: "invalid", issues: [] });
    await recordPoolExpenseAction(
      "t1",
      null,
      form([
        ["title", "ราเมน"],
        ["amount", "1,500"],
        ["spentOn", "2027-01-01"],
        ["categoryId", "food"],
        ["note", ""],
        ["chargedTo", "some"],
        ["member", "m1"],
        ["member", "m3"],
        ["share", "999"],
      ]),
    );
    expect(runAction).toHaveBeenCalledWith(
      { name: "recordPoolExpense" },
      { tripId: "t1", title: "ราเมน", amount: "1,500", spentOn: "2027-01-01", categoryId: "food", note: "", chargedTo: "some", member: ["m1", "m3"] },
    );
  });

  it("sends the edit with the version the page bound, and returns a `changed` refusal as it is (SUC-57 L5)", async () => {
    const changed = { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
    runAction.mockResolvedValue(changed);
    expect(await updatePoolExpenseAction("t1", "x1", "0123456789abcdef", null, form([["title", "ราเมน"]]))).toEqual(changed);
    expect(runAction).toHaveBeenCalledWith({ name: "updatePoolExpense" }, expect.objectContaining({ tripId: "t1", expenseId: "x1", version: "0123456789abcdef" }));
  });

  it("says the Trip is Closed when that is why it was refused; otherwise keeps the refusal", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    expect(await deletePoolExpenseAction("t1", "x1")).toEqual({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValue(true);
    expect(await deletePoolExpenseAction("t1", "x1")).toEqual({ ok: false, error: "closed" });
  });

  it("goes back with a one-time toast: recorded and deleted to the Pool log, edited to the expense", async () => {
    runAction.mockResolvedValue({ ok: true, data: { expenseId: "x1" } });
    await expect(recordPoolExpenseAction("t1", null, form([]))).rejects.toThrow(/^redirect \/trips\/t1\/pool-log\?added=1$/);
    await expect(updatePoolExpenseAction("t1", "x1", "0123456789abcdef", null, form([]))).rejects.toThrow(/^redirect \/trips\/t1\/expenses\/x1\?edited=1$/);
    runAction.mockResolvedValue({ ok: true, data: { receiptFileId: null } });
    await expect(deletePoolExpenseAction("t1", "x1")).rejects.toThrow(/^redirect \/trips\/t1\/pool-log\?deletedExpense=1$/);
    expect(removeReceiptFile).not.toHaveBeenCalled();
  });

  it("removes a deleted expense's Receipt photo from the bucket, only once the delete is saved", async () => {
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await deletePoolExpenseAction("t1", "x1");
    expect(removeReceiptFile).not.toHaveBeenCalled();
    runAction.mockResolvedValue({ ok: true, data: { receiptFileId: "f1" } });
    await expect(deletePoolExpenseAction("t1", "x1")).rejects.toThrow(/^redirect /);
    expect(removeReceiptFile).toHaveBeenCalledWith("f1");
  });

  it("turns a name the Trip already has into `duplicate` with its id", async () => {
    runAction.mockResolvedValueOnce({ ok: true, data: { duplicateOf: "food" } });
    expect(await addExpenseCategoryAction("t1", "อาหาร")).toEqual({ ok: false, error: "duplicate", existingId: "food" });
    runAction.mockResolvedValueOnce({ ok: true, data: { category: { categoryId: "c9", name: "ช้อปปิ้ง" } } });
    expect(await addExpenseCategoryAction("t1", "ช้อปปิ้ง")).toEqual({ ok: true, data: { categoryId: "c9", name: "ช้อปปิ้ง" } });
  });
});

describe("Receipt actions (SUC-21)", () => {
  const withFile = (file: File | string | null) => {
    const data = new FormData();
    if (file !== null) data.append("receipt", file);
    return data;
  };

  it("sends the photo's bytes with the bound tripId and expenseId, and nothing else from the form", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    const data = withFile(new File([new Uint8Array([0xff, 0xd8, 0xff])], "r.jpg", { type: "image/jpeg" }));
    data.append("tripId", "evil");
    expect(await attachReceiptAction("t1", "x1", null, data)).toEqual({ ok: true, data: undefined });
    const [mutation, input] = runAction.mock.calls[0]!;
    expect(mutation).toMatchObject({ name: "attachReceipt", deps: { images: receiptImages } });
    expect(input).toEqual({ tripId: "t1", expenseId: "x1", image: new Uint8Array([0xff, 0xd8, 0xff]) });
  });

  it("refuses a missing, empty or too big photo before reading it", async () => {
    for (const data of [withFile(null), withFile("text"), withFile(new File([], "r.jpg"))]) {
      expect(await attachReceiptAction("t1", "x1", null, data)).toEqual({ ok: false, error: "invalid", issues: [{ path: "receipt", code: "required" }] });
    }
    const big = new File([new Uint8Array(1.5 * 1024 * 1024 + 1)], "r.jpg");
    expect(await attachReceiptAction("t1", "x1", null, withFile(big))).toEqual({ ok: false, error: "invalid", issues: [{ path: "receipt", code: "too_big" }] });
    expect(runAction).not.toHaveBeenCalled();
  });

  it("waives with only the bound ids, and says the Trip is Closed when that is why either was refused", async () => {
    runAction.mockResolvedValue({ ok: true, data: undefined });
    expect(await waiveReceiptAction("t1", "x1")).toEqual({ ok: true, data: undefined });
    expect(runAction).toHaveBeenCalledWith({ name: "waiveReceipt" }, { tripId: "t1", expenseId: "x1" });
    runAction.mockResolvedValue({ ok: false, error: "forbidden" });
    isClosedTripFor.mockResolvedValue(true);
    expect(await waiveReceiptAction("t1", "x1")).toEqual({ ok: false, error: "closed" });
    const photo = withFile(new File([new Uint8Array([0xff, 0xd8, 0xff])], "r.jpg"));
    expect(await attachReceiptAction("t1", "x1", null, photo)).toEqual({ ok: false, error: "closed" });
  });
});
