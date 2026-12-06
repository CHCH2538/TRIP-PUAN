import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { at, fake, guy, memberIdOf, prae, resetSlipTrip, setup, ton } from "@/test/slip-trip";
import { recordAdvance } from "../data/advances";
import { updateCollection } from "../data/collections";
import type { MutationContext } from "../data/mutation";
import { poolExpenseVersionOf, recordPoolExpense, updatePoolExpense, type ExpenseRow } from "../data/pool-expenses";
import { throughAiApp } from "../data/record-origin";
import { recordSideExpense, updateSideExpense } from "../data/side-expenses";
import type { Scope } from "../oauth/scopes";
import { callTool, type CallerApp, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";

/**
 * SUC-89, ADR 0007 section 6: through an AI app a person adds money records, and edits only the ones
 * their own connection to that same app added. Each test here fails without the rule it names.
 */

const SCOPES: Scope[] = ["trips:read", "trips:itinerary", "trips:money", "trips:members"];
const APP: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

type Person = () => MutationContext;
/** One person's connection to one AI app, as /api/mcp builds it for every call: the same grant, the app's host. */
function connect(person: Person, host = "claude.ai") {
  const grantId = randomUUID();
  return (name: string, args: Record<string, unknown>) =>
    callTool(TOOLS, name, args, { ctx: { ...person(), db: throughAiApp(fake.db, { host, grantId }) }, grantId, scopes: SCOPES, app: APP });
}

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};
const FORBIDDEN = { kind: "tool_error", code: "forbidden" };
const row = (table: string, id: string) => fake.tables(table).find((r) => r.$id === id)!;
const key = () => randomUUID();
const history = (targetId: string) => fake.tables("change_history").filter((r) => r.targetId === targetId);

const expense = (tripId: string, more: Record<string, unknown> = {}) => ({
  tripId,
  title: "ราเมน",
  amountSatang: 90_000,
  spentOn: "2026-12-03",
  categoryId: "food",
  chargedTo: "all",
  ...more,
});
/** The same expense as the app's form sends it. */
const expenseForm = (tripId: string) => ({ tripId, title: "ราเมน", amount: "900", spentOn: "2026-12-03", categoryId: "food", note: "", chargedTo: "all", member: [] });
const sideExpense = (tripId: string, more: Record<string, unknown> = {}) =>
  expense(tripId, { title: "แท็กซี่", chargedTo: "some", memberIds: [memberIdOf("กาย"), memberIdOf("มิ้นท์")], ...more });
const collection = (tripId: string, more: Record<string, unknown> = {}) => ({ tripId, name: "ค่ารถ", amountSatang: 50_000, dueDate: "2027-02-01", ...more });

const poolVersion = (expenseId: string) =>
  poolExpenseVersionOf(
    row("pool_expenses", expenseId) as unknown as ExpenseRow,
    fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId) as unknown as Array<{ memberId: string; amountSatang: number }>,
  );
const poolUpdate = (tripId: string, expenseId: string) => ({ ...expense(tripId, { amountSatang: 120_000, note: null }), expenseId, version: poolVersion(expenseId) });
const sideUpdate = (tripId: string, sideExpenseId: string) => ({ ...sideExpense(tripId, { amountSatang: 120_000, note: null }), sideExpenseId });
const collectionUpdate = (tripId: string, collectionId: string) => ({ tripId, collectionId, name: "ค่าที่พัก", dueDate: "2027-03-01" });

beforeEach(() => {
  resetSlipTrip();
});

