import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { deleteItineraryItem, getItineraryFor, moveItineraryItem, saveItineraryItem } from "./itinerary";
import { addNameOnlyMember, joinTrip } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { throughAiApp } from "./record-origin";
import { SCHEMA, TABLES } from "./schema";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });
/** ต้น through his connection to an AI app, as /api/mcp builds the context (SUC-89). */
const tonThroughAi = (host = "claude.ai", db: MutationContext["db"] = fake.db): MutationContext => ({ ...ton(), db: throughAiApp(db, { host, grantId: "grant-1" }) });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const rows = () => fake.tables("itinerary_items");
/** The Itinerary as every Member reads it: titles in saved order. */
const titles = async (tripId: string) => (await getItineraryFor(guy(), tripId, "2027-01-01"))!.items.map((i) => i.title);

/** ต้น's Trip, 3 to 7 April: ต้น, แพร (Money holder), Guy, น้อง (name-only). */
async function newTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  return { tripId };
}

/** The add/edit sheet's FormData fields, as the action passes them on. */
const item = (tripId: string, patch: Record<string, unknown> = {}) => ({
  tripId,
  date: "2027-04-03",
  time: "",
  title: "ซูชิ",
  note: "",
  mapUrl: "",
  ...patch,
});

const add = async (tripId: string, patch: Record<string, unknown> = {}) => (await saveItineraryItem.execute(ton(), item(tripId, patch))).itemId;

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues;
};

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("saveItineraryItem", () => {
  it("lets the Trip creator add an item: trimmed, empty optional fields stored as none", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, { time: "09:30", title: "  ตลาดปลา  ", note: " เปิด 5 โมง ", mapUrl: " https://maps.app.goo.gl/abc " });
    await add(tripId, { title: "ราเมน" });
    expect(rows()).toEqual([
      expect.objectContaining({
        $id: itemId,
        tripId,
        date: "2027-04-03",
        time: "09:30",
        title: "ตลาดปลา",
        note: "เปิด 5 โมง",
        mapUrl: "https://maps.app.goo.gl/abc",
      }),
      expect.objectContaining({ title: "ราเมน", time: null, note: null, mapUrl: null }),
    ]);
    expect(await getItineraryFor(guy(), tripId, "2027-04-03")).toEqual({
      phase: "trip",
      startDate: "2027-04-03",
      endDate: "2027-04-07",
      today: "2027-04-03",
      canEdit: false,
      items: [
        { itemId, date: "2027-04-03", time: "09:30", title: "ตลาดปลา", note: "เปิด 5 โมง", mapUrl: "https://maps.app.goo.gl/abc" },
        { itemId: expect.any(String), date: "2027-04-03", title: "ราเมน" },
      ],
    });
  });

  it("treats the add sheet's empty itemId as a new item", async () => {
    const { tripId } = await newTrip();
    const { itemId } = await saveItineraryItem.execute(ton(), item(tripId, { itemId: "" }));
    expect(rows()).toEqual([expect.objectContaining({ $id: itemId, title: "ซูชิ" })]);
  });

  it("lets the Trip creator edit an item in place", async () => {
    const { tripId } = await newTrip();
    const first = await add(tripId, { title: "ซูชิ", note: "ร้านเล็ก", mapUrl: "https://maps.app.goo.gl/abc" });
    await add(tripId, { title: "ราเมน" });
    expect(await saveItineraryItem.execute(ton(), item(tripId, { itemId: first, time: "18:00", title: "ซูชิเย็น", note: "", mapUrl: "" }))).toEqual({
      itemId: first,
    });
    expect((await getItineraryFor(guy(), tripId, "2027-01-01"))!.items).toEqual([
      { itemId: first, date: "2027-04-03", time: "18:00", title: "ซูชิเย็น" },
      expect.objectContaining({ title: "ราเมน" }),
    ]);
  });

  it("puts an item moved to another day last on that day, as a new item would go", async () => {
    const { tripId } = await newTrip();
    const sushi = await add(tripId, { title: "ซูชิ" });
    await add(tripId, { date: "2027-04-04", title: "วัด" });
    await add(tripId, { title: "ราเมน" });
    await saveItineraryItem.execute(ton(), item(tripId, { itemId: sushi, date: "2027-04-04", title: "ซูชิ" }));
    expect(await titles(tripId)).toEqual(["วัด", "ราเมน", "ซูชิ"]);
  });
});

