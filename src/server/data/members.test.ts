import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { STALE_BINDING_MS } from "./claims";
import { createInviteLink, getInviteFor, turnOffInviteLink } from "./invites";
import * as members from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { createTrip, getTripFor, MAX_OPEN_TRIPS } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const { addNameOnlyMember, getJoinPreview, joinTrip, listMembersFor, removeMember } = members;

const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });

async function newTrip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  return tripId;
}

async function tripWithLink() {
  const tripId = await newTrip();
  await createInviteLink.execute(ton(), { tripId });
  const invite = await getInviteFor(ton(), tripId);
  if (invite?.state !== "on") throw new Error("expected an active link");
  return { tripId, token: invite.token };
}

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/** ต้น asks แพร to hold the money and แพร accepts with her own PromptPay ID. */
async function makeHolder(tripId: string, name: "แพร") {
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf(name) });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0899991234" });
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.restoreAllMocks();
});

describe("joinTrip", () => {
  it("adds the person as a Member at once and lets them see the Trip", async () => {
    const { tripId, token } = await tripWithLink();
    expect(await joinTrip.execute(prae(), { token })).toEqual({ tripId, pending: false });

    expect(fake.tables("members")).toEqual(
      expect.arrayContaining([expect.objectContaining({ tripId, userId: PRAE, name: "แพร" })]),
    );
    expect(await getTripFor(prae(), tripId)).not.toBeNull();
  });

  it("is idempotent: joining twice makes one Member", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(prae(), { token });
    expect(await joinTrip.execute(prae(), { token })).toEqual({ tripId, pending: false });
    expect(fake.tables("members").filter((m) => m.userId === PRAE)).toHaveLength(1);
  });

  it("refuses a turned-off, replaced or unknown link, a Closed Trip and a signed-out person", async () => {
    const { tripId, token } = await tripWithLink();
    await expect(joinTrip.execute(as(null), { token })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(joinTrip.execute(prae(), { token: "x".repeat(32) })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(joinTrip.execute(prae(), { token: "not a token" })).rejects.toBeInstanceOf(InvalidInputError);

    await createInviteLink.execute(ton(), { tripId });
    await expect(joinTrip.execute(prae(), { token })).rejects.toBeInstanceOf(ForbiddenError);

    const renewed = await getInviteFor(ton(), tripId);
    if (renewed?.state !== "on") throw new Error("expected an active link");
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(joinTrip.execute(prae(), { token: renewed.token })).rejects.toBeInstanceOf(ForbiddenError);

    fake.tables("trips")[0]!.closedAt = null;
    await turnOffInviteLink.execute(ton(), { tripId });
    await expect(joinTrip.execute(prae(), { token: renewed.token })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members").filter((m) => m.userId === PRAE)).toEqual([]);
  });

  it("claims an unclaimed name-only Member instead of making a new one", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const juneId = memberIdOf("จูน");

    expect(await joinTrip.execute(prae(), { token, claimMemberId: juneId })).toEqual({ tripId, pending: false });
    expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: PRAE, name: "จูน" });
    expect(fake.tables("members")).toHaveLength(2);
    expect(fake.tables("claims")).toEqual([expect.objectContaining({ tripId, memberId: juneId, userId: PRAE, status: "done" })]);
  });

  it("gives a Name-only Member to whoever claims it first; the second is told it is taken", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const juneId = memberIdOf("จูน");
    // กาย's claim row landed a moment earlier (still pending): แพร's create hits the unique memberId.
    fake.tables("claims").push({ $id: "c-guy", tripId, memberId: juneId, userId: GUY, name: "กาย", status: "pending" });

    await expect(joinTrip.execute(prae(), { token, claimMemberId: juneId })).rejects.toMatchObject({
      issues: [{ path: "claimMemberId", code: "already_claimed" }],
    });
    expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: null });
    expect(fake.tables("claims")).toHaveLength(1);
  });

  it("drops the claim and refuses when binding the Member fails", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const updateRow = fake.db.updateRow.bind(fake.db) as (params: unknown) => ReturnType<typeof fake.db.updateRow>;
    vi.spyOn(fake.db, "updateRow").mockImplementation(async (params: unknown) => {
      if ((params as { tableId: string }).tableId === "members") throw Object.assign(new Error("duplicate"), { code: 409 });
      return updateRow(params);
    });

    await expect(joinTrip.execute(prae(), { token, claimMemberId: memberIdOf("จูน") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("claims")).toEqual([]);
  });

  describe("a claim cut off between its two writes (SUC-41)", () => {
    /** แพร's claim on จูน stops after the claims row and before the Member is bound, as in a crash. */
    async function cutOffClaim() {
      const { tripId, token } = await tripWithLink();
      await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
      const juneId = memberIdOf("จูน");
      const crash = () => Object.assign(new Error("connection reset"), { code: 500 });
      const updateRow = vi.spyOn(fake.db, "updateRow").mockRejectedValueOnce(crash());
      const deleteRow = vi.spyOn(fake.db, "deleteRow").mockRejectedValueOnce(crash());
      await expect(joinTrip.execute(prae(), { token, claimMemberId: juneId })).rejects.toThrow("connection reset");
      updateRow.mockRestore();
      deleteRow.mockRestore();
      const claim = fake.tables("claims")[0]!;
      return { tripId, token, juneId, claim };
    }

    it("never marks the claim done before the Member is bound", async () => {
      const { juneId, claim } = await cutOffClaim();
      expect(claim).toMatchObject({ memberId: juneId, userId: PRAE, status: "binding" });
      expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: null });
    });

    it("lets the same person try again and finish the claim", async () => {
      const { tripId, token, juneId } = await cutOffClaim();
      expect(await joinTrip.execute(prae(), { token, claimMemberId: juneId })).toEqual({ tripId, pending: false });
      expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: PRAE });
      expect(fake.tables("claims")).toEqual([expect.objectContaining({ userId: PRAE, status: "done" })]);
    });

    it("keeps the name for the person who started it while their claim is fresh", async () => {
      const { token, juneId, claim } = await cutOffClaim();
      claim.$createdAt = new Date().toISOString();
      await expect(joinTrip.execute(guy(), { token, claimMemberId: juneId })).rejects.toMatchObject({
        issues: [{ path: "claimMemberId", code: "already_claimed" }],
      });
    });

    it("lets someone else pick up the name once the cut-off claim is stale", async () => {
      const { tripId, token, juneId, claim } = await cutOffClaim();
      claim.$createdAt = new Date(Date.now() - STALE_BINDING_MS - 1000).toISOString();
      expect(await joinTrip.execute(guy(), { token, claimMemberId: juneId })).toEqual({ tripId, pending: false });
      expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: GUY });
      expect(fake.tables("claims")).toEqual([expect.objectContaining({ userId: GUY, status: "done" })]);
    });
  });

  it("waits for the Trip creator's OK when the Name-only Member already has money recorded", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const juneId = memberIdOf("จูน");
    vi.spyOn(members.moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);

    expect(await joinTrip.execute(prae(), { token, claimMemberId: juneId })).toEqual({ tripId, pending: true });
    expect(fake.tables("members").find((m) => m.$id === juneId)).toMatchObject({ userId: null });
    expect(fake.tables("claims")).toEqual([expect.objectContaining({ memberId: juneId, userId: PRAE, status: "pending" })]);
    expect(await getTripFor(prae(), tripId)).toBeNull();
    expect(await getJoinPreview(prae(), token)).toEqual({ state: "claim-pending", tripName: "ญี่ปุ่น", memberName: "จูน" });
    // No second way in while the claim waits.
    await expect(joinTrip.execute(prae(), { token })).rejects.toBeInstanceOf(ForbiddenError);
    // Nobody else is offered the name meanwhile.
    expect(await getJoinPreview(guy(), token)).toMatchObject({ state: "open", unclaimed: [] });
  });

  it("refuses a claim on a Member already claimed, a Member with LINE, or a Member of another Trip", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const juneId = memberIdOf("จูน");
    await joinTrip.execute(prae(), { token, claimMemberId: juneId });

    await expect(joinTrip.execute(guy(), { token, claimMemberId: juneId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(joinTrip.execute(guy(), { token, claimMemberId: memberIdOf("ต้น") })).rejects.toBeInstanceOf(ForbiddenError);

    const otherTrip = await newTrip();
    await addNameOnlyMember.execute(ton(), { tripId: otherTrip, name: "เอ็ม" });
    await expect(joinTrip.execute(guy(), { token, claimMemberId: memberIdOf("เอ็ม") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members").filter((m) => m.userId === GUY)).toEqual([]);
  });

  it("refuses a person already in MAX_OPEN_TRIPS Trips that are not Closed", async () => {
    const { token } = await tripWithLink();
    for (let i = 0; i < MAX_OPEN_TRIPS; i++) {
      fake.tables("trips").push({ $id: `open${i}`, closedAt: null });
      fake.tables("members").push({ $id: `mp${i}`, tripId: `open${i}`, userId: PRAE, name: "แพร" });
    }
    await expect(joinTrip.execute(prae(), { token })).rejects.toMatchObject({
      issues: [{ path: "trip", code: "too_many_trips" }],
    });
  });

  it("does not let a Member claim a second name", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(prae(), { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    await joinTrip.execute(prae(), { token, claimMemberId: memberIdOf("จูน") });
    expect(fake.tables("members").find((m) => m.name === "จูน")).toMatchObject({ userId: null });
  });
});

describe("getJoinPreview", () => {
  it("shows the Trip, who invited, who is in, and the names nobody has claimed", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });

    const preview = await getJoinPreview(prae(), token);
    expect(preview).toMatchObject({
      state: "open",
      trip: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      inviterName: "ต้น",
      memberNames: ["ต้น", "จูน"],
      unclaimed: [{ id: memberIdOf("จูน"), name: "จูน" }],
    });
    expect(JSON.stringify(preview)).not.toContain(TON);
    expect(JSON.stringify(preview)).not.toContain(tripId);
  });

  it("says whether a name has money recorded, never how much: amounts are for Members only (A-32)", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    await addNameOnlyMember.execute(ton(), { tripId, name: "เอ็ม" });
    fake.tables("payments").push({
      $id: "p1",
      tripId,
      collectionId: null,
      memberId: memberIdOf("จูน"),
      amountSatang: 1_234_500,
      status: "confirmed",
      via: "manual",
    });

    const preview = await getJoinPreview(prae(), token);
    expect(preview).toMatchObject({
      state: "open",
      unclaimed: [
        { id: memberIdOf("จูน"), name: "จูน", hasMoneyRecorded: true },
        { id: memberIdOf("เอ็ม"), name: "เอ็ม", hasMoneyRecorded: false },
      ],
    });
    expect(JSON.stringify(preview)).not.toMatch(/1234500|12,345/);
  });

  it("sends a Member to the Trip home, and says when the link is dead or the Trip is Closed", async () => {
    const { tripId, token } = await tripWithLink();
    expect(await getJoinPreview(ton(), token)).toEqual({ state: "member", tripId });
    expect(await getJoinPreview(prae(), "x".repeat(32))).toEqual({ state: "invalid" });
    expect(await getJoinPreview(prae(), "../etc")).toEqual({ state: "invalid" });
    expect(await getJoinPreview(as(null), token)).toEqual({ state: "invalid" });

    fake.tables("trips")[0]!.archivedAt = "2027-04-20T00:00:00.000Z";
    expect(await getJoinPreview(prae(), token)).toEqual({ state: "archived", tripName: "ญี่ปุ่น" });
    // Archived wins over Closed: the creator put it away, so that's what the screen says.
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    expect(await getJoinPreview(prae(), token)).toEqual({ state: "archived", tripName: "ญี่ปุ่น" });
    fake.tables("trips")[0]!.archivedAt = null;
    expect(await getJoinPreview(prae(), token)).toEqual({ state: "closed", tripName: "ญี่ปุ่น" });
  });
});

