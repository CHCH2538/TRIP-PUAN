import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billForm, fake, guy, memberIdOf, newNoPoolTrip, ownBill, prae, resetNoPoolTrip, SECRET, ton } from "@/test/no-pool-trip";
import type { MutationContext } from "../data/mutation";
import { throughAiApp } from "../data/record-origin";
import { recordSideExpense } from "../data/side-expenses";
import { setMyBudget } from "../data/trip-money";
import { callTool, type CallerApp } from "./registry";
import { TOOLS } from "./tools";

/** SUC-113: what an AI app is told about a no-pool Trip. Hiding holds here as on the screens, for every app. */

const unverified: CallerApp = { unverified: true, limitKey: "tripbot.example" };
const known: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

async function read(ctx: MutationContext, app: CallerApp, name: string, args: Record<string, unknown>) {
  const outcome = await callTool(TOOLS, name, args, { ctx, grantId: randomUUID(), scopes: ["trips:read"], app });
  if (outcome.kind !== "ok") throw new Error(`${name}: ${JSON.stringify(outcome)}`);
  return JSON.stringify(outcome.data);
}

/** Every read tool that speaks of a Trip's money or people, as text. */
async function toolsSeenBy(ctx: MutationContext, app: CallerApp, tripId: string) {
  const members = fake.tables("members").filter((m) => m.tripId === tripId);
  const names = ["list_side_expenses", "get_trip", "get_balance", "list_members", ...(app.unverified ? [] : ["get_change_history"])];
  const answers = await Promise.all([
    ...names.map((name) => read(ctx, app, name, { tripId })),
    ...members.map((m) => read(ctx, app, "get_balance", { tripId, memberId: m.$id })),
  ]);
  return answers.join("\n");
}

/** One call through the AI app `app`, whose own records are the only ones it may change (ADR 0007). */
const call = (ctx: MutationContext, app: { host: string; caller: CallerApp }, name: string, args: Record<string, unknown>) => {
  const grantId = randomUUID();
  return callTool(TOOLS, name, args, { ctx: { ...ctx, db: throughAiApp(ctx.db, { host: app.host, grantId }) }, grantId, scopes: ["trips:read", "trips:money"], app: app.caller });
};

beforeEach(() => {
  resetNoPoolTrip();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("AI tools on a no-pool Trip", () => {
  for (const app of [known, unverified]) {
    const who = app.unverified ? "an unverified app" : "a known app";

    it(`${who}: a hidden bill is only an amount to other Members, and whole to its payer`, async () => {
      const { tripId } = await newNoPoolTrip();
      await recordSideExpense.execute(ton(), billForm(tripId) as Parameters<typeof recordSideExpense.execute>[1]);
      const { sideExpenseId } = await ownBill(guy, tripId, { hide: "amount" });
      for (const ctx of [ton(), prae()]) {
        const seen = await toolsSeenBy(ctx, app, tripId);
        for (const secret of [SECRET.title, SECRET.note, sideExpenseId]) expect(seen).not.toContain(secret);
        const { hiddenBills } = JSON.parse(await read(ctx, app, "list_side_expenses", { tripId }));
        expect(hiddenBills).toHaveLength(1);
        expect(JSON.stringify(hiddenBills)).not.toContain("กาย");
      }
      expect(await read(guy(), app, "list_side_expenses", { tripId })).toContain(SECRET.title);
    });

    it(`${who}: a private budget is in nobody else's answers`, async () => {
      const { tripId } = await newNoPoolTrip({ budget: { type: "private", amount: "" } });
      await setMyBudget.execute(guy(), { tripId, amount: "4,321" });
      for (const ctx of [ton(), prae()]) {
        const seen = await toolsSeenBy(ctx, app, tripId);
        expect(seen).not.toContain("432100");
        expect(seen).not.toContain("4,321");
      }
    });
  }

  it("changing a hidden bill keeps it hidden from the others, unless the person asks to show it", async () => {
    const { tripId } = await newNoPoolTrip();
    const claude = { host: "claude.ai", caller: known };
    const bill = { tripId, title: SECRET.title, amountSatang: 77_700, spentOn: "2027-04-04", categoryId: "food", note: SECRET.note, chargedTo: "some", memberIds: [memberIdOf("กาย")] };
    const added = await call(guy(), claude, "record_side_expense", { ...bill, hideFromOthers: "amount", idempotencyKey: randomUUID() });
    if (added.kind !== "ok") throw new Error(JSON.stringify(added));
    const { sideExpenseId } = added.data as { sideExpenseId: string };
    const change = (more: Record<string, unknown>) => call(guy(), claude, "update_side_expense", { ...bill, sideExpenseId, ...more });
    const seen = async () => (await Promise.all([ton(), prae()].map((ctx) => toolsSeenBy(ctx, known, tripId)))).join("\n");

    expect((await change({ amountSatang: 80_000 })).kind).toBe("ok");
    expect(await seen()).toContain("80000");
    for (const secret of [SECRET.title, SECRET.note, sideExpenseId]) expect(await seen()).not.toContain(secret);
    // For others too, it can't stay hidden: refused, and still hidden.
    const shared = { chargedTo: "all", memberIds: undefined };
    expect(await change(shared)).toMatchObject({ kind: "tool_error", code: "invalid_input", issues: [{ path: "hide", code: "not_alone" }] });
    expect(await seen()).not.toContain(SECRET.title);

    expect((await change({ hideFromOthers: "everything" })).kind).toBe("ok");
    expect(await seen()).toContain(SECRET.title);
  });
});
