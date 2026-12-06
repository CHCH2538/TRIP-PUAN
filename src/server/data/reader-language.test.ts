import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import type { Locale } from "@/strings/locale";

/**
 * SUC-30: the names the data layer fills in itself (the six default categories, "Other" for a category it
 * can't find, a Collection's default name) are in the reader's language. Stored rows are never rewritten.
 * A page awaits getLocale() before it loads data; here the reader's language stands in for that cookie.
 */
const reader = vi.hoisted(() => ({ locale: "th" as Locale }));
vi.mock("@/strings/use-strings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/strings/use-strings")>();
  const { getStrings } = await import("@/strings");
  return { ...actual, getRequestStrings: () => getStrings(reader.locale), getRawRequestStrings: () => getStrings(reader.locale) };
});

const { createCollection } = await import("./collections");
const { joinTrip } = await import("./members");
const { recordPayment } = await import("./payments");
const { addExpenseCategory, getNewPoolExpenseFor, getPoolExpenseFor, recordPoolExpense } = await import("./pool-expenses");
const { getPoolLogFor } = await import("./pool-log");
const { acceptMoneyHolder, proposeMoneyHolder } = await import("./pool-wallets");
const { createTrip } = await import("./trips");
type MutationContext = import("./mutation").MutationContext;

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/**
 * ต้น's Trip, แพร the Money holder. Collection 1 has no name, Collection 2 an older row holding the Thai
 * default as text, Collection 3 a typed name. One Pool expense, on food.
 */
async function newTrip() {
  vi.setSystemTime(new Date("2027-01-01T03:00:00Z"));
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  await joinTrip.execute(prae(), { token: fake.tables("invites")[0]!.token as string });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const collection = (name: string) => createCollection.execute(ton(), { tripId, name, amount: "1,000", dueDate: "2027-01-15" });
  const { collectionId: c1 } = await collection("");
  const { collectionId: c2 } = await collection("x");
  fake.tables("collections").find((c) => c.$id === c2)!.name = "เก็บเงินรอบที่ 2";
  const { collectionId: c3 } = await collection("ค่าที่พัก");
  await recordPayment.execute(prae(), { tripId, collectionId: c1, memberId: memberIdOf("ต้น"), amount: "1,000", receivedDate: "2027-01-01", method: "cash" });
  const { expenseId } = await recordPoolExpense.execute(prae(), {
    tripId,
    title: "ราเมน",
    amount: "100",
    spentOn: "2027-01-01",
    categoryId: "food",
    note: "",
    chargedTo: "all",
  });
  return { tripId, c1, c2, c3, expenseId };
}

beforeEach(() => {
  fake = fakeTablesDb();
  reader.locale = "th";
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("default category names follow the reader's language", () => {
  it("names the six defaults in English for an English reader, and keeps an added one as typed", async () => {
    const { tripId } = await newTrip();
    await addExpenseCategory.execute(ton(), { tripId, name: "ช้อปปิ้ง" });
    reader.locale = "en";
    const form = await getNewPoolExpenseFor(prae(), tripId);
    expect(form!.categories.map((c) => c.name)).toEqual(["Food", "Drinks", "Stay", "Transport", "Activities", "Other", "ช้อปปิ้ง"]);
  });

  it("stays Thai for a Thai reader", async () => {
    const { tripId } = await newTrip();
    const form = await getNewPoolExpenseFor(prae(), tripId);
    expect(form!.categories[0]).toEqual({ categoryId: "food", name: "อาหาร", defaultKey: "food" });
  });

  it("names an expense's category, and the Pool log's, in English", async () => {
    const { tripId, expenseId } = await newTrip();
    reader.locale = "en";
    expect((await getPoolExpenseFor(prae(), tripId, expenseId))!.expense.category).toEqual({ categoryId: "food", name: "Food", defaultKey: "food" });
    const log = await getPoolLogFor(prae(), tripId);
    expect(log!.filterOptions.categories).toEqual([{ categoryId: "food", name: "Food" }]);
  });

  it("calls a category it can't find Other, in the reader's language", async () => {
    const { tripId, expenseId } = await newTrip();
    fake.tables("pool_expenses").find((e) => e.$id === expenseId)!.categoryId = "gone";
    reader.locale = "en";
    expect((await getPoolExpenseFor(prae(), tripId, expenseId))!.expense.category.name).toBe("Other");
    const log = await getPoolLogFor(prae(), tripId);
    expect(log!.entries.find((e) => e.kind === "poolExpense")).toMatchObject({ category: { categoryId: "gone", name: "Other" } });
  });
});

describe("adding a category that is already a default", () => {
  it("finds the default by its name in any language, whatever the reader's", async () => {
    const { tripId } = await newTrip();
    expect(await addExpenseCategory.execute(ton(), { tripId, name: "food" })).toEqual({ duplicateOf: "food" });
    reader.locale = "en";
    expect(await addExpenseCategory.execute(ton(), { tripId, name: " อาหาร" })).toEqual({ duplicateOf: "food" });
    expect(await addExpenseCategory.execute(ton(), { tripId, name: "Drinks" })).toEqual({ duplicateOf: "drinks" });
    expect(fake.tables("expense_categories")).toEqual([]);
  });
});

describe("a Collection's default name follows the reader's language", () => {
  it("names an unnamed Collection, and an older row holding the Thai default, in English; a typed name stays", async () => {
    const { tripId, c1, c2, c3 } = await newTrip();
    reader.locale = "en";
    const log = await getPoolLogFor(prae(), tripId);
    expect(log!.filterOptions.collections.map((c) => [c.collectionId, c.name])).toEqual([
      [c3, "ค่าที่พัก"],
      [c2, "Collection 2"],
      [c1, "Collection 1"],
    ]);
    expect(log!.entries.find((e) => e.kind === "collectionPayment")).toMatchObject({ collection: { collectionId: c1, name: "Collection 1" } });
  });

  it("stays Thai for a Thai reader", async () => {
    const { tripId, c1, c2 } = await newTrip();
    const names = new Map((await getPoolLogFor(prae(), tripId))!.filterOptions.collections.map((c) => [c.collectionId, c.name]));
    expect([names.get(c1), names.get(c2)]).toEqual(["เก็บเงินรอบที่ 1", "เก็บเงินรอบที่ 2"]);
  });
});
