import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createCollection } from "./collections";
import { addNameOnlyMember, joinTrip } from "./members";
import type { MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { recordPoolExpense } from "./pool-expenses";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { getTripHomeFor } from "./trip-home";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));

/**
 * ต้น's Trip (3–7 Apr 2027): แพร (Money holder), กาย and name-only น้อง. Collection 1 is due 15 Jan
 * (฿10,000 each, น้อง exempt), Collection 2 "ค่าที่พัก" 1 Mar (฿5,000 each).
 */
async function newTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  // Made second but due first: the home sorts by due date.
  const { collectionId: c2 } = await createCollection.execute(prae(), { tripId, name: "ค่าที่พัก", amount: "5,000", dueDate: "2027-03-01" });
  const { collectionId: c1 } = await createCollection.execute(ton(), {
    tripId,
    name: "",
    amount: "10,000",
    dueDate: "2027-01-15",
    amounts: { [memberIdOf("น้อง")]: "0" },
  });
  return { tripId, c1, c2 };
}

const pay = async (tripId: string, when: string, collectionId: string, member: string, amount: string) => {
  at(when);
  return (
    await recordPayment.execute(prae(), {
      tripId,
      collectionId,
      memberId: memberIdOf(member),
      amount,
      receivedDate: when.slice(0, 10),
      method: "cash",
    })
  ).paymentId;
};

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("getTripHomeFor", () => {
  it("is null for anyone who isn't a Member", async () => {
    const { tripId } = await newTrip();
    expect(await getTripHomeFor(as({ userId: STRANGER, name: "x" }), tripId, "2027-01-10")).toBeNull();
    expect(await getTripHomeFor(as(null), tripId, "2027-01-10")).toBeNull();
    expect(await getTripHomeFor(guy(), "../etc", "2027-01-10")).toBeNull();
  });

  it("gives a plain Member the Trip, the phase and who they are, with no Balance yet", async () => {
    const { tripId } = await newTrip();
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-10"))!;
    expect(home.trip).toEqual({
      tripId,
      name: "ญี่ปุ่น",
      destination: "Tokyo",
      startDate: "2027-04-03",
      endDate: "2027-04-07",
      look: { code: "HND", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "tokyo_tower" },
      memberCount: 4,
      archived: false,
    });
    expect(home.phaseInfo).toEqual({ phase: "pre-trip", daysToStart: 83 });
    expect(home.viewer).toEqual({
      memberId: memberIdOf("กาย"),
      displayName: "กาย",
      isCreator: false,
      isMoneyHolder: false,
      canCreateCollection: false,
      isLeft: false,
    });
    expect(home.moneyHolderName).toBe("แพร");
    expect(home.balance).toBeNull();
  });

  it("lets the Trip creator and the Money holder create a Collection", async () => {
    const { tripId } = await newTrip();
    expect((await getTripHomeFor(ton(), tripId, "2027-01-10"))!.viewer).toMatchObject({
      isCreator: true,
      isMoneyHolder: false,
      canCreateCollection: true,
    });
    expect((await getTripHomeFor(prae(), tripId, "2027-01-10"))!.viewer).toMatchObject({
      isCreator: false,
      isMoneyHolder: true,
      canCreateCollection: true,
    });
    fake.tables("trips")[0]!.closedAt = "2027-04-20T18:30:00.000Z";
    expect((await getTripHomeFor(ton(), tripId, "2027-04-21"))!.viewer.canCreateCollection).toBe(false);
    expect((await getTripHomeFor(prae(), tripId, "2027-04-21"))!.viewer.canCreateCollection).toBe(false);
  });

  it("totals the Pool wallet: collected against every Collection's total, never negative", async () => {
    const { tripId, c1, c2 } = await newTrip();
    expect((await getTripHomeFor(guy(), tripId, "2027-01-10"))!.pool).toEqual({
      walletSatang: 0,
      collectedSatang: 0,
      targetSatang: 5_000_000,
      spentSatang: 0,
      shortfallSatang: 0,
    });
    await pay(tripId, "2027-01-02T02:00:00Z", c1, "ต้น", "10,000");
    await pay(tripId, "2027-01-03T02:00:00Z", c2, "กาย", "6,000");
    expect((await getTripHomeFor(guy(), tripId, "2027-01-10"))!.pool).toEqual({
      walletSatang: 1_600_000,
      collectedSatang: 1_600_000,
      targetSatang: 5_000_000,
      spentSatang: 0,
      shortfallSatang: 0,
    });
  });

  it("adds up spending by category and Trip day, to the same total as spent (SUC-25)", async () => {
    const { tripId, c1 } = await newTrip();
    await pay(tripId, "2027-01-02T02:00:00Z", c1, "ต้น", "10,000");
    at("2027-04-04T05:00:00Z");
    const expense = { tripId, note: "", chargedTo: "all" };
    await recordPoolExpense.execute(prae(), { ...expense, title: "โรงแรม", amount: "3,000", spentOn: "2027-02-01", categoryId: "stay" });
    await recordPoolExpense.execute(prae(), { ...expense, title: "ราเมน", amount: "1,200", spentOn: "2027-04-03", categoryId: "food" });
    await recordPoolExpense.execute(prae(), { ...expense, title: "ซูชิ", amount: "800", spentOn: "2027-04-04", categoryId: "food" });
    const home = (await getTripHomeFor(guy(), tripId, "2027-04-04"))!;
    expect(home.spending.categories).toEqual([
      { categoryId: "food", name: "อาหาร", satang: 200_000 },
      { categoryId: "stay", name: expect.any(String), satang: 300_000 },
    ]);
    expect(home.spending.days.map((d) => d.satang)).toEqual([120_000, 80_000, 0, 0, 0]);
    expect(home.spending.beforeTripSatang).toBe(300_000);
    expect(home.spending.categories.reduce((sum, c) => sum + c.satang, 0)).toBe(home.pool.spentSatang);
  });

  it("says while a new Money holder is asked and has not answered, from the wallet row the home already reads (SUC-102)", async () => {
    const { tripId } = await newTrip();
    expect((await getTripHomeFor(guy(), tripId, "2027-01-10"))!.holderChanging).toBe(false);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    const home = await getTripHomeFor(guy(), tripId, "2027-01-10");
    expect(home!.holderChanging).toBe(true);
    // The Trip has its account: this is not the "no Trip account yet" state.
    expect(home!.noTripAccount).toBeNull();
  });

  it("lists the Collections by due date with the viewer's standing and who has paid, exempt Members left out", async () => {
    const { tripId, c1, c2 } = await newTrip();
    await pay(tripId, "2027-01-02T18:30:00Z", c1, "กาย", "10,000");
    await pay(tripId, "2027-01-04T02:00:00Z", c2, "กาย", "2,000");
    await pay(tripId, "2027-01-04T03:00:00Z", c1, "ต้น", "10,000");
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-20"))!;

    expect(home.collections.map((c) => [c.collectionId, c.collectionNumber, c.name])).toEqual([
      [c1, 2, "เก็บเงินรอบที่ 2"],
      [c2, 1, "ค่าที่พัก"],
    ]);
    const [first, second] = home.collections;
    expect(first).toMatchObject({ dueDate: "2027-01-15", isOverdue: true, isEarly: false, paidCount: 2, memberCount: 3 });
    expect(first!.viewer).toEqual({
      status: "paid",
      owedSatang: 1_000_000,
      paidSatang: 1_000_000,
      remainingSatang: 0,
      confirmedOn: "2027-01-03",
      paidVia: "manual",
      confirmedByName: "แพร",
    });
    expect(first!.members).toEqual([
      { memberId: memberIdOf("ต้น"), displayName: "ต้น", status: "paid", isViewer: false },
      { memberId: memberIdOf("แพร"), displayName: "แพร", status: "unpaid", isViewer: false },
      { memberId: memberIdOf("กาย"), displayName: "กาย", status: "paid", isViewer: true },
    ]);
    expect(second).toMatchObject({ isOverdue: false, paidCount: 0, memberCount: 4 });
    expect(second!.viewer).toMatchObject({ status: "partial", owedSatang: 500_000, paidSatang: 200_000, remainingSatang: 300_000 });
  });

  it("says when the viewer's Slip was sent while it waits, and marks a Collection paid early", async () => {
    const { tripId, c1, c2 } = await newTrip();
    at("2027-01-05T20:00:00Z");
    fake.tables("payments").push({
      $id: "waiting1",
      $createdAt: "2027-01-05T20:00:00.000Z",
      $sequence: "999",
      tripId,
      collectionId: c1,
      memberId: memberIdOf("กาย"),
      amountSatang: 1_000_000,
      status: "waiting",
      via: "slip",
      method: null,
      recordedByMemberId: null,
      confirmedAt: null,
    });
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-06"))!;
    expect(home.collections[0]!.viewer).toEqual({ status: "waiting", owedSatang: 1_000_000, paidSatang: 0, remainingSatang: 1_000_000, slipSentOn: "2027-01-06" });
    expect(home.collections[0]!.members.find((m) => m.isViewer)?.status).toBe("waiting");
    expect(home.collections.find((c) => c.collectionId === c2)!.isEarly).toBe(true);
    // Waiting money is not in the Pool wallet yet.
    expect(home.pool.collectedSatang).toBe(0);
    expect(home.recentPoolLog).toEqual([]);
  });

  it("shows the viewer as exempt where they owe nothing", async () => {
    const { tripId, c1 } = await newTrip();
    const home = (await getTripHomeFor(as({ userId: "Uname-only-never-signs-in", name: "x" }), tripId, "2027-01-06"));
    expect(home).toBeNull();
    fake.tables("members").find((m) => m.name === "น้อง")!.userId = "U33333333333333333333333333333333";
    const nong = (await getTripHomeFor(as({ userId: "U33333333333333333333333333333333", name: "น้อง" }), tripId, "2027-01-06"))!;
    expect(nong.collections.find((c) => c.collectionId === c1)!.viewer).toEqual({
      status: "exempt",
      owedSatang: 0,
      paidSatang: 0,
      remainingSatang: 0,
    });
  });

  it("gives the three latest Pool log entries", async () => {
    const { tripId, c1, c2 } = await newTrip();
    await pay(tripId, "2027-01-02T02:00:00Z", c1, "ต้น", "10,000");
    const p2 = await pay(tripId, "2027-01-03T02:00:00Z", c1, "กาย", "10,000");
    const p3 = await pay(tripId, "2027-01-04T02:00:00Z", c2, "กาย", "5,000");
    const p4 = await pay(tripId, "2027-01-05T02:00:00Z", c2, "ต้น", "5,000");
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-06"))!;
    expect(home.recentPoolLog.map((e) => e.entryId)).toEqual([p4, p3, p2]);
    expect(home.recentPoolLog[1]).toMatchObject({ member: { displayName: "กาย", isViewer: true }, confirmedByName: "แพร" });
  });

  it("gives a Closed Trip its closing day", async () => {
    const { tripId } = await newTrip();
    fake.tables("trips")[0]!.closedAt = "2027-04-20T18:30:00.000Z";
    expect((await getTripHomeFor(guy(), tripId, "2027-04-25"))!.phaseInfo).toEqual({ phase: "closed", closedOn: "2027-04-21" });
  });

  it("never sends a LINE user ID or the PromptPay ID", async () => {
    const { tripId, c1 } = await newTrip();
    await pay(tripId, "2027-01-02T02:00:00Z", c1, "ต้น", "10,000");
    const json = JSON.stringify(await getTripHomeFor(ton(), tripId, "2027-01-06"));
    for (const secret of [TON, PRAE, GUY, "0898765432", "0812345678"]) expect(json).not.toContain(secret);
  });
});
