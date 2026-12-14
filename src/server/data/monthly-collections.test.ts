import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { createCollection, getCollectionFor, listCollectionsFor } from "./collections";
import { addNameOnlyMember, bringBackMember, joinTrip, markMemberLeft } from "./members";
import { createMonthlyCollections, stopMonthlyPlan } from "./monthly-collections";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { createTrip } from "./trips";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder once handed over
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/** ต้น's Trip with แพร (Money holder), กาย and a name-only Member น้อง. */
async function newTrip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-12-03", endDate: "2027-12-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  return tripId;
}

const input = (tripId: string, extra: Record<string, unknown> = {}) => ({
  tripId,
  name: "",
  amount: "500",
  dueDate: "2027-01-31",
  untilDate: "",
  target: "",
  ...extra,
});

const collections = () =>
  fake
    .tables("collections")
    .map((c) => ({ number: c.number, name: c.name, dueDate: c.dueDate, amountSatang: c.amountSatang }))
    .toSorted((a, b) => Number(a.number) - Number(b.number));

const issuesOf = async (promise: Promise<unknown>) => ((await promise.catch((e: unknown) => e)) as InvalidInputError).issues;

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useRealTimers();
});

describe("createMonthlyCollections", () => {
  it("asks ฿500 on the same day each month until each Member reaches the target, the 31st moving to month end", async () => {
    const tripId = await newTrip();
    const { collectionIds } = await createMonthlyCollections.execute(ton(), input(tripId, { target: "1,200" }));

    expect(collectionIds).toHaveLength(3);
    expect(collections()).toEqual([
      { number: 1, name: null, dueDate: "2027-01-31", amountSatang: 50_000 },
      { number: 2, name: null, dueDate: "2027-02-28", amountSatang: 50_000 },
      { number: 3, name: null, dueDate: "2027-03-31", amountSatang: 20_000 },
    ]);
    const last = (await getCollectionFor(guy(), tripId, collectionIds[2]!, "2027-03-01"))!;
    expect(last.members.map((m) => [m.displayName, m.owedSatang, m.status])).toEqual([
      ["ต้น", 20_000, "unpaid"],
      ["แพร", 20_000, "unpaid"],
      ["กาย", 20_000, "unpaid"],
      ["น้อง", 20_000, "unpaid"],
    ]);
  });

  it("SUC-111: a weekly plan asks every 7 days, until the last date", async () => {
    const tripId = await newTrip();
    const { collectionIds } = await createMonthlyCollections.execute(ton(), input(tripId, { cadence: "weekly", dueDate: "2027-01-29", untilDate: "2027-02-19", name: "ออมรายสัปดาห์" }));
    expect(collectionIds).toHaveLength(4);
    expect(collections()).toEqual([
      { number: 1, name: "ออมรายสัปดาห์ 1/4", dueDate: "2027-01-29", amountSatang: 50_000 },
      { number: 2, name: "ออมรายสัปดาห์ 2/4", dueDate: "2027-02-05", amountSatang: 50_000 },
      { number: 3, name: "ออมรายสัปดาห์ 3/4", dueDate: "2027-02-12", amountSatang: 50_000 },
      { number: 4, name: "ออมรายสัปดาห์ 4/4", dueDate: "2027-02-19", amountSatang: 50_000 },
    ]);
    expect(new Set(fake.tables("collections").map((c) => c.planId)).size).toBe(1);
    // 24 weeks at most, as months.
    expect(await issuesOf(createMonthlyCollections.execute(ton(), input(tripId, { cadence: "weekly", untilDate: "2027-12-31" })))).toEqual([
      { path: "stop", code: "too_many" },
    ]);
  });

  it("stops at the last date when it comes before the target, and numbers after the Trip's last Collection", async () => {
    const tripId = await newTrip();
    await createCollection.execute(ton(), { tripId, name: "", amount: "2,000", dueDate: "2027-01-10" });
    await createMonthlyCollections.execute(prae(), input(tripId, { dueDate: "2027-01-05", untilDate: "2027-03-05", target: "6,000", name: "เก็บรายเดือน" }));

    expect(collections()).toEqual([
      expect.objectContaining({ number: 1 }),
      { number: 2, name: "เก็บรายเดือน 1/3", dueDate: "2027-01-05", amountSatang: 50_000 },
      { number: 3, name: "เก็บรายเดือน 2/3", dueDate: "2027-02-05", amountSatang: 50_000 },
      { number: 4, name: "เก็บรายเดือน 3/3", dueDate: "2027-03-05", amountSatang: 50_000 },
    ]);
    const list = (await listCollectionsFor(guy(), tripId))!;
    expect(list.collections.map((c) => c.number)).toEqual([1, 2, 3, 4]);
  });

  it("keeps each Member's own amount every month, never above a smaller last month", async () => {
    const tripId = await newTrip();
    const { collectionIds } = await createMonthlyCollections.execute(
      ton(),
      input(tripId, { target: "1,200", amounts: { [memberIdOf("กาย")]: "300", [memberIdOf("น้อง")]: "0" } }),
    );
    const owed = async (index: number) =>
      (await getCollectionFor(ton(), tripId, collectionIds[index]!))!.members.map((m) => [m.displayName, m.owedSatang]);

    expect(await owed(0)).toEqual([["ต้น", 50_000], ["แพร", 50_000], ["กาย", 30_000], ["น้อง", 0]]);
    expect(await owed(2)).toEqual([["ต้น", 20_000], ["แพร", 20_000], ["กาย", 20_000], ["น้อง", 0]]);
    // The last month: กาย's ฿300 came down to ฿200, so it is the Collection's amount and needs no row of its own.
    expect(fake.tables("collection_amounts").filter((a) => a.collectionId === collectionIds[2])).toEqual([
      expect.objectContaining({ memberId: memberIdOf("น้อง"), amountSatang: 0 }),
    ]);
  });

  it("writes every month and its Change history row in one transaction", async () => {
    const tripId = await newTrip();
    const { collectionIds } = await createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2027-04-30" }));
    const created = fake.tables("change_history").filter((c) => c.action === "collection_created");
    expect(created.map((c) => c.targetId)).toEqual(collectionIds);
    expect(created.every((c) => c.memberId === memberIdOf("ต้น"))).toBe(true);
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses a plain Member, a non-member, a signed-out person and a Closed Trip, and never writes", async () => {
    const tripId = await newTrip();
    for (const ctx of [guy(), stranger(), as(null)]) {
      await expect(createMonthlyCollections.execute(ctx, input(tripId, { target: "1,000" }))).rejects.toBeInstanceOf(ForbiddenError);
    }
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(createMonthlyCollections.execute(ton(), input(tripId, { target: "1,000" }))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("collections")).toEqual([]);
  });

  it("names what to fix, and saves nothing", async () => {
    const tripId = await newTrip();
    const issues = (extra: Record<string, unknown>) => issuesOf(createMonthlyCollections.execute(ton(), input(tripId, extra)));

    expect(await issues({})).toEqual([{ path: "stop", code: "required" }]);
    expect(await issues({ untilDate: "2027-01-30" })).toEqual([{ path: "untilDate", code: "before_first" }]);
    expect(await issues({ untilDate: "2027-02-30" })).toEqual([{ path: "untilDate", code: "invalid" }]);
    expect(await issues({ target: "ten" })).toEqual([{ path: "target", code: "invalid" }]);
    expect(await issues({ target: "0" })).toEqual([{ path: "target", code: "too_small" }]);
    expect(await issues({ amount: "0", target: "1,000" })).toEqual([{ path: "amount", code: "too_small" }]);
    expect(await issues({ dueDate: "2020-01-01", target: "1,000" })).toEqual([{ path: "dueDate", code: "past" }]);
    expect(await issues({ name: "ก".repeat(55), target: "1,000" })).toEqual([{ path: "name", code: "too_long" }]);
    expect(await issues({ untilDate: "2029-12-31" })).toEqual([{ path: "stop", code: "too_many" }]);
    expect(await issues({ target: "1,000", amounts: { someoneElse: "5" } })).toEqual([{ path: "amounts.someoneElse", code: "invalid" }]);
    expect(fake.tables("collections")).toEqual([]);
  });

  it("keeps at most 3 plans with a month ahead in one Trip (security review M3)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onDay("2027-01-01");
    const tripId = await newTrip();
    for (let i = 0; i < 3; i++) await createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2027-03-31" }));
    await expect(createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2027-03-31" }))).rejects.toMatchObject({
      issues: [{ path: "stop", code: "too_many_plans" }],
    });
    // Once a plan has no month ahead, it no longer counts.
    onDay("2027-04-01");
    await createMonthlyCollections.execute(ton(), input(tripId, { dueDate: "2027-04-30", untilDate: "2027-05-31" }));
    expect(fake.tables("collections")).toHaveLength(11);
  });

  it("refuses a plan too big for one transaction before staging anything", async () => {
    const tripId = await newTrip();
    // 24 months × (Collection + Change history + 2 own amounts) = 96 fits; a third own amount (120) doesn't.
    const twoOwn = { [memberIdOf("กาย")]: "300", [memberIdOf("น้อง")]: "0" };
    await expect(
      createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2028-12-31", amounts: { ...twoOwn, [memberIdOf("แพร")]: "100" } })),
    ).rejects.toMatchObject({ issues: [{ path: "stop", code: "too_big" }] });
    expect(fake.tables("collections")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);

    await createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2028-12-31", amounts: twoOwn }));
    expect(fake.tables("collections")).toHaveLength(24);
  });
});