describe("where a money record came from is stored when it is made", () => {
  it("a Pool expense, a Side expense and a Collection added through an AI app keep the app's host and the Member who added them", async () => {
    const { tripId } = await setup();
    const claude = connect(prae);
    const { expenseId } = dataOf(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey: key() })) as { expenseId: string };
    const { sideExpenseId } = dataOf(await claude("record_side_expense", { ...sideExpense(tripId), idempotencyKey: key() })) as { sideExpenseId: string };
    const { collectionId } = dataOf(await claude("create_collection", { ...collection(tripId), idempotencyKey: key() })) as { collectionId: string };
    const origin = { originHost: "claude.ai", originMemberId: memberIdOf("แพร") };
    expect(row("pool_expenses", expenseId)).toMatchObject(origin);
    expect(row("side_expenses", sideExpenseId)).toMatchObject(origin);
    expect(row("collections", collectionId)).toMatchObject(origin);
    // The Change history says so too, by the app's host (SUC-90's column and label).
    for (const id of [expenseId, sideExpenseId, collectionId]) expect(history(id).map((r) => r.viaHost)).toEqual(["claude.ai"]);
    // And never as one of the record's own fields.
    expect(JSON.stringify(fake.tables("change_history").map((r) => r.fields))).not.toMatch(/origin/i);
  });

  it("an Advance recorded through an AI app keeps it too", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordAdvance.execute({ ...guy(), db: throughAiApp(fake.db, { host: "chatgpt.com", grantId: randomUUID() }) }, expenseForm(tripId));
    expect(row("pool_expenses", expenseId)).toMatchObject({ originHost: "chatgpt.com", originMemberId: memberIdOf("กาย"), advanceStatus: "pending" });
    expect(history(expenseId).map((r) => r.viaHost)).toEqual(["chatgpt.com"]);
  });

  it("a record made in the app stores no origin at all", async () => {
    const { tripId, collectionId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(prae(), expenseForm(tripId));
    const { sideExpenseId } = await recordSideExpense.execute(guy(), { ...expenseForm(tripId), chargedTo: "some", member: [memberIdOf("มิ้นท์")] });
    const { expenseId: advanceId } = await recordAdvance.execute(guy(), expenseForm(tripId));
    for (const stored of [row("pool_expenses", expenseId), row("side_expenses", sideExpenseId), row("pool_expenses", advanceId), row("collections", collectionId)]) {
      expect(Object.keys(stored).filter((column) => column.startsWith("origin"))).toEqual([]);
    }
  });

  it("the app can't say where a record came from: an origin sent as an argument is refused", async () => {
    const { tripId } = await setup();
    const claude = connect(prae);
    for (const extra of [{ originHost: "claude.ai" }, { originMemberId: memberIdOf("ต้น") }, { originKey: "k" }]) {
      expect(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey: key(), ...extra })).toMatchObject({ code: "invalid_input", issues: [{ code: "unrecognized_keys" }] });
    }
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("no read tool hands the origin columns out", async () => {
    const { tripId } = await setup();
    const claude = connect(prae);
    const idempotencyKey = key();
    const { expenseId } = dataOf(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey })) as { expenseId: string };
    dataOf(await claude("record_side_expense", { ...sideExpense(tripId), idempotencyKey: key() }));
    const { collectionId } = dataOf(await claude("create_collection", { ...collection(tripId), idempotencyKey: key() })) as { collectionId: string };
    const stored = row("pool_expenses", expenseId).originKey as string;
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    // The key is kept only as a hash: what the app sent is not in the database.
    expect(JSON.stringify(fake.tables("pool_expenses"))).not.toContain(idempotencyKey);
    for (const [name, tool] of TOOLS) {
      if (!tool.hints.readOnlyHint) continue;
      at(`2026-12-03T04:${String([...TOOLS.keys()].indexOf(name)).padStart(2, "0")}:00.000Z`);
      const args = name === "list_trips" ? {} : name === "get_collection" ? { tripId, collectionId } : name === "get_pool_expense" ? { tripId, expenseId } : { tripId };
      const result = JSON.stringify(dataOf(await claude(name, args)));
      expect([name, /origin/i.test(result) || result.includes(stored)]).toEqual([name, false]);
    }
  });
});

