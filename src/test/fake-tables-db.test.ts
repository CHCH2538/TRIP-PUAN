import { describe, expect, it } from "vitest";
import { fakeTablesDb } from "./fake-tables-db";

// Like Appwrite, a transaction's unique indexes are checked again when it commits: a clash with a row
// written since it was staged fails the whole commit with 409, and nothing of it is applied.

const at = { databaseId: "tp", tableId: "members" };

describe("fakeTablesDb transactions", () => {
  it("refuses a commit whose staged update now clashes with a unique index, and applies none of it", async () => {
    const fake = fakeTablesDb();
    await fake.db.createRow({ ...at, rowId: "m1", data: { tripId: "t1", userId: null, name: "น้อง" } });
    const { $id: transactionId } = await fake.db.createTransaction();
    await fake.db.updateRow({ ...at, rowId: "m1", data: { userId: "U1" }, transactionId });
    await fake.db.createRow({ databaseId: "tp", tableId: "change_history", rowId: "h1", data: { tripId: "t1" }, transactionId });
    // Written since: the same person, in the same Trip.
    await fake.db.createRow({ ...at, rowId: "m2", data: { tripId: "t1", userId: "U1", name: "คนอื่น" } });

    await expect(fake.db.updateTransaction({ transactionId, commit: true })).rejects.toMatchObject({ code: 409 });
    expect(fake.tables("members").find((m) => m.$id === "m1")!.userId).toBeNull();
    expect(fake.tables("change_history")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses a staged create that now clashes", async () => {
    const fake = fakeTablesDb();
    const { $id: transactionId } = await fake.db.createTransaction();
    await fake.db.createRow({ ...at, rowId: "m1", data: { tripId: "t1", userId: "U1", name: "a" }, transactionId });
    await fake.db.createRow({ ...at, rowId: "m2", data: { tripId: "t1", userId: "U1", name: "b" } });
    await expect(fake.db.updateTransaction({ transactionId, commit: true })).rejects.toMatchObject({ code: 409 });
    expect(fake.tables("members").map((m) => m.$id)).toEqual(["m2"]);
  });

  it("commits a staged update that clashes with nothing", async () => {
    const fake = fakeTablesDb();
    await fake.db.createRow({ ...at, rowId: "m1", data: { tripId: "t1", userId: null, name: "น้อง" } });
    const { $id: transactionId } = await fake.db.createTransaction();
    await fake.db.updateRow({ ...at, rowId: "m1", data: { userId: "U1" }, transactionId });
    await fake.db.updateTransaction({ transactionId, commit: true });
    expect(fake.tables("members")[0]!.userId).toBe("U1");
  });
});
