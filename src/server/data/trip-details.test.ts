import { beforeEach, describe, expect, it, vi } from "vitest";
import { as, at, fake, guy, issuesOf, prae, resetSlipTrip, setup, stranger, ton } from "@/test/slip-trip";
import { closeTrip } from "./close-trip";
import { saveItineraryItem } from "./itinerary";
import { ForbiddenError, type MutationContext } from "./mutation";
import { getChangeHistoryFor } from "./pool-log";
import { SCHEMA } from "./schema";
import { getSettlementFor, startSettlement, type SettlementView } from "./settlement";
import { getTripDetailsFor, updateTripDetails } from "./trip-details";
import { archiveTrip } from "./trip-lifecycle";
import { getTripFor } from "./trips";

// SUC-79: the Trip creator edits the Trip's name, destination and dates. ต้น created "ญี่ปุ่น" (Tokyo,
// 3–7 April 2027), แพร holds the money, กาย and มิ้นท์ joined (the shared Slip-trip set-up).

beforeEach(() => {
  resetSlipTrip();
  vi.restoreAllMocks();
});

const DETAILS = { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" };
const tripRow = (tripId: string) => fake.tables("trips").find((t) => t.$id === tripId)!;
const detailsOf = (tripId: string) => {
  const { name, destination, startDate, endDate } = tripRow(tripId);
  return { name, destination, startDate, endDate };
};
const history = () => fake.tables("change_history");
const since = (from: number) => history().slice(from).map(({ action, targetId, memberName, fields }) => ({ action, targetId, memberName, fields: JSON.parse((fields as string | null) ?? "[]") }));
const save = (ctx: MutationContext, tripId: string, details: Partial<typeof DETAILS>) => updateTripDetails.execute(ctx, { tripId, details: { ...DETAILS, ...details } });

/** The Settling phase, with the Settlement started. */
async function startTheSettlement(tripId: string) {
  at("2027-04-08T03:00:00.000Z");
  await startSettlement.execute(ton(), { tripId });
}

/** The Trip creator closes the Trip, with transfers still open. */
async function closeTheTrip(tripId: string) {
  await startTheSettlement(tripId);
  const { version } = (await getSettlementFor(ton(), tripId)) as SettlementView;
  await closeTrip.execute(ton(), { tripId, version, confirmUnsettled: "1" });
  expect(tripRow(tripId).closedAt).not.toBeNull();
}

describe("the change_history action list", () => {
  it("has SUC-79's three actions after every older one (additive only: 40 before)", () => {
    const column = SCHEMA.find((t) => t.id === "change_history")!.columns.find((c) => c.key === "action")!;
    const elements = column.type === "enum" ? column.elements : [];
    // SUC-89 added one after them (itinerary.test.ts).
    expect(elements.slice(42, 45)).toEqual(["trip_renamed", "trip_destination_changed", "trip_dates_changed"]);
  });
});

describe("updateTripDetails", () => {
  it("the Trip creator renames the Trip, with one Change history row: old and new", async () => {
    const { tripId } = await setup();
    const from = history().length;
    expect(await save(ton(), tripId, { name: "  เที่ยวโตเกียวปีใหม่ " })).toEqual({ status: "saved" });
    expect(detailsOf(tripId)).toEqual({ ...DETAILS, name: "เที่ยวโตเกียวปีใหม่" });
    expect(since(from)).toEqual([
      { action: "trip_renamed", targetId: tripId, memberName: "ต้น", fields: [{ field: "name", before: "ญี่ปุ่น", after: "เที่ยวโตเกียวปีใหม่" }] },
    ]);
  });

  it("changes the destination and the dates, each with its own row", async () => {
    const { tripId } = await setup();
    const from = history().length;
    expect(await save(ton(), tripId, { destination: "โอซาก้า", startDate: "2027-04-02", endDate: "2027-04-02" })).toEqual({ status: "saved" });
    expect(detailsOf(tripId)).toEqual({ name: "ญี่ปุ่น", destination: "โอซาก้า", startDate: "2027-04-02", endDate: "2027-04-02" });
    expect(since(from)).toEqual([
      { action: "trip_destination_changed", targetId: tripId, memberName: "ต้น", fields: [{ field: "destination", before: "Tokyo", after: "โอซาก้า" }] },
      {
        action: "trip_dates_changed",
        targetId: tripId,
        memberName: "ต้น",
        fields: [
          { field: "startDate", before: "2027-04-03", after: "2027-04-02" },
          { field: "endDate", before: "2027-04-07", after: "2027-04-02" },
        ],
      },
    ]);
    // The Trip's phase follows the new dates.
    expect((await getTripFor(ton(), tripId, "2027-04-03"))!.phase).toBe("settling");
  });

  it("saving with nothing changed writes nothing", async () => {
    const { tripId } = await setup();
    const before = JSON.stringify([fake.tables("trips"), history()]);
    expect(await save(ton(), tripId, { name: " ญี่ปุ่น " })).toEqual({ status: "unchanged" });
    expect(JSON.stringify([fake.tables("trips"), history()])).toBe(before);
  });

  it("is refused to everyone but the Trip creator: the Money holder, a Member, a stranger, nobody", async () => {
    const { tripId } = await setup();
    const from = history().length;
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(save(ctx, tripId, { name: "ของฉัน", startDate: "2027-04-01" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(save(ton(), "nosuchtrip", { name: "ของฉัน" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(detailsOf(tripId)).toEqual(DETAILS);
    expect(since(from)).toEqual([]);
  });

  it("checks the name, the destination and the dates as creating a Trip does", async () => {
    const { tripId } = await setup();
    expect(await issuesOf(save(ton(), tripId, { name: "   " }))).toEqual([expect.objectContaining({ path: "details.name" })]);
    expect(await issuesOf(save(ton(), tripId, { name: "ก".repeat(61) }))).toEqual([expect.objectContaining({ path: "details.name" })]);
    expect(await issuesOf(save(ton(), tripId, { destination: "" }))).toEqual([expect.objectContaining({ path: "details.destination" })]);
    expect(await issuesOf(save(ton(), tripId, { destination: "a".repeat(61) }))).toEqual([expect.objectContaining({ path: "details.destination" })]);
    expect(await issuesOf(save(ton(), tripId, { startDate: "2027-02-30" }))).toEqual([expect.objectContaining({ path: "details.startDate" })]);
    expect(await issuesOf(save(ton(), tripId, { startDate: "2027-04-08" }))).toEqual([expect.objectContaining({ path: "details.endDate" })]);
    expect(await issuesOf(updateTripDetails.execute(ton(), { tripId: "../x", details: DETAILS }))).toEqual([expect.objectContaining({ path: "tripId" })]);
    // A 60-character name is fine.
    expect(await save(ton(), tripId, { name: "ก".repeat(60) })).toEqual({ status: "saved" });
  });

  it("locks the dates once the Settlement has started; the name and destination can still change", async () => {
    const { tripId } = await setup();
    await startTheSettlement(tripId);
    const from = history().length;
    expect(await issuesOf(save(ton(), tripId, { name: "ใหม่", endDate: "2027-04-06" }))).toEqual([{ path: "dates", code: "settlement_started" }]);
    expect(detailsOf(tripId)).toEqual(DETAILS);
    expect(since(from)).toEqual([]);

    expect(await save(ton(), tripId, { name: "ใหม่", destination: "Osaka" })).toEqual({ status: "saved" });
    expect(detailsOf(tripId)).toEqual({ ...DETAILS, name: "ใหม่", destination: "Osaka" });
  });

  it("puts the old dates back when the Settlement starts while the new ones are being saved", async () => {
    const { tripId } = await setup();
    at("2027-04-08T03:00:00.000Z");
    const from = history().length;
    // The Settlement starts after this save's check and before its write.
    const db = fake.db as unknown as { updateRow: (params: { tableId: string }) => Promise<unknown> };
    const updateRow = db.updateRow.bind(db);
    let started = false;
    vi.spyOn(db, "updateRow").mockImplementation(async (params) => {
      if (params.tableId === "trips" && !started) {
        started = true;
        await startSettlement.execute(ton(), { tripId });
      }
      return updateRow(params);
    });

    expect(await issuesOf(save(ton(), tripId, { name: "ใหม่", endDate: "2027-04-10" }))).toEqual([{ path: "dates", code: "settlement_started" }]);
    // The dates are the ones the Settlement started on. The new name stays: it may change during a Settlement.
    expect(detailsOf(tripId)).toEqual({ ...DETAILS, name: "ใหม่" });
    const dateRows = since(from).filter((row) => row.action === "trip_dates_changed");
    expect(dateRows.map((row) => row.fields)).toEqual([
      [
        { field: "startDate", before: "2027-04-03", after: "2027-04-03" },
        { field: "endDate", before: "2027-04-07", after: "2027-04-10" },
      ],
      [
        { field: "startDate", before: "2027-04-03", after: "2027-04-03" },
        { field: "endDate", before: "2027-04-10", after: "2027-04-07" },
      ],
    ]);
    expect(since(from).map((row) => row.action)).toContain("settlement_started");
  });

  it("refuses every change on an archived Trip, and says so", async () => {
    const { tripId } = await setup();
    await archiveTrip.execute(ton(), { tripId });
    expect(await issuesOf(save(ton(), tripId, { name: "ใหม่" }))).toEqual([{ path: "trip", code: "archived" }]);
    expect(await issuesOf(save(ton(), tripId, { endDate: "2027-04-08" }))).toEqual([{ path: "trip", code: "archived" }]);
    expect(detailsOf(tripId)).toEqual(DETAILS);
  });

  it("refuses every change on a Closed Trip, and says so", async () => {
    const { tripId } = await setup();
    await closeTheTrip(tripId);
    const from = history().length;
    expect(await issuesOf(save(ton(), tripId, { name: "ใหม่" }))).toEqual([{ path: "trip", code: "closed" }]);
    expect(await issuesOf(save(ton(), tripId, { endDate: "2027-04-06" }))).toEqual([{ path: "trip", code: "closed" }]);
    expect(detailsOf(tripId)).toEqual(DETAILS);
    expect(since(from)).toEqual([]);
  });

  it("refuses new dates that leave Itinerary items out, names them in date order, and saves nothing", async () => {
    const { tripId } = await setup();
    const item = (date: string, title: string) => saveItineraryItem.execute(ton(), { tripId, date, time: "", title, note: "", mapUrl: "" });
    await item("2027-04-07", "ตลาดวโรรส");
    await item("2027-04-03", "ดอยสุเทพ");
    await item("2027-04-05", "คาเฟ่");
    const from = history().length;

    expect(await save(ton(), tripId, { name: "ใหม่", startDate: "2027-04-04", endDate: "2027-04-06" })).toEqual({
      status: "itinerary_outside",
      count: 2,
      items: [
        { title: "ดอยสุเทพ", date: "2027-04-03" },
        { title: "ตลาดวโรรส", date: "2027-04-07" },
      ],
    });
    // Nothing of the save landed, not the name either.
    expect(detailsOf(tripId)).toEqual(DETAILS);
    expect(since(from)).toEqual([]);

    // Dates that still cover every item are fine.
    expect(await save(ton(), tripId, { startDate: "2027-04-01", endDate: "2027-04-07" })).toEqual({ status: "saved" });
  });

  it("names at most three of the items left out, and counts them all", async () => {
    const { tripId } = await setup();
    for (const [date, title] of [["2027-04-03", "หนึ่ง"], ["2027-04-04", "สอง"], ["2027-04-05", "สาม"], ["2027-04-06", "สี่"], ["2027-04-06", "ห้า"]] as const) {
      await saveItineraryItem.execute(ton(), { tripId, date, time: "", title, note: "", mapUrl: "" });
    }
    const result = await save(ton(), tripId, { startDate: "2027-04-07", endDate: "2027-04-07" });
    expect(result).toEqual(expect.objectContaining({ status: "itinerary_outside", count: 5 }));
    expect(result.status === "itinerary_outside" && result.items.map((i) => i.title)).toEqual(["หนึ่ง", "สอง", "สาม"]);
  });

  it("saves the Trip and its Change history rows together, or neither", async () => {
    const { tripId } = await setup();
    const db = fake.db as unknown as { createRow: (params: { tableId: string }) => Promise<unknown> };
    const createRow = db.createRow.bind(db);
    vi.spyOn(db, "createRow").mockImplementation(async (params) => {
      if (params.tableId === "change_history") throw Object.assign(new Error("boom"), { code: 500 });
      return createRow(params);
    });
    await expect(save(ton(), tripId, { name: "ใหม่" })).rejects.toThrow("boom");
    expect(detailsOf(tripId)).toEqual(DETAILS);
  });
});

describe("getTripDetailsFor", () => {
  it("is for the Trip creator only", async () => {
    const { tripId } = await setup();
    for (const ctx of [prae(), guy(), stranger(), as(null)]) expect(await getTripDetailsFor(ctx, tripId)).toBeNull();
    expect(await getTripDetailsFor(ton(), "../x")).toBeNull();
    expect(await getTripDetailsFor(ton(), tripId)).toEqual({ tripId, ...DETAILS, datesLock: null, readOnly: false });
  });

  it("says why the dates are locked: Settlement started, Closed, archived", async () => {
    const { tripId } = await setup();
    await startTheSettlement(tripId);
    expect(await getTripDetailsFor(ton(), tripId)).toEqual(expect.objectContaining({ datesLock: "settlement", readOnly: false }));
    await archiveTrip.execute(ton(), { tripId });
    expect(await getTripDetailsFor(ton(), tripId)).toEqual(expect.objectContaining({ datesLock: "archived", readOnly: true }));
  });

  it("a Closed Trip is read-only", async () => {
    const { tripId } = await setup();
    await closeTheTrip(tripId);
    expect(await getTripDetailsFor(ton(), tripId)).toEqual(expect.objectContaining({ datesLock: "closed", readOnly: true }));
  });
});

describe("S08 reads the new rows", () => {
  it("every Member sees who changed what, from what to what, with no field lines", async () => {
    const { tripId } = await setup();
    await save(ton(), tripId, { name: "เที่ยวโตเกียว", destination: "โอซาก้า", startDate: "2027-04-02" });
    const view = (await getChangeHistoryFor(guy(), tripId))!;
    const shown = view.changes.slice(0, 3).map((c) => ({ actor: c.actor.displayName, action: c.action, subject: c.subject, fields: c.fields }));
    expect(shown).toEqual(
      expect.arrayContaining([
        { actor: "ต้น", action: "edit", subject: { kind: "tripDetails", recordId: tripId, change: { detail: "name", before: "ญี่ปุ่น", after: "เที่ยวโตเกียว" } }, fields: [] },
        { actor: "ต้น", action: "edit", subject: { kind: "tripDetails", recordId: tripId, change: { detail: "destination", before: "Tokyo", after: "โอซาก้า" } }, fields: [] },
        {
          actor: "ต้น",
          action: "edit",
          subject: {
            kind: "tripDetails",
            recordId: tripId,
            change: { detail: "dates", before: { startDate: "2027-04-03", endDate: "2027-04-07" }, after: { startDate: "2027-04-02", endDate: "2027-04-07" } },
          },
          fields: [],
        },
      ]),
    );
  });
});
