import { describe, expect, it } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { addChange, withChangeSource } from "./change-history";
import { DATABASE_ID, TABLES } from "./schema";

/** SUC-29, SUC-90: a change made through an AI app carries the app's host on its Change history row, and nowhere else. */
describe("withChangeSource", () => {
  it("adds the app's host to every change_history row, inside a transaction too", async () => {
    const fake = fakeTablesDb();
    const db = withChangeSource(fake.db, "chatgpt.com");
    const { $id: transactionId } = await db.createTransaction();
    await addChange(db, { tripId: "t1", memberId: "m1", memberName: "ต้น", action: "collection_created", targetId: "c1" }, transactionId);
    await db.updateTransaction({ transactionId, commit: true });
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.changeHistory, rowId: "direct", data: { tripId: "t1", action: "member_left" } });

    expect(fake.tables("change_history").map((r) => r.viaHost)).toEqual(["chatgpt.com", "chatgpt.com"]);
    expect(fake.tables("change_history").filter((r) => "via" in r)).toEqual([]);
  });

  it("never takes the host from the data it is given", async () => {
    const fake = fakeTablesDb();
    const db = withChangeSource(fake.db, "chatgpt.com");
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.changeHistory, rowId: "x", data: { tripId: "t1", viaHost: "claude.ai" } });
    expect(fake.tables("change_history")[0]!.viaHost).toBe("chatgpt.com");
  });

  it("passes every other table and call through untouched", async () => {
    const fake = fakeTablesDb();
    const db = withChangeSource(fake.db, "chatgpt.com");
    const data = { tripId: "t1", name: "น้อง", userId: null };
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: "m1", data });
    await db.createRow({ databaseId: DATABASE_ID, tableId: TABLES.payments, rowId: "p1", data: { tripId: "t1", amountSatang: 100 } });
    await db.updateRow({ databaseId: DATABASE_ID, tableId: TABLES.members, rowId: "m1", data: { name: "น้องเล็ก" } });

    expect(fake.tables("members")[0]).not.toHaveProperty("viaHost");
    expect(fake.tables("members")[0]!.name).toBe("น้องเล็ก");
    expect(fake.tables("payments")[0]).not.toHaveProperty("viaHost");
    expect(data).toEqual({ tripId: "t1", name: "น้อง", userId: null });
    const { rows } = await db.listRows({ databaseId: DATABASE_ID, tableId: TABLES.members });
    expect(rows.map((r) => r.$id)).toEqual(["m1"]);
  });

  it("an unwrapped database writes no host (the app and the bot)", async () => {
    const fake = fakeTablesDb();
    await addChange(fake.db, { tripId: "t1", memberId: "m1", memberName: "ต้น", action: "collection_created", targetId: "c1" }, "");
    expect(fake.tables("change_history")[0]).not.toHaveProperty("viaHost");
  });
});
