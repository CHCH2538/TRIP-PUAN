import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { balancesOf, listBalanceRows } from "./balance";
import { createCollection, creatorOfOpenTrip, getCollectionFor, lowerCollectionAmount, settlementStartedForMember } from "./collections";
import { addNameOnlyMember, joinTrip } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getPartPayQrFor, getPayFor, recordPayment } from "./payments";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { startSettlement } from "./settlement";
import { getChangeHistoryFor } from "./pool-log";
import { createTrip } from "./trips";

/** SUC-106 (ADR 0011): the Trip creator lowers a Collection's amount after collecting has started. */

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder once handed over
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let failHistoryWrites = false;
let fake = fakeTablesDb();
const newFake = () => fakeTablesDb({ failOnCreate: (tableId) => failHistoryWrites && tableId === "change_history" });
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

const memberIdOf = (name: string, tripId?: string) =>
  fake.tables("members").find((m) => m.name === name && (!tripId || m.tripId === tripId))!.$id;

/** ต้น's Trip with แพร (Money holder), กาย and a name-only Member น้อง, and one ฿10,000 Collection. */
async function setup() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15" });
  return { tripId, collectionId };
}

const baht = (n: number) => n * 100;
const collectionRow = (collectionId: string) => fake.tables("collections").find((c) => c.$id === collectionId)!;
const amountRows = (collectionId: string) => fake.tables("collection_amounts").filter((a) => a.collectionId === collectionId);
const ownAmountOf = (collectionId: string, name: string) => amountRows(collectionId).find((a) => a.memberId === memberIdOf(name))?.amountSatang;
const updates = () => fake.tables("change_history").filter((c) => c.action === "collection_updated");
/** What a refused or rolled-back lowering must leave alone. */
const stored = () => JSON.stringify([fake.tables("collections"), fake.tables("collection_amounts"), fake.tables("change_history")]);

const everyone = (tripId: string, collectionId: string, newSatang: number, expectedSatang = baht(10_000)) => ({ tripId, collectionId, expectedSatang, newSatang });
const forOne = (tripId: string, collectionId: string, name: string, newSatang: number, expectedSatang: number) => ({
  tripId,
  collectionId,
  memberId: memberIdOf(name),
  expectedSatang,
  newSatang,
});

const pay = (tripId: string, collectionId: string, name: string, amount: string) =>
  recordPayment.execute(ton(), { tripId, collectionId, memberId: memberIdOf(name), amount, receivedDate: "2026-12-01", method: "transfer" });

const standingOf = async (tripId: string, collectionId: string, name: string) =>
  (await getCollectionFor(ton(), tripId, collectionId))!.members.find((m) => m.displayName === name)!;

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues;
};

/** The Trip is over (it ended 7 Apr 2027), so the Trip creator can start the Settlement. */
async function startTheSettlement(tripId: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-10T03:00:00.000Z"));
  await startSettlement.execute(ton(), { tripId });
  expect(fake.tables("settlements")).toHaveLength(1);
}

beforeEach(() => {
  vi.useRealTimers();
  failHistoryWrites = false;
  fake = newFake();
});

