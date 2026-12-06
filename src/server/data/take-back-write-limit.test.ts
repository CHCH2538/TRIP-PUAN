import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { WRITES_PER_MINUTE } from "../limits";
import { fake, memberIdOf, PRAE, prae, resetSlipTrip, setup } from "@/test/slip-trip";
import { getTakeBackFor, recordOwnMoneyCost, takeBackFromPool } from "./advances";
import { defineMutation, runAction } from "./index";
import { recordPayment } from "./payments";

// Test 38 (ADR 0009 section 10): past the per-person write limit, the own-money cost and the take-back
// are refused and nothing is written. runAction is what puts the limit on every Server Action write.

const session = vi.hoisted(() => ({ actor: null as { userId: string; name: string } | null, db: null as unknown }));
vi.mock("../auth/session", () => ({ getActor: async () => session.actor }));
vi.mock("./db", () => ({ tablesDb: () => session.db }));

const noop = defineMutation({ name: "noop", input: z.object({}), authorize: () => true, run: async () => undefined });
const cost = (tripId: string) => ({ tripId, title: "มัดจำที่พัก", amount: "600", spentOn: "2026-12-02", categoryId: "stay", note: "", chargedTo: "all" });

beforeEach(() => {
  resetSlipTrip();
  session.db = fake.db;
  session.actor = { userId: PRAE, name: "แพร" };
});

describe("the write limit on the own-money cost and the take-back (test 38)", () => {
  it("refuses both as rate_limited once the Money holder is past WRITES_PER_MINUTE, and writes nothing", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("ต้น"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    const { expenseId } = await recordOwnMoneyCost.execute(prae(), cost(tripId));
    const version = (await getTakeBackFor(prae(), tripId))!.version;
    const written = () => JSON.stringify([fake.tables("pool_expenses"), fake.tables("advance_repayments"), fake.tables("change_history")]);
    const before = written();

    // All in one minute: the Money holder's writes up to the limit go through, the next ones do not.
    vi.setSystemTime(new Date("2027-01-10T03:00:10.000Z"));
    onTestFinished(() => void vi.useRealTimers());
    for (let i = 0; i < WRITES_PER_MINUTE; i++) expect((await runAction(noop, {})).ok).toBe(true);
    expect(await runAction(takeBackFromPool, { tripId, amount: "100", version })).toEqual({ ok: false, error: "rate_limited" });
    expect(await runAction(recordOwnMoneyCost, cost(tripId))).toEqual({ ok: false, error: "rate_limited" });
    expect(written()).toBe(before);
    expect(fake.tables("pool_expenses").map((e) => e.$id)).toEqual([expenseId]);

    // Someone else is counted on their own; and a minute later the Money holder can take it back.
    vi.setSystemTime(new Date("2027-01-10T03:01:10.000Z"));
    expect((await runAction(takeBackFromPool, { tripId, amount: "100", version })).ok).toBe(true);
    expect(fake.tables("advance_repayments")).toHaveLength(1);
  });
});
