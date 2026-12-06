import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, ton } from "@/test/slip-trip";
import type { MutationContext } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { recordPoolExpense } from "../data/pool-expenses";
import { startSettlement } from "../data/settlement";
import { KNOWN_APP_READS_PER_MINUTE, UNKNOWN_APP_READS_PER_MINUTE, ALL_UNKNOWN_APPS_READS_PER_MINUTE } from "../oauth/client-limits";
import type { Scope } from "../oauth/scopes";
import { callTool, toolOpenTo, type Caller, type CallerApp, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";
import { settlementWithoutAccounts, UNVERIFIED_APP_TOOLS } from "./unverified-app";

/** What an unverified app gets from the tools (SUC-90, ADR 0007 section 3), against real data in the fake DB. */

const HOST = "tripbot.example";
const unverified: CallerApp = { unverified: true, limitKey: HOST };
const known: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };
const BOTH: Scope[] = ["trips:read", "trips:itinerary", "trips:money", "trips:members"];

/** A fresh grant per call, so only the per-app limit is ever in the way. */
const run = (ctx: MutationContext, name: string, args: Record<string, unknown>, app: CallerApp, scopes: Scope[] = ["trips:read"]) =>
  callTool(TOOLS, name, args, { ctx, grantId: randomUUID(), scopes, app });

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};

/** ต้น's Trip with a payment, a Pool expense, a waiting Slip, and the Settlement started (so transfers carry accounts). */
async function settlingTrip() {
  const { tripId, collectionId } = await setup();
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("ต้น"), amount: "100", receivedDate: "2026-12-03", method: "cash" });
  const { expenseId } = await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,000", spentOn: "2026-12-03", categoryId: "food", note: "ร้านเปิดดึก", chargedTo: "all" });
  await send(guy(), { tripId, collectionId, image: await slipImage("REF0200") });
  at("2027-04-10T03:00:00.000Z");
  await startSettlement.execute(ton(), { tripId });
  return { tripId, collectionId, expenseId, memberId: memberIdOf("แพร") };
}

/** The arguments a tool takes, from the ones this Trip has. */
const argsFor = (name: string, ids: Record<string, string>) => {
  const takes = Object.keys(TOOLS.get(name)!.args.shape);
  return Object.fromEntries(Object.entries(ids).filter(([key]) => takes.includes(key)));
};

beforeEach(resetSlipTrip);

describe("the list of tools", () => {
  it("is ADR 0007's ten, each a real trips:read tool", () => {
    expect([...UNVERIFIED_APP_TOOLS].sort()).toEqual(
      ["get_balance", "get_collection", "get_pool_expense", "get_pool_log", "get_settlement", "get_trip", "list_collections", "list_members", "list_side_expenses", "list_trips"].sort(),
    );
    for (const name of UNVERIFIED_APP_TOOLS) {
      expect(TOOLS.get(name)?.scope, name).toBe("trips:read");
      expect(TOOLS.get(name)?.hints.readOnlyHint, name).toBe(true);
    }
  });

  it("the gate needs both: on the list AND a trips:read tool, so a write tool named on it by mistake stays shut", () => {
    const write = [...TOOLS].find(([, tool]) => tool.scope === "trips:money")![1];
    expect(toolOpenTo(unverified, "get_trip", write)).toBe(false);
    expect(toolOpenTo(unverified, "get_trip", TOOLS.get("get_trip")!)).toBe(true);
    expect(toolOpenTo(unverified, "get_change_history", TOOLS.get("get_change_history")!)).toBe(false);
    // A known app: every tool.
    for (const [name, tool] of TOOLS) expect(toolOpenTo(known, name, tool)).toBe(true);
  });

  it("a call always names its app: one without it does not compile, so nothing can skip the gate by leaving it out", () => {
    // @ts-expect-error `app` is required
    const caller: Caller = { ctx: ton(), grantId: "g", scopes: ["trips:read"] };
    // @ts-expect-error and so is the gate's
    expect(() => toolOpenTo(undefined, "get_trip", TOOLS.get("get_trip")!)).toThrow();
    expect(caller).not.toHaveProperty("app");
  });
});