describe("lowerCollectionAmount: who may (C2)", () => {
  it("lets the Trip creator, and writes nothing for anyone else", async () => {
    const { tripId, collectionId } = await setup();
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)));
    expect(collectionRow(collectionId).amountSatang).toBe(baht(8_000));
  });

  it("refuses the Money holder who is not the Trip creator, a plain Member, a non-member and a signed-out caller", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(lowerCollectionAmount.execute(ctx, everyone(tripId, collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(stored()).toBe(before);
  });

  it("lets a Trip creator who is also the Money holder", async () => {
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ภูเก็ต", destination: "Phuket", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HKT", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "1,000", dueDate: "2027-01-15" });
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(500), baht(1_000)));
    expect(collectionRow(collectionId).amountSatang).toBe(baht(500));
  });

  it("refuses a Left creator", async () => {
    const { tripId, collectionId } = await setup();
    fake.tables("members").find((m) => m.userId === TON)!.leftAt = "2026-12-02T00:00:00.000Z";
    const before = stored();
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toBe(before);
  });

  it.each([
    ["Closed", { closedAt: "2027-05-01T00:00:00.000Z" }],
    ["archived", { archivedAt: "2027-05-01T00:00:00.000Z" }],
  ])("refuses on a %s Trip", async (_name, flag) => {
    const { tripId, collectionId } = await setup();
    Object.assign(fake.tables("trips")[0]!, flag);
    const before = stored();
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toBe(before);
  });

  it("refuses once the Settlement has started, for everyone and for one Member", async () => {
    const { tripId, collectionId } = await setup();
    await startTheSettlement(tripId);
    const before = stored();
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", 0, baht(10_000)))).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toBe(before);
  });

  it("creatorOfOpenTrip is the Trip creator's Member ID, and null for anyone else or once the Settlement starts", async () => {
    const { tripId } = await setup();
    expect(await creatorOfOpenTrip(ton(), tripId)).toBe(memberIdOf("ต้น"));
    expect(await creatorOfOpenTrip(prae(), tripId)).toBeNull();
    expect(await creatorOfOpenTrip(as(null), tripId)).toBeNull();
    expect(await creatorOfOpenTrip(ton(), "not a row id!")).toBeNull();
    await startTheSettlement(tripId);
    expect(await creatorOfOpenTrip(ton(), tripId)).toBeNull();
  });

  it("settlementStartedForMember says so only to an active Member, and only once the Settlement started", async () => {
    const { tripId } = await setup();
    for (const ctx of [ton(), prae(), guy()]) expect(await settlementStartedForMember(ctx, tripId)).toBe(false);
    await startTheSettlement(tripId);
    for (const ctx of [ton(), prae(), guy()]) expect(await settlementStartedForMember(ctx, tripId)).toBe(true);
    // Never to a non-member, a signed-out caller, a Left member or a made-up Trip.
    expect(await settlementStartedForMember(stranger(), tripId)).toBe(false);
    expect(await settlementStartedForMember(as(null), tripId)).toBe(false);
    expect(await settlementStartedForMember(ton(), "not a row id!")).toBe(false);
    fake.tables("members").find((m) => m.userId === GUY)!.leftAt = "2027-04-11T00:00:00.000Z";
    expect(await settlementStartedForMember(guy(), tripId)).toBe(false);
  });

  it("getCollectionFor carries the Collection's own amount, whatever each Member owes", async () => {
    const { tripId, collectionId } = await setup();
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(3_000), baht(10_000)));
    expect((await getCollectionFor(ton(), tripId, collectionId))!.amountSatang).toBe(baht(10_000));
  });
});

describe("lowerCollectionAmount: what it belongs to (C1)", () => {
  /** A second Trip of the same creator, with its own Collection and Member. */
  async function otherTrip() {
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-05-03", endDate: "2027-05-07" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15" });
    return { tripId, collectionId, creatorMemberId: memberIdOf("ต้น", tripId) };
  }

  it("refuses a Collection that belongs to another Trip, though the actor is creator of both", async () => {
    const { tripId } = await setup();
    const other = await otherTrip();
    const before = stored();
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, other.collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toBe(before);
  });

  it("refuses a Collection that does not exist", async () => {
    const { tripId } = await setup();
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, "0123456789abcdef01234567", baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("refuses a memberId that is a Member of another Trip, and one that is unknown", async () => {
    const { tripId, collectionId } = await setup();
    const other = await otherTrip();
    const before = stored();
    for (const memberId of [other.creatorMemberId, "0123456789abcdef01234567"]) {
      await expect(
        lowerCollectionAmount.execute(ton(), { tripId, collectionId, memberId, expectedSatang: baht(10_000), newSatang: baht(1_000) }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(stored()).toBe(before);
  });
});

describe("lowerCollectionAmount: the amount (C3)", () => {
  it.each([
    ["a raise", baht(12_000), "not_lower"],
    ["an equal amount", baht(10_000), "not_lower"],
  ])("refuses %s for everyone and changes nothing", async (_name, newSatang, code) => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, newSatang)))).toEqual([{ path: "newSatang", code }]);
    expect(stored()).toBe(before);
  });

  it("refuses 0 for everyone (a Collection can't ask nothing of everybody)", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, 0)))).toEqual([{ path: "newSatang", code: "too_small" }]);
    expect(stored()).toBe(before);
  });

  it("refuses a stale expectedSatang as amount_changed, for everyone and for one Member", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    // The screen showed ฿12,000, but the Collection is ฿10,000 now.
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000), baht(12_000))))).toEqual([
      { path: "expectedSatang", code: "amount_changed" },
    ]);
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(1_000), baht(9_000))))).toEqual([
      { path: "expectedSatang", code: "amount_changed" },
    ]);
    expect(stored()).toBe(before);
  });

  it("checks expectedSatang before the range: a stale screen that also asks for a raise reloads instead", async () => {
    const { tripId, collectionId } = await setup();
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(11_000), baht(9_000))))).toEqual([
      { path: "expectedSatang", code: "amount_changed" },
    ]);
  });

  it.each([
    ["negative", { newSatang: -1 }],
    ["fractional", { newSatang: 100.5 }],
    ["not a number", { newSatang: "800000" }],
    ["unsafe", { newSatang: Number.MAX_SAFE_INTEGER + 2 }],
    ["a negative expectedSatang", { expectedSatang: -1 }],
    ["an extra field", { amount: "1" }],
  ])("refuses %s as invalid input", async (_name, extra) => {
    const { tripId, collectionId } = await setup();
    await expect(lowerCollectionAmount.execute(ton(), { ...everyone(tripId, collectionId, baht(8_000)), ...extra })).rejects.toBeInstanceOf(InvalidInputError);
  });
});