describe("addNameOnlyMember", () => {
  it("adds a Member with a name and no LINE user, for the Trip creator only", async () => {
    const tripId = await newTrip();
    await addNameOnlyMember.execute(ton(), { tripId, name: "  จูน  " });
    expect(fake.tables("members")[1]).toMatchObject({ tripId, userId: null, name: "จูน" });

    // Two name-only Members never collide on the (tripId, userId) index.
    await addNameOnlyMember.execute(ton(), { tripId, name: "เอ็ม" });
    expect(fake.tables("members")).toHaveLength(3);
  });

  it("refuses a non-creator, a Closed Trip and an empty or too-long name", async () => {
    const tripId = await newTrip();
    await expect(addNameOnlyMember.execute(prae(), { tripId, name: "จูน" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addNameOnlyMember.execute(ton(), { tripId, name: "   " })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(addNameOnlyMember.execute(ton(), { tripId, name: "ก".repeat(81) })).rejects.toBeInstanceOf(InvalidInputError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(addNameOnlyMember.execute(ton(), { tripId, name: "จูน" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members")).toHaveLength(1);
  });
});

describe("removeMember", () => {
  it("lets the Trip creator remove a Member with no money recorded", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(prae(), { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });

    await removeMember.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await removeMember.execute(ton(), { tripId, memberId: memberIdOf("จูน") });
    expect(fake.tables("members").map((m) => m.name)).toEqual(["ต้น"]);
    expect(await getTripFor(prae(), tripId)).toBeNull();
  });

  it("clears an open Money holder request and the claim when that Member goes", async () => {
    const { tripId, token } = await tripWithLink();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    await joinTrip.execute(prae(), { token, claimMemberId: memberIdOf("จูน") });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("จูน") });

    await removeMember.execute(ton(), { tripId, memberId: memberIdOf("จูน") });
    expect(fake.tables("pool_wallets")[0]).toMatchObject({ pendingHolderMemberId: null });
    expect(fake.tables("claims")).toEqual([]);
  });

  it("never removes the Trip creator or the Money holder", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(prae(), { token });
    await expect(removeMember.execute(ton(), { tripId, memberId: memberIdOf("ต้น") })).rejects.toBeInstanceOf(ForbiddenError);

    await makeHolder(tripId, "แพร");
    await expect(removeMember.execute(ton(), { tripId, memberId: memberIdOf("แพร") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members")).toHaveLength(2);
  });

  it("refuses a Member with money recorded", async () => {
    const tripId = await newTrip();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    vi.spyOn(members.moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);
    await expect(removeMember.execute(ton(), { tripId, memberId: memberIdOf("จูน") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members")).toHaveLength(2);
  });

  it("refuses a non-creator, a Closed Trip and a Member of another Trip", async () => {
    const tripId = await newTrip();
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    const otherTrip = await newTrip();
    await addNameOnlyMember.execute(ton(), { tripId: otherTrip, name: "เอ็ม" });

    await expect(removeMember.execute(prae(), { tripId, memberId: memberIdOf("จูน") })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(removeMember.execute(ton(), { tripId, memberId: memberIdOf("เอ็ม") })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(removeMember.execute(ton(), { tripId, memberId: "missing" })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(removeMember.execute(ton(), { tripId, memberId: memberIdOf("จูน") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members")).toHaveLength(4);
  });
});

describe("hasMoneyRecorded", () => {
  it("reads the Member's payments (SUC-10; tested with payments in payments.test.ts)", async () => {
    const tripId = await newTrip();
    expect(await members.moneyRecords.hasMoneyRecorded(fake.db, tripId, memberIdOf("ต้น"))).toBe(false);
    fake.tables("payments").push({ $id: "p1", tripId, memberId: memberIdOf("ต้น"), status: "confirmed" });
    expect(await members.moneyRecords.hasMoneyRecorded(fake.db, tripId, memberIdOf("ต้น"))).toBe(true);
  });
});

describe("listMembersFor", () => {
  it("lists everyone with roles as flags and never a LINE user ID", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(prae(), { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    await makeHolder(tripId, "แพร");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("ต้น") });

    const page = await listMembersFor(prae(), tripId);
    expect(page).toMatchObject({ isViewerCreator: false, isMoneyHolderLocked: false, closed: false, pendingClaims: [] });
    const flags = { isMe: false, isCreator: false, isMoneyHolder: false, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: false, isLeft: false, isDeletedAccount: false };
    expect(page?.members).toEqual([
      { ...flags, id: memberIdOf("ต้น"), name: "ต้น", isCreator: true, isPendingMoneyHolder: true },
      { ...flags, id: memberIdOf("แพร"), name: "แพร", isMe: true, isMoneyHolder: true },
      { ...flags, id: memberIdOf("จูน"), name: "จูน", isNameOnly: true },
    ]);
    const json = JSON.stringify(page);
    for (const id of [TON, PRAE]) expect(json).not.toContain(id);
    expect(json).not.toContain("0899991234");
    expect((await listMembersFor(ton(), tripId))?.isViewerCreator).toBe(true);
  });

  it("says which phase the Trip is in for the tab bar: by its dates, and Closed beats them (SUC-102)", async () => {
    const { tripId } = await tripWithLink();
    const trip = fake.tables("trips")[0]!;
    trip.startDate = "2027-04-03";
    trip.endDate = "2027-04-07";
    const phaseOn = async (day: string) => {
      vi.setSystemTime(new Date(`${day}T03:00:00Z`));
      return (await listMembersFor(ton(), tripId))!.phase;
    };
    expect([await phaseOn("2027-04-02"), await phaseOn("2027-04-05"), await phaseOn("2027-04-08")]).toEqual(["pre-trip", "trip", "settling"]);
    trip.closedAt = "2027-05-01T00:00:00.000Z";
    expect(await phaseOn("2027-04-05")).toBe("closed");
    vi.useRealTimers();
  });

  it("shows claims waiting for an OK to the Trip creator only, by name", async () => {
    const { tripId, token } = await tripWithLink();
    await joinTrip.execute(guy(), { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
    vi.spyOn(members.moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);
    await joinTrip.execute(prae(), { token, claimMemberId: memberIdOf("จูน") });

    const page = await listMembersFor(ton(), tripId);
    expect(page?.pendingClaims).toEqual([{ id: fake.tables("claims")[0]!.$id, memberId: memberIdOf("จูน"), memberName: "จูน", claimantName: "แพร" }]);
    expect(JSON.stringify(page)).not.toContain(PRAE);
    expect((await listMembersFor(guy(), tripId))?.pendingClaims).toEqual([]);
  });

  it("is null for anyone who is not a Member", async () => {
    const tripId = await newTrip();
    expect(await listMembersFor(prae(), tripId)).toBeNull();
    expect(await listMembersFor(as(null), tripId)).toBeNull();
    expect(await listMembersFor(ton(), "../x")).toBeNull();
  });
});
