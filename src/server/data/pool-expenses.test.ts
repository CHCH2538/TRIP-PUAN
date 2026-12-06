import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createCollection } from "./collections";
import { addNameOnlyMember, joinTrip, moneyRecords, removeMember } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import {
  MAX_SPLIT_MEMBERS,
  addExpenseCategory,
  deletePoolExpense,
  getNewPoolExpenseFor,
  getPoolExpenseFor,
  getTopUpFor,
  isClosedTripFor,
  poolExpenseVersionOf,
  recordPoolExpense,
  updatePoolExpense,
  type ExpenseRow,
  type ShareRow,
} from "./pool-expenses";
import { getChangeHistoryFor, getPoolLogFor } from "./pool-log";
import { getTripHomeFor } from "./trip-home";
import { createTrip } from "./trips";
import { getStrings } from "@/strings";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const MINT = "U33333333333333333333333333333333"; // joins later
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const mint = () => as({ userId: MINT, name: "มิ้นท์" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const sharesOf = (expenseId: string) =>
  Object.fromEntries(
    fake
      .tables("pool_expense_shares")
      .filter((s) => s.expenseId === expenseId)
      .map((s) => [fake.tables("members").find((m) => m.$id === s.memberId)?.name ?? s.memberId, s.amountSatang]),
  );
const changes = () => fake.tables("change_history").filter((c) => String(c.action).startsWith("pool_expense_"));

/** ต้น's Trip, in join order: ต้น, แพร (Money holder), Guy, น้อง (name-only). ฿10,000 paid in by ต้น. */
async function newTrip() {
  at("2027-01-01T03:00:00Z");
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
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("ต้น"), amount: "10,000", receivedDate: "2027-01-01", method: "cash" });
  return { tripId, token };
}

const expense = (tripId: string, patch: Record<string, unknown> = {}) => ({
  tripId,
  title: "ราเมน",
  amount: "100",
  spentOn: "2027-01-01",
  categoryId: "food",
  note: "",
  chargedTo: "all",
  ...patch,
});

