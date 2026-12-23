import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { at, billForm, fake, guy, memberIdOf, newNoPoolTrip, newTripInput, ownBill, prae, resetNoPoolTrip, rowOf, SECRET, stranger, ton } from "@/test/no-pool-trip";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { getMyDataFor } from "./account-export";
import { recordAdvance } from "./advances";
import { getBalanceFor } from "./balance";
import { closeTrip } from "./close-trip";
import { createCollection } from "./collections";
import { getJoinPreview, listMembersFor } from "./members";
import { ForbiddenError, InvalidInputError } from "./mutation";
import { recordPoolExpense } from "./pool-expenses";
import { getChangeHistoryFor } from "./pool-log";
import { acceptMoneyHolder, getTripAccountFor, proposeMoneyHolder } from "./pool-wallets";
import { SCHEMA } from "./schema";
import { getSettlementFor, isTryAgain, markTransferReceived, markTransferSent, startSettlement } from "./settlement";
import { deleteSideExpense, getNewSideExpenseFor, getSideExpenseFor, listSideExpensesFor, recordSideExpense, updateSideExpense } from "./side-expenses";
import { getDeleteTripFactsFor } from "./trip-lifecycle";
import { getTripHomeFor } from "./trip-home";
import { getTripMoneyFor, setMyBudget, setTripBudget, setTripMoneyMode } from "./trip-money";
import { getTripSpendingFor } from "./trip-spending";
import { createTrip, getTripFor } from "./trips";

/** SUC-113 (ADR 0014): a Trip with no pool money, its budgets, and the bills only it has. */

const NEW_COLUMNS = ["moneyMode", "budgetType", "budgetSatang", "kind"];

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map(({ path, code }) => `${path}/${code}`);
};
type Input<M extends { execute: (ctx: never, input: never) => unknown }> = Parameters<M["execute"]>[1];
const record = (ctx: ReturnType<typeof ton>, tripId: string, more: Record<string, unknown> = {}) => recordSideExpense.execute(ctx, billForm(tripId, more) as Input<typeof recordSideExpense>);

/** Every read a Member has on the Trip, as text: what one of them leaks is in here. */
async function everythingSeenBy(ctx: ReturnType<typeof ton>, tripId: string) {
  const members = fake.tables("members").filter((m) => m.tripId === tripId);
  return JSON.stringify([
    await listSideExpensesFor(ctx, tripId),
    await getTripSpendingFor(ctx, tripId),
    await getTripHomeFor(ctx, tripId),
    await getTripMoneyFor(ctx, tripId),
    await listMembersFor(ctx, tripId),
    await getChangeHistoryFor(ctx, tripId),
    await getTripFor(ctx, tripId),
    await getSettlementFor(ctx, tripId),
    await getMyDataFor(ctx),
    ...(await Promise.all(members.map((m) => getBalanceFor(ctx, tripId, m.$id)))),
  ]);
}

beforeEach(() => {
  resetNoPoolTrip();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("before the new columns exist", () => {
  it("the five are optional in the schema, so the rows there now stay as they are", () => {
    const five = [["trips", "moneyMode"], ["trips", "budgetType"], ["trips", "budgetSatang"], ["members", "budgetSatang"], ["side_expenses", "kind"]];
    for (const [table, key] of five) {
      const column = SCHEMA.find((t) => t.id === table)!.columns.find((c) => c.key === key);
      expect(column, `${table}.${key}`).toBeTruthy();
      expect(column!.required ?? false, `${table}.${key}`).toBe(false);
    }
  });

  it("a pool Trip, its bills and its reads never name one", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), newTripInput({ promptPayId: "0812345678" }) as Input<typeof createTrip>);
    // Someone to split with, and an edit, so every write path a pool Trip has here runs.
    const { addNameOnlyMember } = await import("./members");
    await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
    const { sideExpenseId } = await record(ton(), tripId, { spentOn: "2027-01-01" });
    await updateSideExpense.execute(ton(), { ...billForm(tripId, { spentOn: "2027-01-01", amount: "500" }), sideExpenseId } as Input<typeof updateSideExpense>);
    for (const table of ["trips", "members", "side_expenses"]) {
      for (const row of fake.tables(table)) expect(Object.keys(row).filter((column) => NEW_COLUMNS.includes(column))).toEqual([]);
    }
    expect(await getTripSpendingFor(ton(), tripId)).toBeNull();
    expect(await getTripHomeFor(ton(), tripId)).not.toHaveProperty("noPool");
    expect((await listSideExpensesFor(ton(), tripId))!.sideExpenses[0]).not.toHaveProperty("isTreat");
    expect((await getNewSideExpenseFor(ton(), tripId))!.noPool).toBeNull();
    expect((await getTripMoneyFor(ton(), tripId))!.moneyMode).toBeNull();
  });
});

