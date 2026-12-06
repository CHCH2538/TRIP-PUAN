import { vi } from "vitest";
import { addNameOnlyMember, joinTrip } from "@/server/data/members";
import type { MutationContext } from "@/server/data/mutation";
import { createSideExpensePayment } from "@/server/data/side-payments";
import { recordSideExpense } from "@/server/data/side-expenses";
import { startSettlement } from "@/server/data/settlement";
import { createTrip } from "@/server/data/trips";
import { fakeTablesDb } from "./fake-tables-db";

/**
 * The shared set-up of the SUC-85 tests (ADR 0010): ต้น created the Trip (and holds the Pool wallet), แพร
 * and กาย joined by the Invite link, น้อง is Name-only. Trip dates 3 to 7 Apr 2027: the Settling phase
 * starts on 8 Apr. Only obviously fake values: the repo is public.
 */

export const TON = "U0123456789abcdef0123456789abcdef";
export const PRAE = "Ufedcba9876543210fedcba9876543210";
export const GUY = "U11111111111111111111111111111111";
export const STRANGER = "U22222222222222222222222222222222";

export const world = { fake: fakeTablesDb() };

export function resetWorld() {
  world.fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
}

export const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: world.fake.db });
/** Signed in with LINE just now: a fresh sign-in, as setMyPersonalAccount needs. */
const fresh = () => new Date().toISOString();
export const ton = () => as({ userId: TON, name: "ต้น", signedInAt: fresh() });
export const prae = () => as({ userId: PRAE, name: "แพร", signedInAt: fresh() });
export const guy = () => as({ userId: GUY, name: "กาย", signedInAt: fresh() });
export const stranger = () => as({ userId: STRANGER, name: "คนอื่น", signedInAt: fresh() });

export const at = (iso: string) => vi.setSystemTime(new Date(iso));
export const BEFORE = "2027-01-01T03:00:00Z";
export const SETTLING = "2027-04-10T03:00:00Z";

export const tables = (id: string) => world.fake.tables(id);
export const memberIdOf = (name: string) => tables("members").find((m) => m.name === name)!.$id;
export const historyOf = (action: string) => tables("change_history").filter((r) => r.action === action);

export type World = Awaited<ReturnType<typeof newTrip>>;

/** The Trip, made before it starts. Member IDs by name. */
export async function newTrip() {
  at(BEFORE);
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  return { tripId, ids: { ton: memberIdOf("ต้น"), prae: memberIdOf("แพร"), guy: memberIdOf("กาย"), nong: memberIdOf("น้อง") } };
}

/** `payer` records a Side expense of `amount` baht, split equally among the Members named (Trip order). */
export async function sideExpenseOf(payer: MutationContext, tripId: string, amount: string, among: readonly string[], title = "ค่านวด") {
  const { sideExpenseId } = await recordSideExpense.execute(payer, {
    tripId,
    title,
    amount,
    spentOn: "2027-01-01",
    categoryId: "food",
    note: "",
    chargedTo: "some",
    member: among,
  });
  return sideExpenseId;
}

/** The sender ticks Side expenses: the Side payment's ID. */
export async function payOf(sender: MutationContext, tripId: string, sideExpenseIds: string[]) {
  return (await createSideExpensePayment.execute(sender, { tripId, sideExpenseIds })).paymentId;
}

export const paymentRow = (paymentId: string) => tables("side_expense_payments").find((p) => p.$id === paymentId)!;
/** The move input as the screen would send it: the Side payment's step now. */
export const moveOf = (tripId: string, paymentId: string, step = paymentRow(paymentId).step as number) => ({ tripId, paymentId, step });

/** The Settlement starts in the Settling phase, by the Trip creator. */
export async function startTheSettlement(tripId: string) {
  at(SETTLING);
  return startSettlement.execute(ton(), { tripId });
}
