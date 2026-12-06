import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, memberIdOf, resetSlipTrip, setup, STRANGER, stranger, ton } from "@/test/slip-trip";
import { approveClaim } from "./claims";
import { joinTrip, moneyRecords } from "./members";
import { ForbiddenError, type MutationContext } from "./mutation";
import { getChangeHistoryFor } from "./pool-log";
import { turnOffInviteLink } from "./invites";

// SUC-61: joining by the Invite link writes member_joined, in the same transaction as the Member row
// change, on all three paths: a new Member, an immediate claim of a Name-only Member, and a claim the
// Trip creator approves later. The joiner is the row's Member and its subject; no token, invite or LINE ID.

beforeEach(() => {
  resetSlipTrip();
  vi.restoreAllMocks();
});

const history = () => fake.tables("change_history");
const joinedRows = () => history().filter((r) => r.action === "member_joined");
const tokenOf = () => fake.tables("invites")[0]!.token as string;
const claimOf = (memberId: string) => fake.tables("claims").find((c) => c.memberId === memberId);

/** Names the joiner only as a Member: never the token, the invites row or a LINE user ID. */
function expectOnlyAMember(row: object, token: string) {
  const json = JSON.stringify(row);
  for (const secret of [token, fake.tables("invites")[0]!.$id, STRANGER]) expect(json).not.toContain(secret);
  expect(json).not.toMatch(/token|invite|userId|https?:/i);
}

/** Makes every Change history write fail, as a database error would. */
function failHistoryWrites() {
  const db = fake.db as unknown as { createRow: (params: { tableId: string }) => Promise<unknown> };
  const createRow = db.createRow.bind(db);
  vi.spyOn(db, "createRow").mockImplementation(async (params) => {
    if (params.tableId === "change_history") throw Object.assign(new Error("boom"), { code: 500 });
    return createRow(params);
  });
}

describe("joining as a new Member", () => {
  it("writes one member_joined row: the joiner is its Member and its subject; a double tap writes no second", async () => {
    const { tripId } = await setup();
    const token = tokenOf();
    const from = history().length;
    await joinTrip.execute(stranger(), { token });
    await joinTrip.execute(stranger(), { token });
    const me = memberIdOf("คนอื่น");
    expect(history().slice(from)).toEqual([
      expect.objectContaining({ tripId, action: "member_joined", memberId: me, memberName: "คนอื่น", targetId: me, fields: null, reason: null }),
    ]);
    expectOnlyAMember(history().at(-1)!, token);
  });

  it("writes none when refused, and adds nobody when the row can't be written", async () => {
    const { tripId } = await setup();
    const token = tokenOf();
    const from = history().length;
    failHistoryWrites();
    await expect(joinTrip.execute(stranger(), { token })).rejects.toThrow("boom");
    expect(fake.tables("members").some((m) => m.userId === STRANGER)).toBe(false);
    vi.restoreAllMocks();
    await turnOffInviteLink.execute(ton(), { tripId });
    const turnedOff = history().length;
    await expect(joinTrip.execute(stranger(), { token })).rejects.toBeInstanceOf(ForbiddenError);
    expect(history().slice(from).map((r) => r.action)).toEqual(["invite_link_turned_off"]);
    expect(history()).toHaveLength(turnedOff);
  });
});

