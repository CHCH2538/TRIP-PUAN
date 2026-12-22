import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billForm, fake, guy, newNoPoolTrip, ownBill, prae, resetNoPoolTrip, SECRET, ton } from "@/test/no-pool-trip";
import type { MutationContext } from "../data/mutation";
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
});
