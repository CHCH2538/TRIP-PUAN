import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/data/mutation";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";

let fake = fakeTablesDb();
let bucket = fakeSlipImages();
let actor: Actor | null = null;
vi.mock("@/server/data", () => ({ getDataContext: async () => ({ actor, db: fake.db }) }));
vi.mock("@/server/data/receipt-images", () => ({ appwriteReceiptImages: () => bucket.images }));

const { GET } = await import("./route");

const MEMBER = "U11111111111111111111111111111111";
const OTHER = "U22222222222222222222222222222222";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

const get = (tripId: string, expenseId: string) =>
  GET(new Request("http://localhost/x"), { params: Promise.resolve({ tripId, expenseId }) });

beforeEach(() => {
  fake = fakeTablesDb();
  bucket = fakeSlipImages();
  actor = null;
  // Trip t1 with a Member and an expense with a Receipt; Trip t2 with someone else and its own expense.
  fake.tables("trips").push({ $id: "t1", closedAt: null, archivedAt: null, deletingAt: null }, { $id: "t2", closedAt: null, archivedAt: null, deletingAt: null });
  fake.tables("members").push({ $id: "m1", tripId: "t1", userId: MEMBER, name: "Guy" }, { $id: "m2", tripId: "t2", userId: OTHER, name: "x" });
  fake.tables("pool_expenses").push(
    { $id: "e1", tripId: "t1", recordedByMemberId: "m1", receiptFileId: "f1" },
    { $id: "e2", tripId: "t2", recordedByMemberId: "m2", receiptFileId: "f2" },
    { $id: "e3", tripId: "t1", recordedByMemberId: "m1", receiptFileId: null },
  );
  bucket.files.set("f1", JPEG);
  bucket.files.set("f2", JPEG);
});

describe("GET a Receipt photo", () => {
  it("serves a Member of the Trip a private, uncached JPEG", async () => {
    actor = { userId: MEMBER, name: "Guy" };
    const response = await get("t1", "e1");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
  });

  it("serves an own-money cost's Receipt to any Member, a plain one included (SUC-84: it counts at once, so it is not an unapproved Advance)", async () => {
    const PLAIN = "U33333333333333333333333333333333";
    fake.tables("members").push({ $id: "m3", tripId: "t1", userId: PLAIN, name: "Bee" });
    fake.tables("pool_expenses").push({
      $id: "e4",
      tripId: "t1",
      recordedByMemberId: "m1",
      paidByMemberId: "m1",
      advanceStatus: "approved",
      ownMoney: true,
      receiptFileId: "f1",
    });
    actor = { userId: PLAIN, name: "Bee" };
    const response = await get("t1", "e4");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    // Still private to the Trip: a stranger gets the bare 404.
    actor = { userId: OTHER, name: "x" };
    expect((await get("t1", "e4")).status).toBe(404);
  });

  it("is a bare 404 while the Trip is being deleted", async () => {
    actor = { userId: MEMBER, name: "Guy" };
    fake.tables("trips")[0]!.deletingAt = "2027-01-01T00:00:00.000Z";
    const response = await get("t1", "e1");
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  it("is the same bare 404 with no session, for a non-Member, for another Trip's expense and with no Receipt", async () => {
    const cases: Array<[Actor | null, string, string]> = [
      [null, "t1", "e1"],
      [{ userId: OTHER, name: "x" }, "t1", "e1"],
      // A Member of t1 asking for t2's expense through t1's path.
      [{ userId: MEMBER, name: "Guy" }, "t1", "e2"],
      [{ userId: MEMBER, name: "Guy" }, "t1", "e3"],
      [{ userId: MEMBER, name: "Guy" }, "t1", "missing"],
    ];
    for (const [who, tripId, expenseId] of cases) {
      actor = who;
      const response = await get(tripId, expenseId);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await response.text()).toBe("");
    }
  });
});
