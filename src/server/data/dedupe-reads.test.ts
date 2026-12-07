import { Query } from "node-appwrite";
import { describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { dedupeReads } from "./dedupe-reads";

const DB = { databaseId: "tp" };

/** A fake database whose reads are counted, and the same database read once per request on top. */
function setUp() {
  const fake = fakeTablesDb();
  const listRows = vi.spyOn(fake.db, "listRows");
  const getRow = vi.spyOn(fake.db, "getRow");
  return { fake, listRows, getRow, db: dedupeReads(fake.db) };
}

describe("dedupeReads (SUC-65)", () => {
  it("sends the same read to the database once, even while the first is still on its way", async () => {
    const { fake, db, listRows, getRow } = setUp();
    await fake.db.createRow({ ...DB, tableId: "trips", rowId: "t1", data: { name: "ญี่ปุ่น" } });
    const list = { ...DB, tableId: "members", queries: [Query.equal("tripId", "t1")] };
    await Promise.all([db.listRows(list), db.listRows(list), db.getRow({ ...DB, tableId: "trips", rowId: "t1" })]);
    await db.getRow({ ...DB, tableId: "trips", rowId: "t1" });
    expect(listRows).toHaveBeenCalledTimes(1);
    expect(getRow).toHaveBeenCalledTimes(1);
  });

  it("reads again when anything differs: the table, the row or a query", async () => {
    const { db, listRows } = setUp();
    await db.listRows({ ...DB, tableId: "members", queries: [Query.equal("tripId", "t1")] });
    await db.listRows({ ...DB, tableId: "members", queries: [Query.equal("tripId", "t2")] });
    await db.listRows({ ...DB, tableId: "payments", queries: [Query.equal("tripId", "t1")] });
    await db.listRows({ ...DB, tableId: "members", queries: [Query.equal("tripId", "t1"), Query.limit(1)] });
    expect(listRows).toHaveBeenCalledTimes(4);
  });

  it("gives every caller its own copy, so one caller changing what it got can't change another's", async () => {
    const { fake, db } = setUp();
    await fake.db.createRow({ ...DB, tableId: "trips", rowId: "t1", data: { name: "ญี่ปุ่น" } });
    const first = await db.getRow({ ...DB, tableId: "trips", rowId: "t1" });
    (first as Record<string, unknown>).name = "changed";
    expect(await db.getRow({ ...DB, tableId: "trips", rowId: "t1" })).toMatchObject({ name: "ญี่ปุ่น" });
  });

  it("forgets every read once anything writes, so a read after a write sees it", async () => {
    const { db, listRows } = setUp();
    const list = { ...DB, tableId: "members", queries: [Query.equal("tripId", "t1")] };
    expect((await db.listRows(list)).rows).toEqual([]);
    await db.createRow({ ...DB, tableId: "members", rowId: "m1", data: { tripId: "t1" } });
    expect((await db.listRows(list)).rows).toEqual([expect.objectContaining({ $id: "m1" })]);
    expect(listRows).toHaveBeenCalledTimes(2);
  });

  it("doesn't keep a failed read: the next caller asks again", async () => {
    const { fake, db, getRow } = setUp();
    const row = { ...DB, tableId: "trips", rowId: "t1" };
    await fake.db.createRow({ ...row, data: { name: "ญี่ปุ่น" } });
    getRow.mockRejectedValueOnce(Object.assign(new Error("Server error"), { code: 500 }));
    await expect(db.getRow(row)).rejects.toMatchObject({ code: 500 });
    expect(await db.getRow(row)).toMatchObject({ $id: "t1" });
    expect(getRow).toHaveBeenCalledTimes(2);
  });

  it("keeps a row that isn't there (404) like any other answer, until something writes", async () => {
    const { db, getRow } = setUp();
    const row = { ...DB, tableId: "settlements", rowId: "t1" };
    await Promise.all([expect(db.getRow(row)).rejects.toMatchObject({ code: 404 }), expect(db.getRow(row)).rejects.toMatchObject({ code: 404 })]);
    await expect(db.getRow(row)).rejects.toMatchObject({ code: 404 });
    expect(getRow).toHaveBeenCalledTimes(1);
    await db.createRow({ ...row, data: { tripId: "t1" } });
    expect(await db.getRow(row)).toMatchObject({ $id: "t1" });
    expect(getRow).toHaveBeenCalledTimes(2);
  });

  it("still asks again after a 404 from a list read (only a missing row is an answer)", async () => {
    const { db, listRows } = setUp();
    const list = { ...DB, tableId: "members", queries: [Query.equal("tripId", "t1")] };
    listRows.mockRejectedValueOnce(Object.assign(new Error("Table not found"), { code: 404 }));
    await expect(db.listRows(list)).rejects.toMatchObject({ code: 404 });
    expect((await db.listRows(list)).rows).toEqual([]);
    expect(listRows).toHaveBeenCalledTimes(2);
  });

  it("keeps nothing between two databases (two requests)", async () => {
    const fake = fakeTablesDb();
    const getRow = vi.spyOn(fake.db, "getRow");
    await fake.db.createRow({ ...DB, tableId: "trips", rowId: "t1", data: {} });
    await dedupeReads(fake.db).getRow({ ...DB, tableId: "trips", rowId: "t1" });
    await dedupeReads(fake.db).getRow({ ...DB, tableId: "trips", rowId: "t1" });
    expect(getRow).toHaveBeenCalledTimes(2);
  });
});