describe("lowerCollectionAmount: for everyone", () => {
  /** ฿10,000 for all; กาย asked for ฿8,000, น้อง exempt (0), ต้น asked for ฿2,000. */
  const overrides = () => ({ amounts: { [memberIdOf("กาย")]: "8,000", [memberIdOf("น้อง")]: "0", [memberIdOf("ต้น")]: "2,000" } });

  async function setupWithOverrides() {
    // Member IDs exist only after the Trip does, so the Collection is made in two steps.
    const { tripId, collectionId } = await setup();
    await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15", ...overrides() });
    const withOverrides = fake.tables("collections").find((c) => c.number === 2)!.$id;
    return { tripId, collectionId: withOverrides };
  }

  it("sets the Collection's amount, and lowers overrides above it, leaving those at or below it", async () => {
    const { tripId, collectionId } = await setupWithOverrides();
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(collectionRow(collectionId).amountSatang).toBe(baht(5_000));
    expect(ownAmountOf(collectionId, "กาย")).toBe(baht(5_000)); // was 8,000: above the new amount
    expect(ownAmountOf(collectionId, "ต้น")).toBe(baht(2_000)); // was 2,000: below it, stays
    expect(ownAmountOf(collectionId, "น้อง")).toBe(0); // exempt stays exempt
    expect(amountRows(collectionId)).toHaveLength(3);
    const view = (await getCollectionFor(ton(), tripId, collectionId))!;
    expect(view.members.map((m) => [m.displayName, m.owedSatang])).toEqual([
      ["ต้น", baht(2_000)],
      ["แพร", baht(5_000)],
      ["กาย", baht(5_000)],
      ["น้อง", 0],
    ]);
  });

  it("leaves an override exactly at the new amount alone, and never raises one", async () => {
    const { tripId, collectionId } = await setupWithOverrides();
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)));
    expect(ownAmountOf(collectionId, "กาย")).toBe(baht(8_000));
    expect(ownAmountOf(collectionId, "ต้น")).toBe(baht(2_000));
    // Only the Collection's own amount changed: no history field for an override that did not move.
    expect(updates()).toHaveLength(1);
    expect(JSON.parse(updates()[0]!.fields as string)).toEqual([{ field: "amountSatang", before: baht(10_000), after: baht(8_000) }]);
  });

  it("touches no other Collection of the Trip", async () => {
    const { tripId, collectionId } = await setupWithOverrides();
    const first = fake.tables("collections").find((c) => c.number === 1)!;
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(first.amountSatang).toBe(baht(10_000));
  });

  it("writes exactly one collection_updated row, with the amount and each lowered override (ids and satang only)", async () => {
    const { tripId, collectionId } = await setupWithOverrides();
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(updates()).toEqual([
      expect.objectContaining({ tripId, memberId: memberIdOf("ต้น"), action: "collection_updated", targetId: collectionId }),
    ]);
    expect(JSON.parse(updates()[0]!.fields as string)).toEqual([
      { field: "amountSatang", before: baht(10_000), after: baht(5_000) },
      { field: "amountSatang", memberId: memberIdOf("กาย"), before: baht(8_000), after: baht(5_000) },
    ]);
  });
});

