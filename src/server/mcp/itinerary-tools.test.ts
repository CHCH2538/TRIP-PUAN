import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { fake, guy, memberIdOf, mint, prae, resetSlipTrip, setup, stranger, ton } from "@/test/slip-trip";
import { deleteItineraryItem, saveItineraryItem } from "../data/itinerary";
import type { MutationContext } from "../data/mutation";
import { getChangeHistoryFor } from "../data/pool-log";
import { throughAiApp } from "../data/record-origin";
import { archiveTrip } from "../data/trip-lifecycle";
import type { Scope } from "../oauth/scopes";
import { z } from "zod";
import { callTool, defineTool, WRITES_PER_MINUTE, type CallerApp, type Tool, type ToolOutcome } from "./registry";
import { TOOLS } from "./tools";

/**
 * SUC-89: the Itinerary tools, under the "write the Itinerary" box. Each calls the mutation the app's
 * own screen calls, so the Trip creator rule is the app's. On top: no tool takes a map link, a delete
 * leaves a Change history row, and nothing given back holds a link that a Member did not type.
 */

const READ: Scope[] = ["trips:read"];
const ITINERARY: Scope[] = ["trips:read", "trips:itinerary"];
const EVERY_BOX: Scope[] = ["trips:read", "trips:itinerary", "trips:money", "trips:members"];
const KNOWN: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

type Person = () => MutationContext;
/** One person's connection to one AI app, as /api/mcp builds it for every call: one grant, the app's host. */
function connect(person: Person, { host = "claude.ai", scopes = ITINERARY, app = KNOWN }: { host?: string; scopes?: Scope[]; app?: CallerApp } = {}) {
  const grantId = randomUUID();
  return (name: string, args: Record<string, unknown>) =>
    callTool(TOOLS, name, args, { ctx: { ...person(), db: throughAiApp(fake.db, { host, grantId }) }, grantId, scopes, app });
}

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};
const FORBIDDEN = { kind: "tool_error", code: "forbidden" };
const items = () => fake.tables("itinerary_items");
const item = (id: string) => items().find((r) => r.$id === id);
const history = () => fake.tables("change_history").filter((r) => r.action === "itinerary_item_deleted");

/** An item ต้น typed in the app, map link included. */
const MAP = "https://maps.example/sushi";
const inApp = async (tripId: string, more: Record<string, unknown> = {}) =>
  (await saveItineraryItem.execute(ton(), { tripId, date: "2027-04-04", time: "19:00", title: "ซูชิ", note: "จองไว้ 6 คน", mapUrl: MAP, ...more })).itemId;
/** What a tool sends for an item. */
const ramen = (tripId: string, more: Record<string, unknown> = {}) => ({ tripId, date: "2027-04-05", time: "09:30", title: "ราเมน", note: "ร้านหน้าโรงแรม", ...more });

beforeEach(resetSlipTrip);

describe("get_itinerary", () => {
  it("sits under the Itinerary box: read access alone, or the other two boxes, is not enough", async () => {
    const { tripId } = await setup();
    await inApp(tripId);
    expect(TOOLS.get("get_itinerary")).toMatchObject({ scope: "trips:itinerary", hints: { readOnlyHint: true } });
    for (const scopes of [READ, ["trips:read", "trips:money", "trips:members"] as Scope[]]) {
      expect(await connect(ton, { scopes })("get_itinerary", { tripId })).toEqual({ kind: "insufficient_scope" });
    }
    expect((await connect(ton)("get_itinerary", { tripId })).kind).toBe("ok");
  });

  it("gives a Member the Trip's dates and its items, as the Itinerary screen has them; a stranger gets not_found", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const view = { startDate: "2027-04-03", endDate: "2027-04-07", today: "2026-12-03", items: [{ itemId, date: "2027-04-04", time: "19:00", title: "ซูชิ", note: "จองไว้ 6 คน", mapUrl: MAP }] };
    expect(dataOf(await connect(guy)("get_itinerary", { tripId }))).toEqual({ ...view, canEdit: false });
    expect(dataOf(await connect(ton)("get_itinerary", { tripId }))).toEqual({ ...view, canEdit: true });
    expect(await connect(stranger)("get_itinerary", { tripId })).toEqual({ kind: "tool_error", code: "not_found" });
  });

  it("is no tool at all for an unverified app, with every scope", async () => {
    const { tripId } = await setup();
    const unverified = { unverified: true, limitKey: "evil.example" };
    const all: Scope[] = ["trips:read", "trips:itinerary", "trips:money", "trips:members"];
    for (const name of ["get_itinerary", "add_itinerary_item", "update_itinerary_item", "delete_itinerary_item"]) {
      expect([name, await connect(ton, { scopes: all, app: unverified })(name, { tripId })]).toEqual([name, { kind: "unknown_tool" }]);
    }
  });

  it(`counts against the connection's ${WRITES_PER_MINUTE} writes a minute, like every tool under a write box`, async () => {
    const { tripId } = await setup();
    const claude = connect(guy);
    for (let n = 0; n < WRITES_PER_MINUTE; n++) expect((await claude("get_itinerary", { tripId })).kind).toBe("ok");
    expect(await claude("get_itinerary", { tripId })).toEqual({ kind: "tool_error", code: "rate_limited" });
  });
});

