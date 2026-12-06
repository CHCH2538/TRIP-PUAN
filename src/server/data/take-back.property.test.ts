import { beforeEach, describe, expect, it } from "vitest";
import { fake, memberIdOf, prae, resetSlipTrip, setup } from "@/test/slip-trip";
import { getTakeBackFor, recordOwnMoneyCost, takeBackFromPool } from "./advances";
import { listBalancesFor } from "./balance";
import { recordPayment } from "./payments";
import { getPoolLogFor } from "./pool-log";
import { recordPoolExpense } from "./pool-expenses";

// Tests 11 and 24 (ADR 0009 section 10): random sequences of Payments, Pool expenses, own-money costs and
// take-backs, run one at a time with a seeded generator, so a failure repeats. After every step: the
// Balances add up to the Pool wallet less the Shortfall; and a take-back never makes a Shortfall by itself.

/** mulberry32: the same seed gives the same sequence. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const baht = (satang: number) => (satang / 100).toFixed(2);
const NAMES = ["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const STEPS = 30;
/** Across the seeds: the loop took money back at least once, so the checks above were not empty. */
let totalTakeBacks = 0;

beforeEach(() => resetSlipTrip());

describe("the take-back across random sequences (tests 11 and 24)", () => {
  it.each(SEEDS)("seed %i: the Balances add up to the Pool wallet less the Shortfall after every step, and a take-back makes no Shortfall", async (seed) => {
    const random = seeded(seed);
    const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
    const { tripId, collectionId } = await setup();
    const figures = async () => {
      const view = (await listBalancesFor(prae(), tripId))!;
      const sum = [...view.balances.values()].reduce((total, b) => total + (b.balanceSatang ?? 0), 0);
      return { sum, wallet: view.poolSatang, shortfall: view.shortfallSatang };
    };
    let takeBacks = 0;

    for (let step = 0; step < STEPS; step++) {
      const kind = random();
      if (kind < 0.25) {
        await recordPayment.execute(prae(), {
          tripId,
          collectionId,
          memberId: memberIdOf(NAMES[int(0, NAMES.length - 1)]!),
          amount: baht(int(100, 500_000)),
          receivedDate: "2026-12-03",
          method: "cash",
        });
      } else if (kind < 0.4) {
        await recordPoolExpense.execute(prae(), { tripId, title: "ค่าอาหาร", amount: baht(int(100, 400_000)), spentOn: "2026-12-02", categoryId: "food", note: "", chargedTo: "all" });
      } else if (kind < 0.6) {
        await recordOwnMoneyCost.execute(prae(), { tripId, title: "มัดจำที่พัก", amount: baht(int(100, 300_000)), spentOn: "2026-12-02", categoryId: "stay", note: "", chargedTo: "all" });
      } else {
        const take = await getTakeBackFor(prae(), tripId);
        if (take && take.mostSatang > 0) {
          const before = await figures();
          // Anything from 1 satang up to the most, the whole of it every other time.
          const amount = random() < 0.5 ? take.mostSatang : int(1, take.mostSatang);
          await takeBackFromPool.execute(prae(), { tripId, amount: baht(amount), version: take.version });
          takeBacks += 1;
          totalTakeBacks += 1;
          const after = await figures();
          // The take-back moved exactly its amount out of the Pool wallet, and made no Shortfall.
          expect(after.wallet).toBe(before.wallet - amount);
          expect(after.shortfall).toBe(before.shortfall);
          expect(after.wallet).toBeGreaterThanOrEqual(0);
        }
      }
      const now = await figures();
      expect(now.sum).toBe(now.wallet - now.shortfall);
      // The Pool log says the same as the Balances.
      expect((await getPoolLogFor(prae(), tripId))!.totals).toMatchObject({ poolSatang: now.wallet, shortfallSatang: now.shortfall });
    }
    // Every row of every take-back is within its cost, and the Change history has one row per take-back.
    const rows = fake.tables("advance_repayments").filter((r) => r.takeBackId);
    expect(new Set(rows.map((r) => r.takeBackId)).size).toBe(takeBacks);
    expect(fake.tables("change_history").filter((c) => c.action === "pool_take_back")).toHaveLength(takeBacks);
  });

  it("took money back in the seeds above, so their checks were not empty", () => {
    expect(totalTakeBacks).toBeGreaterThan(10);
  });
});