/** At 12:00 Bangkok time on that day. */
const onDay = (day: string) => vi.setSystemTime(new Date(`${day}T05:00:00.000Z`));

/** A four-month plan, 31 Jan to 30 Apr 2027, made on 1 Jan; today is then 1 Mar: two months due, two ahead. */
async function planAtMarch(extra: () => Record<string, unknown> = () => ({})) {
  vi.useFakeTimers({ toFake: ["Date"] });
  onDay("2027-01-01");
  const tripId = await newTrip();
  const { collectionIds } = await createMonthlyCollections.execute(ton(), input(tripId, { untilDate: "2027-04-30", name: "ออม", ...extra() }));
  onDay("2027-03-01");
  return { tripId, collectionIds };
}

/** Money recorded for กาย (only then can the Trip creator mark him Left): ฿300 towards the first month. */
const guyPaysFirstMonth = (tripId: string, collectionId: string) =>
  recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "300", receivedDate: "2027-03-01", method: "cash" });

/** Each plan month's own amount for one Member, by due date; undefined when they owe the month's amount. */
const ownAmounts = (collectionIds: string[], memberId: string) =>
  collectionIds.map((collectionId) => {
    const row = fake.tables("collection_amounts").find((a) => a.collectionId === collectionId && a.memberId === memberId);
    return row?.amountSatang;
  });