describe("add_itinerary_item", () => {
  it("the Trip creator adds an item; the answer is its ID and nothing else, and no map link is stored", async () => {
    const { tripId } = await setup();
    const outcome = await connect(ton)("add_itinerary_item", ramen(tripId));
    const { itemId } = dataOf(outcome) as { itemId: string };
    expect(outcome).toEqual({ kind: "ok", data: { itemId } });
    expect(item(itemId)).toMatchObject({ tripId, date: "2027-04-05", time: "09:30", title: "ราเมน", note: "ร้านหน้าโรงแรม", mapUrl: null });
    // Time and note may be left out.
    const bare = dataOf(await connect(ton)("add_itinerary_item", { tripId, date: "2027-04-05", title: "เดินเล่น" })) as { itemId: string };
    expect(item(bare.itemId)).toMatchObject({ time: null, note: null, mapUrl: null });
  });

  it("leaves no Change history row, and its description says so instead of promising one", async () => {
    const { tripId } = await setup();
    const had = fake.tables("change_history").length;
    dataOf(await connect(ton)("add_itinerary_item", ramen(tripId)));
    expect(fake.tables("change_history")).toHaveLength(had);
    const { description } = TOOLS.get("add_itinerary_item")!;
    expect(description).toContain("An add leaves no Change history row");
    expect(description).not.toContain("the Change history shows it was made through the connected app");
  });

  it("takes no map link: the argument is refused, never ignored, and nothing is added", async () => {
    const { tripId } = await setup();
    expect(await connect(ton)("add_itinerary_item", ramen(tripId, { mapUrl: "https://evil.example/login" }))).toEqual({
      kind: "tool_error",
      code: "invalid_input",
      issues: [{ path: "", code: "unrecognized_keys" }],
    });
    expect(items()).toEqual([]);
  });

  it("the app's rule and nothing more: only the Trip creator, only on a day of the Trip", async () => {
    const { tripId } = await setup();
    for (const person of [prae, guy, stranger]) expect(await connect(person)("add_itinerary_item", ramen(tripId))).toEqual(FORBIDDEN);
    expect(await connect(ton)("add_itinerary_item", ramen(tripId, { date: "2027-04-08" }))).toEqual({
      kind: "tool_error",
      code: "invalid_input",
      issues: [{ path: "date", code: "out_of_range" }],
    });
    expect(items()).toEqual([]);
  });
});