describe("a pool Trip refuses what only a no-pool Trip has", () => {
  it("a treat, a hidden bill, a bill for the payer alone and a budget", async () => {
    at("2027-04-04T05:00:00Z");
    const { tripId } = await createTrip.execute(ton(), newTripInput({ promptPayId: "0812345678" }) as Input<typeof createTrip>);
    const { addNameOnlyMember } = await import("./members");
    await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
    expect(await issuesOf(record(ton(), tripId, { payBack: "0" }))).toEqual(["payBack/pool_trip"]);
    expect(await issuesOf(ownBill(ton, tripId))).toEqual(["member/only_payer"]);
    expect(await issuesOf(record(ton(), tripId, { hide: "amount" }))).toEqual(["hide/pool_trip"]);
    await expect(setTripBudget.execute(ton(), { tripId, budget: { type: "trip", amount: "100" } })).rejects.toThrow(ForbiddenError);
    expect(fake.tables("side_expenses")).toEqual([]);
  });
});

describe("createTrip with no pool", () => {
  it("stores the choice and the budget, with nobody holding money and no Collection", async () => {
    const { tripId } = await newNoPoolTrip({ moneyMode: "treat", budget: { type: "trip", amount: "20,000" } });
    expect(rowOf("trips", tripId)).toMatchObject({ moneyMode: "treat", budgetType: "trip", budgetSatang: 2_000_000 });
    expect(fake.tables("collections")).toEqual([]);
    const home = (await getTripHomeFor(ton(), tripId))!;
    expect(home).toMatchObject({ viewer: { canCreateCollection: false }, noPool: { moneyMode: "treat", totalSatang: 0, budget: { type: "trip", satang: 2_000_000, spentSatang: 0 } } });
    expect(await getTripAccountFor(ton(), tripId)).toBeNull();
    expect((await listMembersFor(ton(), tripId))!.isNoPool).toBe(true);
  });

  it("a private budget is the creator's own, on their Member row and never on the Trip's", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "private", amount: "5,000" } });
    expect(rowOf("trips", tripId)).toMatchObject({ budgetType: "private", budgetSatang: null });
    expect(rowOf("members", memberIdOf("ต้น")).budgetSatang).toBe(500_000);
  });

  it("refuses a Collection in the plan, and a shared budget with no amount", async () => {
    at("2027-01-01T03:00:00Z");
    const create = (more: Record<string, unknown>) => createTrip.execute(ton(), newTripInput({ moneyMode: "log", ...more }) as Input<typeof createTrip>);
    expect(await issuesOf(create({ tripAccount: "later", collections: [{ amount: "500", dueDate: "2027-02-01" }] }))).toEqual(["collections/no_pool"]);
    expect(await issuesOf(create({ budget: { type: "split", amount: "" } }))).toEqual(["budget.amount/required"]);
    expect(fake.tables("trips")).toEqual([]);
  });

  it("the Join page says it is one", async () => {
    const { token } = await newNoPoolTrip();
    expect(await getJoinPreview(stranger(), token)).toMatchObject({ isNoPool: true });
  });

  it("nothing of a pool can start on it", async () => {
    const { tripId } = await newNoPoolTrip();
    const expense = { ...billForm(tripId) };
    expect(await issuesOf(recordPoolExpense.execute(ton(), expense as Input<typeof recordPoolExpense>))).toEqual(["trip/no_pool"]);
    expect(await issuesOf(recordAdvance.execute(guy(), expense as Input<typeof recordAdvance>))).toEqual(["trip/no_pool"]);
    expect(await issuesOf(proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") }))).toEqual(["trip/no_pool"]);
    await expect(createCollection.execute(ton(), { tripId, name: "", amount: "100", dueDate: "2027-05-01" } as Input<typeof createCollection>)).rejects.toThrow();
    for (const table of ["pool_expenses", "collections"]) expect(fake.tables(table)).toEqual([]);
  });
});

