import { beforeEach, describe, expect, it } from "vitest";
import { fake, issuesOf, memberIdOf, prae, resetSlipTrip, setup, ton } from "@/test/slip-trip";
import { getPoolExpenseFor, recordPoolExpense, updatePoolExpense } from "./pool-expenses";
import { TABLES } from "./schema";

// SUC-57 L5: an edit is bound to the Pool expense as the editor saw it. Two editors at once: the second
// is refused (`version` / `changed`) instead of mixing two splits into shares that don't add up.
beforeEach(resetSlipTrip);

const fields = (tripId: string, patch: Record<string, unknown> = {}) => ({
  tripId,
  title: "ราเมน",
  amount: "100",
  spentOn: "2026-12-03",
  categoryId: "food",
  note: "",
  chargedTo: "all",
  ...patch,
});
const versionSeenBy = async (ctx: ReturnType<typeof prae>, tripId: string, expenseId: string) =>
  (await getPoolExpenseFor(ctx, tripId, expenseId))!.version;
const sharesOf = (expenseId: string) => fake.tables(TABLES.poolExpenseShares).filter((s) => s.expenseId === expenseId);

describe("updatePoolExpense: as the editor saw it (SUC-57 L5)", () => {
  it("refuses the second of two editors who opened the same expense, and keeps the first one's split whole", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(prae(), fields(tripId));
    // Both open the edit sheet.
    const praeSaw = await versionSeenBy(prae(), tripId, expenseId);
    const tonSaw = await versionSeenBy(ton(), tripId, expenseId);
    expect(praeSaw).toBe(tonSaw);

    await updatePoolExpense.execute(prae(), { ...fields(tripId, { amount: "90", chargedTo: "some", member: [memberIdOf("กาย"), memberIdOf("มิ้นท์")] }), expenseId, version: praeSaw });
    expect(await issuesOf(updatePoolExpense.execute(ton(), { ...fields(tripId, { amount: "100", chargedTo: "all" }), expenseId, version: tonSaw }))).toEqual([
      { path: "version", code: "changed" },
    ]);

    const shares = sharesOf(expenseId);
    expect(shares.map((s) => s.memberId).toSorted()).toEqual([memberIdOf("กาย"), memberIdOf("มิ้นท์")].toSorted());
    expect(shares.reduce((sum, s) => sum + (s.amountSatang as number), 0)).toBe(9_000);
    // Looking again gives the new version, and that edit goes through.
    const fresh = await versionSeenBy(ton(), tripId, expenseId);
    expect(fresh).not.toBe(tonSaw);
    await updatePoolExpense.execute(ton(), { ...fields(tripId, { amount: "100", chargedTo: "all" }), expenseId, version: fresh });
    expect(sharesOf(expenseId).reduce((sum, s) => sum + (s.amountSatang as number), 0)).toBe(10_000);
  });

  it("needs the version: an edit without one is refused", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(prae(), fields(tripId));
    expect(await issuesOf(updatePoolExpense.execute(prae(), { ...fields(tripId, { amount: "50" }), expenseId }))).toEqual([
      { path: "version", code: "invalid_type" },
    ]);
    expect(fake.tables(TABLES.poolExpenses)[0]).toMatchObject({ amountSatang: 10_000 });
  });
});