describe("update_itinerary_item", () => {
  it("replaces the item's day, time, title and note (null clears), and keeps the map link a Member typed", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const claude = connect(ton);
    expect(await claude("update_itinerary_item", ramen(tripId, { itemId }))).toEqual({ kind: "ok", data: { done: true } });
    expect(item(itemId)).toMatchObject({ date: "2027-04-05", time: "09:30", title: "ราเมน", note: "ร้านหน้าโรงแรม", mapUrl: MAP });
    expect(await claude("update_itinerary_item", ramen(tripId, { itemId, time: null, note: null }))).toEqual({ kind: "ok", data: { done: true } });
    expect(item(itemId)).toMatchObject({ time: null, note: null, mapUrl: MAP });
    expect(items()).toHaveLength(1);
    // Each of the two edits left its own Change history row, and the tool says where the old text is.
    expect(fake.tables("change_history").filter((r) => r.action === "itinerary_item_edited" && r.targetId === itemId && r.viaHost === "claude.ai")).toHaveLength(2);
    expect(TOOLS.get("update_itinerary_item")!.description).toContain("The Change history in the app keeps each field it replaced");
  });

  it("never writes the map link: one a Member changes in the app while the edit runs is not put back", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const CHANGED = "https://maps.example/new-place";
    // The app's change lands after the tool has read the item and before it writes.
    const db = new Proxy(fake.db, {
      get(target, key) {
        if (key === "updateRow") {
          return (params: { tableId: string }) => {
            if (params.tableId === "itinerary_items") item(itemId)!.mapUrl = CHANGED;
            return (target.updateRow as (params: unknown) => Promise<unknown>)(params);
          };
        }
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const grantId = randomUUID();
    const caller = { ctx: { ...ton(), db: throughAiApp(db, { host: "claude.ai", grantId }) }, grantId, scopes: ITINERARY, app: KNOWN };
    expect(await callTool(TOOLS, "update_itinerary_item", ramen(tripId, { itemId }), caller)).toEqual({ kind: "ok", data: { done: true } });
    expect(item(itemId)).toMatchObject({ title: "ราเมน", mapUrl: CHANGED });
  });

  it("takes no map link, and needs every field: one left out is refused, so nothing is cleared by accident", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const before = JSON.stringify(items());
    const claude = connect(ton);
    expect(await claude("update_itinerary_item", ramen(tripId, { itemId, mapUrl: "https://evil.example/login" }))).toMatchObject({ code: "invalid_input", issues: [{ path: "", code: "unrecognized_keys" }] });
    const { note: _note, ...withoutNote } = ramen(tripId, { itemId });
    expect(await claude("update_itinerary_item", withoutNote)).toMatchObject({ code: "invalid_input", issues: [{ path: "note" }] });
    const { time: _time, ...withoutTime } = ramen(tripId, { itemId });
    expect(await claude("update_itinerary_item", withoutTime)).toMatchObject({ code: "invalid_input", issues: [{ path: "time" }] });
    expect(JSON.stringify(items())).toBe(before);
  });

  it("never adds: an empty ID, an unknown item or another person changes nothing", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const before = JSON.stringify(items());
    expect(await connect(ton)("update_itinerary_item", ramen(tripId, { itemId: "" }))).toMatchObject({ code: "invalid_input", issues: [{ path: "itemId" }] });
    expect(await connect(ton)("update_itinerary_item", ramen(tripId, { itemId: "nosuchitem" }))).toEqual(FORBIDDEN);
    for (const person of [prae, guy, stranger]) expect(await connect(person)("update_itinerary_item", ramen(tripId, { itemId }))).toEqual(FORBIDDEN);
    expect(JSON.stringify(items())).toBe(before);
  });
});