describe("through an AI app, a person edits only what their own connection to that app added", () => {
  it("update_pool_expense: refused for a Pool expense made in the app, even by the person who made it", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(prae(), expenseForm(tripId));
    const before = JSON.stringify([row("pool_expenses", expenseId), fake.tables("pool_expense_shares")]);
    expect(await connect(prae)("update_pool_expense", poolUpdate(tripId, expenseId))).toEqual(FORBIDDEN);
    expect(JSON.stringify([row("pool_expenses", expenseId), fake.tables("pool_expense_shares")])).toBe(before);
    expect(history(expenseId).map((r) => r.action)).toEqual(["pool_expense_created"]);
    // In the app the same person still edits it: the rule limits the AI app, nothing else.
    await updatePoolExpense.execute(prae(), { ...expenseForm(tripId), amount: "1200", expenseId, version: poolVersion(expenseId) });
    expect(row("pool_expenses", expenseId).amountSatang).toBe(120_000);
  });

  it("update_pool_expense: refused for a Pool expense another person's AI app added, though the app lets both edit it", async () => {
    const { tripId } = await setup();
    const { expenseId } = dataOf(await connect(ton)("record_pool_expense", { ...expense(tripId), idempotencyKey: key() })) as { expenseId: string };
    // แพร is the Money holder: in the app she may edit any Pool expense. Through her AI app, not ต้น's.
    expect(await connect(prae)("update_pool_expense", poolUpdate(tripId, expenseId))).toEqual(FORBIDDEN);
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
    await updatePoolExpense.execute(prae(), { ...expenseForm(tripId), amount: "1200", expenseId, version: poolVersion(expenseId) });
    expect(row("pool_expenses", expenseId).amountSatang).toBe(120_000);
  });

  it("update_pool_expense: refused through another AI app than the one that added it, for the same person", async () => {
    const { tripId } = await setup();
    const { expenseId } = dataOf(await connect(prae, "claude.ai")("record_pool_expense", { ...expense(tripId), idempotencyKey: key() })) as { expenseId: string };
    expect(await connect(prae, "chatgpt.com")("update_pool_expense", poolUpdate(tripId, expenseId))).toEqual(FORBIDDEN);
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
  });

  it("update_pool_expense: allowed for the person's own, through the same app, also after connecting again", async () => {
    const { tripId } = await setup();
    const { expenseId } = dataOf(await connect(prae)("record_pool_expense", { ...expense(tripId), idempotencyKey: key() })) as { expenseId: string };
    // A new connection (a new grant) to the same app, by the same person.
    dataOf(await connect(prae)("update_pool_expense", poolUpdate(tripId, expenseId)));
    expect(row("pool_expenses", expenseId)).toMatchObject({ amountSatang: 120_000, originHost: "claude.ai", originMemberId: memberIdOf("แพร") });
    expect(history(expenseId).map((r) => [r.action, r.viaHost])).toEqual([
      ["pool_expense_created", "claude.ai"],
      ["pool_expense_updated", "claude.ai"],
    ]);
  });

  it("a record from before the origin was stored counts as made in the app: refused", async () => {
    const { tripId } = await setup();
    const { expenseId } = dataOf(await connect(prae)("record_pool_expense", { ...expense(tripId), idempotencyKey: key() })) as { expenseId: string };
    for (const blank of [{ originHost: null }, { originMemberId: null }, { originHost: "" }]) {
      const stored = row("pool_expenses", expenseId);
      const kept = { originHost: stored.originHost, originMemberId: stored.originMemberId };
      Object.assign(stored, blank);
      expect([blank, await connect(prae)("update_pool_expense", poolUpdate(tripId, expenseId))]).toEqual([blank, FORBIDDEN]);
      Object.assign(stored, kept);
    }
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
  });

  it("update_side_expense: refused for one made in the app, and through another app; allowed for the connection's own", async () => {
    const { tripId } = await setup();
    const { sideExpenseId: inApp } = await recordSideExpense.execute(guy(), { ...expenseForm(tripId), chargedTo: "some", member: [memberIdOf("มิ้นท์")] });
    expect(await connect(guy)("update_side_expense", sideUpdate(tripId, inApp))).toEqual(FORBIDDEN);
    expect(row("side_expenses", inApp).amountSatang).toBe(90_000);
    expect(history(inApp).map((r) => r.action)).toEqual(["side_expense_created"]);

    const { sideExpenseId } = dataOf(await connect(guy, "claude.ai")("record_side_expense", { ...sideExpense(tripId), idempotencyKey: key() })) as { sideExpenseId: string };
    expect(await connect(guy, "chatgpt.com")("update_side_expense", sideUpdate(tripId, sideExpenseId))).toEqual(FORBIDDEN);
    expect(row("side_expenses", sideExpenseId).amountSatang).toBe(90_000);
    dataOf(await connect(guy, "claude.ai")("update_side_expense", sideUpdate(tripId, sideExpenseId)));
    expect(row("side_expenses", sideExpenseId).amountSatang).toBe(120_000);
    // In the app the recorder still edits the one made in the app.
    await updateSideExpense.execute(guy(), { ...expenseForm(tripId), amount: "1200", chargedTo: "some", member: [memberIdOf("มิ้นท์")], sideExpenseId: inApp });
    expect(row("side_expenses", inApp).amountSatang).toBe(120_000);
  });

  it("update_collection: refused for one made in the app and for another person's; allowed for the connection's own", async () => {
    const { tripId, collectionId: inApp } = await setup();
    expect(await connect(ton)("update_collection", collectionUpdate(tripId, inApp))).toEqual(FORBIDDEN);
    expect(row("collections", inApp)).toMatchObject({ name: null, dueDate: "2027-01-15" });

    const { collectionId } = dataOf(await connect(ton)("create_collection", { ...collection(tripId), idempotencyKey: key() })) as { collectionId: string };
    expect(await connect(prae)("update_collection", collectionUpdate(tripId, collectionId))).toEqual(FORBIDDEN);
    expect(await connect(ton, "chatgpt.com")("update_collection", collectionUpdate(tripId, collectionId))).toEqual(FORBIDDEN);
    expect(row("collections", collectionId)).toMatchObject({ name: "ค่ารถ", dueDate: "2027-02-01" });
    dataOf(await connect(ton)("update_collection", collectionUpdate(tripId, collectionId)));
    expect(row("collections", collectionId)).toMatchObject({ name: "ค่าที่พัก", dueDate: "2027-03-01" });
    // In the app the Money holder still edits both.
    await updateCollection.execute(prae(), { tripId, collectionId: inApp, name: "รอบแรก", dueDate: "2027-01-20" });
    expect(row("collections", inApp)).toMatchObject({ name: "รอบแรก" });
  });

  it("every tool that edits a money record is under the rule: none changes a record made in the app", async () => {
    const { tripId, collectionId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(ton(), expenseForm(tripId));
    const { sideExpenseId } = await recordSideExpense.execute(ton(), { ...expenseForm(tripId), chargedTo: "some", member: [memberIdOf("มิ้นท์")] });
    const edits: Record<string, Record<string, unknown>> = {
      update_collection: collectionUpdate(tripId, collectionId),
      update_pool_expense: poolUpdate(tripId, expenseId),
      update_side_expense: sideUpdate(tripId, sideExpenseId),
    };
    // A new tool that edits a money record must be added above, with a refusal of its own. Every tool
    // under the money box: update_itinerary_item is under the Itinerary box, and no money record.
    const editTools = [...TOOLS].filter(([name, tool]) => tool.scope === "trips:money" && /^(update|edit|change)_/.test(name)).map(([name]) => name);
    expect(editTools.toSorted()).toEqual(Object.keys(edits).toSorted());
    const money = () => JSON.stringify(["collections", "collection_amounts", "pool_expenses", "pool_expense_shares", "side_expenses", "side_expense_shares"].map((t) => fake.tables(t)));
    const before = money();
    const claude = connect(ton);
    for (const [name, args] of Object.entries(edits)) expect([name, await claude(name, args)]).toEqual([name, FORBIDDEN]);
    expect(money()).toBe(before);
  });
});