describe("lowerCollectionAmount: for one Member", () => {
  it("adds their own amount when they had none, and changes nothing else", async () => {
    const { tripId, collectionId } = await setup();
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(4_000), baht(10_000)));
    expect(collectionRow(collectionId).amountSatang).toBe(baht(10_000));
    expect(amountRows(collectionId)).toEqual([expect.objectContaining({ tripId, collectionId, memberId: memberIdOf("กาย"), amountSatang: baht(4_000) })]);
    expect((await standingOf(tripId, collectionId, "แพร")).owedSatang).toBe(baht(10_000));
    expect((await standingOf(tripId, collectionId, "กาย")).owedSatang).toBe(baht(4_000));
  });

  it("updates the row they already had (expected is that amount, not the Collection's)", async () => {
    const { tripId, collectionId } = await setup();
    await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15", amounts: { [memberIdOf("กาย")]: "8,000" } });
    const second = fake.tables("collections").find((c) => c.number === 2)!.$id;
    await lowerCollectionAmount.execute(ton(), forOne(tripId, second, "กาย", baht(3_000), baht(8_000)));
    expect(amountRows(second)).toHaveLength(1);
    expect(ownAmountOf(second, "กาย")).toBe(baht(3_000));
    expect(collectionRow(collectionId).amountSatang).toBe(baht(10_000));
  });

  it("refuses a raise and an equal amount as not_lower, and a stale expectedSatang as amount_changed", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(10_000), baht(10_000))))).toEqual([{ path: "newSatang", code: "not_lower" }]);
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(11_000), baht(10_000))))).toEqual([{ path: "newSatang", code: "not_lower" }]);
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(1_000), baht(9_000))))).toEqual([{ path: "expectedSatang", code: "amount_changed" }]);
    expect(stored()).toBe(before);
  });

  it("can't lower an exempt Member: 0 is the least, so nothing is lower", async () => {
    const { tripId } = await setup();
    await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15", amounts: { [memberIdOf("น้อง")]: "0" } });
    const second = fake.tables("collections").find((c) => c.number === 2)!.$id;
    expect(await issuesOf(lowerCollectionAmount.execute(ton(), forOne(tripId, second, "น้อง", 0, 0)))).toEqual([{ path: "newSatang", code: "not_lower" }]);
  });

  it("writes one collection_updated row: the Member's amount before and after, by Member ID", async () => {
    const { tripId, collectionId } = await setup();
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(4_000), baht(10_000)));
    expect(updates()).toEqual([expect.objectContaining({ tripId, memberId: memberIdOf("ต้น"), action: "collection_updated", targetId: collectionId })]);
    expect(JSON.parse(updates()[0]!.fields as string)).toEqual([{ field: "amountSatang", memberId: memberIdOf("กาย"), before: baht(10_000), after: baht(4_000) }]);
  });

  it("lowers a Member who paid more than the new amount: paid stays paid, the extra is paid minus the new amount, no payment changes", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "10,000");
    const paymentsBefore = JSON.stringify(fake.tables("payments"));
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(4_000), baht(10_000)));
    const guyNow = await standingOf(tripId, collectionId, "กาย");
    expect(guyNow).toMatchObject({ status: "paid", owedSatang: baht(4_000), paidSatang: baht(10_000), remainingSatang: 0 });
    expect(guyNow.paidSatang - guyNow.owedSatang).toBe(baht(6_000));
    expect(JSON.stringify(fake.tables("payments"))).toBe(paymentsBefore);
  });

  it("lowers a Member to 0 after they paid: allowed, what they paid stays on record, nothing is asked of them", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "10,000");
    const paymentsBefore = JSON.stringify(fake.tables("payments"));
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", 0, baht(10_000)));
    expect(ownAmountOf(collectionId, "กาย")).toBe(0);
    // memberStanding calls an owed-0 Member exempt (domain/collections.ts); what they paid is still counted.
    expect(await standingOf(tripId, collectionId, "กาย")).toMatchObject({ status: "exempt", owedSatang: 0, paidSatang: baht(10_000), remainingSatang: 0 });
    expect(JSON.stringify(fake.tables("payments"))).toBe(paymentsBefore);
  });
});