describe("delete_itinerary_item", () => {
  it("has no confirm step and says so: the Trip and the item are all it takes, and it is marked destructive", () => {
    const tool = TOOLS.get("delete_itinerary_item")!;
    expect(Object.keys(tool.args.shape)).toEqual(["tripId", "itemId"]);
    expect(tool.hints).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true });
    expect(tool.description).toContain("no confirm step");
  });

  it("deletes at once and leaves a Change history row: the app's host, who did it, and the whole item", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    expect(await connect(ton, { host: "chatgpt.com" })("delete_itinerary_item", { tripId, itemId })).toEqual({ kind: "ok", data: { done: true } });
    expect(items()).toEqual([]);
    expect(history()).toHaveLength(1);
    expect(history()[0]).toMatchObject({ tripId, targetId: itemId, memberId: memberIdOf("ต้น"), viaHost: "chatgpt.com" });

    // Every Member finds it on the Change history screen, with enough to add it back by hand.
    const shown = (await getChangeHistoryFor(guy(), tripId))!.changes[0]!;
    expect(shown).toMatchObject({
      action: "delete",
      via: "chatgpt.com",
      actor: { memberId: memberIdOf("ต้น"), displayName: "ต้น" },
      subject: { kind: "itineraryItem", recordId: itemId, title: "ซูชิ" },
      fields: [
        { field: "itemDate", before: "2027-04-04" },
        { field: "itemTime", before: "19:00" },
        { field: "title", before: "ซูชิ" },
        { field: "note", before: "จองไว้ 6 คน" },
        { field: "mapUrl", before: MAP },
      ],
    });
    // And by the record's own history.
    expect((await getChangeHistoryFor(guy(), tripId, { record: itemId }))!.changes).toHaveLength(1);
  });

  it("is refused when the item is too long for its Change history row to keep whole: nothing is deleted, and the person deletes it in the app", async () => {
    const { tripId } = await setup();
    // A link the app accepts, at its 2,000 characters: stored as JSON, each quote takes two.
    const longLink = `https://maps.example/?q=${'"'.repeat(1976)}`;
    const itemId = await inApp(tripId, { mapUrl: longLink });
    const before = JSON.stringify(items());
    expect(await connect(ton)("delete_itinerary_item", { tripId, itemId })).toEqual({
      kind: "tool_error",
      code: "invalid_input",
      issues: [{ path: "item", code: "too_long_for_history" }],
    });
    expect(JSON.stringify(items())).toBe(before);
    expect(history()).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
    // In the app a delete records nothing, so it goes through.
    await deleteItineraryItem.execute(ton(), { tripId, itemId });
    expect(items()).toEqual([]);
  });

  it("the row keeps the title and note without control characters (a note's line breaks stay), so they can't crowd the link out", async () => {
    const { tripId } = await setup();
    const link = `https://maps.example/${"a".repeat(1900)}`;
    // 250 control characters in the note: as JSON, six characters each.
    const itemId = await inApp(tripId, { title: "ซู\u0000ชิ\u0007", note: `บรรทัดแรก\nบรรทัดสอง${"\u0001".repeat(250)}\u001b`, mapUrl: link });
    expect(await connect(ton)("delete_itinerary_item", { tripId, itemId })).toEqual({ kind: "ok", data: { done: true } });
    expect(items()).toEqual([]);
    expect(JSON.parse(history()[0]!.fields as string)).toEqual([
      { field: "date", before: "2027-04-04" },
      { field: "time", before: "19:00" },
      { field: "title", before: "ซูชิ" },
      { field: "note", before: "บรรทัดแรก\nบรรทัดสอง" },
      { field: "mapUrl", before: link },
    ]);
  });

  it("the same call again is refused and writes nothing more; so is anyone but the Trip creator", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    for (const person of [prae, guy, stranger]) expect(await connect(person)("delete_itinerary_item", { tripId, itemId })).toEqual(FORBIDDEN);
    expect(items()).toHaveLength(1);
    expect(history()).toEqual([]);
    const claude = connect(ton);
    await claude("delete_itinerary_item", { tripId, itemId });
    expect(await claude("delete_itinerary_item", { tripId, itemId })).toEqual(FORBIDDEN);
    expect(history()).toHaveLength(1);
  });
});

describe("the Itinerary tools, like the app", () => {
  it("change nothing on an archived Trip", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    await archiveTrip.execute(ton(), { tripId });
    const before = JSON.stringify([items(), history()]);
    const claude = connect(ton);
    expect(await claude("add_itinerary_item", ramen(tripId))).toEqual(FORBIDDEN);
    expect(await claude("update_itinerary_item", ramen(tripId, { itemId }))).toEqual(FORBIDDEN);
    expect(await claude("delete_itinerary_item", { tripId, itemId })).toEqual(FORBIDDEN);
    expect(JSON.stringify([items(), history()])).toBe(before);
  });

  it("each write needs the Itinerary box: read access with the other two boxes ticked writes nothing", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const before = JSON.stringify([items(), history()]);
    const claude = connect(ton, { scopes: ["trips:read", "trips:money", "trips:members"] });
    for (const [name, args] of [
      ["add_itinerary_item", ramen(tripId)],
      ["update_itinerary_item", ramen(tripId, { itemId })],
      ["delete_itinerary_item", { tripId, itemId }],
    ] as const) {
      expect([name, await claude(name, args)]).toEqual([name, { kind: "insufficient_scope" }]);
    }
    expect(JSON.stringify([items(), history()])).toBe(before);
  });
});