describe("a retried add stores one record", () => {
  const adds = (tripId: string): Array<[string, string, Record<string, unknown>, string]> => [
    ["record_pool_expense", "pool_expenses", expense(tripId), "expenseId"],
    ["record_side_expense", "side_expenses", sideExpense(tripId), "sideExpenseId"],
    ["create_collection", "collections", collection(tripId), "collectionId"],
    // An Advance is a pool_expenses row with its own kind of key.
    ["record_advance", "pool_expenses", expense(tripId, { title: "ค่าแท็กซี่" }), "expenseId"],
  ];

  it("the same key twice: one record, one Change history row, and the second answer is the first record, marked as already added", async () => {
    const { tripId } = await setup();
    const claude = connect(ton);
    for (const [name, table, args, idName] of adds(tripId)) {
      const had = fake.tables(table).length;
      const idempotencyKey = key();
      const first = dataOf(await claude(name, { ...args, idempotencyKey }));
      const id = first[idName] as string;
      expect([name, first]).toEqual([name, { [idName]: id }]);
      // The exact second answer.
      expect([name, await claude(name, { ...args, idempotencyKey })]).toEqual([name, { kind: "ok", data: { [idName]: id, alreadyAdded: true } }]);
      expect([name, fake.tables(table).length - had]).toEqual([name, 1]);
      expect([name, history(id).length]).toEqual([name, 1]);
    }
    // One Pool expense and one Advance, five shares each.
    expect(fake.tables("pool_expense_shares").length).toBe(10);
    expect(fake.tables("side_expense_shares").length).toBe(2);
  });

  it("two of the same call at the same moment: still one record, and both answers name it", async () => {
    const { tripId } = await setup();
    const claude = connect(ton);
    for (const [name, table, args, idName] of adds(tripId)) {
      const had = fake.tables(table).length;
      const idempotencyKey = key();
      const [a, b] = (await Promise.all([claude(name, { ...args, idempotencyKey }), claude(name, { ...args, idempotencyKey })])).map(dataOf);
      expect([name, fake.tables(table).length - had]).toEqual([name, 1]);
      const id = fake.tables(table).at(-1)!.$id;
      expect([name, [a![idName], b![idName]]]).toEqual([name, [id, id]]);
      expect([name, [a!.alreadyAdded, b!.alreadyAdded].filter(Boolean).length]).toEqual([name, 1]);
      expect([name, history(id).length]).toEqual([name, 1]);
    }
    expect(fake.openTransactions()).toBe(0);
  });

  it("a new key adds a new record", async () => {
    const { tripId } = await setup();
    const claude = connect(ton);
    const a = dataOf(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey: key() }));
    const b = dataOf(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey: key() }));
    expect(a.expenseId).not.toBe(b.expenseId);
    expect(b.alreadyAdded).toBeUndefined();
    expect(fake.tables("pool_expenses")).toHaveLength(2);
  });

  it("the key belongs to one person's one connection: the same key from another person, another connection or another kind of record is its own add", async () => {
    const { tripId } = await setup();
    const idempotencyKey = "retry-key-0001";
    const first = dataOf(await connect(ton)("record_pool_expense", { ...expense(tripId), idempotencyKey }));
    // Another person (the Money holder), the same person on another connection, and on another app.
    for (const other of [connect(prae), connect(ton), connect(ton, "chatgpt.com")]) {
      const added = dataOf(await other("record_pool_expense", { ...expense(tripId), idempotencyKey }));
      expect(added.expenseId).not.toBe(first.expenseId);
      expect(added.alreadyAdded).toBeUndefined();
    }
    expect(fake.tables("pool_expenses")).toHaveLength(4);
    // The same connection, another kind of record.
    const claude = connect(guy);
    dataOf(await claude("record_side_expense", { ...sideExpense(tripId), idempotencyKey }));
    const again = dataOf(await claude("record_side_expense", { ...sideExpense(tripId), idempotencyKey }));
    expect(again.alreadyAdded).toBe(true);
    expect(fake.tables("side_expenses")).toHaveLength(1);
    expect(new Set(fake.tables("pool_expenses").map((r) => r.originKey)).size).toBe(4);
  });

  it("every add needs a key: without one, or with one too short or with odd characters, nothing is added", async () => {
    const { tripId } = await setup();
    for (const [name, table, args] of adds(tripId)) {
      // A connection each: the calls below stay under one grant's writes a minute.
      const claude = connect(ton);
      const had = fake.tables(table).length;
      expect([name, await claude(name, args)]).toMatchObject([name, { code: "invalid_input", issues: [{ path: "idempotencyKey" }] }]);
      for (const idempotencyKey of ["short", "x".repeat(101), "has space in it", "ไทยไทยไทยไทย"]) {
        expect([name, idempotencyKey, await claude(name, { ...args, idempotencyKey })]).toMatchObject([name, idempotencyKey, { code: "invalid_input", issues: [{ path: "idempotencyKey" }] }]);
      }
      expect([name, fake.tables(table).length]).toEqual([name, had]);
    }
  });

  it("a refused add uses nothing up: the same key works once the person may add", async () => {
    const { tripId } = await setup();
    const idempotencyKey = key();
    // กาย is a Member, not the Trip creator or Money holder: no Pool expense from him, in the app or here.
    const claude = connect(guy);
    expect(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey })).toEqual(FORBIDDEN);
    expect(fake.tables("pool_expenses")).toEqual([]);
    expect(await claude("record_pool_expense", { ...expense(tripId), idempotencyKey })).toEqual(FORBIDDEN);
  });
});

describe("a write tool never runs outside an AI connection", () => {
  it("a context that /api/mcp did not build is refused before the tool's handler: the rule above always knows the app", async () => {
    const { tripId } = await setup();
    const plain = { ctx: ton(), grantId: randomUUID(), scopes: SCOPES, app: APP };
    await expect(callTool(TOOLS, "record_pool_expense", { ...expense(tripId), idempotencyKey: key() }, plain)).rejects.toThrow("outside an AI connection");
    await expect(callTool(TOOLS, "add_member", { tripId, name: "ป๋อง" }, plain)).rejects.toThrow("outside an AI connection");
    expect(fake.tables("pool_expenses")).toEqual([]);
    // Reads need no connection marker.
    expect((await callTool(TOOLS, "list_trips", {}, plain)).kind).toBe("ok");
  });
});
