import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, stranger, ton } from "@/test/slip-trip";
import { saveItineraryItem } from "../data/itinerary";
import type { MutationContext } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { throughAiApp } from "../data/record-origin";
import { startSettlement } from "../data/settlement";
import type { Scope } from "../oauth/scopes";
import { callTool, defineTool, type CallerApp, type Tool, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";
import { z } from "zod";

/** The read tools against real data in the fake DB: what Claude gets back, and what it never does. */

/** The app behind the calls here: a known one, as /api/mcp names it from the stored grant. */
const CLAUDE: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

/**
 * What the read tools need: the read scope and, for get_itinerary alone, the Itinerary box (SUC-89:
 * the one read under a write box; write-tools.test.ts and itinerary-tools.test.ts hold it there).
 */
const READS: Scope[] = ["trips:read", "trips:itinerary"];

/**
 * As /api/mcp calls it, with a fresh grant per call, so the per-grant limit never gets in the way here
 * (protocol.test covers it).
 */
const run = (ctx: MutationContext, name: string, args: Record<string, unknown> = {}, scopes: Scope[] = READS) => {
  const grantId = randomUUID();
  return callTool(TOOLS, name, args, { ctx: { ...ctx, db: throughAiApp(ctx.db, { host: "claude.ai", grantId }) }, grantId, scopes, app: CLAUDE });
};

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};

/**
 * setup(): ต้น's Trip (his PromptPay 0812345678), แพร Money holder (0898765432), กาย, มิ้นท์, น้อง; a
 * ฿10,000 Collection. Plus: กาย's Slip waits, a ฿1,000 Pool expense for all, one Itinerary item with a
 * map link, and the Trip is Settling with the Settlement started, so a payer's transfer into the Pool
 * wallet carries a QR.
 */
async function busyTrip() {
  const { tripId, collectionId } = await setup();
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("ต้น"), amount: "100", receivedDate: "2026-12-03", method: "cash" });
  const { expenseId } = await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,000", spentOn: "2026-12-03", categoryId: "food", note: "ร้านเปิดดึก", chargedTo: "all" });
  await send(guy(), { tripId, collectionId, image: await slipImage("REF0200") });
  await saveItineraryItem.execute(ton(), { tripId, date: "2027-04-04", time: "19:00", title: "ซูชิ", note: "จองไว้ 6 คน", mapUrl: "https://maps.example/sushi" });
  return { tripId, collectionId, expenseId, slipId: slipRow().$id };
}

/** Every tool that reads one Trip, with arguments that name real records in it. */
const tripCalls = ({ tripId, collectionId, expenseId }: { tripId: string; collectionId: string; expenseId: string }): Array<[string, Record<string, unknown>]> => [
  ["get_trip", { tripId }],
  ["list_members", { tripId }],
  ["list_collections", { tripId }],
  ["get_collection", { tripId, collectionId }],
  ["get_balance", { tripId }],
  ["get_balance", { tripId, memberId: memberIdOf("กาย") }],
  ["get_pool_log", { tripId }],
  ["get_change_history", { tripId }],
  ["list_side_expenses", { tripId }],
  ["get_pool_expense", { tripId, expenseId }],
  ["get_settlement", { tripId }],
  ["list_slips_to_review", { tripId }],
  ["get_itinerary", { tripId }],
];

beforeEach(resetSlipTrip);