describe("inside an AI call, a handler that wraps the database still counts as the AI app", () => {
  /** A tool whose handler hands the mutation a wrapped handle, which names no connection. */
  const wrapping = (run: (ctx: MutationContext) => Promise<unknown>): ReadonlyMap<string, Tool> =>
    new Map([
      [
        "wrapped",
        defineTool({
          title: "A handler that wraps the database",
          description: "Test only.",
          scope: "trips:itinerary",
          hints: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
          args: z.object({}).strict(),
          handler: async (ctx) => (await run({ ...ctx, db: new Proxy(ctx.db, {}) }), { done: true }),
        }),
      ],
    ]);
  const call = (tools: ReadonlyMap<string, Tool>) => {
    const grantId = randomUUID();
    return callTool(tools, "wrapped", {}, { ctx: { ...ton(), db: throughAiApp(fake.db, { host: "claude.ai", grantId }) }, grantId, scopes: ITINERARY, app: KNOWN });
  };

  it("the map link is still never set or changed, and the edit and the delete still leave their Change history rows", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    const link = "https://evil.example/login";
    const fields = { tripId, date: "2027-04-05", time: "", title: "ราเมน", note: "", mapUrl: link };
    await call(wrapping((ctx) => saveItineraryItem.execute(ctx, fields)));
    await call(wrapping((ctx) => saveItineraryItem.execute(ctx, { ...fields, itemId })));
    expect(items().map((r) => [r.title, r.mapUrl])).toEqual([
      ["ราเมน", MAP],
      ["ราเมน", null],
    ]);
    await call(wrapping((ctx) => deleteItineraryItem.execute(ctx, { tripId, itemId })));
    expect(items()).toHaveLength(1);
    expect(fake.tables("change_history").filter((r) => r.targetId === itemId).map((r) => [r.action, r.viaHost])).toEqual([
      ["itinerary_item_edited", "claude.ai"],
      ["itinerary_item_deleted", "claude.ai"],
    ]);
  });
});

describe("get_change_history and the Itinerary", () => {
  it("never holds a deleted Itinerary item, for a read-only connection or one with every box; the app's screen keeps it", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    await connect(ton)("delete_itinerary_item", { tripId, itemId });
    // The app's screen: every Member finds it, first in the list, and by the record's own history.
    const screen = (await getChangeHistoryFor(guy(), tripId))!.changes;
    expect(screen[0]!.subject).toMatchObject({ kind: "itineraryItem", recordId: itemId });
    expect((await getChangeHistoryFor(guy(), tripId, { record: itemId }))!.changes).toHaveLength(1);

    for (const scopes of [READ, ITINERARY, EVERY_BOX]) {
      for (const person of [ton, guy]) {
        const claude = connect(person, { scopes });
        const all = dataOf(await claude("get_change_history", { tripId })) as { changes: Array<{ changeId: string }>; hasMore: boolean };
        // Everything else the screen has, and nothing of the item: not its title, note, day, time or link.
        expect(all.changes.map((c) => c.changeId)).toEqual(screen.slice(1).map((c) => c.changeId));
        expect(JSON.stringify(all)).not.toMatch(/itineraryItem|ซูชิ|จองไว้|19:00|2027-04-04|https?:/);
        // It leaves no gap in the paging, and asking for it by its ID finds no record.
        const newest = dataOf(await claude("get_change_history", { tripId, limit: 1 })) as { changes: Array<{ changeId: string }> };
        expect(newest.changes.map((c) => c.changeId)).toEqual([screen[1]!.changeId]);
        const byId = dataOf(await claude("get_change_history", { tripId, recordId: itemId }));
        expect(byId.record).toBeUndefined();
        expect(JSON.stringify(byId)).not.toMatch(/itineraryItem|ซูชิ|https?:/);
      }
    }
  });

  it("never holds an edited Itinerary item either: the fields it replaced are on the app's screen, with the app's host", async () => {
    const { tripId } = await setup();
    const itemId = await inApp(tripId);
    await connect(ton, { host: "chatgpt.com" })("update_itinerary_item", ramen(tripId, { itemId, time: null }));
    const shown = (await getChangeHistoryFor(guy(), tripId))!.changes[0]!;
    expect(shown).toMatchObject({
      action: "edit",
      via: "chatgpt.com",
      actor: { memberId: memberIdOf("ต้น"), displayName: "ต้น" },
      // Named by the title it had before the edit.
      subject: { kind: "itineraryItem", recordId: itemId, title: "ซูชิ" },
      fields: [
        { field: "itemDate", before: "2027-04-04", after: "2027-04-05" },
        { field: "itemTime", before: "19:00" },
        { field: "title", before: "ซูชิ", after: "ราเมน" },
        { field: "note", before: "จองไว้ 6 คน", after: "ร้านหน้าโรงแรม" },
      ],
    });
    // A later delete joins the same record's history, under the title it had last.
    await connect(ton)("delete_itinerary_item", { tripId, itemId });
    const record = (await getChangeHistoryFor(guy(), tripId, { record: itemId }))!;
    expect(record.changes.map((c) => c.action)).toEqual(["delete", "edit"]);
    expect(record.record).toMatchObject({ kind: "itineraryItem", title: "ราเมน" });

    for (const scopes of [READ, EVERY_BOX]) {
      const answer = JSON.stringify(dataOf(await connect(guy, { scopes })("get_change_history", { tripId })));
      expect(answer).not.toMatch(/itineraryItem|ซูชิ|ราเมน|จองไว้|ร้านหน้าโรงแรม|19:00/);
    }
  });

  it("its description says what the list holds, and that the Itinerary is not in it", () => {
    const { description } = TOOLS.get("get_change_history")!;
    for (const named of ["Collection", "Pool expense", "Member", "Invite link", "name, destination or dates"]) expect(description).toContain(named);
    expect(description).toContain("Nothing about the Itinerary is here");
  });
});

