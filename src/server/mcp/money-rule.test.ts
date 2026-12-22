import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { at, fake, guy, memberIdOf, prae, resetSlipTrip, setup, ton } from "@/test/slip-trip";
import { z } from "zod";
import { advanceVersionOf, approveAdvance, deleteAdvance, recordAdvance, rejectAdvance, updateAdvance, type AdvanceRow } from "../data/advances";
import { updateCollection } from "../data/collections";
import { addNameOnlyMember } from "../data/members";
import { ForbiddenError, type MutationContext } from "../data/mutation";
import { poolExpenseVersionOf, recordPoolExpense, updatePoolExpense, type ExpenseRow } from "../data/pool-expenses";
import { throughAiApp } from "../data/record-origin";
import { recordSideExpense, updateSideExpense } from "../data/side-expenses";
import { createTrip } from "../data/trips";
import type { Scope } from "../oauth/scopes";
import { callTool, defineTool, type CallerApp, type Tool, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";

/**
 * SUC-89, ADR 0007 section 6: through an AI app a person adds money records, and edits only the ones
 * their own connection to that same app added. Each test here fails without the rule it names.
 */

const SCOPES: Scope[] = ["trips:read", "trips:itinerary", "trips:money", "trips:members"];
const APP: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

type Person = () => MutationContext;
/** One person's connection to one AI app, as /api/mcp builds it for every call: the same grant, the app's host. */
function connect(person: Person, host = "claude.ai", tools: ReadonlyMap<string, Tool> = TOOLS) {
  const grantId = randomUUID();
  return (name: string, args: Record<string, unknown>) =>
    callTool(tools, name, args, { ctx: { ...person(), db: throughAiApp(fake.db, { host, grantId }) }, grantId, scopes: SCOPES, app: APP });
}
/** A tool takes idempotencyKey exactly when it adds a money record (ADR 0007 section 6). */
const isAdd = (tool: Tool) => "idempotencyKey" in tool.args.shape;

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

  it("every money tool that is not an add is accounted for, and none of them changes a record made in the app", async () => {
    const { tripId, collectionId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(ton(), expenseForm(tripId));
    const { sideExpenseId } = await recordSideExpense.execute(ton(), { ...expenseForm(tripId), chargedTo: "some", member: [memberIdOf("มิ้นท์")] });
    const edits: Record<string, Record<string, unknown>> = {
      update_collection: collectionUpdate(tripId, collectionId),
      update_pool_expense: poolUpdate(tripId, expenseId),
      update_side_expense: sideUpdate(tripId, sideExpenseId),
    };
    // Not edits of a Collection or an expense: each acts on a Slip or the Settlement by the rule it has in
    // the app, and the consent screen lists them by name. A tool goes here only on the security lead's word.
    const NOT_RECORD_EDITS = ["confirm_slip", "reject_slip", "start_settlement", "mark_transfer_sent"];
    // Under the Itinerary and Members boxes, by name: none of them reads or writes a money record.
    const NO_MONEY_RECORD = [
      "add_itinerary_item",
      "update_itinerary_item",
      "delete_itinerary_item",
      "add_member",
      "remove_member",
      "mark_member_left",
      "bring_back_member",
      "create_invite_link",
      "turn_off_invite_link",
    ];
    // Every tool that writes and is not an add, under any box and whatever its name (approve_, delete_,
    // void_, ...). A new one fails here until it is in `edits` above, with a refusal of its own, or in
    // one of the two lists above by name.
    const notAdds = [...TOOLS].filter(([, tool]) => !tool.hints.readOnlyHint && !isAdd(tool)).map(([name]) => name);
    expect(notAdds.toSorted()).toEqual([...Object.keys(edits), ...NOT_RECORD_EDITS, ...NO_MONEY_RECORD].toSorted());
    const money = () => JSON.stringify(["collections", "collection_amounts", "pool_expenses", "pool_expense_shares", "side_expenses", "side_expense_shares"].map((t) => fake.tables(t)));
    const before = money();
    const claude = connect(ton);
    for (const [name, args] of Object.entries(edits)) expect([name, await claude(name, args)]).toEqual([name, FORBIDDEN]);
    expect(money()).toBe(before);
  });
});