describe("a monthly plan when someone joins, leaves or comes back (SUC-109)", () => {
  it("a new Member owes only the months not yet due", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    const token = fake.tables("invites")[0]!.token as string;
    await joinTrip.execute(stranger(), { token });
    await addNameOnlyMember.execute(ton(), { tripId, name: "เพื่อนใหม่" });

    expect(ownAmounts(collectionIds, memberIdOf("คนอื่น"))).toEqual([0, 0, undefined, undefined]);
    expect(ownAmounts(collectionIds, memberIdOf("เพื่อนใหม่"))).toEqual([0, 0, undefined, undefined]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("a Member marked Left owes none of the months ahead, and owes them again when brought back", async () => {
    const { tripId, collectionIds } = await planAtMarch(() => ({ amounts: { [memberIdOf("กาย")]: "300" } }));
    const guyId = memberIdOf("กาย");
    expect(ownAmounts(collectionIds, guyId)).toEqual([30_000, 30_000, 30_000, 30_000]);
    await guyPaysFirstMonth(tripId, collectionIds[0]!);

    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    expect(ownAmounts(collectionIds, guyId)).toEqual([30_000, 30_000, 0, 0]);
    expect(ownAmounts(collectionIds, memberIdOf("แพร"))).toEqual([undefined, undefined, undefined, undefined]);

    await bringBackMember.execute(ton(), { tripId, memberId: guyId });
    // Back to his own ฿300, as before he left.
    expect(ownAmounts(collectionIds, guyId)).toEqual([30_000, 30_000, 30_000, 30_000]);
    expect(fake.tables("collection_amounts").every((a) => a.leftFromSatang == null)).toBe(true);
    expect(fake.openTransactions()).toBe(0);
  });

  it("keeps a ฿0 the Trip creator chose through leaving and coming back (security review M1)", async () => {
    const { tripId, collectionIds } = await planAtMarch(() => ({ amounts: { [memberIdOf("กาย")]: "0" } }));
    const guyId = memberIdOf("กาย");
    await createCollection.execute(ton(), { tripId, name: "", amount: "100", dueDate: "2027-03-05" });
    await guyPaysFirstMonth(tripId, fake.tables("collections").find((c) => !c.planId)!.$id as string);

    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    await bringBackMember.execute(ton(), { tripId, memberId: guyId });
    expect(ownAmounts(collectionIds, guyId)).toEqual([0, 0, 0, 0]);
  });

  it("asks a Member back for the month's amount when it was lowered while they were away", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    const guyId = memberIdOf("กาย");
    await guyPaysFirstMonth(tripId, collectionIds[0]!);
    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    fake.tables("collections").find((c) => c.$id === collectionIds[3])!.amountSatang = 20_000;

    await bringBackMember.execute(ton(), { tripId, memberId: guyId });
    expect(ownAmounts(collectionIds, guyId)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("asks a Member brought back for the months of a plan made while they were away", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onDay("2027-03-01");
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "100", dueDate: "2027-03-05" });
    await guyPaysFirstMonth(tripId, collectionId);
    const guyId = memberIdOf("กาย");
    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    const { collectionIds } = await createMonthlyCollections.execute(ton(), input(tripId, { dueDate: "2027-03-31", untilDate: "2027-05-31" }));
    expect(ownAmounts(collectionIds, guyId)).toEqual([0, 0, 0]);

    await bringBackMember.execute(ton(), { tripId, memberId: guyId });
    expect(ownAmounts(collectionIds, guyId)).toEqual([undefined, undefined, undefined]);
  });

  it("writes each changed month to Change history, by who made the change (security review M2)", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    await guyPaysFirstMonth(tripId, collectionIds[0]!);
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });

    const updated = fake.tables("change_history").filter((c) => c.action === "collection_updated");
    expect(updated.map((c) => c.targetId)).toEqual([collectionIds[2], collectionIds[3]]);
    expect(updated.every((c) => c.memberId === memberIdOf("ต้น"))).toBe(true);
    expect(JSON.parse(updated[0]!.fields as string)).toEqual([{ field: "amountSatang", before: 50_000, after: 0, memberId: memberIdOf("กาย") }]);
  });

  it("leaves one-off Collections alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onDay("2027-01-01");
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "2,000", dueDate: "2027-05-10" });
    onDay("2027-03-01");
    await guyPaysFirstMonth(tripId, collectionId);
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    expect(fake.tables("collection_amounts")).toEqual([]);
  });
});