describe("bills on a no-pool Trip", () => {
  it("any Member adds one and it counts at once; a treat owes nobody, and the switch starts as the Trip says", async () => {
    const { tripId } = await newNoPoolTrip({ moneyMode: "treat" });
    const { sideExpenseId: treat } = await record(guy(), tripId);
    const { sideExpenseId: paidBack } = await record(guy(), tripId, { payBack: "1" });
    expect([rowOf("side_expenses", treat).kind, rowOf("side_expenses", paidBack).kind ?? null]).toEqual(["treat", null]);
    const { sideExpenses } = (await listSideExpensesFor(prae(), tripId))!;
    expect(sideExpenses.find((s) => s.sideExpenseId === treat)).toMatchObject({ isTreat: true, forViewer: { role: "none" } });
    expect(sideExpenses.find((s) => s.sideExpenseId === paidBack)).toMatchObject({ forViewer: { role: "share", satang: 10_000 } });
    // Only the bill that is paid back moves a Balance.
    expect((await getBalanceFor(guy(), tripId, memberIdOf("กาย")))!.balanceSatang).toBe(30_000);
    expect((await getBalanceFor(prae(), tripId, memberIdOf("แพร")))!.balanceSatang).toBe(-10_000);
    expect((await getTripSpendingFor(prae(), tripId))!.totalSatang).toBe(80_000);
  });

  it("an edit keeps a bill as it is unless the switch says otherwise", async () => {
    const { tripId } = await newNoPoolTrip({ moneyMode: "treat" });
    const { sideExpenseId } = await record(guy(), tripId, { payBack: "1" });
    const edit = (more: Record<string, unknown>) => updateSideExpense.execute(guy(), { ...billForm(tripId, more), sideExpenseId } as Input<typeof updateSideExpense>);
    await edit({ amount: "800" });
    expect(rowOf("side_expenses", sideExpenseId).kind ?? null).toBeNull();
    await edit({ payBack: "0" });
    expect(rowOf("side_expenses", sideExpenseId).kind).toBe("treat");
    await edit({ amount: "900" });
    expect(rowOf("side_expenses", sideExpenseId).kind).toBe("treat");
    await edit({ payBack: "1" });
    expect(rowOf("side_expenses", sideExpenseId).kind).toBeNull();
  });

  it("only a bill for the payer alone can be hidden, and adding someone shows it only when that was asked for", async () => {
    const { tripId } = await newNoPoolTrip();
    expect(await issuesOf(record(guy(), tripId, { hide: "amount" }))).toEqual(["hide/not_alone"]);
    const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
    expect(await getSideExpenseFor(prae(), tripId, sideExpenseId)).toBeNull();
    const addEveryone = (more: Record<string, unknown> = {}) => updateSideExpense.execute(guy(), { ...billForm(tripId, more), sideExpenseId } as Input<typeof updateSideExpense>);
    for (const more of [{}, { payBack: "0" }, { hide: "amount" }]) expect(await issuesOf(addEveryone(more))).toEqual(["hide/not_alone"]);
    expect(await getSideExpenseFor(prae(), tripId, sideExpenseId)).toBeNull();
    await addEveryone({ hide: "none" });
    expect((await getSideExpenseFor(prae(), tripId, sideExpenseId))!.sideExpense).not.toHaveProperty("hidden");
  });

  it("an edit that says nothing about hiding keeps a hidden bill hidden, with the promise it was saved with", async () => {
    const { tripId } = await newNoPoolTrip();
    const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
    const edit = (more: Record<string, unknown>) =>
      updateSideExpense.execute(guy(), { ...billForm(tripId, { ...SECRET, chargedTo: "some", member: [memberIdOf("กาย")], ...more }), sideExpenseId } as Input<typeof updateSideExpense>);
    const unseen = async () => {
      for (const ctx of [ton(), prae()]) {
        const seen = await everythingSeenBy(ctx, tripId);
        for (const secret of [SECRET.title, SECRET.note, sideExpenseId]) expect(seen).not.toContain(secret);
        expect(await getSideExpenseFor(ctx, tripId, sideExpenseId)).toBeNull();
      }
    };
    await edit({ amount: "800" });
    expect(rowOf("side_expenses", sideExpenseId)).toMatchObject({ amountSatang: 80_000, kind: "hidden_amount" });
    await unseen();
    // The budget is split since: still only the amount, not whose it is.
    await setTripBudget.execute(ton(), { tripId, budget: { type: "split", amount: "4,000" } });
    await edit({ amount: "900", payBack: "0" });
    expect(rowOf("side_expenses", sideExpenseId)).toMatchObject({ amountSatang: 90_000, kind: "hidden_amount" });
    await unseen();
    expect((await listSideExpensesFor(prae(), tripId))!.hiddenBills).toEqual([{ satang: 90_000, owner: null }]);
    // Shown once that is asked for, and staying shown after.
    await edit({ hide: "none" });
    await edit({ amount: "950" });
    expect((await getSideExpenseFor(prae(), tripId, sideExpenseId))!.sideExpense).toMatchObject({ title: SECRET.title, satang: 95_000 });
  });

  it("the kind comes from the budget at save time, and a promise that is out of date is refused", async () => {
    const { tripId } = await newNoPoolTrip();
    const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
    expect(rowOf("side_expenses", sideExpenseId).kind).toBe("hidden_amount");
    await setTripBudget.execute(ton(), { tripId, budget: { type: "split", amount: "4,000" } });
    expect(await issuesOf(ownBill(guy, tripId, { hide: "amount" }))).toEqual(["hide/changed"]);
    const edit = (hide: string) => ownEdit(sideExpenseId, tripId, hide);
    expect(await issuesOf(edit("amount"))).toEqual(["hide/changed"]);
    expect(rowOf("side_expenses", sideExpenseId).kind).toBe("hidden_amount");
    await edit("owner");
    expect(rowOf("side_expenses", sideExpenseId).kind).toBe("hidden_item");
  });
  const ownEdit = (sideExpenseId: string, tripId: string, hide: string) =>
    updateSideExpense.execute(guy(), { ...billForm(tripId, { ...SECRET, chargedTo: "some", member: [memberIdOf("กาย")], hide }), sideExpenseId } as Input<typeof updateSideExpense>);

  it("the form says when a two-person Trip makes a hidden bill easy to guess", async () => {
    const { tripId } = await newNoPoolTrip();
    expect((await getNewSideExpenseFor(guy(), tripId))!.noPool).toEqual({ payBack: true, hidePromise: "amount", isGuessable: false });
    fake.tables("members").find((m) => m.name === "แพร")!.leftAt = "2027-04-01T00:00:00.000Z";
    expect((await getNewSideExpenseFor(guy(), tripId))!.noPool).toMatchObject({ isGuessable: true });
  });
});