/** The expense as its edit sheet would show it now: the version an edit is bound to (SUC-57 L5). */
const seen = (expenseId: string) => {
  const row = fake.tables("pool_expenses").find((e) => e.$id === expenseId) as unknown as ExpenseRow;
  const shares = fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId) as unknown as ShareRow[];
  return { expenseId, version: poolExpenseVersionOf(row, shares) };
};

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues;
};

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("recordPoolExpense", () => {
  it("splits across every Member in join order, the first ones taking the leftover satang", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "100" }));
    // ฿100 = 10,000 satang across 4: 2,500 each, nothing left over.
    expect(sharesOf(expenseId)).toEqual({ ต้น: 2500, แพร: 2500, Guy: 2500, น้อง: 2500 });

    const { expenseId: odd } = await recordPoolExpense.execute(ton(), expense(tripId, { amount: "0.07" }));
    // 7 satang across 4: 1 each, and the first 3 in join order get 1 more.
    expect(sharesOf(odd)).toEqual({ ต้น: 2, แพร: 2, Guy: 2, น้อง: 1 });
  });

  it("splits across a chosen subset, in join order whatever order they were sent in", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(
      ton(),
      expense(tripId, { amount: "0.05", chargedTo: "some", member: [memberIdOf("น้อง"), memberIdOf("แพร")] }),
    );
    expect(sharesOf(expenseId)).toEqual({ แพร: 3, น้อง: 2 });
  });

  it("snapshots 'everyone' as the Members when it is saved: a Member who joins later owes nothing for it", async () => {
    const { tripId, token } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "300" }));
    await joinTrip.execute(mint(), { token });
    expect(Object.keys(sharesOf(expenseId))).toEqual(["ต้น", "แพร", "Guy", "น้อง"]);
    expect(fake.tables("pool_expense_shares").some((s) => s.memberId === memberIdOf("มิ้นท์"))).toBe(false);
    // The next "everyone" includes them.
    const { expenseId: next } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "500" }));
    expect(sharesOf(next)).toEqual({ ต้น: 10_000, แพร: 10_000, Guy: 10_000, น้อง: 10_000, มิ้นท์: 10_000 });
  });

  it("stores the expense, its shares and a create record in one transaction", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T05:00:00Z");
    const { expenseId } = await recordPoolExpense.execute(
      prae(),
      expense(tripId, { title: "  ราเมนอิจิรัน ", amount: "1,234.50", categoryId: "food", note: "มื้อเย็น", spentOn: "2027-01-02" }),
    );
    expect(fake.tables("pool_expenses")).toEqual([
      expect.objectContaining({
        $id: expenseId,
        tripId,
        title: "ราเมนอิจิรัน",
        amountSatang: 123_450,
        spentOn: "2027-01-02",
        categoryId: "food",
        note: "มื้อเย็น",
        recordedByMemberId: memberIdOf("แพร"),
      }),
    ]);
    expect(changes()).toEqual([
      expect.objectContaining({ action: "pool_expense_created", targetId: expenseId, memberId: memberIdOf("แพร"), memberName: "แพร" }),
    ]);
    expect(JSON.parse(changes()[0]!.fields as string)).toEqual([
      { field: "title", after: "ราเมนอิจิรัน" },
      { field: "amountSatang", after: 123_450 },
      { field: "spentOn", after: "2027-01-02" },
      { field: "categoryId", after: "food" },
      { field: "note", after: "มื้อเย็น" },
      { field: "chargedTo", after: ["ต้น", "แพร", "Guy", "น้อง"].map(memberIdOf) },
    ]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("writes nothing when a write fails part-way", async () => {
    const { tripId } = await newTrip();
    const failing = fakeTablesDb({ failOnCreate: (tableId) => tableId === "change_history" });
    // Copy the Trip into a database whose change history write fails.
    for (const id of ["trips", "members", "pool_wallets", "payments"]) failing.tables(id).push(...fake.tables(id));
    const ctx = { actor: { userId: PRAE, name: "แพร" }, db: failing.db };
    await expect(recordPoolExpense.execute(ctx, expense(tripId))).rejects.toThrow();
    expect(failing.tables("pool_expenses")).toEqual([]);
    expect(failing.tables("pool_expense_shares")).toEqual([]);
  });

  it("is only for the Trip creator or Money holder of an open Trip", async () => {
    const { tripId } = await newTrip();
    await expect(recordPoolExpense.execute(guy(), expense(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordPoolExpense.execute(stranger(), expense(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordPoolExpense.execute(as(null), expense(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(recordPoolExpense.execute(ton(), expense(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("checks the fields and names each failure", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T05:00:00Z");
    expect(
      await issuesOf(
        recordPoolExpense.execute(ton(), expense(tripId, { title: " ", amount: "", spentOn: "", note: "x".repeat(201), chargedTo: "some", member: [] })),
      ),
    ).toEqual([
      { path: "title", code: "required" },
      { path: "amount", code: "required" },
      { path: "spentOn", code: "required" },
      { path: "note", code: "too_long" },
      { path: "member", code: "too_small" },
    ]);
    expect(
      await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { title: "ก".repeat(81), amount: "0", spentOn: "2027-01-03" }))),
    ).toEqual([
      { path: "title", code: "too_long" },
      { path: "amount", code: "too_small" },
      { path: "spentOn", code: "future" },
    ]);
    expect(await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { amount: "abc", spentOn: "2027-02-30" })))).toEqual([
      { path: "amount", code: "invalid" },
      { path: "spentOn", code: "invalid" },
    ]);
  });

  it("refuses a category or Member that isn't this Trip's, and a Member chosen twice", async () => {
    const { tripId } = await newTrip();
    const other = await createTrip.execute(guy(), {
      details: { name: "อื่น", destination: "Bangkok", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "BKK", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    const { category: elsewhere } = (await addExpenseCategory.execute(guy(), { tripId: other.tripId, name: "ช้อปปิ้ง" })) as {
      category: { categoryId: string };
    };
    const guyElsewhere = fake.tables("members").find((m) => m.tripId === other.tripId)!.$id;

    expect(await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { categoryId: elsewhere.categoryId })))).toEqual([
      { path: "categoryId", code: "invalid" },
    ]);
    expect(await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { categoryId: "../x" })))).toEqual([
      { path: "categoryId", code: "invalid" },
    ]);
    expect(await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { chargedTo: "some", member: [guyElsewhere] })))).toEqual([
      { path: "member", code: "invalid" },
    ]);
    expect(
      (await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { chargedTo: "some", member: Array.from({ length: 201 }, (_, i) => `m${i}`) }))))[0],
    ).toEqual({ path: "member", code: "too_big" });
    const twice = [memberIdOf("Guy"), memberIdOf("Guy")];
    expect(await issuesOf(recordPoolExpense.execute(ton(), expense(tripId, { chargedTo: "some", member: twice })))).toEqual([
      { path: "member", code: "invalid" },
    ]);
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("allows spending past what was collected (a Shortfall)", async () => {
    const { tripId } = await newTrip();
    await expect(recordPoolExpense.execute(prae(), expense(tripId, { amount: "50,000" }))).resolves.toBeTruthy();
  });

  it("makes a Member in a split count as having money recorded, so they can't be removed", async () => {
    const { tripId } = await newTrip();
    const noong = memberIdOf("น้อง");
    expect(await moneyRecords.hasMoneyRecorded(fake.db, tripId, noong)).toBe(false);
    await recordPoolExpense.execute(prae(), expense(tripId, { chargedTo: "some", member: [noong] }));
    expect(await moneyRecords.hasMoneyRecorded(fake.db, tripId, noong)).toBe(true);
    await expect(removeMember.execute(ton(), { tripId, memberId: noong })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("updatePoolExpense", () => {
  it("re-splits on the server and records only the fields that changed", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "100" }));
    at("2027-01-01T09:00:00Z");
    await updatePoolExpense.execute(
      ton(),
      expense(tripId, { ...seen(expenseId), amount: "0.05", title: "ราเมน", chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("ต้น")] }),
    );
    expect(sharesOf(expenseId)).toEqual({ ต้น: 3, Guy: 2 });
    expect(fake.tables("pool_expenses")[0]).toEqual(expect.objectContaining({ amountSatang: 5 }));
    const update = changes().find((c) => c.action === "pool_expense_updated")!;
    expect(update).toEqual(expect.objectContaining({ targetId: expenseId, memberId: memberIdOf("ต้น") }));
    expect(JSON.parse(update.fields as string)).toEqual([
      { field: "amountSatang", before: 10_000, after: 5 },
      { field: "chargedTo", before: ["ต้น", "แพร", "Guy", "น้อง"].map(memberIdOf), after: [memberIdOf("ต้น"), memberIdOf("Guy")] },
    ]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("writes nothing when nothing changed", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    await updatePoolExpense.execute(prae(), expense(tripId, { ...seen(expenseId) }));
    expect(changes().map((c) => c.action)).toEqual(["pool_expense_created"]);
  });

  it("keeps a Left member already in the split, but never adds one", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "90", chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("น้อง")] }));
    const noong = memberIdOf("น้อง");
    // น้อง left after the expense was saved (their Member row is gone; their share stays).
    fake.tables("members").splice(fake.tables("members").findIndex((m) => m.$id === noong), 1);

    await updatePoolExpense.execute(prae(), expense(tripId, { ...seen(expenseId), amount: "60", chargedTo: "some", member: [memberIdOf("Guy"), noong] }));
    expect(sharesOf(expenseId)).toEqual({ Guy: 3000, [noong]: 3000 });

    // Taken out, they can't be put back.
    await updatePoolExpense.execute(prae(), expense(tripId, { ...seen(expenseId), amount: "60", chargedTo: "some", member: [memberIdOf("Guy")] }));
    expect(await issuesOf(updatePoolExpense.execute(prae(), expense(tripId, { ...seen(expenseId), chargedTo: "some", member: [noong] })))).toEqual([
      { path: "member", code: "invalid" },
    ]);
  });

  it("is only for the Trip creator or Money holder, and only for this Trip's expenses", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    await expect(updatePoolExpense.execute(guy(), expense(tripId, { ...seen(expenseId), amount: "1" }))).rejects.toBeInstanceOf(ForbiddenError);
    const other = await createTrip.execute(guy(), {
      details: { name: "อื่น", destination: "Bangkok", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "BKK", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    // Guy runs the other Trip but can't reach this Trip's expense through it.
    await expect(updatePoolExpense.execute(guy(), expense(other.tripId, { ...seen(expenseId), amount: "1" }))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")[0]).toEqual(expect.objectContaining({ amountSatang: 10_000 }));
  });
});

describe("deletePoolExpense", () => {
  it("removes the expense and its shares, keeping what it was in the Change history", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { note: "มื้อเย็น" }));
    await deletePoolExpense.execute(ton(), { tripId, expenseId });
    expect(fake.tables("pool_expenses")).toEqual([]);
    expect(fake.tables("pool_expense_shares")).toEqual([]);
    const removed = changes().find((c) => c.action === "pool_expense_deleted")!;
    expect(JSON.parse(removed.fields as string)).toEqual([
      { field: "title", before: "ราเมน" },
      { field: "amountSatang", before: 10_000 },
      { field: "spentOn", before: "2027-01-01" },
      { field: "categoryId", before: "food" },
      { field: "note", before: "มื้อเย็น" },
      { field: "chargedTo", before: ["ต้น", "แพร", "Guy", "น้อง"].map(memberIdOf) },
    ]);
  });

  it("is only for the Trip creator or Money holder of an open Trip", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    await expect(deletePoolExpense.execute(guy(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(deletePoolExpense.execute(prae(), { tripId, expenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_expenses")).toHaveLength(1);
    expect(await isClosedTripFor(prae(), tripId)).toBe(true);
    expect(await isClosedTripFor(stranger(), tripId)).toBe(false);
  });
});

describe("a split too big for one transaction", () => {
  it("is refused before anything is written, never saved in parts", async () => {
    const { tripId } = await newTrip();
    // 4 Members already; 95 more makes 99, one past what one save can hold.
    for (let i = 0; i < 95; i++) await addNameOnlyMember.execute(ton(), { tripId, name: `เพื่อน ${i}` });
    const before = { expenses: fake.tables("pool_expenses").length, shares: fake.tables("pool_expense_shares").length };

    expect(await issuesOf(recordPoolExpense.execute(prae(), expense(tripId)))).toEqual([{ path: "member", code: "too_big" }]);
    expect(fake.tables("pool_expenses")).toHaveLength(before.expenses);
    expect(fake.tables("pool_expense_shares")).toHaveLength(before.shares);

    const most = fake.tables("members").slice(0, MAX_SPLIT_MEMBERS).map((m) => m.$id);
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { chargedTo: "some", member: most }));
    expect(fake.tables("pool_expense_shares").filter((r) => r.expenseId === expenseId)).toHaveLength(MAX_SPLIT_MEMBERS);
    // Changing it to everyone would stage 99 share writes: refused the same way.
    expect(await issuesOf(updatePoolExpense.execute(prae(), { ...expense(tripId), ...seen(expenseId) }))).toEqual([{ path: "member", code: "too_big" }]);
    await expect(deletePoolExpense.execute(prae(), { tripId, expenseId })).resolves.toEqual({ receiptFileId: null });
  });

  it("tells the person the same limit the server uses", () => {
    expect(getStrings().expenses.form.issues.member.too_big).toContain(String(MAX_SPLIT_MEMBERS));
  });
});

describe("addExpenseCategory", () => {
  it("adds a category for the Trip creator or Money holder, and finds a name the Trip already has", async () => {
    const { tripId } = await newTrip();
    const added = await addExpenseCategory.execute(ton(), { tripId, name: "  ช้อปปิ้ง " });
    expect(added).toEqual({ category: { categoryId: expect.any(String), name: "ช้อปปิ้ง" } });
    const { categoryId } = (added as { category: { categoryId: string } }).category;

    expect(await addExpenseCategory.execute(ton(), { tripId, name: "ช้อปปิ้ง" })).toEqual({ duplicateOf: categoryId });
    expect(await addExpenseCategory.execute(ton(), { tripId, name: " อาหาร" })).toEqual({ duplicateOf: "food" });
    expect(fake.tables("expense_categories")).toHaveLength(1);

    // The Money holder may add one too; a plain Member may not.
    expect(await addExpenseCategory.execute(prae(), { tripId, name: "ของฝาก" })).toEqual({
      category: { categoryId: expect.any(String), name: "ของฝาก" },
    });
    expect(await addExpenseCategory.execute(prae(), { tripId, name: "ช้อปปิ้ง" })).toEqual({ duplicateOf: categoryId });
    await expect(addExpenseCategory.execute(guy(), { tripId, name: "ของเล่น" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await issuesOf(addExpenseCategory.execute(ton(), { tripId, name: " " }))).toEqual([{ path: "name", code: "required" }]);
    expect(await issuesOf(addExpenseCategory.execute(ton(), { tripId, name: "ก".repeat(41) }))).toEqual([{ path: "name", code: "too_long" }]);
  });

  it("lets a Pool expense use the added category", async () => {
    const { tripId } = await newTrip();
    const { category } = (await addExpenseCategory.execute(ton(), { tripId, name: "ช้อปปิ้ง" })) as { category: { categoryId: string } };
    await expect(recordPoolExpense.execute(prae(), expense(tripId, { categoryId: category.categoryId }))).resolves.toBeTruthy();
  });
});

describe("in the Pool log, the Change history and the Trip home", () => {
  it("counts expenses as money out, shows a Shortfall past what was collected, and filters them", async () => {
    const { tripId } = await newTrip();
    at("2027-01-02T05:00:00Z");
    const { category } = (await addExpenseCategory.execute(ton(), { tripId, name: "ช้อปปิ้ง" })) as { category: { categoryId: string } };
    const { expenseId: ramen } = await recordPoolExpense.execute(prae(), expense(tripId, { title: "ราเมน", amount: "4,000", spentOn: "2027-01-02" }));
    const { expenseId: gifts } = await recordPoolExpense.execute(
      prae(),
      expense(tripId, { title: "ของฝาก", amount: "7,000", spentOn: "2027-01-01", categoryId: category.categoryId, chargedTo: "some", member: [memberIdOf("Guy")] }),
    );

    const log = (await getPoolLogFor(guy(), tripId))!;
    // ฿10,000 in, ฿11,000 out: the wallet is 0 and แพร covers ฿1,000.
    expect(log.totals).toEqual({ inSatang: 1_000_000, outSatang: 1_100_000, poolSatang: 0, shortfallSatang: 100_000 });
    expect(log.entries.map((e) => e.entryId)).toEqual([ramen, gifts, expect.any(String)]);
    expect(log.entries[0]).toEqual(
      expect.objectContaining({ kind: "poolExpense", expenseId: ramen, title: "ราเมน", satang: 400_000, shareCount: 4, category: { categoryId: "food", name: "อาหาร" } }),
    );
    // Recorded on another day than it was spent: it sits at noon of its own day.
    expect(log.entries[1]!.at).toBe("2027-01-01T05:00:00.000Z");
    expect(log.filterOptions.directions).toEqual(["in", "out"]);
    expect(log.filterOptions.categories).toEqual([
      { categoryId: "food", name: "อาหาร" },
      { categoryId: category.categoryId, name: "ช้อปปิ้ง" },
    ]);

    const out = (await getPoolLogFor(guy(), tripId, { dir: "out" }))!;
    expect(out.entries.map((e) => e.entryId)).toEqual([ramen, gifts]);
    expect(out.match).toEqual({ count: 2, inSatang: 0, outSatang: 1_100_000 });
    expect((await getPoolLogFor(guy(), tripId, { category: category.categoryId }))!.entries.map((e) => e.entryId)).toEqual([gifts]);
    expect((await getPoolLogFor(guy(), tripId, { q: "ฝาก" }))!.entries.map((e) => e.entryId)).toEqual([gifts]);
    // A Member's filter keeps their payments and the expenses they share in.
    expect((await getPoolLogFor(guy(), tripId, { member: memberIdOf("น้อง") }))!.entries.map((e) => e.entryId)).toEqual([ramen]);
    // A category that isn't the Trip's is dropped.
    expect((await getPoolLogFor(guy(), tripId, { category: "nope" }))!.filters).toEqual({});

    const home = (await getTripHomeFor(guy(), tripId, "2027-01-02"))!;
    expect(home.pool).toEqual(expect.objectContaining({ walletSatang: 0, spentSatang: 1_100_000, shortfallSatang: 100_000 }));
    expect(home.recentPoolLog.map((e) => e.entryId).slice(0, 2)).toEqual([ramen, gifts]);

    // The Shortfall prompt: ฿1,000 across 4 Members is ฿250 each.
    expect(await getTopUpFor(prae(), tripId)).toEqual({ shortfallSatang: 100_000, suggestedPerMemberSatang: 25_000 });
    expect(await getTopUpFor(guy(), tripId)).toBeNull();
  });

  it("shows each create, edit and delete with names, and 'all' only while the split is every Member now", async () => {
    const { tripId, token } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { title: "ราเมน", amount: "100" }));
    at("2027-01-01T04:00:00Z");
    await updatePoolExpense.execute(
      ton(),
      expense(tripId, { ...seen(expenseId), title: "ราเมนอิจิรัน", categoryId: "drinks", chargedTo: "some", member: [memberIdOf("แพร"), memberIdOf("Guy")] }),
    );
    at("2027-01-01T05:00:00Z");
    await deletePoolExpense.execute(prae(), { tripId, expenseId });
    await joinTrip.execute(mint(), { token });

    const history = (await getChangeHistoryFor(guy(), tripId, { record: expenseId }))!;
    expect(history.record).toEqual({ kind: "poolExpense", recordId: expenseId, title: "ราเมนอิจิรัน" });
    expect(history.changes.map((c) => c.action)).toEqual(["delete", "edit", "create"]);
    const [deleted, edited, created] = history.changes;
    expect(edited!.fields).toEqual([
      { field: "title", before: "ราเมน", after: "ราเมนอิจิรัน" },
      { field: "category", before: "อาหาร", after: "เครื่องดื่ม" },
      // มิ้นท์ joined after: the old "everyone" is no longer every Member, so it shows names.
      { field: "chargedTo", before: ["ต้น", "แพร", "Guy", "น้อง"], after: ["แพร", "Guy"] },
    ]);
    expect(created!.fields).toEqual([
      { field: "title", after: "ราเมน" },
      { field: "amount", after: 10_000 },
      { field: "spentOn", after: "2027-01-01" },
      { field: "category", after: "อาหาร" },
      { field: "chargedTo", after: ["ต้น", "แพร", "Guy", "น้อง"] },
    ]);
    expect(deleted!.fields.find((f) => f.field === "amount")).toEqual({ field: "amount", before: 10_000 });
  });

  it("says ทุกคน for a split that is every Member now", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    const [created] = (await getChangeHistoryFor(guy(), tripId, { record: expenseId }))!.changes;
    expect(created!.fields.find((f) => f.field === "chargedTo")).toEqual({ field: "chargedTo", after: "all" });
  });
});