describe("stopMonthlyPlan (SUC-109)", () => {
  it("removes the months ahead with no payment, keeps the rest and numbers them again", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    await recordPayment.execute(prae(), {
      tripId,
      collectionId: collectionIds[3]!,
      memberId: memberIdOf("กาย"),
      amount: "500",
      receivedDate: "2027-03-01",
      method: "cash",
    });
    expect((await getCollectionFor(ton(), tripId, collectionIds[0]!))!.plan).toEqual({ futureMonths: 2 });

    await expect(stopMonthlyPlan.execute(ton(), { tripId, collectionId: collectionIds[0]! })).resolves.toEqual({ removed: 1 });

    expect(collections()).toEqual([
      { number: 1, name: "ออม 1/3", dueDate: "2027-01-31", amountSatang: 50_000 },
      { number: 2, name: "ออม 2/3", dueDate: "2027-02-28", amountSatang: 50_000 },
      { number: 4, name: "ออม 3/3", dueDate: "2027-04-30", amountSatang: 50_000 },
    ]);
    const deleted = fake.tables("change_history").filter((c) => c.action === "collection_deleted");
    expect(deleted.map((c) => c.targetId)).toEqual([collectionIds[2]]);
    expect(fake.tables("change_history").filter((c) => c.action === "collection_updated")).toHaveLength(3);
    expect((await getCollectionFor(ton(), tripId, collectionIds[0]!))!.plan).toEqual({ futureMonths: 1 });
    expect(fake.openTransactions()).toBe(0);
  });

  it("takes the months' own amounts with them", async () => {
    const { tripId, collectionIds } = await planAtMarch(() => ({ amounts: { [memberIdOf("น้อง")]: "0" } }));
    await stopMonthlyPlan.execute(ton(), { tripId, collectionId: collectionIds[1]! });
    expect(fake.tables("collection_amounts").map((a) => a.collectionId)).toEqual([collectionIds[0], collectionIds[1]]);
  });

  it("removes nothing when every month ahead has a payment or none is left", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    onDay("2027-05-01");
    await expect(stopMonthlyPlan.execute(ton(), { tripId, collectionId: collectionIds[0]! })).resolves.toEqual({ removed: 0 });
    expect(fake.tables("collections")).toHaveLength(4);
  });

  it("is only for the Trip creator, on a month of a plan, in an open Trip", async () => {
    const { tripId, collectionIds } = await planAtMarch();
    const { collectionId: oneOff } = await createCollection.execute(ton(), { tripId, name: "", amount: "2,000", dueDate: "2027-05-10" });
    const stop = { tripId, collectionId: collectionIds[0]! };
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(stopMonthlyPlan.execute(ctx, stop)).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(stopMonthlyPlan.execute(ton(), { tripId, collectionId: oneOff })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-03-01T00:00:00.000Z";
    await expect(stopMonthlyPlan.execute(ton(), stop)).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("collections")).toHaveLength(5);
  });
});