describe("a hidden bill, to everyone but its payer", () => {
  for (const [budget, hide, ownerName] of [
    [{ type: "trip", amount: "20,000" }, "amount", null],
    [{ type: "split", amount: "20,000" }, "owner", "กาย"],
  ] as const) {
    it(`on a ${budget.type} budget: the amount${ownerName ? " and whose it is" : " only"}, in every read`, async () => {
      const { tripId } = await newNoPoolTrip({ budget });
      await record(ton(), tripId);
      const { sideExpenseId } = await ownBill(guy, tripId, { hide });
      for (const ctx of [ton(), prae()]) {
        const seen = await everythingSeenBy(ctx, tripId);
        for (const secret of [SECRET.title, SECRET.note, sideExpenseId]) expect(seen).not.toContain(secret);
        const list = (await listSideExpensesFor(ctx, tripId))!;
        expect(list.sideExpenses).toHaveLength(1);
        expect(list.hiddenBills!.map((b) => [b.satang, b.owner?.displayName ?? null])).toEqual([[77_700, ownerName]]);
        expect(await getSideExpenseFor(ctx, tripId, sideExpenseId)).toBeNull();
        const spending = (await getTripSpendingFor(ctx, tripId))!;
        // It counts in the total, and in one figure that names no category, day or person.
        expect([spending.totalSatang, spending.charts.personalSatang]).toEqual([117_700, 77_700]);
        expect(spending.charts.categories.reduce((sum, c) => sum + c.satang, 0)).toBe(40_000);
        expect(spending.charts.days.reduce((sum, d) => sum + d.satang, 0)).toBe(40_000);
      }
      // Its payer sees all of it, with what the others see.
      expect((await getSideExpenseFor(guy(), tripId, sideExpenseId))!.sideExpense).toMatchObject({ title: SECRET.title, hidden: hide, isForPayerOnly: true });
      expect((await listSideExpensesFor(guy(), tripId))!).not.toHaveProperty("hiddenBills");
      expect(JSON.stringify(await getMyDataFor(guy()))).toContain(SECRET.title);
      expect(await getSideExpenseFor(stranger(), tripId, sideExpenseId)).toBeNull();
    });
  }

  it("no one's Balance page has it, the payer's included when another Member opens it", async () => {
    const { tripId } = await newNoPoolTrip();
    await ownBill(guy, tripId, { hide: "amount" });
    const view = (await getBalanceFor(ton(), tripId, memberIdOf("กาย")))!;
    expect([view.balanceSatang, view.items, view.isNoPool]).toEqual([0, [], true]);
  });

  it("an edit or a delete by someone else is refused like a bill that isn't there", async () => {
    const { tripId } = await newNoPoolTrip();
    const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
    await expect(deleteSideExpense.execute(ton(), { tripId, sideExpenseId })).rejects.toThrow(ForbiddenError);
    await expect(updateSideExpense.execute(ton(), { ...billForm(tripId), sideExpenseId } as Input<typeof updateSideExpense>)).rejects.toThrow(ForbiddenError);
    expect(rowOf("side_expenses", sideExpenseId)).toMatchObject({ title: SECRET.title, kind: "hidden_amount" });
  });

  it("the promise outlives a budget change, both ways", async () => {
    const { tripId } = await newNoPoolTrip();
    await ownBill(guy, tripId, { hide: "amount" });
    await setTripBudget.execute(ton(), { tripId, budget: { type: "split", amount: "4,000" } });
    await ownBill(prae, tripId, { hide: "owner", amount: "100" });
    const seen = async () => (await listSideExpensesFor(ton(), tripId))!.hiddenBills!.map((b) => [b.satang, b.owner?.displayName ?? null]);
    expect(await seen()).toEqual([[77_700, null], [10_000, "แพร"]]);
    // On the split budget, the anonymous one is in nobody's part; its payer sees their true share.
    const budgetOf = async (ctx: ReturnType<typeof ton>) => {
      const { budget } = (await getTripSpendingFor(ctx, tripId))!;
      if (budget?.type !== "split") throw new Error("not split");
      return [budget.members.map((m) => [m.member.displayName, m.satang, m.spentSatang]), budget.personalSatang];
    };
    expect(await budgetOf(ton())).toEqual([[["ต้น", 100_000, 0], ["แพร", 100_000, 10_000], ["กาย", 100_000, 0], ["น้อง", 100_000, 0]], 77_700]);
    expect(await budgetOf(guy())).toEqual([[["ต้น", 100_000, 0], ["แพร", 100_000, 10_000], ["กาย", 100_000, 77_700], ["น้อง", 100_000, 0]], 0]);
    await setTripBudget.execute(ton(), { tripId, budget: null });
    expect(await seen()).toEqual([[77_700, null], [10_000, "แพร"]]);
  });
});