describe("reads", () => {
  it("S13: every Member sees the expense and each share; chargedToAll only while the split is every Member now", async () => {
    const { tripId, token } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "0.07" }));
    const view = await getPoolExpenseFor(guy(), tripId, expenseId);
    expect(view).toEqual(
      expect.objectContaining({
        canManage: false,
        form: null,
        expense: expect.objectContaining({
          expenseId,
          title: "ราเมน",
          satang: 7,
          category: { categoryId: "food", name: "อาหาร", defaultKey: "food" },
          recordedBy: { memberId: memberIdOf("แพร"), displayName: "แพร" },
          isEdited: false,
          chargedToAll: true,
          shares: [
            { member: { memberId: memberIdOf("ต้น"), displayName: "ต้น" }, satang: 2 },
            { member: { memberId: memberIdOf("แพร"), displayName: "แพร" }, satang: 2 },
            { member: { memberId: memberIdOf("Guy"), displayName: "Guy", isViewer: true }, satang: 2 },
            { member: { memberId: memberIdOf("น้อง"), displayName: "น้อง" }, satang: 1 },
          ],
        }),
      }),
    );
    // Someone joins: the stored split is no longer every Member.
    await joinTrip.execute(mint(), { token });
    expect((await getPoolExpenseFor(guy(), tripId, expenseId))!.expense.chargedToAll).toBe(false);

    expect(await getPoolExpenseFor(stranger(), tripId, expenseId)).toBeNull();
    expect(await getPoolExpenseFor(guy(), tripId, "nope")).toBeNull();
  });

  it("marks a Left member in the split, and the edit form keeps them", async () => {
    const { tripId } = await newTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "40" }));
    const noong = memberIdOf("น้อง");
    fake.tables("members").splice(fake.tables("members").findIndex((m) => m.$id === noong), 1);

    const view = (await getPoolExpenseFor(prae(), tripId, expenseId))!;
    expect(view.expense.chargedToAll).toBe(false);
    expect(view.expense.shares.at(-1)).toEqual({ member: { memberId: noong, displayName: "อดีตสมาชิก", isLeft: true }, satang: 1000 });
    expect(view.canManage).toBe(true);
    expect(view.form!.members.at(-1)).toEqual({ memberId: noong, displayName: "อดีตสมาชิก", isLeft: true });
    expect(view.form!.initial.chargedTo).toEqual(["ต้น", "แพร", "Guy"].map(memberIdOf).concat(noong));
  });

  it("the form: categories, the viewer's last-used one, and the Pool wallet (without this expense when editing)", async () => {
    const { tripId } = await newTrip();
    expect(await getNewPoolExpenseFor(guy(), tripId)).toBeNull();
    const fresh = (await getNewPoolExpenseFor(prae(), tripId))!;
    expect(fresh.defaultCategoryId).toBe("food");
    expect(fresh.categories.map((c) => c.categoryId)).toEqual(["food", "drinks", "stay", "transport", "activities", "other"]);
    expect(fresh.poolSatang).toBe(1_000_000);
    expect(fresh.moneyHolderName).toBe("แพร");
    expect(fresh.canAddCategory).toBe(true);

    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId, { amount: "300", categoryId: "stay" }));
    const next = (await getNewPoolExpenseFor(prae(), tripId))!;
    expect(next.defaultCategoryId).toBe("stay");
    expect(next.poolSatang).toBe(970_000);
    // Someone else's last category is not the viewer's.
    expect((await getNewPoolExpenseFor(ton(), tripId))!.defaultCategoryId).toBe("food");
    expect((await getNewPoolExpenseFor(ton(), tripId))!.canAddCategory).toBe(true);
    expect((await getPoolExpenseFor(prae(), tripId, expenseId))!.form!.poolSatang).toBe(1_000_000);
  });
});