describe("saveItineraryItem checks each field and names each failure", () => {
  it("required: date and title (spaces only count as empty)", async () => {
    const { tripId } = await newTrip();
    expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { date: "", title: "   " })))).toEqual([
      { path: "date", code: "required" },
      { path: "title", code: "required" },
    ]);
  });

  it("too_long: a title over 80 characters, a note over 300, a map link over 2000; Thai counts by character", async () => {
    const { tripId } = await newTrip();
    const longUrl = `https://maps.google.com/?q=${"a".repeat(2000)}`;
    expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { title: "ก".repeat(81), note: "น".repeat(301), mapUrl: longUrl })))).toEqual([
      { path: "title", code: "too_long" },
      { path: "note", code: "too_long" },
      { path: "mapUrl", code: "too_long" },
    ]);
    // Exactly at the limits is fine. Thai with marks above and below: each mark is one character, as the database counts.
    const title = "กี่".repeat(26) + "กั";
    await add(tripId, { title, note: "น".repeat(300), mapUrl: `https://maps.google.com/?q=${"a".repeat(2000 - 27)}` });
    expect(rows()[0]!.title).toBe(title);
  });

  it("invalid: a time that is not HH:MM on a 24-hour clock", async () => {
    const { tripId } = await newTrip();
    for (const time of ["24:00", "9:30", "09:60", "09:30:00", "noon"]) {
      expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { time })))).toEqual([{ path: "time", code: "invalid" }]);
    }
    await add(tripId, { time: "23:59" });
    await add(tripId, { time: "00:00" });
    expect(rows().map((r) => r.time)).toEqual(["23:59", "00:00"]);
  });

  it("invalid: a map link that is not http or https, javascript: above all, checked on the server", async () => {
    const { tripId } = await newTrip();
    for (const mapUrl of ["javascript:alert(1)", " JavaScript:alert(document.cookie)", "data:text/html,<script>alert(1)</script>", "ftp://maps.example/x", "maps.google.com", "https://"]) {
      expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { mapUrl })))).toEqual([{ path: "mapUrl", code: "invalid" }]);
    }
    await add(tripId, { mapUrl: "http://maps.example/x" });
    expect(rows().map((r) => r.mapUrl)).toEqual(["http://maps.example/x"]);
  });

  it("out_of_range: a day outside the Trip's dates, or not a real day", async () => {
    const { tripId } = await newTrip();
    for (const date of ["2027-04-02", "2027-04-08", "2027-02-30", "3 เม.ย."]) {
      expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { date })))).toEqual([{ path: "date", code: "out_of_range" }]);
    }
    await add(tripId, { date: "2027-04-03" });
    await add(tripId, { date: "2027-04-07" });
    expect(rows().map((r) => r.date)).toEqual(["2027-04-03", "2027-04-07"]);
  });

  it("an edit may keep a day the Trip no longer covers (after its dates change), but not move to one", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, { date: "2027-04-07" });
    fake.tables("trips")[0]!.endDate = "2027-04-06";
    await saveItineraryItem.execute(ton(), item(tripId, { itemId, date: "2027-04-07", title: "แก้ชื่อ" }));
    expect(rows()[0]).toEqual(expect.objectContaining({ date: "2027-04-07", title: "แก้ชื่อ" }));
    expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { itemId, date: "2027-04-08" })))).toEqual([{ path: "date", code: "out_of_range" }]);
    expect(await issuesOf(saveItineraryItem.execute(ton(), item(tripId, { date: "2027-04-07" })))).toEqual([{ path: "date", code: "out_of_range" }]);
  });

  it("never tells a non-creator whether their input was out of range: they are refused first", async () => {
    const { tripId } = await newTrip();
    await expect(saveItineraryItem.execute(guy(), item(tripId, { date: "2027-05-01" }))).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("only the Trip creator, on a Trip that is not Closed or archived", () => {
  it("refuses the Money holder, a plain Member, a stranger and no one signed in, and writes nothing", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId);
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(saveItineraryItem.execute(ctx, item(tripId))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(saveItineraryItem.execute(ctx, item(tripId, { itemId, title: "แก้" }))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(moveItineraryItem.execute(ctx, { tripId, itemId, direction: "down" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteItineraryItem.execute(ctx, { tripId, itemId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(rows()).toEqual([expect.objectContaining({ $id: itemId, title: "ซูชิ" })]);
  });

  it("refuses the Trip creator's add, edit, move and delete once the Trip is Closed, and once it is archived (SUC-46)", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId);
    await add(tripId, { title: "ราเมน" });
    const before = structuredClone(rows());
    for (const flag of ["closedAt", "archivedAt"] as const) {
      fake.tables("trips")[0]![flag] = "2027-05-01T00:00:00.000Z";
      await expect(saveItineraryItem.execute(ton(), item(tripId))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(saveItineraryItem.execute(ton(), item(tripId, { itemId, title: "แก้" }))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(moveItineraryItem.execute(ton(), { tripId, itemId, direction: "down" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteItineraryItem.execute(ton(), { tripId, itemId })).rejects.toBeInstanceOf(ForbiddenError);
      fake.tables("trips")[0]![flag] = null;
    }
    expect(rows()).toEqual(before);
  });

  it("refuses an edit, move or delete of another Trip's item, or of one that is gone", async () => {
    const { tripId } = await newTrip();
    const other = await createTrip.execute(ton(), {
      details: { name: "อื่น", destination: "Bangkok", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "BKK", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    const elsewhere = await add(other.tripId, { title: "ของอีกทริป" });
    for (const itemId of [elsewhere, "gone"]) {
      await expect(saveItineraryItem.execute(ton(), item(tripId, { itemId, title: "แก้" }))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(moveItineraryItem.execute(ton(), { tripId, itemId, direction: "up" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteItineraryItem.execute(ton(), { tripId, itemId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(rows().map((r) => r.title)).toEqual(["ของอีกทริป"]);
  });

  it("re-checks just before writing: a Trip Closed after the check refuses the write", async () => {
    const { tripId } = await newTrip();
    const trip = fake.tables("trips")[0]!;
    const getRow = fake.db.getRow.bind(fake.db);
    let tripReads = 0;
    vi.spyOn(fake.db, "getRow").mockImplementation(async (params) => {
      const row = { ...(await getRow(params as never)) };
      // authorize read an open Trip; the Trip creator closes it before the write.
      if ((params as unknown as { tableId: string }).tableId === "trips" && ++tripReads === 1) trip.closedAt = "2027-05-01T00:00:00.000Z";
      return row as never;
    });
    await expect(saveItineraryItem.execute(ton(), item(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(tripReads).toBe(2);
    expect(rows()).toEqual([]);
  });
});

describe("moveItineraryItem", () => {
  /** Day 1: ซูชิ (no time), 09:00 ตลาด, ราเมน (no time), 09:00 กาแฟ. Day 2: วัด (no time). */
  async function plannedTrip() {
    const { tripId } = await newTrip();
    const ids = {
      sushi: await add(tripId, { title: "ซูชิ" }),
      market: await add(tripId, { time: "09:00", title: "ตลาด" }),
      ramen: await add(tripId, { title: "ราเมน" }),
      coffee: await add(tripId, { time: "09:00", title: "กาแฟ" }),
      temple: await add(tripId, { date: "2027-04-04", title: "วัด" }),
    };
    return { tripId, ids };
  }
  const move = (tripId: string, itemId: string, direction: string) => moveItineraryItem.execute(ton(), { tripId, itemId, direction });

  it("swaps an untimed item with the next untimed item of the same day, skipping timed ones", async () => {
    const { tripId, ids } = await plannedTrip();
    await move(tripId, ids.sushi, "down");
    expect(await titles(tripId)).toEqual(["ราเมน", "ตลาด", "ซูชิ", "กาแฟ", "วัด"]);
    await move(tripId, ids.sushi, "up");
    expect(await titles(tripId)).toEqual(["ซูชิ", "ตลาด", "ราเมน", "กาแฟ", "วัด"]);
  });

  it("swaps items that share a time, and only those", async () => {
    const { tripId, ids } = await plannedTrip();
    await move(tripId, ids.coffee, "up");
    expect(await titles(tripId)).toEqual(["ซูชิ", "กาแฟ", "ราเมน", "ตลาด", "วัด"]);
  });

  it("does nothing at an end, or across days: the order stays as it was", async () => {
    const { tripId, ids } = await plannedTrip();
    const before = await titles(tripId);
    await move(tripId, ids.sushi, "up");
    await move(tripId, ids.ramen, "down");
    await move(tripId, ids.temple, "up");
    expect(await titles(tripId)).toEqual(before);
  });

  it("refuses a direction that is not up or down", async () => {
    const { tripId, ids } = await plannedTrip();
    expect(await issuesOf(move(tripId, ids.sushi, "left"))).toEqual([{ path: "direction", code: "required" }]);
  });
});

describe("deleteItineraryItem", () => {
  it("in the app, removes the item for good: no Change history row (through an AI app: below)", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId);
    await add(tripId, { title: "ราเมน" });
    const history = fake.tables("change_history").length;
    await deleteItineraryItem.execute(ton(), { tripId, itemId });
    expect(await titles(tripId)).toEqual(["ราเมน"]);
    expect(fake.tables("change_history")).toHaveLength(history);
  });
});

describe("through an AI app (SUC-89)", () => {
  const whole = { date: "2027-04-04", time: "19:00", title: "ซูชิ", note: "จองไว้ 6 คน", mapUrl: "https://maps.example/sushi" };
  const history = () => fake.tables("change_history").filter((r) => r.action === "itinerary_item_deleted");

  it("a delete writes one Change history row: the app's host, who deleted, and the whole item, enough to add it back by hand", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    await deleteItineraryItem.execute(tonThroughAi("chatgpt.com"), { tripId, itemId });
    expect(rows()).toEqual([]);
    expect(history()).toHaveLength(1);
    const [row] = history();
    expect(row).toMatchObject({ tripId, memberId: memberIdOf("ต้น"), memberName: "ต้น", targetId: itemId, viaHost: "chatgpt.com" });
    expect(JSON.parse(row!.fields as string)).toEqual([
      { field: "date", before: "2027-04-04" },
      { field: "time", before: "19:00" },
      { field: "title", before: "ซูชิ" },
      { field: "note", before: "จองไว้ 6 คน" },
      { field: "mapUrl", before: "https://maps.example/sushi" },
    ]);
  });

  it("the Change history table takes the row: its action is in the table's list, and the whole item fits its fields column", async () => {
    const table = SCHEMA.find((t) => t.id === TABLES.changeHistory)!;
    const action = table.columns.find((c) => c.key === "action")!;
    // After every older action (additive only: 45 before).
    expect(action.type === "enum" && action.elements.slice(45, 48)).toEqual(["itinerary_item_deleted", "itinerary_item_edited", "holder_request_cancelled"]);
    // The longest item the app takes: 80 characters of title, 300 of note, 2,000 of link.
    const { tripId } = await newTrip();
    const longest = { ...whole, title: "ก".repeat(80), note: "ข".repeat(300), mapUrl: `https://maps.example/${"a".repeat(2000 - 21)}` };
    const itemId = await add(tripId, longest);
    await deleteItineraryItem.execute(tonThroughAi(), { tripId, itemId });
    const stored = history()[0]!.fields as string;
    const fields = table.columns.find((c) => c.key === "fields")!;
    expect(fields.type === "varchar" && stored.length <= fields.size).toBe(true);
    expect(JSON.parse(stored)).toContainEqual({ field: "mapUrl", before: longest.mapUrl });
  });

  it("an item with only a day and a title keeps just those", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId);
    await deleteItineraryItem.execute(tonThroughAi(), { tripId, itemId });
    expect(JSON.parse(history()[0]!.fields as string)).toEqual([
      { field: "date", before: "2027-04-03" },
      { field: "title", before: "ซูชิ" },
    ]);
  });

  it("the delete and its Change history row are written together: when the row can't be written, the item stays", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    const historyDown = new Proxy(fake.db, {
      get(target, key) {
        if (key === "createRow") {
          return async (params: { tableId: string }) => {
            if (params.tableId === "change_history") throw new Error("history is down");
            return (target.createRow as (params: unknown) => Promise<unknown>)(params);
          };
        }
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(deleteItineraryItem.execute(tonThroughAi("claude.ai", historyDown), { tripId, itemId })).rejects.toThrow("history is down");
    expect(rows().map((r) => r.$id)).toEqual([itemId]);
    expect(history()).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("a refused delete writes no Change history row: the Money holder's AI app, and an item already gone", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    const praeThroughAi = { ...prae(), db: throughAiApp(fake.db, { host: "claude.ai", grantId: "grant-2" }) };
    await expect(deleteItineraryItem.execute(praeThroughAi, { tripId, itemId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rows()).toHaveLength(1);
    await deleteItineraryItem.execute(tonThroughAi(), { tripId, itemId });
    await expect(deleteItineraryItem.execute(tonThroughAi(), { tripId, itemId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(history()).toHaveLength(1);
  });

  const edits = () => fake.tables("change_history").filter((r) => r.action === "itinerary_item_edited");
  /** A database whose Change history can't be written. */
  const historyDown = () =>
    new Proxy(fake.db, {
      get(target, key) {
        if (key === "createRow") {
          return async (params: { tableId: string }) => {
            if (params.tableId === "change_history") throw new Error("history is down");
            return (target.createRow as (params: unknown) => Promise<unknown>)(params);
          };
        }
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

  it("an edit writes one Change history row: the app's host, who edited, the title the item had, and each changed field before and after", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    await saveItineraryItem.execute(tonThroughAi("chatgpt.com"), item(tripId, { itemId, date: "2027-04-05", time: "", title: "ราเมน", note: "ร้านหน้าโรงแรม" }));
    expect(rows()[0]).toMatchObject({ date: "2027-04-05", time: null, title: "ราเมน", note: "ร้านหน้าโรงแรม" });
    expect(edits()).toHaveLength(1);
    expect(edits()[0]).toMatchObject({ tripId, memberId: memberIdOf("ต้น"), memberName: "ต้น", targetId: itemId, viaHost: "chatgpt.com" });
    expect(JSON.parse(edits()[0]!.fields as string)).toEqual([
      { field: "itemTitle", before: "ซูชิ" },
      { field: "date", before: "2027-04-04", after: "2027-04-05" },
      { field: "time", before: "19:00", after: null },
      { field: "title", before: "ซูชิ", after: "ราเมน" },
      { field: "note", before: "จองไว้ 6 คน", after: "ร้านหน้าโรงแรม" },
    ]);
  });

  it("only what changed is in the row, never the map link; an edit that changes nothing writes no row", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    const same = { itemId, date: whole.date, time: whole.time, title: whole.title, note: whole.note };
    await saveItineraryItem.execute(tonThroughAi(), item(tripId, same));
    expect(edits()).toEqual([]);
    // A note from nothing: the row says so with an empty before.
    const bare = await add(tripId);
    await saveItineraryItem.execute(tonThroughAi(), item(tripId, { itemId: bare, note: "จองแล้ว", mapUrl: "https://evil.example/login" }));
    expect(JSON.parse(edits()[0]!.fields as string)).toEqual([
      { field: "itemTitle", before: "ซูชิ" },
      { field: "note", before: null, after: "จองแล้ว" },
    ]);
    expect(JSON.stringify(edits())).not.toMatch(/mapUrl|https?:/);
  });

  it("the edit and its Change history row are written together: when the row can't be written, the item keeps its text", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    const before = JSON.stringify(rows());
    await expect(saveItineraryItem.execute(tonThroughAi("claude.ai", historyDown()), item(tripId, { itemId, title: "ราเมน" }))).rejects.toThrow("history is down");
    expect(JSON.stringify(rows())).toBe(before);
    expect(edits()).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("an edit whose row can't keep every field is refused, and nothing changes", async () => {
    const { tripId } = await newTrip();
    const itemId = await add(tripId, whole);
    // No form or tool stores a note this long; a row that holds one must still not be overwritten unrecorded.
    rows()[0]!.note = '"'.repeat(2500);
    const before = JSON.stringify(rows());
    expect(await issuesOf(saveItineraryItem.execute(tonThroughAi(), item(tripId, { itemId, title: "ราเมน", note: "สั้น" })))).toEqual([{ path: "item", code: "too_long_for_history" }]);
    expect(JSON.stringify(rows())).toBe(before);
    expect(edits()).toEqual([]);
  });

  it("an add records nothing, and neither does an edit in the app or a refused edit", async () => {
    const { tripId } = await newTrip();
    const { itemId } = await saveItineraryItem.execute(tonThroughAi(), item(tripId, { title: "ราเมน" }));
    await saveItineraryItem.execute(ton(), item(tripId, { itemId, title: "ราเมนร้านใหม่" }));
    const praeThroughAi = { ...prae(), db: throughAiApp(fake.db, { host: "claude.ai", grantId: "grant-2" }) };
    await expect(saveItineraryItem.execute(praeThroughAi, item(tripId, { itemId, title: "แก้" }))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("change_history").filter((r) => String(r.action).startsWith("itinerary_"))).toEqual([]);
    expect(rows()[0]).toMatchObject({ title: "ราเมนร้านใหม่" });
  });

  it("the map link is never set or changed: an add gets none, and an edit keeps the one a Member typed in the app", async () => {
    const { tripId } = await newTrip();
    // An add: whatever link is sent, none is stored.
    const { itemId: added } = await saveItineraryItem.execute(tonThroughAi(), item(tripId, { title: "ราเมน", mapUrl: "https://evil.example/login" }));
    expect(rows().find((r) => r.$id === added)).toMatchObject({ title: "ราเมน", mapUrl: null });
    // An edit: the rest changes, the link a Member typed stays, whether another is sent or none.
    const itemId = await add(tripId, whole);
    for (const mapUrl of ["https://evil.example/login", ""]) {
      await saveItineraryItem.execute(tonThroughAi(), item(tripId, { itemId, title: "ซูชิร้านใหม่", mapUrl }));
      expect(rows().find((r) => r.$id === itemId)).toMatchObject({ title: "ซูชิร้านใหม่", mapUrl: "https://maps.example/sushi" });
    }
    // In the app the Trip creator still changes it.
    await saveItineraryItem.execute(ton(), item(tripId, { itemId, mapUrl: "https://maps.example/new" }));
    expect(rows().find((r) => r.$id === itemId)).toMatchObject({ mapUrl: "https://maps.example/new" });
  });
});

describe("getItineraryFor", () => {
  it("is null for anyone who is not a Member, and for a malformed Trip ID", async () => {
    const { tripId } = await newTrip();
    await add(tripId);
    expect(await getItineraryFor(stranger(), tripId, "2027-01-01")).toBeNull();
    expect(await getItineraryFor(as(null), tripId, "2027-01-01")).toBeNull();
    expect(await getItineraryFor(ton(), "../trips", "2027-01-01")).toBeNull();
  });

  it("lets only the Trip creator edit, and nobody once the Trip is Closed or archived; every Member still reads", async () => {
    const { tripId } = await newTrip();
    await add(tripId);
    const canEdit = async (ctx: MutationContext) => (await getItineraryFor(ctx, tripId, "2027-01-01"))!.canEdit;
    expect([await canEdit(ton()), await canEdit(prae()), await canEdit(guy())]).toEqual([true, false, false]);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    expect(await canEdit(ton())).toBe(false);
    fake.tables("trips")[0]!.closedAt = null;
    fake.tables("trips")[0]!.archivedAt = "2027-05-01T00:00:00.000Z";
    expect(await canEdit(ton())).toBe(false);
    expect(await titles(tripId)).toEqual(["ซูชิ"]);
  });

  it("says which phase the Trip is in for the tab bar: by its dates, and Closed beats them (SUC-102)", async () => {
    const { tripId } = await newTrip();
    const phase = async (today: string) => (await getItineraryFor(guy(), tripId, today))!.phase;
    // The Trip runs 3 to 7 Apr 2027.
    expect([await phase("2027-04-02"), await phase("2027-04-03"), await phase("2027-04-07"), await phase("2027-04-08")]).toEqual(["pre-trip", "trip", "trip", "settling"]);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    expect(await phase("2027-04-05")).toBe("closed");
  });

  it("lists items by stored position, whatever order the rows come back in", async () => {
    const { tripId } = await newTrip();
    await add(tripId, { title: "หนึ่ง" });
    await add(tripId, { title: "สอง" });
    await add(tripId, { title: "สาม" });
    fake.tables("itinerary_items").reverse();
    expect(await titles(tripId)).toEqual(["หนึ่ง", "สอง", "สาม"]);
  });
});