describe("budgets", () => {
  it("a private budget is in no one else's reads, and counts what its owner ends up paying", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "private", amount: "" } });
    await setMyBudget.execute(guy(), { tripId, amount: "4,321" });
    await record(ton(), tripId);
    await record(guy(), tripId, { payBack: "0", amount: "1,000" });
    expect((await getTripSpendingFor(guy(), tripId))!.budget).toEqual({ type: "private", satang: 432_100, spentSatang: 110_000 });
    expect((await getTripSpendingFor(ton(), tripId))!.budget).toEqual({ type: "private", satang: null, spentSatang: 10_000 });
    for (const ctx of [ton(), prae()]) expect(await everythingSeenBy(ctx, tripId)).not.toContain("432100");
    expect((await getTripMoneyFor(ton(), tripId))!.members.every((m) => m.satang === null)).toBe(true);
    expect(JSON.stringify(await getMyDataFor(guy()))).toContain("432100");
    await setMyBudget.execute(guy(), { tripId, amount: "" });
    expect((await getTripSpendingFor(guy(), tripId))!.budget).toMatchObject({ satang: null });
  });

  it("a type change clears every Member's amount, so a private one never shows as a part", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "private", amount: "5,000" } });
    await setMyBudget.execute(guy(), { tripId, amount: "4,321" });
    await setTripBudget.execute(ton(), { tripId, budget: { type: "split", amount: "4,000" } });
    expect(fake.tables("members").map((m) => m.budgetSatang ?? null)).toEqual([null, null, null, null]);
    await expect(setMyBudget.execute(guy(), { tripId, amount: "1" })).rejects.toThrow(ForbiddenError);
  });

  it("the creator edits the parts, which must add up and name everyone", async () => {
    const { tripId } = await newNoPoolTrip();
    const [a, b, c, d] = ["ต้น", "แพร", "กาย", "น้อง"].map(memberIdOf) as [string, string, string, string];
    const save = (parts?: Record<string, string>) => setTripBudget.execute(ton(), { tripId, budget: { type: "split", amount: "1,000" }, ...(parts && { parts }) });
    expect(await issuesOf(save({ [a]: "400", [b]: "300", [c]: "200", [d]: "50" }))).toEqual(["parts/not_equal_to_budget"]);
    expect(await issuesOf(save({ [a]: "500", [b]: "500" }))).toEqual(["parts/members_changed"]);
    expect(rowOf("trips", tripId).budgetType ?? null).toBeNull();
    await save({ [a]: "400", [b]: "300", [c]: "300", [d]: "0" });
    expect((await getTripMoneyFor(guy(), tripId))!.members.map((m) => m.satang)).toEqual([40_000, 30_000, 30_000, 0]);
    // Equal parts are kept as none, so they stay equal as Members join.
    await save({ [a]: "250", [b]: "250", [c]: "250", [d]: "250" });
    expect(fake.tables("members").map((m) => m.budgetSatang ?? null)).toEqual([null, null, null, null]);
    expect((await getTripMoneyFor(guy(), tripId))!.members.map((m) => m.satang)).toEqual([25_000, 25_000, 25_000, 25_000]);
  });

  it("only the Trip creator changes it, and going over blocks nothing", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "trip", amount: "100" } });
    await expect(setTripBudget.execute(guy(), { tripId, budget: null })).rejects.toThrow(ForbiddenError);
    await expect(setTripMoneyMode.execute(guy(), { tripId, moneyMode: "pool" })).rejects.toThrow(ForbiddenError);
    await record(guy(), tripId);
    expect((await getTripSpendingFor(guy(), tripId))!.budget).toEqual({ type: "trip", satang: 10_000, spentSatang: 40_000 });
  });
});

