import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  as,
  bucket,
  fake,
  guy,
  issuesOf,
  memberIdOf,
  mint,
  prae,
  resetSlipTrip,
  send,
  setup,
  slipImage,
  stranger,
  ton,
  GUY,
  TON,
} from "@/test/slip-trip";
import { createCollection } from "./collections";
import { createGroupLinkCode, linkGroup } from "./group-links";
import { createInviteLink } from "./invites";
import { saveItineraryItem } from "./itinerary";
import { addNameOnlyMember, joinTrip } from "./members";
import { ForbiddenError } from "./mutation";
import { recordPayment } from "./payments";
import { addExpenseCategory, recordPoolExpense } from "./pool-expenses";
import { SCHEMA, TABLES } from "./schema";
import { createTrip, getTripFor, listTripsFor } from "./trips";
import {
  archiveTrip,
  creatorLogId,
  deleteTripMutation,
  finishPendingTripDeletions,
  DELETE_SETTLE_MS,
  finishTripDeletion,
  TRIP_TABLES as JOB_TABLES,
  unarchiveTrip,
  wasTripDeletedFor,
} from "./trip-lifecycle";

// SUC-46: the Trip creator archives, brings back or deletes a Trip. Obviously fake IDs.
const GROUP = "C00000000000000000000000000000000";
const TRIP_NAME = "ญี่ปุ่น";
/** Slips and Receipts share the fake bucket here, as they share the live one (schema.ts BUCKETS). */
const tripFiles = () => ({ slips: bucket.images, receipts: bucket.images });
const deleteTrip = () => deleteTripMutation(tripFiles());

/** Every table a Trip's rows live in, from schema.ts: the trips table and each table with a tripId. */
const TRIP_TABLES = [TABLES.trips, ...SCHEMA.filter((t) => t.columns.some((c) => c.key === "tripId")).map((t) => t.id)];
/** The daily cron, once the Trip row may go (DELETE_SETTLE_MS after the mark). */
async function settleAndRunCron() {
  vi.setSystemTime(Date.now() + DELETE_SETTLE_MS);
  return finishPendingTripDeletions(fake.db, tripFiles());
}

const rowsOf = (tripId: string) =>
  TRIP_TABLES.flatMap((table) => fake.tables(table).filter((row) => row.tripId === tripId || (table === "trips" && row.$id === tripId)));

/** The Slip trip with a bit of everything: a payment, a Slip with its image, a Pool expense, a group. */
async function fullTrip() {
  const { tripId, collectionId } = await setup();
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
  await send(guy(), { tripId, collectionId, image: await slipImage("REF0001") });
  await addExpenseCategory.execute(prae(), { tripId, name: "ของฝาก" });
  await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,000", spentOn: "2026-12-03", categoryId: "food", note: "", chargedTo: "all" });
  await createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-02-15", amounts: { [memberIdOf("น้อง")]: "0" } });
  const { code } = await createGroupLinkCode.execute(ton(), { tripId });
  await linkGroup.execute(ton(), { code, groupId: GROUP });
  await saveItineraryItem.execute(ton(), { tripId, date: "2027-04-03", time: "09:00", title: "ตลาดปลา", note: "", mapUrl: "" });
  // Bot bookkeeping the mutations here don't write: a waiting Collection pick (with its image) and markers.
  fake.tables("slip_picks").push({ $id: "pick1", tripId, memberId: memberIdOf("กาย") });
  await bucket.images.put("pick1", new Uint8Array([1]));
  // A Receipt photo on the Pool expense (SUC-21): its file ID is not the row's ID.
  fake.tables("pool_expenses").find((row) => row.tripId === tripId)!.receiptFileId = "receipt1";
  await bucket.images.put("receipt1", new Uint8Array([2]));
  fake.tables("reminders_sent").push({ $id: "rem1", tripId, collectionId, kind: "3-days", date: "2027-01-12", result: "sent" });
  fake.tables("digests_sent").push({ $id: "dig1", tripId, date: "2027-01-12", expenseCount: 1, payBackCount: 0, takeBackCount: 0, result: "sent" });
  fake.tables("celebrations_sent").push({ $id: `${collectionId}-paid`, tripId, collectionId, kind: "collection", paymentId: "p", result: "sent" });
  // SUC-85, ADR 0010 test 34: a Side payment and its item are cleared with the Trip.
  fake.tables("side_expense_payments").push({ $id: "sp1", tripId, fromMemberId: memberIdOf("กาย"), toMemberId: memberIdOf("แพร"), amountSatang: 5000, itemCount: 1, status: "to_pay", step: 0 });
  fake.tables("side_expense_payment_items").push({ $id: "spi1", tripId, paymentId: "sp1", sideExpenseId: "se1", fromMemberId: memberIdOf("กาย"), amountSatang: 5000 });
  return { tripId, collectionId };
}

