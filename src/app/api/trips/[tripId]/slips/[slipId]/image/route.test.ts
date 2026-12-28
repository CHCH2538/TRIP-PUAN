import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/data/mutation";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";

// SUC-75 item 4: the full-screen Slip in Approvals loads this same route as the thumbnail, so this is
// the one access check for both. The Money holder may open it; a non-Member never can.

let fake = fakeTablesDb();
let bucket = fakeSlipImages();
let actor: Actor | null = null;
vi.mock("@/server/data", () => ({ getDataContext: async () => ({ actor, db: fake.db }) }));
vi.mock("@/server/data/slip-images", () => ({ appwriteSlipImages: () => bucket.images }));

const { GET } = await import("./route");

const CREATOR = "U00000000000000000000000000000000";
const SENDER = "U11111111111111111111111111111111";
const HOLDER = "U22222222222222222222222222222222";
const MEMBER = "U33333333333333333333333333333333";
const STRANGER = "U44444444444444444444444444444444";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

const get = (tripId: string, slipId: string) => GET(new Request("http://localhost/x"), { params: Promise.resolve({ tripId, slipId }) });
const as = (userId: string): Actor => ({ userId, name: "x" });

beforeEach(() => {
  fake = fakeTablesDb();
  bucket = fakeSlipImages();
  actor = null;
  // Trip t1: a sender, the Money holder, another Member. Trip t2 belongs to a stranger.
  fake.tables("trips").push(
    { $id: "t1", creatorUserId: CREATOR, closedAt: null, archivedAt: null, deletingAt: null },
    { $id: "t2", creatorUserId: STRANGER, closedAt: null, archivedAt: null, deletingAt: null },
  );
  fake.tables("members").push(
    { $id: "m0", tripId: "t1", userId: CREATOR, name: "Ton" },
    { $id: "m1", tripId: "t1", userId: SENDER, name: "Guy" },
    { $id: "m2", tripId: "t1", userId: HOLDER, name: "Prae" },
    { $id: "m3", tripId: "t1", userId: MEMBER, name: "Mint" },
    { $id: "m4", tripId: "t2", userId: STRANGER, name: "x" },
  );
  fake.tables("pool_wallets").push({ $id: "w1", tripId: "t1", moneyHolderMemberId: "m2" });
  fake.tables("slips").push({ $id: "s1", tripId: "t1", memberId: "m1", status: "sent" });
  bucket.files.set("s1", JPEG);
});

describe("GET a Slip image (the thumbnail and the full screen)", () => {
  it("serves the Money holder and the sender a private, uncached JPEG", async () => {
    for (const who of [HOLDER, SENDER]) {
      actor = as(who);
      const response = await get("t1", "s1");
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    }
  });

  it("is the same bare 404 for a non-Member, the Trip creator (SUC-117), another Member, no session, and through another Trip's path", async () => {
    const cases: Array<[Actor | null, string]> = [
      [as(STRANGER), "t1"],
      [as(CREATOR), "t1"],
      [as(MEMBER), "t1"],
      [null, "t1"],
      // The stranger's own Trip in the path does not reach t1's Slip.
      [as(STRANGER), "t2"],
    ];
    for (const [who, tripId] of cases) {
      actor = who;
      const response = await get(tripId, "s1");
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await response.text()).toBe("");
    }
  });
});
