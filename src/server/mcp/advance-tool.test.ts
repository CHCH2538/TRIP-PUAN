import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { fake, guy, memberIdOf, prae, resetSlipTrip, setup, stranger, ton } from "@/test/slip-trip";
import type { MutationContext } from "../data/mutation";
import { poolExpenseVersionOf, type ExpenseRow } from "../data/pool-expenses";
import { throughAiApp } from "../data/record-origin";
import type { Scope } from "../oauth/scopes";
import { callTool, type CallerApp, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";

/**
 * SUC-89: record_advance, under the "record money" box. It calls the app's own recordAdvance, so the
 * payer rule is the app's and nothing more: the Advance is paid by the connected person, and it waits
 * for approval like any other.
 */

const MONEY: Scope[] = ["trips:read", "trips:money"];
const KNOWN: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

type Person = () => MutationContext;
function connect(person: Person, scopes: Scope[] = MONEY, host = "claude.ai") {
  const grantId = randomUUID();
  return (name: string, args: Record<string, unknown>) =>
    callTool(TOOLS, name, args, { ctx: { ...person(), db: throughAiApp(fake.db, { host, grantId }) }, grantId, scopes, app: KNOWN });
}

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};
const FORBIDDEN = { kind: "tool_error", code: "forbidden" };
const advances = () => fake.tables("pool_expenses");
const advance = (tripId: string, more: Record<string, unknown> = {}) => ({
  tripId,
  title: "ค่าแท็กซี่สนามบิน",
  amountSatang: 120_000,
  spentOn: "2026-12-03",
  categoryId: "transport",
  chargedTo: "all",
  idempotencyKey: randomUUID(),
  ...more,
});

beforeEach(resetSlipTrip);

describe("record_advance", () => {
  it("a Member records an Advance they paid: the payer is the connected person, it waits for approval, and it keeps where it came from", async () => {
    const { tripId } = await setup();
    const outcome = await connect(guy, MONEY, "chatgpt.com")("record_advance", advance(tripId));
    const { expenseId } = dataOf(outcome) as { expenseId: string };
    expect(outcome).toEqual({ kind: "ok", data: { expenseId } });
    const me = memberIdOf("กาย");
    expect(advances()).toHaveLength(1);
    expect(advances()[0]).toMatchObject({
      $id: expenseId,
      tripId,
      title: "ค่าแท็กซี่สนามบิน",
      amountSatang: 120_000,
      paidByMemberId: me,
      recordedByMemberId: me,
      advanceStatus: "pending",
      originHost: "chatgpt.com",
      originMemberId: me,
    });
    expect(fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId)).toHaveLength(5);
    const history = fake.tables("change_history").filter((r) => r.targetId === expenseId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ action: "advance_recorded", memberId: me, viaHost: "chatgpt.com" });
  });

  it("no argument names a payer or a status: each is refused, never ignored, and nothing is stored", async () => {
    const { tripId } = await setup();
    const other = memberIdOf("มิ้นท์");
    for (const extra of [{ paidByMemberId: other }, { payerMemberId: other }, { memberId: other }, { recordedByMemberId: other }, { advanceStatus: "approved" }]) {
      expect([extra, await connect(guy)("record_advance", advance(tripId, extra))]).toEqual([
        extra,
        { kind: "tool_error", code: "invalid_input", issues: [{ path: "", code: "unrecognized_keys" }] },
      ]);
    }
    expect(advances()).toEqual([]);
  });

  it("nothing more than the app gives: the Money holder's and the Trip creator's Advance waits for approval too, and is counted nowhere yet", async () => {
    const { tripId } = await setup();
    for (const person of [prae, ton]) {
      const { expenseId } = dataOf(await connect(person)("record_advance", advance(tripId))) as { expenseId: string };
      expect(advances().find((r) => r.$id === expenseId)).toMatchObject({ advanceStatus: "pending" });
    }
    // Not money out of the Pool wallet: the Pool log has no entry for either.
    const log = dataOf(await connect(prae)("get_pool_log", { tripId })) as { entries: unknown[] };
    expect(log.entries).toEqual([]);
  });

  it("the app's rule: someone who is not a Member is refused; without the money box nothing runs", async () => {
    const { tripId } = await setup();
    expect(await connect(stranger)("record_advance", advance(tripId))).toEqual(FORBIDDEN);
    for (const scopes of [["trips:read"], ["trips:read", "trips:itinerary", "trips:members"]] as Scope[][]) {
      expect(await connect(guy, scopes)("record_advance", advance(tripId))).toEqual({ kind: "insufficient_scope" });
    }
    expect(advances()).toEqual([]);
  });

  it("needs a key, and the same key again adds nothing: one Advance, and the second answer names the first", async () => {
    const { tripId } = await setup();
    const claude = connect(guy);
    const { idempotencyKey: _key, ...noKey } = advance(tripId);
    expect(await claude("record_advance", noKey)).toMatchObject({ code: "invalid_input", issues: [{ path: "idempotencyKey" }] });
    const args = advance(tripId);
    const { expenseId } = dataOf(await claude("record_advance", args)) as { expenseId: string };
    expect(await claude("record_advance", args)).toEqual({ kind: "ok", data: { expenseId, alreadyAdded: true } });
    expect(advances()).toHaveLength(1);
  });

  it("no tool changes an Advance afterwards: update_pool_expense does not reach it, even for the one who added it", async () => {
    const { tripId } = await setup();
    // ต้น is the Trip creator, so update_pool_expense is his to call, and this Advance came from his own connection.
    const claude = connect(ton);
    const { expenseId } = dataOf(await claude("record_advance", advance(tripId))) as { expenseId: string };
    const before = JSON.stringify(advances());
    const version = poolExpenseVersionOf(
      advances()[0] as unknown as ExpenseRow,
      fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId) as unknown as Array<{ memberId: string; amountSatang: number }>,
    );
    const { idempotencyKey: _key, ...fields } = advance(tripId, { amountSatang: 999_900, note: null });
    expect(await claude("update_pool_expense", { ...fields, expenseId, version })).toEqual(FORBIDDEN);
    expect(JSON.stringify(advances())).toBe(before);
    for (const name of ["update_advance", "delete_advance", "approve_advance", "reject_advance", "record_advance_repayment"]) {
      expect([name, TOOLS.has(name)]).toEqual([name, false]);
    }
  });
});