/** กาย's own Trip, which ต้น's delete must not touch. */
async function othersTrip() {
  const { tripId } = await createTrip.execute(guy(), {
    details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-06-01", endDate: "2027-06-03" },
    look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "luggage" },
    promptPayId: "0812345678",
  });
  await addNameOnlyMember.execute(guy(), { tripId, name: "ป้า" });
  await createCollection.execute(guy(), { tripId, amount: "300", dueDate: "2027-05-01" });
  return tripId;
}

beforeEach(() => {
  resetSlipTrip();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("only the Trip creator, checked on the server", () => {
  it("refuses archive, un-archive and delete to the Money holder, a Member and a stranger", async () => {
    const { tripId } = await setup();
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(archiveTrip.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteTrip().execute(ctx, { tripId, name: TRIP_NAME })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await archiveTrip.execute(ton(), { tripId });
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(unarchiveTrip.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(fake.tables("trips")[0]!.archivedAt).not.toBeNull();
    expect(fake.tables("trips")[0]!.deletingAt).toBeFalsy();
  });

  it("a non-creator's delete with the right name still removes nothing", async () => {
    const { tripId } = await fullTrip();
    const before = rowsOf(tripId).length;
    await expect(deleteTrip().execute(prae(), { tripId, name: TRIP_NAME })).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf(tripId)).toHaveLength(before);
    expect(await wasTripDeletedFor(ton(), tripId)).toBe(false);
  });
});

describe("archive", () => {
  it("makes the Trip read-only for everyone: every write is refused", async () => {
    const { tripId, collectionId } = await setup();
    await archiveTrip.execute(ton(), { tripId });
    const image = await slipImage("REF0002");
    const refused = [
      () => createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-02-15" }),
      () => recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "1,000", receivedDate: "2026-12-03", method: "cash" }),
      () => send(guy(), { tripId, collectionId, image: image }),
      () => recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,000", spentOn: "2026-12-03", categoryId: "food", note: "", chargedTo: "all" }),
      () => addExpenseCategory.execute(prae(), { tripId, name: "ของฝาก" }),
      () => addNameOnlyMember.execute(ton(), { tripId, name: "ป้า" }),
      () => createInviteLink.execute(ton(), { tripId }),
      () => createGroupLinkCode.execute(ton(), { tripId }),
    ];
    for (const write of refused) await expect(write()).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("payments")).toHaveLength(0);
    expect(fake.tables("slips")).toHaveLength(0);
    expect(fake.tables("collections")).toHaveLength(1);
  });

  it("the invite link stops working for someone new", async () => {
    const { tripId } = await setup();
    const token = fake.tables("invites")[0]!.token as string;
    await archiveTrip.execute(ton(), { tripId });
    await expect(joinTrip.execute(as({ userId: "U44444444444444444444444444444444", name: "ใหม่" }), { token })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("stays readable, writes a Change history entry each way, and comes back exactly as it was", async () => {
    const { tripId, collectionId } = await setup();
    await archiveTrip.execute(ton(), { tripId });
    expect(await getTripFor(guy(), tripId)).toMatchObject({ archived: true, closed: false, phase: "pre-trip" });
    expect((await listTripsFor(mint())).find((t) => t.id === tripId)).toMatchObject({ archived: true });
    // Not twice.
    await expect(archiveTrip.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);

    await unarchiveTrip.execute(ton(), { tripId });
    expect(await getTripFor(guy(), tripId)).toMatchObject({ archived: false, phase: "pre-trip" });
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "1,000", receivedDate: "2026-12-03", method: "cash" });
    expect(fake.tables("change_history").filter((c) => c.targetId === tripId && String(c.action).startsWith("trip_")).map((c) => c.action)).toEqual(["trip_archived", "trip_unarchived"]);
  });

  it("a Closed Trip can be archived and brought back too", async () => {
    const { tripId } = await setup();
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await archiveTrip.execute(ton(), { tripId });
    await unarchiveTrip.execute(ton(), { tripId });
    expect(await getTripFor(ton(), tripId)).toMatchObject({ closed: true, archived: false });
  });
});

describe("delete", () => {
  it("empties every table that holds a Trip's rows (PDPA): a new table with a tripId fails here until the job covers it", () => {
    expect(new Set(JOB_TABLES.map((t) => t.tableId))).toEqual(new Set(TRIP_TABLES.filter((t) => t !== TABLES.trips)));
    // The tables without a tripId hold no Member's data from a Trip: accounts and sign-in, bot quota
    // counts, a group's once-a-day notice, and the tombstone (the Trip ID and a time only). A person's
    // own PromptPay (SUC-38) belongs to their account, reused across Trips: they remove it themselves.
    // Rate-limit counters (SUC-52) are a hashed ID and a count, swept by the daily cron.
    // Claude connections and their hashed tokens (SUC-29) belong to the account too: Disconnect and the
    // account delete (deleteClaudeGrantsOf) remove them. Fresh-session markers (SUC-59) are a hashed
    // session ID and a user ID, swept by the daily cron after 10 minutes. Used LIFF tokens (SUC-44) are a
    // hashed token and its expiry, nothing else, swept by the daily cron once the token has expired.
    // A stored authorization request (SUC-90) is a user ID and an AI app's own request, no Trip data:
    // swept by the daily cron after 15 minutes, and removed with the account (deleteClaudeGrantsOf).
    const rest = SCHEMA.map((t) => t.id).filter((id) => !TRIP_TABLES.includes(id));
    expect(rest.sort()).toEqual(
      [
        TABLES.accountPromptPay,
        TABLES.claudeGrants,
        TABLES.deletedTrips,
        TABLES.freshSessions,
        TABLES.loginRequests,
        TABLES.oauthRequests,
        TABLES.oauthTokens,
        TABLES.pendingSignIns,
        TABLES.pushLog,
        TABLES.rateLimits,
        TABLES.unlinkedNotices,
        TABLES.usedLiffTokens,
      ].sort(),
    );
    expect(SCHEMA.find((t) => t.id === TABLES.deletedTrips)!.columns.map((c) => c.key)).toEqual(["deletedAt"]);
  });

  it("needs the Trip's name typed: a mismatch removes nothing", async () => {
    const { tripId } = await fullTrip();
    const before = rowsOf(tripId).length;
    for (const name of ["", "ญี่ปุ่น!", "Japan"]) {
      expect(await issuesOf(deleteTrip().execute(ton(), { tripId, name }))).toEqual([{ path: "name", code: "mismatch" }]);
    }
    expect(rowsOf(tripId)).toHaveLength(before);
  });

  it("removes the Trip and every row, Slip image and Receipt photo under it; other Trips are untouched", async () => {
    const { tripId } = await fullTrip();
    const other = await othersTrip();
    const othersRows = rowsOf(other).length;
    const files = [...bucket.files.keys()];
    expect(files).toEqual(expect.arrayContaining(["pick1", "receipt1"]));

    // Trimmed and NFC, as the confirm sheet compares.
    await deleteTrip().execute(ton(), { tripId, name: `  ${TRIP_NAME.normalize("NFD")} ` });

    // Everything but the marked Trip row, which nobody sees, is gone at once.
    expect(rowsOf(tripId).map((row) => row.$id)).toEqual([tripId]);
    // A write authorised just before the mark lands after the sweep: the cron's second sweep removes it.
    fake.tables("payments").push({ $id: "late", tripId, memberId: "m", collectionId: "c", amountSatang: 1, status: "confirmed" });
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(1);
    expect(rowsOf(tripId).map((row) => row.$id)).toEqual([tripId]);
    expect(await settleAndRunCron()).toBe(1);
    expect(rowsOf(tripId)).toEqual([]);
    for (const file of files) expect(bucket.files.has(file)).toBe(false);
    expect(rowsOf(other)).toHaveLength(othersRows);
    expect(await getTripFor(guy(), other)).not.toBeNull();
    // An old link says "deleted", not "not found".
    expect(await wasTripDeletedFor(ton(), tripId)).toBe(true);
    expect(await wasTripDeletedFor(ton(), other)).toBe(false);
    expect(await getTripFor(ton(), tripId)).toBeNull();
    // The log names IDs only.
    // Never the LINE user ID: a short hash of it (SUC-50).
    expect(console.info).toHaveBeenCalledWith(`Trip deleted: trip=${tripId} creator=${creatorLogId("U0123456789abcdef0123456789abcdef")}`);
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain("U0123456789abcdef0123456789abcdef");
    expect(creatorLogId("U0123456789abcdef0123456789abcdef")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("works in any state: archived, Closed, with money recorded", async () => {
    const { tripId } = await fullTrip();
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await archiveTrip.execute(ton(), { tripId });
    await deleteTrip().execute(ton(), { tripId, name: TRIP_NAME });
    await settleAndRunCron();
    expect(rowsOf(tripId)).toEqual([]);
  });

  it("cut off part-way: gone for everyone at once, then finished by the daily job", async () => {
    const { tripId } = await fullTrip();
    const deleteRow = fake.db.deleteRow.bind(fake.db);
    vi.spyOn(fake.db, "deleteRow").mockImplementation(async (params) => {
      if ((params as unknown as { tableId: string }).tableId === "collections") throw Object.assign(new Error("timeout"), { code: 500 });
      return deleteRow(params as never);
    });
    // The creator's delete still succeeds: the Trip is gone for everyone, the rest is left for the cron.
    await deleteTrip().execute(ton(), { tripId, name: TRIP_NAME });
    expect(console.error).toHaveBeenCalledWith(`Trip delete unfinished, left for the cron: trip=${tripId}`, "Error");

    // Marked: nobody sees it, the bot's group is free, nothing more can be written.
    expect(await getTripFor(ton(), tripId)).toBeNull();
    expect((await listTripsFor(ton())).map((t) => t.id)).not.toContain(tripId);
    expect(fake.tables("group_links")).toHaveLength(0);
    expect(await wasTripDeletedFor(ton(), tripId)).toBe(true);
    await expect(archiveTrip.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);

    vi.mocked(fake.db.deleteRow).mockRestore();
    expect(await settleAndRunCron()).toBe(1);
    expect(rowsOf(tripId)).toEqual([]);
    expect(bucket.files.size).toBe(0);
    // Safe to run again.
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(0);
    await finishTripDeletion(fake.db, tripFiles(), tripId);
  });

  it("the job never empties a Trip that was not marked for deleting", async () => {
    const { tripId } = await fullTrip();
    const before = rowsOf(tripId).length;
    await expect(finishTripDeletion(fake.db, tripFiles(), tripId)).rejects.toThrow("not being deleted");
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(0);
    expect(rowsOf(tripId)).toHaveLength(before);
  });

  it("with a record in every table and late writes in every table, nothing with the Trip's ID is left anywhere, and a re-run changes nothing (SUC-50)", async () => {
    const { tripId } = await fullTrip();
    const other = await othersTrip();
    const othersRows = rowsOf(other).length;
    // Every kind of record: a row in each table the job empties (Claims, Advances, Side expenses and the
    // rest that fullTrip's mutations don't write are seeded as the bot or a mutation would leave them).
    for (const { tableId, files } of JOB_TABLES) {
      if (fake.tables(tableId).some((row) => row.tripId === tripId)) continue;
      fake.tables(tableId).push({ $id: `seed-${tableId}`, tripId });
      if (files) await bucket.images.put(`seed-${tableId}`, new Uint8Array([3]));
    }
    for (const { tableId } of JOB_TABLES) expect(fake.tables(tableId).some((row) => row.tripId === tripId)).toBe(true);

    await deleteTrip().execute(ton(), { tripId, name: TRIP_NAME });
    // Writes authorised just before the mark land after the first sweep, in every table at once.
    for (const { tableId, files } of JOB_TABLES) {
      fake.tables(tableId).push({ $id: `late-${tableId}`, tripId });
      if (files) await bucket.images.put(`late-${tableId}`, new Uint8Array([4]));
    }
    // The Trip row stayed, so the cron finds the Trip and sweeps every table again before removing it.
    expect(await settleAndRunCron()).toBe(1);

    // Re-run: the cron, the job itself, and the creator's delete again.
    expect(await finishPendingTripDeletions(fake.db, tripFiles())).toBe(0);
    await finishTripDeletion(fake.db, tripFiles(), tripId);
    await expect(deleteTrip().execute(ton(), { tripId, name: TRIP_NAME })).rejects.toBeInstanceOf(ForbiddenError);

    // Every table, not only those with a tripId: no row whose ID or any value carries the Trip's ID,
    // but the tombstone (its ID and a time only).
    const carriesTrip = (row: Record<string, unknown>) => Object.values(row).some((value) => typeof value === "string" && value.includes(tripId));
    const left = SCHEMA.flatMap((table) => fake.tables(table.id).filter(carriesTrip).map((row) => `${table.id}/${row.$id}`));
    expect(left).toEqual([`${TABLES.deletedTrips}/${tripId}`]);
    expect(Object.keys(fake.tables(TABLES.deletedTrips)[0]!).filter((key) => !key.startsWith("$"))).toEqual(["deletedAt"]);
    expect([...bucket.files.keys()].filter((id) => id.startsWith("seed-") || id.startsWith("late-"))).toEqual([]);
    expect(rowsOf(other)).toHaveLength(othersRows);
  });

  it("logs on the archive and delete path name the Trip ID and the creator's hash only: no LINE user ID, name or amount (SUC-50)", async () => {
    const logged = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    const { tripId } = await fullTrip();
    const other = await othersTrip();
    await archiveTrip.execute(ton(), { tripId });
    await unarchiveTrip.execute(ton(), { tripId });

    // A delete cut off part-way, by an error whose message carries a person's data (as a database error
    // could echo a row): the mutation logs it, then the cron meets the same error on this Trip.
    const leaky = Object.assign(new Error(`row rejected: userId=${TON} name=ต้น amountSatang=1000000`), { code: 500 });
    const deleteRow = fake.db.deleteRow.bind(fake.db);
    vi.spyOn(fake.db, "deleteRow").mockImplementation(async (params) => {
      const { tableId, rowId } = params as unknown as { tableId: string; rowId: string };
      if (tableId === "collections" && fake.tables(tableId).some((row) => row.$id === rowId && row.tripId === tripId)) throw leaky;
      return deleteRow(params as never);
    });
    await deleteTrip().execute(ton(), { tripId, name: TRIP_NAME });
    await deleteTrip().execute(guy(), { tripId: other, name: "เชียงใหม่" });
    // The cron carries on past the Trip it can't finish, and says which by its ID only.
    await expect(settleAndRunCron()).resolves.toBe(2);
    expect(rowsOf(other)).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(`Trip delete unfinished, left for the next run: trip=${tripId}`, "Error");
    vi.mocked(fake.db.deleteRow).mockRestore();
    await settleAndRunCron();
    expect(rowsOf(tripId)).toEqual([]);

    const lines = JSON.stringify(logged.flatMap((spy) => spy.mock.calls));
    expect(lines).toContain(`trip=${tripId}`);
    expect(lines).not.toMatch(/U[0-9a-f]{32}/);
    for (const name of [TRIP_NAME, "เชียงใหม่", "ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"]) expect(lines).not.toContain(name);
    for (const amount of ["฿", "10,000", "10000", "1000000", "1,000"]) expect(lines).not.toContain(amount);
  });

  it("a Member of a deleted Trip keeps their other Trips", async () => {
    const { tripId } = await setup();
    const other = await othersTrip();
    await deleteTrip().execute(ton(), { tripId, name: TRIP_NAME });
    expect((await listTripsFor(as({ userId: GUY, name: "กาย" }))).map((t) => t.id)).toEqual([other]);
  });
});