describe("the registry", () => {
  it("has one scope and one set of hints per tool: the 12 reads need trips:read, and get_itinerary its box (writes: write-tools.test.ts)", () => {
    const reads = [...TOOLS].filter(([, tool]) => tool.hints.readOnlyHint);
    expect(reads.filter(([, tool]) => tool.scope === "trips:read")).toHaveLength(12);
    expect(reads.filter(([, tool]) => tool.scope !== "trips:read").map(([name, tool]) => [name, tool.scope])).toEqual([["get_itinerary", "trips:itinerary"]]);
  });

  it("scope gate: a tool needing a write scope is refused for a grant without that scope before anything runs", async () => {
    let ran = false;
    const tools = new Map([
      ["write_thing", defineTool({ title: "w", description: "w", scope: "trips:money", hints: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }, args: z.object({}).strict(), handler: async () => ((ran = true), {}) })],
    ]);
    const outcome = await callTool(tools, "write_thing", {}, { ctx: ton(), grantId: "g", scopes: ["trips:read"], app: CLAUDE });
    expect(outcome).toEqual({ kind: "insufficient_scope" });
    // Another box's scope is not this tool's, and the single write scope of before SUC-89 is nobody's.
    expect(await callTool(tools, "write_thing", {}, { ctx: ton(), grantId: "g", scopes: ["trips:read", "trips:itinerary", "trips:members"], app: CLAUDE })).toEqual({ kind: "insufficient_scope" });
    expect(await callTool(tools, "write_thing", {}, { ctx: ton(), grantId: "g", scopes: ["trips:read", "trips:write"] as unknown as Scope[], app: CLAUDE })).toEqual({ kind: "insufficient_scope" });
    expect(ran).toBe(false);
    const viaClaude = { ...ton(), db: throughAiApp(ton().db, { host: "claude.ai", grantId: "g" }) };
    expect(await callTool(tools, "write_thing", {}, { ctx: viaClaude, grantId: "g", scopes: ["trips:read", "trips:money"], app: CLAUDE })).toEqual({ kind: "ok", data: {} });
  });

  it("fails closed: when the limiter can't count, the call is refused as rate_limited and nothing is read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db } = fakeTablesDb({ failOnCreate: (tableId) => tableId === "rate_limits" });
    const outcome = await callTool(TOOLS, "list_trips", {}, { ctx: { actor: ton().actor, db }, grantId: "g", scopes: ["trips:read"], app: CLAUDE });
    expect(outcome).toEqual({ kind: "tool_error", code: "rate_limited" });
  });

  it("chooses read or write limits by the tool's scope, not its hints", async () => {
    const tool = (scope: Scope, readOnlyHint: boolean) =>
      defineTool({
        title: "t",
        description: "t",
        scope,
        hints: readOnlyHint ? { readOnlyHint } : { readOnlyHint, destructiveHint: false, idempotentHint: true },
        args: z.object({}).strict(),
        handler: async () => ({}),
      });
    const countersFor = async (t: Tool) => {
      const { db, tables } = fakeTablesDb();
      await callTool(new Map([["t", t]]), "t", {}, { ctx: { actor: ton().actor, db: throughAiApp(db, { host: "claude.ai", grantId: "g" }) }, grantId: "g", scopes: ["trips:read", "trips:money"], app: CLAUDE });
      return tables("rate_limits").map((row) => row.scope).sort();
    };
    // A write tool mislabelled read-only still gets the minute and the day counter; a read tool, its
    // own minute and the app's.
    expect(await countersFor(tool("trips:money", true))).toEqual(["mcp-write", "mcp-write-day"]);
    expect(await countersFor(tool("trips:read", false))).toEqual(["mcp-known-app-read", "mcp-read"]);
  });

  it("looks names up in the fixed map only: prototype keys are unknown tools", async () => {
    for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty"]) expect(await run(ton(), name)).toEqual({ kind: "unknown_tool" });
  });
});