describe("an unverified app's calls", () => {
  it("every tool off the list is no tool at all, even with a write scope: Change history, Slips to review and every write", async () => {
    const ids = await settlingTrip();
    const tables = () => JSON.stringify(["trips", "members", "payments", "slips", "pool_expenses", "transfers", "change_history", "rate_limits"].map((name) => fake.tables(name)));
    const before = tables();
    const shut = [...TOOLS.keys()].filter((name) => !UNVERIFIED_APP_TOOLS.has(name));
    expect(shut).toContain("get_change_history");
    expect(shut).toContain("list_slips_to_review");
    expect(shut.length).toBe(TOOLS.size - 10);
    for (const name of shut) {
      expect(await run(ton(), name, argsFor(name, ids), unverified, BOTH), name).toEqual({ kind: "unknown_tool" });
    }
    // Nothing was written, and no counter was spent on a tool it doesn't have.
    expect(tables()).toBe(before);
    // The same calls from a known app reach the tool (whatever it then answers this person).
    for (const name of ["get_change_history", "list_slips_to_review"]) {
      expect((await run(ton(), name, argsFor(name, ids), known)).kind, name).not.toBe("unknown_tool");
    }
    expect((await run(ton(), "get_change_history", argsFor("get_change_history", ids), known)).kind).toBe("ok");
  });

  it("the ten reads answer a Member", async () => {
    const ids = await settlingTrip();
    for (const name of UNVERIFIED_APP_TOOLS) {
      expect((await run(guy(), name, argsFor(name, ids), unverified)).kind, name).toBe("ok");
    }
  });

  it("get_settlement: who pays whom and how much, with no account at all, not even masked; a known app still gets the masked one", async () => {
    const { tripId } = await settlingTrip();
    for (const ctx of [ton(), prae(), guy(), mint()]) {
      const full = dataOf(await run(ctx, "get_settlement", { tripId }, known));
      const cut = dataOf(await run(ctx, "get_settlement", { tripId }, unverified));
      const fullTransfers = full.transfers as Array<Record<string, unknown>>;
      const cutTransfers = cut.transfers as Array<Record<string, unknown>>;
      expect(cutTransfers).toHaveLength(fullTransfers.length);
      expect(cutTransfers.map((t) => [t.transferId, t.satang, t.status])).toEqual(fullTransfers.map((t) => [t.transferId, t.satang, t.status]));
      expect(cutTransfers.map((t) => (t.from as { displayName?: string }).displayName)).toEqual(fullTransfers.map((t) => (t.from as { displayName?: string }).displayName));
      expect(cut.started).toBe(true);
      const text = JSON.stringify(cut);
      expect(text).not.toMatch(/maskedPromptPayId|receiverHasPromptPay|"qr"|payload|xxx-xxx|promptPay/i);
    }
    // The known app's answer is unchanged: somebody's transfer names a masked PromptPay.
    const views = await Promise.all([ton(), prae(), guy(), mint()].map(async (ctx) => JSON.stringify(dataOf(await run(ctx, "get_settlement", { tripId }, known)))));
    expect(views.join("\n")).toContain("xxx-xxx-5432");
  });

  it("no read gives an unverified app a PromptPay ID, a masked one, or an account field, to anyone in the Trip", async () => {
    const ids = await settlingTrip();
    const out: string[] = [];
    for (const ctx of [ton(), prae(), guy(), mint()]) {
      for (const name of UNVERIFIED_APP_TOOLS) out.push(JSON.stringify(await run(ctx, name, argsFor(name, ids), unverified)));
    }
    const all = out.join("\n");
    // The payload form is 0066 + the number without its 0, so look for the last nine digits.
    expect(all).not.toContain("812345678");
    expect(all).not.toContain("898765432");
    expect(all).not.toMatch(/xxx-xxx|maskedPromptPayId|"qr"|accountNumber|bankAccount/);
  });

  it("settlementWithoutAccounts is an allow-list: a field the Settlement gains later stays out", () => {
    const party = { kind: "member", memberId: "m1", displayName: "กาย", isMe: false, bankAccount: "123-4-56789-0", maskedPromptPayId: "xxx-xxx-5432" };
    const cut = settlementWithoutAccounts({
      tripName: "ญี่ปุ่น",
      started: true,
      receivingAccount: { bank: "KBANK", number: "123-4-56789-0" },
      transfers: [{ transferId: "t1", satang: 12_300, status: "pending", qr: "000201", maskedPromptPayId: "xxx-xxx-5432", receiverHasPromptPay: true, bankAccount: "x", from: party, to: party }],
    });
    expect(cut).toEqual({
      tripName: "ญี่ปุ่น",
      started: true,
      transfers: [
        {
          transferId: "t1",
          satang: 12_300,
          status: "pending",
          from: { kind: "member", memberId: "m1", displayName: "กาย", isMe: false },
          to: { kind: "member", memberId: "m1", displayName: "กาย", isMe: false },
        },
      ],
    });
    expect(settlementWithoutAccounts({ started: false })).toEqual({ started: false, transfers: [] });
  });
});