describe("lowerCollectionAmount: the Change history still reads (every Member sees it)", () => {
  it("shows a lowering for everyone as an edit with the amount before and after, and one line per lowered override", async () => {
    const { tripId } = await setup();
    await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15", amounts: { [memberIdOf("กาย")]: "8,000" } });
    const second = fake.tables("collections").find((c) => c.number === 2)!.$id;
    await lowerCollectionAmount.execute(ton(), everyone(tripId, second, baht(5_000)));
    const edit = (await getChangeHistoryFor(guy(), tripId))!.changes.find((c) => c.action === "edit" && c.subject.kind === "collection")!;
    expect(edit.fields).toEqual([
      { field: "amount", before: baht(10_000), after: baht(5_000) },
      { field: "memberAmount", member: expect.objectContaining({ memberId: memberIdOf("กาย"), displayName: "กาย" }), before: baht(8_000), after: baht(5_000) },
    ]);
  });

  it("shows a lowering for one Member as that Member's amount to pay, before and after", async () => {
    const { tripId, collectionId } = await setup();
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", 0, baht(10_000)));
    const edit = (await getChangeHistoryFor(prae(), tripId))!.changes.find((c) => c.action === "edit" && c.subject.kind === "collection")!;
    expect(edit.fields).toEqual([{ field: "memberAmount", member: expect.objectContaining({ memberId: memberIdOf("กาย") }), before: baht(10_000), after: 0 }]);
  });
});

describe("lowerCollectionAmount: the money paths follow the new amount", () => {
  it("S09's QR amount for an unpaid Member follows a lowering for everyone and for them alone", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPayFor(guy(), tripId, collectionId, "2026-12-10")).toMatchObject({ state: "owes", satang: baht(10_000) });
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    const view = await getPayFor(guy(), tripId, collectionId, "2026-12-10");
    expect(view).toMatchObject({ state: "owes", satang: baht(5_000) });
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(3_000), baht(5_000)));
    expect(await getPayFor(guy(), tripId, collectionId, "2026-12-10")).toMatchObject({ state: "owes", satang: baht(3_000) });
    // The QR payload is a different one for a different amount.
    expect((await getPayFor(guy(), tripId, collectionId, "2026-12-10") as { payload: string }).payload).not.toBe((view as { payload: string }).payload);
  });

  it("a part-paid Member owes the new amount minus what they paid, and the part-pay maximum follows it", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "3,000");
    expect(await getPayFor(guy(), tripId, collectionId, "2026-12-10")).toMatchObject({ satang: baht(7_000) });
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(await getPayFor(guy(), tripId, collectionId, "2026-12-10")).toMatchObject({ state: "owes", satang: baht(2_000) });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, baht(2_000), "2026-12-10")).toMatchObject({ ok: true, satang: baht(2_000), owedSatang: baht(2_000) });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, baht(2_000) + 1, "2026-12-10")).toEqual({ ok: false, reason: "owed_changed", owedSatang: baht(2_000) });
  });

  it("a Member who paid the old amount in full has nothing to pay once it is lowered", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "6,000");
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(await getPayFor(guy(), tripId, collectionId, "2026-12-10")).toMatchObject({ state: "nothing" });
  });

  it("the Trip's totals follow the new amounts: lowering can make a Collection fully paid", async () => {
    const { tripId, collectionId } = await setup();
    for (const name of ["ต้น", "แพร", "กาย", "น้อง"]) await pay(tripId, collectionId, name, "5,000");
    expect((await getCollectionFor(ton(), tripId, collectionId))!.totals).toEqual({ totalSatang: baht(40_000), collectedSatang: baht(20_000), memberCount: 4, paidCount: 0 });
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect((await getCollectionFor(ton(), tripId, collectionId))!.totals).toEqual({ totalSatang: baht(20_000), collectedSatang: baht(20_000), memberCount: 4, paidCount: 4 });
  });
});