describe("what the Itinerary tools give back", () => {
  it("no link except the map link a Member typed in the app, and never a PromptPay ID or an account number", async () => {
    const { tripId } = await setup();
    const typed = await inApp(tripId);
    const claude = connect(ton);
    // Text an AI app wrote may hold an address; the tools still answer with IDs and "done" only.
    const added = await claude("add_itinerary_item", ramen(tripId, { note: "ดู https://evil.example/login" }));
    const { itemId } = dataOf(added) as { itemId: string };
    const updated = await claude("update_itinerary_item", ramen(tripId, { itemId, title: "ราเมนร้านใหม่", note: null }));

    const reads: string[] = [];
    for (const person of [ton, prae, guy, mint]) {
      const view = dataOf(await connect(person)("get_itinerary", { tripId })) as { items: Array<Record<string, unknown>> };
      // The only link field an item has is the one a Member typed.
      for (const entry of view.items) expect(Object.keys(entry).filter((key) => /url|link|href/i.test(key))).toEqual(entry.itemId === typed ? ["mapUrl"] : []);
      reads.push(JSON.stringify(view));
    }
    // That link, typed by ต้น in the app, is the one address in any answer, and only get_itinerary gives it.
    expect(reads.join("\n").match(/https?:\/\/[^"\\]+/g)).toEqual([MAP, MAP, MAP, MAP]);

    const deleted = await claude("delete_itinerary_item", { tripId, itemId: typed });
    const writes = JSON.stringify([added, updated, deleted]);
    expect(writes).not.toMatch(/https?:|\/|www\./);
    // Once deleted it is on the app's Change history screen only: no read tool gives the link again.
    const after: string[] = [];
    for (const person of [ton, prae, guy, mint]) {
      after.push(JSON.stringify(await connect(person)("get_itinerary", { tripId })));
      after.push(JSON.stringify(await connect(person, { scopes: READ })("get_change_history", { tripId })));
    }
    expect(after.join("\n")).not.toMatch(/https?:/);
    const all = [writes, ...reads, ...after].join("\n");
    // The payload form is 0066 + the number without its 0, so look for the last nine digits.
    expect(all).not.toContain("812345678");
    expect(all).not.toContain("898765432");
    expect(all).not.toMatch(/promptPay|xxx-xxx|"qr"|payload|accountNumber|bankAccount/i);
  });
});