describe("limits per app (ADR 0007 section 5)", () => {
  it(`an unverified app's host gets ${UNKNOWN_APP_READS_PER_MINUTE} reads a minute across every connection of it; another host has its own`, async () => {
    await setup();
    at("2026-12-03T03:00:00.000Z");
    for (let i = 0; i < UNKNOWN_APP_READS_PER_MINUTE; i++) {
      // A different person's connection each time: the count is the app's, not the grant's.
      const ctx = [ton(), prae(), guy(), mint()][i % 4]!;
      expect((await run(ctx, "list_trips", {}, unverified)).kind).toBe("ok");
    }
    expect(await run(ton(), "list_trips", {}, unverified)).toEqual({ kind: "tool_error", code: "rate_limited" });
    expect((await run(ton(), "list_trips", {}, { unverified: true, limitKey: "other.example" })).kind).toBe("ok");
    // A known app is not held by an unverified app's count.
    expect((await run(ton(), "list_trips", {}, known)).kind).toBe("ok");
    // The next minute it reads again.
    at("2026-12-03T03:01:00.000Z");
    expect((await run(ton(), "list_trips", {}, unverified)).kind).toBe("ok");
  });

  it(`all unverified apps together get ${ALL_UNKNOWN_APPS_READS_PER_MINUTE} reads a minute: a new host for every connection still reaches it`, async () => {
    await setup();
    at("2026-12-03T03:00:00.000Z");
    const host = (i: number): CallerApp => ({ unverified: true, limitKey: `tripbot${i}.example` });
    const read = (app: CallerApp) => run(ton(), "list_trips", {}, app);
    const refused = { kind: "tool_error", code: "rate_limited" };
    // One host uses its own count and goes on calling: refused there, and none of that is taken from everyone's.
    for (let i = 0; i < UNKNOWN_APP_READS_PER_MINUTE; i++) expect((await read(host(0))).kind).toBe("ok");
    for (let i = 0; i < 100; i++) expect(await read(host(0))).toEqual(refused);
    // The rest of everyone's count is still there, for hosts that each stay far under their own.
    const rest = ALL_UNKNOWN_APPS_READS_PER_MINUTE - UNKNOWN_APP_READS_PER_MINUTE;
    for (let i = 0; i < rest; i++) expect((await read(host(1 + (i % 24)))).kind).toBe("ok");
    // Now it is used up: a host never seen is refused, and so is one with most of its own count left.
    expect(await read(host(999))).toEqual(refused);
    expect(await read(host(1))).toEqual(refused);
    // A known app is not held by it, and the next minute unverified apps read again.
    expect((await read(known)).kind).toBe("ok");
    at("2026-12-03T03:01:00.000Z");
    expect((await read(host(999))).kind).toBe("ok");
  });

  it(`a known app gets ${KNOWN_APP_READS_PER_MINUTE} reads a minute across every connection of it`, async () => {
    await setup();
    at("2026-12-03T03:00:00.000Z");
    for (let i = 0; i < KNOWN_APP_READS_PER_MINUTE; i++) expect((await run(ton(), "list_trips", {}, known)).kind).toBe("ok");
    expect(await run(ton(), "list_trips", {}, known)).toEqual({ kind: "tool_error", code: "rate_limited" });
    expect((await run(ton(), "list_trips", {}, { unverified: false, limitKey: "https://chatgpt.com/oauth/client.json" })).kind).toBe("ok");
  });

  it("one connection over its own limit is stopped there and does not use up the app's", async () => {
    await setup();
    at("2026-12-03T03:00:00.000Z");
    const grantId = randomUUID();
    const call = () => callTool(TOOLS, "list_trips", {}, { ctx: ton(), grantId, scopes: ["trips:read"], app: unverified });
    for (let i = 0; i < UNKNOWN_APP_READS_PER_MINUTE + 5; i++) await call();
    expect(await call()).toEqual({ kind: "tool_error", code: "rate_limited" });
    // Another connection of the same app still reads: the app's count only took what the first one was allowed.
    expect((await run(prae(), "list_trips", {}, unverified)).kind).toBe("ok");
  });
});