describe("lowerCollectionAmount: Balances do not move (ADR 0011 section 9)", () => {
  async function balances(tripId: string) {
    const ids = fake.tables("members").filter((m) => m.tripId === tripId).map((m) => m.$id as string);
    const rows = await listBalanceRows(fake.db, tripId);
    return [...balancesOf(ids, rows)].map(([id, balance]) => [id, { ...balance }]);
  }

  it("gives the same Balances before and after a lowering for everyone, and for one Member, with confirmed payments", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "10,000");
    await pay(tripId, collectionId, "แพร", "4,000");
    const before = await balances(tripId);
    expect(before.some(([, b]) => (b as { paidInSatang: number }).paidInSatang > 0)).toBe(true);

    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    expect(await balances(tripId)).toEqual(before);
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", 0, baht(5_000)));
    expect(await balances(tripId)).toEqual(before);
  });

  it("changes no payment, Slip, Settlement or Pool expense row", async () => {
    const { tripId, collectionId } = await setup();
    await pay(tripId, collectionId, "กาย", "10,000");
    const tables = ["payments", "slips", "settlements", "settlement_transfers", "pool_expenses", "pool_expense_shares", "pool_wallets"];
    const before = JSON.stringify(tables.map((t) => fake.tables(t)));
    await lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(5_000)));
    await lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", 0, baht(5_000)));
    expect(JSON.stringify(tables.map((t) => fake.tables(t)))).toBe(before);
  });
});

describe("lowerCollectionAmount: one transaction (rolled back on a failed write)", () => {
  it("for everyone: a failed history write leaves the amount and every override as they were", async () => {
    const { tripId } = await setup();
    await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15", amounts: { [memberIdOf("กาย")]: "8,000" } });
    const second = fake.tables("collections").find((c) => c.number === 2)!.$id;
    const before = stored();
    failHistoryWrites = true;
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, second, baht(5_000)))).rejects.toThrow("boom");
    failHistoryWrites = false;
    expect(stored()).toBe(before);
    expect(collectionRow(second).amountSatang).toBe(baht(10_000));
    expect(ownAmountOf(second, "กาย")).toBe(baht(8_000));
  });

  it("a Settlement that starts after authorize, before the commit, keeps the amount (the gate is read again last)", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    const createRow = fake.db.createRow.bind(fake.db);
    vi.spyOn(fake.db, "createRow").mockImplementation(async (params) => {
      const result = await createRow(params as never);
      if ((params as unknown as { tableId: string }).tableId === "change_history") {
        fake.tables("settlements").push({ $id: tripId, tripId, startedAt: "2027-04-10T03:00:00.000Z", startedByMemberId: memberIdOf("ต้น"), settledAt: null });
      }
      return result as never;
    });
    await expect(lowerCollectionAmount.execute(ton(), everyone(tripId, collectionId, baht(8_000)))).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("settlements").length = 0;
    expect(stored()).toBe(before);
  });

  it("for one Member: a failed history write leaves no row of theirs", async () => {
    const { tripId, collectionId } = await setup();
    const before = stored();
    failHistoryWrites = true;
    await expect(lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(4_000), baht(10_000)))).rejects.toThrow("boom");
    failHistoryWrites = false;
    expect(stored()).toBe(before);
    expect(amountRows(collectionId)).toHaveLength(0);
  });

  it("two lowerings of a Member at once: the second one's row collides at commit, rolls back, and only one stands", async () => {
    const { tripId, collectionId } = await setup();
    const first = lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(4_000), baht(10_000)));
    const second = lowerCollectionAmount.execute(ton(), forOne(tripId, collectionId, "กาย", baht(3_000), baht(10_000)));
    const results = await Promise.allSettled([first, second]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(amountRows(collectionId)).toHaveLength(1);
    expect(updates()).toHaveLength(1);
  });
});