describe("a retried add stores one record", () => {
  /** Refused on a pool Trip, so they have a test of their own. */
  const NO_POOL_ARGS = ["payBack", "hideFromOthers"];
  /** Each add tool: its table, a call, the ID it answers with, and that call with one argument changed at a time. */
  const adds = (tripId: string): Array<[string, string, Record<string, unknown>, string, Array<Record<string, unknown>>]> => {
    const expenseChanges = [{ title: "อุด้ง" }, { amountSatang: 90_100 }, { spentOn: "2026-12-02" }, { categoryId: "drinks" }, { note: "มื้อดึก" }];
    return [
      [
        "record_pool_expense",
        "pool_expenses",
        expense(tripId),
        "expenseId",
        [...expenseChanges, { memberIds: [memberIdOf("กาย")] }, { chargedTo: "some", memberIds: [memberIdOf("กาย"), memberIdOf("มิ้นท์")] }],
      ],
      ["record_side_expense", "side_expenses", sideExpense(tripId), "sideExpenseId", [...expenseChanges, { memberIds: [memberIdOf("กาย")] }, { chargedTo: "all" }]],
      // An Advance is a pool_expenses row with its own kind of key.
      [
        "record_advance",
        "pool_expenses",
        expense(tripId, { title: "ค่าแท็กซี่" }),
        "expenseId",
        [...expenseChanges, { memberIds: [memberIdOf("กาย")] }, { chargedTo: "some", memberIds: [memberIdOf("กาย"), memberIdOf("มิ้นท์")] }],
      ],
      [
        "create_collection",
        "collections",
        collection(tripId),
        "collectionId",
        [{ name: "ค่าเรือ" }, { amountSatang: 60_000 }, { dueDate: "2027-02-02" }, { memberAmountsSatang: { [memberIdOf("กาย")]: 10_000 } }],
      ],
    ];
  };

  it("every tool that takes a key is one of the adds these tests run", async () => {
    const { tripId } = await setup();
    expect([...TOOLS].filter(([, tool]) => isAdd(tool)).map(([name]) => name).toSorted()).toEqual(adds(tripId).map(([name]) => name).toSorted());
  });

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

  it("the same key with another Trip and another amount is a new add: nothing is dropped, and the first record is not the answer", async () => {
    const { tripId } = await setup();
    const { tripId: otherTripId } = await createTrip.execute(ton(), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-05-01", endDate: "2027-05-03" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const claude = connect(ton);
    const idempotencyKey = "expense-0001";
    const inFirstTrip = { ...expense(tripId), idempotencyKey };
    const inOtherTrip = { ...expense(otherTripId, { amountSatang: 45_000 }), idempotencyKey };
    const first = dataOf(await claude("record_pool_expense", inFirstTrip));
    const second = dataOf(await claude("record_pool_expense", inOtherTrip));
    expect(second.expenseId).not.toBe(first.expenseId);
    expect(second.alreadyAdded).toBeUndefined();
    expect(row("pool_expenses", second.expenseId as string)).toMatchObject({ tripId: otherTripId, amountSatang: 45_000 });
    expect(history(second.expenseId as string).map((r) => r.action)).toEqual(["pool_expense_created"]);
    // Each of the two calls, sent again, is still its own one record.
    expect(await claude("record_pool_expense", inFirstTrip)).toEqual({ kind: "ok", data: { expenseId: first.expenseId, alreadyAdded: true } });
    expect(await claude("record_pool_expense", inOtherTrip)).toEqual({ kind: "ok", data: { expenseId: second.expenseId, alreadyAdded: true } });
    expect(fake.tables("pool_expenses")).toHaveLength(2);
    // The Trip alone is enough to make it another call.
    const third = dataOf(await claude("record_pool_expense", { ...expense(otherTripId), idempotencyKey }));
    expect([third.alreadyAdded, fake.tables("pool_expenses").length]).toEqual([undefined, 3]);
    expect(row("pool_expenses", third.expenseId as string)).toMatchObject({ tripId: otherTripId, amountSatang: 90_000 });
  });

  it("the same key with any one argument changed is a new add: every argument of every add tool counts", async () => {
    const { tripId } = await setup();
    let minute = 0;
    for (const [name, table, args, idName, changes] of adds(tripId)) {
      // Every argument but the Trip (the test above) and the key itself is changed below. A new argument fails here until it is.
      const others = Object.keys(TOOLS.get(name)!.args.shape).filter((arg) => arg !== "tripId" && arg !== "idempotencyKey" && !NO_POOL_ARGS.includes(arg));
      expect([name, [...new Set(changes.flatMap(Object.keys))].toSorted()]).toEqual([name, others.toSorted()]);
      const claude = connect(ton);
      const idempotencyKey = key();
      const had = fake.tables(table).length;
      const ids = new Set<string>();
      for (const change of [{}, ...changes]) {
        // A minute apart: one connection adds them all, under its writes a minute.
        at(`2026-12-03T04:${String(minute++).padStart(2, "0")}:00.000Z`);
        const added = dataOf(await claude(name, { ...args, ...change, idempotencyKey }));
        expect([name, change, added.alreadyAdded]).toEqual([name, change, undefined]);
        ids.add(added[idName] as string);
      }
      expect([name, ids.size, fake.tables(table).length - had]).toEqual([name, changes.length + 1, changes.length + 1]);
    }
  });

  it("the same for payBack and hideFromOthers, which only a Trip that collects no money takes (SUC-113)", async () => {
    await setup();
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ภูเก็ต", destination: "Phuket", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HKT", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      moneyMode: "log",
    });
    const mine = fake.tables("members").find((m) => m.tripId === tripId)!.$id;
    await addNameOnlyMember.execute(ton(), { tripId, name: "พี่บี" });
    const bill = (more: Record<string, unknown>) => expense(tripId, { chargedTo: "all", ...more });
    const alone = { chargedTo: "some", memberIds: [mine] };
    const claude = connect(ton);
    const idempotencyKey = key();
    const ids = new Set<unknown>();
    for (const change of [{}, { payBack: true }, { payBack: false }, alone, { ...alone, hideFromOthers: "amount" }]) {
      const added = dataOf(await claude("record_side_expense", { ...bill(change), idempotencyKey }));
      expect([change, added.alreadyAdded]).toEqual([change, undefined]);
      ids.add(added.sideExpenseId);
    }
    expect(ids.size).toBe(5);
    expect(NO_POOL_ARGS.every((arg) => arg in TOOLS.get("record_side_expense")!.args.shape)).toBe(true);
  });

  it("the order the arguments are written in does not matter: the same call written the other way round is still one record", async () => {
    const { tripId } = await setup();
    const claude = connect(ton);
    const idempotencyKey = key();
    const [guyId, mintId] = [memberIdOf("กาย"), memberIdOf("มิ้นท์")];
    const first = dataOf(
      await claude("create_collection", { tripId, name: "ค่ารถ", amountSatang: 50_000, dueDate: "2027-02-01", memberAmountsSatang: { [guyId]: 10_000, [mintId]: 20_000 }, idempotencyKey }),
    );
    const turnedRound = { idempotencyKey, memberAmountsSatang: { [mintId]: 20_000, [guyId]: 10_000 }, dueDate: "2027-02-01", amountSatang: 50_000, name: "ค่ารถ", tripId };
    expect(await claude("create_collection", turnedRound)).toEqual({ kind: "ok", data: { collectionId: first.collectionId, alreadyAdded: true } });
    // setup()'s Collection and this one.
    expect(fake.tables("collections")).toHaveLength(2);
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

describe("inside an AI call, a database handle that names no connection never counts as the app", () => {
  /** A tool whose handler hands the mutation a wrapped handle: the mistake the rule has to survive. */
  const wrapping = (run: (ctx: MutationContext) => Promise<unknown>): ReadonlyMap<string, Tool> =>
    new Map([
      [
        "wrapped",
        defineTool({
          title: "A handler that wraps the database",
          description: "Test only.",
          scope: "trips:money",
          hints: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
          args: z.object({}).strict(),
          handler: async (ctx) => (await run({ ...ctx, db: new Proxy(ctx.db, {}) }), { done: true }),
        }),
      ],
    ]);

  it("an edit through the wrapped handle is refused for a record made in the app, which the same person edits in the app", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordPoolExpense.execute(prae(), expenseForm(tripId));
    const edit = { ...expenseForm(tripId), amount: "1200", expenseId, version: poolVersion(expenseId) };
    const tools = wrapping((ctx) => updatePoolExpense.execute(ctx, edit));
    expect(await connect(prae, "claude.ai", tools)("wrapped", {})).toEqual(FORBIDDEN);
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
    expect(history(expenseId).map((r) => r.action)).toEqual(["pool_expense_created"]);
    // The same wrapped handle outside an AI call is the app's: nothing changes for the app.
    await updatePoolExpense.execute({ ...prae(), db: new Proxy(fake.db, {}) }, edit);
    expect(row("pool_expenses", expenseId).amountSatang).toBe(120_000);
  });

  it("an add through the wrapped handle is refused: no record is stored without its origin", async () => {
    const { tripId } = await setup();
    const tools = wrapping((ctx) => recordPoolExpense.execute(ctx, expenseForm(tripId)));
    expect(await connect(prae, "claude.ai", tools)("wrapped", {})).toEqual(FORBIDDEN);
    expect(fake.tables("pool_expenses")).toEqual([]);
    expect(fake.tables("pool_expense_shares")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });
});

describe("an Advance is under the same rule, before any tool changes one", () => {
  /** A person's context as /api/mcp builds it. No tool edits an Advance, so these call the mutations. */
  const through = (person: Person, host = "claude.ai"): MutationContext => ({ ...person(), db: throughAiApp(fake.db, { host, grantId: randomUUID() }) });
  const seen = (tripId: string, expenseId: string) => ({
    tripId,
    expenseId,
    version: advanceVersionOf(
      row("pool_expenses", expenseId) as unknown as AdvanceRow,
      fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[1],
      [],
    ),
  });
  const change = (tripId: string, expenseId: string) => ({ ...expenseForm(tripId), amount: "1200", ...seen(tripId, expenseId) });
  const refused = (promise: Promise<unknown>) => expect(promise).rejects.toBeInstanceOf(ForbiddenError);

  it("updateAdvance and deleteAdvance: refused for an Advance made in the app, even for its payer, who still does both in the app", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordAdvance.execute(guy(), expenseForm(tripId));
    await refused(updateAdvance.execute(through(guy), change(tripId, expenseId)));
    await refused(deleteAdvance.execute(through(guy), seen(tripId, expenseId)));
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
    expect(history(expenseId).map((r) => r.action)).toEqual(["advance_recorded"]);
    await updateAdvance.execute(guy(), change(tripId, expenseId));
    expect(row("pool_expenses", expenseId).amountSatang).toBe(120_000);
    await deleteAdvance.execute(guy(), seen(tripId, expenseId));
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("updateAdvance and deleteAdvance: through the app that added it, the payer's own; refused through another app", async () => {
    const { tripId } = await setup();
    const { expenseId } = await recordAdvance.execute(through(guy, "claude.ai"), expenseForm(tripId));
    await refused(updateAdvance.execute(through(guy, "chatgpt.com"), change(tripId, expenseId)));
    await refused(deleteAdvance.execute(through(guy, "chatgpt.com"), seen(tripId, expenseId)));
    expect(row("pool_expenses", expenseId).amountSatang).toBe(90_000);
    await updateAdvance.execute(through(guy, "claude.ai"), change(tripId, expenseId));
    expect(row("pool_expenses", expenseId).amountSatang).toBe(120_000);
    await deleteAdvance.execute(through(guy, "claude.ai"), seen(tripId, expenseId));
    expect(fake.tables("pool_expenses")).toEqual([]);
  });

  it("approveAdvance and rejectAdvance: refused through an AI app, for an approver who decides the same Advance in the app", async () => {
    const { tripId } = await setup();
    const { expenseId: madeInApp } = await recordAdvance.execute(guy(), expenseForm(tripId));
    const { expenseId: madeByAi } = await recordAdvance.execute(through(guy), expenseForm(tripId));
    for (const expenseId of [madeInApp, madeByAi]) {
      // Waived, so only the rule stands between the approver and a yes.
      row("pool_expenses", expenseId).receiptWaivedAt = "2026-12-03T03:00:00.000Z";
      for (const approver of [prae]) {
        await refused(approveAdvance.execute(through(approver), seen(tripId, expenseId)));
        await refused(rejectAdvance.execute(through(approver), { ...seen(tripId, expenseId), reason: "ไม่ใช่" }));
      }
      expect(row("pool_expenses", expenseId).advanceStatus).toBe("pending");
    }
    await approveAdvance.execute(prae(), seen(tripId, madeInApp));
    await rejectAdvance.execute(prae(), { ...seen(tripId, madeByAi), reason: "ไม่ใช่" });
    expect([row("pool_expenses", madeInApp).advanceStatus, row("pool_expenses", madeByAi).advanceStatus]).toEqual(["approved", "rejected"]);
    // Once approved, the Trip creator or Money holder edits it in the app; through an AI app, nobody.
    for (const person of [ton, prae, guy]) await refused(updateAdvance.execute(through(person), change(tripId, madeInApp)));
  });
});