describe("turning the pool on and off", () => {
  it("on: bills and what is hidden stay; off again only while no pool money is logged", async () => {
    const { tripId } = await newNoPoolTrip({ budget: { type: "trip", amount: "20,000" } });
    const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
    await setTripMoneyMode.execute(ton(), { tripId, moneyMode: "pool" });
    expect(await getTripSpendingFor(ton(), tripId)).toBeNull();
    expect(await getSideExpenseFor(ton(), tripId, sideExpenseId)).toBeNull();
    expect(await everythingSeenBy(ton(), tripId)).not.toContain(SECRET.title);
    // Its payer can still edit it without showing it.
    await updateSideExpense.execute(guy(), { ...billForm(tripId, { ...SECRET, amount: "800", chargedTo: "some", member: [memberIdOf("กาย")], hide: "amount" }), sideExpenseId } as Input<typeof updateSideExpense>);
    expect(rowOf("side_expenses", sideExpenseId)).toMatchObject({ amountSatang: 80_000, kind: "hidden_amount" });

    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await setTripMoneyMode.execute(ton(), { tripId, moneyMode: "treat" });
    expect(fake.tables("pool_wallets")[0]!.pendingHolderMemberId).toBeNull();
    // The budget it had is back with it.
    expect((await getTripSpendingFor(ton(), tripId))!.budget).toMatchObject({ type: "trip", satang: 2_000_000 });

    await setTripMoneyMode.execute(ton(), { tripId, moneyMode: "pool" });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
    await createCollection.execute(ton(), { tripId, name: "", amount: "100", dueDate: "2027-05-01" } as Input<typeof createCollection>);
    expect(await issuesOf(setTripMoneyMode.execute(ton(), { tripId, moneyMode: "log" }))).toEqual(["moneyMode/pool_used"]);
    expect(await getTripMoneyFor(ton(), tripId)).toMatchObject({ moneyMode: null, isPoolUsed: true });
  });
});

