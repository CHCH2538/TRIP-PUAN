import { vi } from "vitest";
import { addNameOnlyMember, joinTrip } from "@/server/data/members";
import type { MutationContext } from "@/server/data/mutation";
import { recordSideExpense } from "@/server/data/side-expenses";
import { createTrip } from "@/server/data/trips";
import { fakeTablesDb } from "./fake-tables-db";

/** SUC-113: a Trip that collects no money, in a fake database: ต้น made it, แพร and กาย joined, น้อง is name-only. */
export let fake = fakeTablesDb();
export const resetNoPoolTrip = () => {
  fake = fakeTablesDb();
};
export const at = (iso: string) => vi.setSystemTime(new Date(iso));

const as = (userId: string, name: string) => (): MutationContext => ({ actor: { userId, name }, db: fake.db });
export const ton = as("U0123456789abcdef0123456789abcdef", "ต้น");
export const prae = as("Ufedcba9876543210fedcba9876543210", "แพร");
export const guy = as("U11111111111111111111111111111111", "กาย");
export const stranger = as("U22222222222222222222222222222222", "คนอื่น");

export const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
export const rowOf = (table: string, id: string) => fake.tables(table).find((r) => r.$id === id)!;

export const newTripInput = (more: Record<string, unknown> = {}) => ({
  details: { name: "ภูเก็ต", destination: "Phuket", startDate: "2027-04-03", endDate: "2027-04-07" },
  look: { code: "HKT", theme: { kind: "preset" as const, id: "tomato" as const }, sticker: "tokyo_tower" as const },
  ...more,
});

/** `more`: the money step, e.g. `{ moneyMode: "log", budget: { type: "trip", amount: "20,000" } }`. */
export async function newNoPoolTrip(more: Record<string, unknown> = {}) {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), newTripInput({ moneyMode: "log", ...more }) as Parameters<typeof createTrip.execute>[1]);
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  at("2027-04-04T05:00:00Z");
  return { tripId, token };
}

export const billForm = (tripId: string, more: Record<string, unknown> = {}) => ({
  tripId,
  title: "ข้าวเย็น",
  amount: "400",
  spentOn: "2027-04-04",
  categoryId: "food",
  note: "",
  chargedTo: "all" as const,
  ...more,
});

export const SECRET = { title: "ของขวัญวันเกิด", note: "อย่าบอกใคร", amount: "777", categoryId: "activities" };

/** A bill for `person` alone; hidden with `hide`. */
export async function ownBill(person: () => MutationContext, tripId: string, more: Record<string, unknown> = {}) {
  const me = fake.tables("members").find((m) => m.tripId === tripId && m.userId === person().actor!.userId)!.$id;
  return recordSideExpense.execute(person(), billForm(tripId, { ...SECRET, chargedTo: "some", member: [me], ...more }) as Parameters<typeof recordSideExpense.execute>[1]);
}