describe("joining by claiming a Name-only Member", () => {
  it("at once: writes one member_joined row for the claimed Member, with the claim done in the same write", async () => {
    const { tripId } = await setup();
    const token = tokenOf();
    const nong = memberIdOf("น้อง");
    const from = history().length;
    await joinTrip.execute(stranger(), { token, claimMemberId: nong });
    expect(fake.tables("members").find((m) => m.$id === nong)!.userId).toBe(STRANGER);
    expect(claimOf(nong)!.status).toBe("done");
    expect(history().slice(from)).toEqual([expect.objectContaining({ tripId, action: "member_joined", memberId: nong, memberName: "น้อง", targetId: nong })]);
    expectOnlyAMember(history().at(-1)!, token);
  });

  it("binds nobody and writes none when the row can't be written: the name can be claimed again", async () => {
    await setup();
    const token = tokenOf();
    const nong = memberIdOf("น้อง");
    const from = history().length;
    failHistoryWrites();
    await expect(joinTrip.execute(stranger(), { token, claimMemberId: nong })).rejects.toThrow("boom");
    expect(fake.tables("members").find((m) => m.$id === nong)!.userId).toBeNull();
    expect(history().slice(from)).toEqual([]);
    vi.restoreAllMocks();
    await joinTrip.execute(stranger(), { token, claimMemberId: nong });
    expect(joinedRows().filter((r) => r.targetId === nong)).toHaveLength(1);
  });

  it("refuses when the claimant became a Member while the bind waited to commit: no bind, no row, the claim dropped", async () => {
    const { tripId } = await setup();
    const token = tokenOf();
    const nong = memberIdOf("น้อง");
    const from = history().length;
    // Inside the bind's transaction, before its commit, the same person joins another way (a second tap).
    const racing: MutationContext["db"] = new Proxy(fake.db, {
      get(target, prop, receiver) {
        if (prop !== "createRow") return Reflect.get(target, prop, receiver);
        return async (args: { tableId: string; transactionId?: string }) => {
          if (args.tableId === "change_history" && args.transactionId) {
            fake.tables("members").push({ $id: "raced", $createdAt: new Date().toISOString(), tripId, userId: STRANGER, name: "คนอื่น" });
          }
          return (target.createRow as (a: unknown) => Promise<unknown>)(args);
        };
      },
    });
    await expect(joinTrip.execute({ actor: stranger().actor, db: racing }, { token, claimMemberId: nong })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members").find((m) => m.$id === nong)!.userId).toBeNull();
    expect(claimOf(nong)).toBeUndefined();
    expect(history().slice(from)).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("later: a waiting claim writes nothing until the Trip creator approves it, then one row for the joiner", async () => {
    const { tripId } = await setup();
    const token = tokenOf();
    const nong = memberIdOf("น้อง");
    vi.spyOn(moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);
    const from = history().length;
    expect(await joinTrip.execute(stranger(), { token, claimMemberId: nong })).toEqual({ tripId, pending: true });
    expect(history().slice(from)).toEqual([]);
    await approveClaim.execute(ton(), { tripId, claimId: claimOf(nong)!.$id });
    // The joiner, not the Trip creator who approved: the creator's OK is not the join.
    expect(history().slice(from)).toEqual([expect.objectContaining({ tripId, action: "member_joined", memberId: nong, targetId: nong })]);
    expectOnlyAMember(history().at(-1)!, token);
  });

  it("an approval refused writes none", async () => {
    const { tripId } = await setup();
    vi.spyOn(moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);
    await joinTrip.execute(stranger(), { token: tokenOf(), claimMemberId: memberIdOf("น้อง") });
    const from = history().length;
    await expect(approveClaim.execute(stranger(), { tripId, claimId: claimOf(memberIdOf("น้อง"))!.$id })).rejects.toBeInstanceOf(ForbiddenError);
    expect(history().slice(from)).toEqual([]);
  });
});

describe("S08 shows a join to everyone in the Trip", () => {
  it("as the joiner's own row, by the name they have in the Trip", async () => {
    const { tripId } = await setup();
    await joinTrip.execute(stranger(), { token: tokenOf(), claimMemberId: memberIdOf("น้อง") });
    const nong = memberIdOf("น้อง");
    for (const ctx of [ton(), stranger()]) {
      const latest = (await getChangeHistoryFor(ctx, tripId))!.changes[0]!;
      expect(latest).toEqual(
        expect.objectContaining({
          action: "create",
          actor: expect.objectContaining({ memberId: nong, displayName: "น้อง" }),
          subject: { kind: "memberJoined", recordId: nong, member: expect.objectContaining({ memberId: nong, displayName: "น้อง" }) },
          fields: [],
        }),
      );
    }
  });
});