describe("read tools", () => {
  it("answer a Member, and give a non-Member not_found for every Trip tool", async () => {
    const ids = await busyTrip();
    const { tripId, collectionId, expenseId } = ids;
    expect(dataOf(await run(guy(), "list_trips")).trips).toEqual([expect.objectContaining({ id: tripId, name: "ญี่ปุ่น" })]);
    expect(dataOf(await run(guy(), "get_trip", { tripId }))).toMatchObject({ trip: { tripId, name: "ญี่ปุ่น" } });
    expect(dataOf(await run(guy(), "list_members", { tripId })).members).toHaveLength(5);
    expect(dataOf(await run(guy(), "list_collections", { tripId })).collections).toEqual([expect.objectContaining({ id: collectionId })]);
    expect(dataOf(await run(guy(), "get_collection", { tripId, collectionId }))).toMatchObject({ id: collectionId });
    expect(dataOf(await run(guy(), "get_pool_log", { tripId, direction: "out", limit: 5 })).entries).toEqual([expect.objectContaining({ title: "ราเมน" })]);
    // The Trip bar's phase is for the app's screens, not AI apps.
    expect(dataOf(await run(guy(), "list_members", { tripId }))).not.toHaveProperty("phase");
    expect(dataOf(await run(guy(), "get_pool_log", { tripId }))).not.toHaveProperty("phase");
    // Whether a new Money holder is asked is for the pay box on the Trip home, not for AI apps.
    expect(dataOf(await run(guy(), "get_trip", { tripId }))).not.toHaveProperty("holderChanging");
    expect(dataOf(await run(guy(), "get_change_history", { tripId, recordId: expenseId })).changes).not.toHaveLength(0);
    expect(dataOf(await run(guy(), "list_side_expenses", { tripId }))).toMatchObject({ sideExpenses: [] });

    for (const [name, args] of tripCalls(ids)) expect([name, await run(stranger(), name, args)]).toEqual([name, { kind: "tool_error", code: "not_found" }]);
    expect(dataOf(await run(stranger(), "list_trips")).trips).toEqual([]);
  });

  it("a Trip being deleted: every Trip tool is not_found for every Member, and list_trips leaves it out", async () => {
    const ids = await busyTrip();
    const reads = [...TOOLS].filter(([name, tool]) => tool.hints.readOnlyHint && name !== "list_trips").map(([name]) => name);
    expect(tripCalls(ids).map(([name]) => name)).toEqual(expect.arrayContaining(reads));
    fake.tables("trips").find((t) => t.$id === ids.tripId)!.deletingAt = "2026-12-03T04:00:00.000Z";
    for (const ctx of [ton(), prae(), guy()]) {
      for (const [name, args] of tripCalls(ids)) expect([name, await run(ctx, name, args)]).toEqual([name, { kind: "tool_error", code: "not_found" }]);
      expect(dataOf(await run(ctx, "list_trips")).trips).toEqual([]);
    }
  });

  it("get_balance: one Member's records, or every Member's Balance as a list (not a Map)", async () => {
    const { tripId } = await busyTrip();
    expect(dataOf(await run(guy(), "get_balance", { tripId, memberId: memberIdOf("กาย") }))).toMatchObject({ member: { displayName: "กาย" }, isViewer: true });
    const all = dataOf(await run(guy(), "get_balance", { tripId }));
    expect(all.balances).toEqual(expect.arrayContaining([expect.objectContaining({ memberId: memberIdOf("กาย"), hasShares: true })]));
    expect(JSON.parse(JSON.stringify(all)).balances).toHaveLength(5);
  });

  it("get_pool_expense: whether it has a Receipt, never the image link, and not the edit form", async () => {
    const { tripId, expenseId } = await busyTrip();
    fake.tables("pool_expenses").find((e) => e.$id === expenseId)!.receiptFileId = "receipt-file";
    const view = dataOf(await run(prae(), "get_pool_expense", { tripId, expenseId }));
    expect(view).toMatchObject({ expense: { title: "ราเมน", note: "ร้านเปิดดึก", hasReceipt: true }, canManage: true });
    expect(JSON.stringify(view)).not.toMatch(/imageSrc|\/api\/|receipt-file/);
    expect(view).not.toHaveProperty("form");
  });

  it("list_slips_to_review: the Money holder only; amount, from whom, when and the check result, no image or URL", async () => {
    const { tripId, collectionId, slipId } = await busyTrip();
    expect(await run(guy(), "list_slips_to_review", { tripId })).toEqual({ kind: "tool_error", code: "not_found" });
    const view = dataOf(await run(prae(), "list_slips_to_review", { tripId }));
    expect(view).toEqual({
      isHolderChanging: false,
      slips: [
        {
          slipId,
          memberName: "กาย",
          collection: { id: collectionId, number: 1, name: null },
          owedSatang: 1_000_000,
          sentAt: expect.any(String),
          check: { qrUnreadable: false, holderChanged: false, forEarlierHolder: false },
        },
      ],
    });
    expect(JSON.stringify(view)).not.toMatch(/imageSrc|\/api\/|https?:/);
  });

  it("get_settlement: a payer's transfer keeps only the masked PromptPay, never the QR payload", async () => {
    const { tripId } = await busyTrip();
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const views = await Promise.all([ton(), prae(), guy(), mint()].map(async (ctx) => dataOf(await run(ctx, "get_settlement", { tripId }))));
    const masked = views.flatMap((v) => (v.transfers as Array<Record<string, unknown>>).filter((t) => "maskedPromptPayId" in t));
    expect(masked).not.toHaveLength(0);
    for (const t of masked) expect(t.maskedPromptPayId).toBe("xxx-xxx-5432");
    for (const v of views) expect(JSON.stringify(v)).not.toMatch(/"qr"|payload/);
  });

  it("never returns a PromptPay ID from any tool, to anyone in the Trip", async () => {
    const { tripId, collectionId, expenseId } = await busyTrip();
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const out: string[] = [];
    for (const ctx of [ton(), prae(), guy(), mint()]) {
      for (const [name] of TOOLS) {
        const args = { tripId, collectionId, expenseId, memberId: memberIdOf("แพร") };
        const allowed = Object.keys(TOOLS.get(name)!.args.shape);
        out.push(JSON.stringify(await run(ctx, name, Object.fromEntries(Object.entries(args).filter(([key]) => allowed.includes(key))))));
      }
    }
    const all = out.join("\n");
    // The payload form is 0066 + the number without its 0, so look for the last nine digits.
    expect(all).not.toContain("812345678");
    expect(all).not.toContain("898765432");
  });
});