describe("a no-pool Trip to the end", () => {
  it("Settlement takes only what is paid back, and the Trip closes with its spending", async () => {
    const { tripId } = await newNoPoolTrip();
    await record(ton(), tripId, { chargedTo: "some", member: [memberIdOf("ต้น"), memberIdOf("แพร")] });
    await record(guy(), tripId, { payBack: "0", amount: "1,000" });
    await ownBill(guy, tripId, { hide: "amount" });
    at("2027-04-08T03:00:00Z");
    await startSettlement.execute(ton(), { tripId });
    const settlement = async (ctx: ReturnType<typeof ton>) => {
      const view = await getSettlementFor(ctx, tripId);
      if (!view || isTryAgain(view)) throw new Error("no Settlement");
      return view;
    };
    const { transfers, version } = await settlement(prae());
    expect(transfers.map((t) => [t.from, t.to, t.satang])).toMatchObject([[{ memberId: memberIdOf("แพร") }, { memberId: memberIdOf("ต้น") }, 20_000]]);
    expect(await everythingSeenBy(ton(), tripId)).not.toContain(SECRET.title);
    const pay = { tripId, transferId: transfers[0]!.transferId, version };
    await markTransferSent.execute(prae(), pay as Input<typeof markTransferSent>);
    await markTransferReceived.execute(ton(), pay as Input<typeof markTransferReceived>);
    await closeTrip.execute(ton(), { tripId, version: (await settlement(ton())).version });
    const home = (await getTripHomeFor(guy(), tripId))!;
    expect([home.phaseInfo.phase, home.noPool!.totalSatang]).toEqual(["closed", 217_700]);
    await expect(record(guy(), tripId)).rejects.toThrow(ForbiddenError);
    expect((await getDeleteTripFactsFor(ton(), tripId))!.noPoolSpentSatang).toBe(217_700);
  });
});
