import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { deleteAdvance, getAdvanceFor, recordOwnMoneyCost, updateAdvance } from "./advances";
import { createCollection, deleteCollection, updateCollection } from "./collections";
import { addNameOnlyMember, joinTrip } from "./members";
import type { MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { getChangeHistoryFor, getPoolLogFor } from "./pool-log";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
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

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));

/**
 * ต้น's Trip: แพร (Money holder), Guy and name-only น้อง. Collection 1 (default name) and 2
 * ("ค่าที่พัก"). Four payments over three Bangkok days; the last is late on 4 Jan UTC, 5 Jan in Bangkok.
 */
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
  const { collectionId: c1 } = await createCollection.execute(ton(), { tripId, name: "", amount: "10,000", dueDate: "2027-01-15" });
  const { collectionId: c2 } = await createCollection.execute(prae(), { tripId, name: "ค่าที่พัก", amount: "5,000", dueDate: "2027-03-01" });

  const pay = async (when: string, who: MutationContext, collectionId: string, member: string, amount: string, method = "transfer") => {
    at(when);
    return (await recordPayment.execute(who, { tripId, collectionId, memberId: memberIdOf(member), amount, receivedDate: when.slice(0, 10), method })).paymentId;
  };
  const p1 = await pay("2027-01-02T02:00:00Z", prae(), c1, "ต้น", "10,000");
  const p2 = await pay("2027-01-03T05:00:00Z", prae(), c1, "Guy", "4,000", "cash");
  const p3 = await pay("2027-01-03T09:00:00Z", ton(), c2, "น้อง", "5,000");
  const p4 = await pay("2027-01-04T18:30:00Z", prae(), c1, "Guy", "6,000");
  // A Slip still waiting for the Money holder is not money in yet.
  fake.tables("payments").push({
    $id: "waiting1",
    tripId,
    collectionId: c2,
    memberId: memberIdOf("แพร"),
    amountSatang: 500_000,
    status: "waiting",
    via: "slip",
    method: null,
    recordedByMemberId: null,
    confirmedAt: null,
  });
  return { tripId, c1, c2, p1, p2, p3, p4 };
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("getPoolLogFor", () => {
  it("is null for anyone who isn't a Member", async () => {
    const { tripId } = await newTrip();
    expect(await getPoolLogFor(stranger(), tripId)).toBeNull();
    expect(await getPoolLogFor(as(null), tripId)).toBeNull();
    expect(await getPoolLogFor(ton(), "../etc")).toBeNull();
  });

  it("says which phase the Trip is in for the tab bar: by its dates, and Closed beats them (SUC-102)", async () => {
    const { tripId } = await newTrip();
    const trip = fake.tables("trips")[0]!;
    trip.startDate = "2027-04-03";
    trip.endDate = "2027-04-07";
    const phaseOn = async (day: string) => {
      at(`${day}T03:00:00Z`);
      return (await getPoolLogFor(guy(), tripId))!.phase;
    };
    expect([await phaseOn("2027-04-02"), await phaseOn("2027-04-05"), await phaseOn("2027-04-08")]).toEqual(["pre-trip", "trip", "settling"]);
    trip.closedAt = "2027-05-01T00:00:00.000Z";
    expect(await phaseOn("2027-04-05")).toBe("closed");
  });

  it("lists every confirmed payment, newest first, with who paid, who recorded it and the Collection", async () => {
    const { tripId, c1, c2, p1, p2, p3, p4 } = await newTrip();
    const view = (await getPoolLogFor(guy(), tripId))!;

    expect(view.entries.map((e) => e.entryId)).toEqual([p4, p3, p2, p1]);
    expect(view.entries[1]).toEqual({
      kind: "collectionPayment",
      entryId: p3,
      at: "2027-01-03T09:00:00.000Z",
      satang: 500_000,
      member: { memberId: memberIdOf("น้อง"), displayName: "น้อง", isViewer: false },
      collection: { collectionId: c2, collectionNumber: 2, name: "ค่าที่พัก" },
      via: "manual",
      method: "transfer",
      confirmedByName: "ต้น",
      isEdited: false,
      isVoided: false,
      isVoidable: true,
    });
    expect(view.entries[2]).toMatchObject({
      member: { displayName: "Guy", isViewer: true },
      collection: { collectionId: c1, collectionNumber: 1, name: "เก็บเงินรอบที่ 1" },
      method: "cash",
      confirmedByName: "แพร",
    });
    expect(view.match).toBeUndefined();
    expect(view.hasMore).toBe(false);
  });

  it("totals the whole Trip, never negative, with no Shortfall in Stage 1", async () => {
    const { tripId } = await newTrip();
    const view = (await getPoolLogFor(guy(), tripId, { member: memberIdOf("น้อง") }))!;
    expect(view.totals).toEqual({ inSatang: 2_500_000, outSatang: 0, poolSatang: 2_500_000, shortfallSatang: 0 });
  });

  it("offers every Member in Trip order, Collections newest first, and the Bangkok days with entries", async () => {
    const { tripId, c1, c2 } = await newTrip();
    const { filterOptions } = (await getPoolLogFor(guy(), tripId))!;
    expect(filterOptions.members.map((m) => m.displayName)).toEqual(["ต้น", "แพร", "Guy", "น้อง"]);
    expect(filterOptions.collections.map((c) => c.collectionId)).toEqual([c2, c1]);
    expect(filterOptions.days).toEqual(["2027-01-05", "2027-01-03", "2027-01-02"]);
  });

  it("filters by Member, Collection and Bangkok day, and counts every match", async () => {
    const { tripId, c1, p2, p4 } = await newTrip();
    const byGuy = (await getPoolLogFor(ton(), tripId, { member: memberIdOf("Guy"), collection: c1 }))!;
    expect(byGuy.entries.map((e) => e.entryId)).toEqual([p4, p2]);
    expect(byGuy.match).toEqual({ count: 2, inSatang: 1_000_000, outSatang: 0 });

    const lateNight = (await getPoolLogFor(ton(), tripId, { date: "2027-01-05" }))!;
    expect(lateNight.entries.map((e) => e.entryId)).toEqual([p4]);
  });

  // SUC-84, the digest card's button: the same 20:00 to 20:00 Bangkok window, not the calendar day.
  it("opens on a digest window: 20:00 Bangkok the day before up to, not including, 20:00 on the day", async () => {
    const { tripId, p2, p3, p4 } = await newTrip();
    const idsOf = async (window: string) => (await getPoolLogFor(ton(), tripId, { window }))!.entries.map((e) => e.entryId);
    // 3 Jan: from 2 Jan 13:00 UTC to 3 Jan 13:00 UTC. p1 (2 Jan 02:00 UTC) is before it.
    expect(await idsOf("2027-01-03")).toEqual([p3, p2]);
    expect(await idsOf("2027-01-04")).toEqual([]);
    // p4 is at 4 Jan 18:30 UTC, 01:30 on 5 Jan in Bangkok: the 5 Jan window, not the calendar day's 4 Jan.
    expect(await idsOf("2027-01-05")).toEqual([p4]);
    const view = (await getPoolLogFor(ton(), tripId, { window: "2027-01-03" }))!;
    expect(view.filters).toEqual({ window: "2027-01-03" });
    expect(view.match).toEqual({ count: 2, inSatang: 900_000, outSatang: 0 });
  });

  it("searches Member names and Collection names, the default name included, ignoring case", async () => {
    const { tripId, p1, p2, p3, p4 } = await newTrip();
    const ids = async (q: string) => (await getPoolLogFor(ton(), tripId, { q }))!.entries.map((e) => e.entryId);
    expect(await ids("guy")).toEqual([p4, p2]);
    expect(await ids("ที่พัก")).toEqual([p3]);
    expect(await ids("รอบที่ 1")).toEqual([p4, p2, p1]);
    expect(await ids("บอล")).toEqual([]);
  });

  it("finds a row by a protected term pasted from the screen, which carries a word joiner (SUC-99)", async () => {
    const { tripId } = await newTrip();
    const expenseId = await ownCost(tripId, { title: "กองกลาง" });
    const found = (await getPoolLogFor(guy(), tripId, { q: "กอง\u2060กลาง" }))!.entries.filter((e) => e.kind === "ownMoneyCost");
    expect(found.map((e) => e.entryId)).toContain(expenseId);
    expect((await getPoolLogFor(guy(), tripId, { q: "กองกลาง" }))!.entries.some((e) => e.kind === "ownMoneyCost")).toBe(true);
  });

  it("matches a search typed in decomposed form (NFC)", async () => {
    const { tripId } = await newTrip();
    fake.tables("members").find((m) => m.name === "Guy")!.name = "Zoé";
    const view = (await getPoolLogFor(ton(), tripId, { q: "zoé" }))!;
    expect(view.match?.count).toBe(2);
  });

  it("shows `limit` entries but counts every match, with more to come", async () => {
    const { tripId, p4 } = await newTrip();
    const view = (await getPoolLogFor(ton(), tripId, { q: "Guy", limit: 1 }))!;
    expect(view.entries.map((e) => e.entryId)).toEqual([p4]);
    expect(view.match).toEqual({ count: 2, inSatang: 1_000_000, outSatang: 0 });
    expect(view.hasMore).toBe(true);

    const page = (await getPoolLogFor(ton(), tripId, { limit: 3 }))!;
    expect(page.entries).toHaveLength(3);
    expect(page.entries[0]!.entryId).toBe(p4);
    expect(page.hasMore).toBe(true);
  });

  it("drops a Member or Collection filter that isn't in the Trip", async () => {
    const { tripId } = await newTrip();
    const view = (await getPoolLogFor(ton(), tripId, { member: "someoneElse", collection: "elsewhere", date: "2027-01-03" }))!;
    expect(view.filters).toEqual({ date: "2027-01-03" });
    expect(view.match?.count).toBe(2);
  });

  it("marks a payment edited only when its change history has an edit", async () => {
    const { tripId, c1, p1 } = await newTrip();
    // An edit of a Collection never marks a payment: only the record itself counts.
    await updateCollection.execute(ton(), { tripId, collectionId: c1, name: "", dueDate: "2027-01-20" });
    fake.tables("change_history").push({ $id: "h1", $createdAt: "2027-01-06T00:00:00.000Z", $sequence: "999", tripId, memberId: memberIdOf("แพร"), action: "payment_updated", targetId: p1, fields: null, reason: null });
    const view = (await getPoolLogFor(ton(), tripId))!;
    expect(view.entries.filter((e) => e.isEdited).map((e) => e.entryId)).toEqual([p1]);
  });

  it("never sends a LINE user ID", async () => {
    const { tripId } = await newTrip();
    const json = JSON.stringify(await getPoolLogFor(guy(), tripId));
    for (const id of [TON, PRAE, GUY]) expect(json).not.toContain(id);
  });
});

describe("getChangeHistoryFor", () => {
  it("is null for anyone who isn't a Member", async () => {
    const { tripId } = await newTrip();
    expect(await getChangeHistoryFor(stranger(), tripId)).toBeNull();
    expect(await getChangeHistoryFor(as(null), tripId)).toBeNull();
  });

  it("lists every change newest first, with who did it, what, and each field", async () => {
    const { tripId, c1, p3 } = await newTrip();
    at("2027-01-07T01:00:00Z");
    await updateCollection.execute(prae(), { tripId, collectionId: c1, name: "ค่าตั๋ว", dueDate: "2027-01-20" });
    const { changes, hasMore } = (await getChangeHistoryFor(guy(), tripId))!;

    expect(hasMore).toBe(false);
    expect(changes.map((c) => [c.action, c.subject.kind])).toEqual([
      ["edit", "collection"],
      ["create", "collectionPayment"],
      ["create", "collectionPayment"],
      ["create", "collectionPayment"],
      ["create", "collectionPayment"],
      ["create", "collection"],
      ["create", "collection"],
      // SUC-61: the set-up added น้อง by name, after แพร and Guy joined by the Invite link.
      ["create", "member"],
      ["create", "memberJoined"],
      ["create", "memberJoined"],
    ]);
    expect(changes[0]).toMatchObject({
      at: "2027-01-07T01:00:00.000Z",
      actor: { memberId: memberIdOf("แพร"), displayName: "แพร", isViewer: false },
      subject: { kind: "collection", recordId: c1, collection: { collectionId: c1, collectionNumber: 1, name: "ค่าตั๋ว" } },
      fields: [
        { field: "name", after: "ค่าตั๋ว" },
        { field: "dueDate", before: "2027-01-15", after: "2027-01-20" },
      ],
    });
    expect(changes.find((c) => c.subject.recordId === p3)).toMatchObject({
      actor: { displayName: "ต้น" },
      subject: { kind: "collectionPayment", member: { displayName: "น้อง" }, collection: { collectionNumber: 2 }, via: "manual" },
      fields: [
        { field: "amount", after: 500_000 },
        { field: "method", after: "transfer" },
        { field: "receivedDate", after: "2027-01-03" },
      ],
    });
  });

  it("shows a Collection's own amounts per Member, and names a deleted Collection by its number", async () => {
    const { tripId } = await newTrip();
    at("2027-01-08T01:00:00Z");
    const { collectionId: c3 } = await createCollection.execute(ton(), {
      tripId,
      name: "",
      amount: "1,000",
      dueDate: "2027-02-01",
      amounts: { [memberIdOf("น้อง")]: "0" },
    });
    at("2027-01-08T02:00:00Z");
    await deleteCollection.execute(ton(), { tripId, collectionId: c3 });
    const { changes } = (await getChangeHistoryFor(ton(), tripId, { record: c3 }))!;

    expect(changes.map((c) => c.action)).toEqual(["delete", "create"]);
    const ref = { collectionId: c3, collectionNumber: 3, name: "เก็บเงินรอบที่ 3" };
    expect(changes[0]!.subject).toEqual({ kind: "collection", recordId: c3, collection: ref });
    expect(changes[0]!.actor).toMatchObject({ displayName: "ต้น", isViewer: true });
    expect(changes[1]!.fields).toEqual([
      { field: "dueDate", after: "2027-02-01" },
      { field: "amount", after: 100_000 },
      { field: "memberAmount", member: { memberId: memberIdOf("น้อง"), displayName: "น้อง", isViewer: false }, after: 0 },
    ]);
    expect(changes[0]!.fields).toContainEqual({ field: "amount", before: 100_000 });
  });

  it("shows one record's changes, and every change when the record isn't in the Trip", async () => {
    const { tripId, p2 } = await newTrip();
    const one = (await getChangeHistoryFor(ton(), tripId, { record: p2 }))!;
    expect(one.changes.map((c) => c.subject.recordId)).toEqual([p2]);
    expect(one.record).toMatchObject({ kind: "collectionPayment", recordId: p2, member: { displayName: "Guy" } });

    const all = (await getChangeHistoryFor(ton(), tripId, { record: "elsewhere" }))!;
    expect(all.record).toBeUndefined();
    expect(all.changes).toHaveLength(9);
  });

  it("names an actor who has since been removed from the Trip by the name kept on the change", async () => {
    const { tripId, c1 } = await newTrip();
    const row = fake.tables("change_history").find((h) => h.targetId === c1)!;
    expect(row.memberName).toBeTruthy();
    row.memberId = "removedHolder";
    const change = (await getChangeHistoryFor(guy(), tripId, { record: c1 }))!.changes[0]!;
    expect(change.actor).toEqual({ memberId: "removedHolder", displayName: `${row.memberName} (ออกจากทริปแล้ว)`, isViewer: false });
  });

  it("falls back to a stand-in name for a removed actor on a change recorded before names were kept", async () => {
    const { tripId, c1 } = await newTrip();
    const row = fake.tables("change_history").find((h) => h.targetId === c1)!;
    row.memberId = "removedHolder";
    delete row.memberName;
    const change = (await getChangeHistoryFor(guy(), tripId, { record: c1 }))!.changes[0]!;
    expect(change.actor).toEqual({ memberId: "removedHolder", displayName: "อดีตสมาชิก", isViewer: false });
  });

  it("names the AI app's host a change came through (SUC-90) only when its row says so", async () => {
    const { tripId, c1, c2 } = await newTrip();
    fake.tables("change_history").find((h) => h.targetId === c1)!.viaHost = "chatgpt.com";
    const { changes } = (await getChangeHistoryFor(guy(), tripId))!;
    expect(changes.find((c) => c.subject.recordId === c1)!.via).toBe("chatgpt.com");
    expect(changes.find((c) => c.subject.recordId === c2)).not.toHaveProperty("via");
  });

  it("shows a row made through Claude before SUC-90 (via: claude, no host) as claude.ai", async () => {
    const { tripId, c1 } = await newTrip();
    fake.tables("change_history").find((h) => h.targetId === c1)!.via = "claude";
    const { changes } = (await getChangeHistoryFor(guy(), tripId))!;
    expect(changes.find((c) => c.subject.recordId === c1)!.via).toBe("claude.ai");
  });

  it("pages by `limit`", async () => {
    const { tripId } = await newTrip();
    const page = (await getChangeHistoryFor(ton(), tripId, { limit: 4 }))!;
    expect(page.changes).toHaveLength(4);
    expect(page.hasMore).toBe(true);
  });

  it("carries the actor's reason, and never a LINE user ID", async () => {
    const { tripId, p1 } = await newTrip();
    fake.tables("change_history").filter((c) => !String(c.action).startsWith("promptpay_"))[0]!.reason = "ใส่ยอดผิด";
    const { changes } = (await getChangeHistoryFor(guy(), tripId))!;
    expect(changes.filter((c) => c.reason === "ใส่ยอดผิด")).toHaveLength(1);
    expect(changes.find((c) => c.subject.recordId === p1)).not.toHaveProperty("reason");
    const json = JSON.stringify(changes);
    for (const id of [TON, PRAE, GUY]) expect(json).not.toContain(id);
  });
});

// ---------------------------------------------------------------- SUC-84 PR 2: own-money costs in the Pool log (ADR 0009 sections 2 and 3)

/** แพร's ฿600 own-money cost for everyone: 4 Members, ฿150 each. */
async function ownCost(tripId: string, patch: Record<string, unknown> = {}) {
  const { expenseId } = await recordOwnMoneyCost.execute(prae(), {
    tripId,
    title: "มัดจำที่พัก",
    amount: "600",
    spentOn: "2027-01-05",
    categoryId: "stay",
    note: "",
    chargedTo: "all",
    ...patch,
  });
  return expenseId;
}
const costRow = (expenseId: string) => fake.tables("pool_expenses").find((e) => e.$id === expenseId)!;

describe("an own-money cost in the Pool log", () => {
  it("is a row every Member sees, which adds to no total and to neither direction", async () => {
    const { tripId } = await newTrip();
    const before = (await getPoolLogFor(guy(), tripId))!;
    at("2027-01-05T05:00:00Z");
    const expenseId = await ownCost(tripId);
    for (const who of [ton(), guy(), prae()]) {
      const view = (await getPoolLogFor(who, tripId))!;
      expect(view.totals).toEqual(before.totals);
      const entry = view.entries.find((e) => e.kind === "ownMoneyCost");
      expect(entry).toEqual({
        kind: "ownMoneyCost",
        entryId: expenseId,
        at: "2027-01-05T05:00:00.000Z",
        satang: 60_000,
        expenseId,
        title: "มัดจำที่พัก",
        category: expect.objectContaining({ categoryId: "stay" }),
        shareCount: 4,
        payer: expect.objectContaining({ memberId: memberIdOf("แพร"), displayName: "แพร" }),
        hasNoReceipt: true,
        isEdited: false,
      });
    }
    expect((await getPoolLogFor(guy(), tripId))!.entries.find((e) => e.kind === "ownMoneyCost")!.satang).toBe(60_000);
    expect(await getPoolLogFor(stranger(), tripId)).toBeNull();
    // Not money in and not money out: the in and out filters leave it out, and the match sums skip it.
    for (const dir of ["in", "out"] as const) {
      expect((await getPoolLogFor(guy(), tripId, { dir }))!.entries.some((e) => e.kind === "ownMoneyCost")).toBe(false);
    }
    const matched = (await getPoolLogFor(guy(), tripId, { q: "มัดจำ" }))!;
    expect(matched.match).toEqual({ count: 1, inSatang: 0, outSatang: 0 });
  });

  it("says plainly when it has no Receipt, and stops saying it once one is attached", async () => {
    const { tripId } = await newTrip();
    const expenseId = await ownCost(tripId);
    const flag = async () => ((await getPoolLogFor(guy(), tripId))!.entries.find((e) => e.kind === "ownMoneyCost") as { hasNoReceipt: boolean }).hasNoReceipt;
    expect(await flag()).toBe(true);
    costRow(expenseId).receiptFileId = "receipt-file-1";
    expect(await flag()).toBe(false);
  });

  it("filters by category and by a Member who shares it or paid it", async () => {
    const { tripId } = await newTrip();
    await ownCost(tripId, { chargedTo: "some", member: [memberIdOf("Guy")] });
    const kinds = async (query: Parameters<typeof getPoolLogFor>[2]) => (await getPoolLogFor(ton(), tripId, query))!.entries.filter((e) => e.kind === "ownMoneyCost").length;
    expect(await kinds({ category: "stay" })).toBe(1);
    expect(await kinds({ category: "food" })).toBe(0);
    expect(await kinds({ member: memberIdOf("Guy") })).toBe(1);
    expect(await kinds({ member: memberIdOf("แพร") })).toBe(1);
    expect(await kinds({ member: memberIdOf("ต้น") })).toBe(0);
    expect(await kinds({ q: "แพร" })).toBe(1);
  });

  it("is a box of what the Pool owes each Member, from the costs still owed, for every Member", async () => {
    const { tripId } = await newTrip();
    const first = await ownCost(tripId);
    await ownCost(tripId, { title: "ค่ารถ", amount: "100" });
    costRow(first).receiptFileId = "receipt-file-1";
    for (const who of [ton(), guy()]) {
      const view = (await getPoolLogFor(who, tripId))!;
      expect(view.owed).toEqual([
        { member: expect.objectContaining({ memberId: memberIdOf("แพร"), displayName: "แพร" }), satang: 70_000, costCount: 2, noReceiptCount: 1, isHolder: true },
      ]);
    }
    // A take-back row (PR 3 writes them) comes off what is owed; every satang taken leaves the box at 0.
    await fake.db.createRow({
      databaseId: "tp",
      tableId: "advance_repayments",
      rowId: "taken-1",
      data: { tripId, expenseId: first, memberId: memberIdOf("แพร"), amountSatang: 60_000, paidOn: "2027-01-06", recordedByMemberId: memberIdOf("แพร"), takeBackId: "taken-1" },
    });
    expect((await getPoolLogFor(guy(), tripId))!.owed).toEqual([
      expect.objectContaining({ satang: 10_000, costCount: 1, noReceiptCount: 1 }),
    ]);
  });

  it("keeps the old holder's name in the box, with no one holding it, once the role has moved", async () => {
    const { tripId } = await newTrip();
    await ownCost(tripId);
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("Guy");
    expect((await getPoolLogFor(guy(), tripId))!.owed).toEqual([
      expect.objectContaining({ member: expect.objectContaining({ displayName: "แพร" }), satang: 60_000, isHolder: false }),
    ]);
  });

  it("has no box without an own-money cost, and an ordinary approved Advance never makes one", async () => {
    const { tripId } = await newTrip();
    expect((await getPoolLogFor(guy(), tripId))!.owed).toEqual([]);
    const { expenseId } = await (await import("./advances")).recordAdvance.execute(guy(), {
      tripId, title: "ค่าแท็กซี่", amount: "500", spentOn: "2027-01-05", categoryId: "transport", note: "", chargedTo: "all",
    });
    Object.assign(costRow(expenseId), { advanceStatus: "approved", receiptFileId: "r" });
    const view = (await getPoolLogFor(guy(), tripId))!;
    expect(view.owed).toEqual([]);
    expect(view.entries.some((e) => e.kind === "ownMoneyCost")).toBe(false);
  });
});

describe("an own-money cost in the Change history", () => {
  const editCost = async (who: MutationContext, tripId: string, expenseId: string, patch: Record<string, unknown>) => {
    const version = (await getAdvanceFor(who, tripId, expenseId))!.version;
    return updateAdvance.execute(who, {
      tripId, expenseId, version, title: "มัดจำที่พัก", amount: "600", spentOn: "2027-01-05", categoryId: "stay", note: "", chargedTo: "all", ...patch,
    });
  };

  it("shows added, edited and deleted rows to every Member, with the title and amount, and no payer when the payer did it", async () => {
    const { tripId } = await newTrip();
    at("2027-01-05T05:00:00Z");
    const expenseId = await ownCost(tripId);
    at("2027-01-05T06:00:00Z");
    await editCost(prae(), tripId, expenseId, { amount: "700" });
    at("2027-01-05T07:00:00Z");
    await deleteAdvance.execute(prae(), { tripId, expenseId, version: (await getAdvanceFor(prae(), tripId, expenseId))!.version });
    const { changes } = (await getChangeHistoryFor(guy(), tripId))!;
    const own = changes.filter((c) => c.subject.kind === "ownMoneyCost");
    expect(own.map((c) => c.action)).toEqual(["delete", "edit", "create"]);
    expect(own.map((c) => c.subject)).toEqual([
      { kind: "ownMoneyCost", recordId: expenseId, title: "มัดจำที่พัก", satang: 70_000 },
      { kind: "ownMoneyCost", recordId: expenseId, title: "มัดจำที่พัก", satang: 70_000, was: 60_000 },
      { kind: "ownMoneyCost", recordId: expenseId, title: "มัดจำที่พัก", satang: 60_000 },
    ]);
    expect(own[0]!.actor.displayName).toBe("แพร");
    expect(own[1]!.fields).toEqual([{ field: "amount", before: 60_000, after: 70_000 }]);
    // Every field struck through on the deleted row, as other deletes are.
    expect(own[0]!.fields).toEqual(expect.arrayContaining([{ field: "title", before: "มัดจำที่พัก" }, { field: "amount", before: 70_000 }]));
    expect(own[0]!.fields.some((f) => (f.field as string) === "payer")).toBe(false);
    // One record's changes.
    expect((await getChangeHistoryFor(guy(), tripId, { record: expenseId }))!.changes.map((c) => c.action)).toEqual(["delete", "edit", "create"]);
  });

  it("names the payer on an edit or delete by someone else, after the role changed", async () => {
    const { tripId } = await newTrip();
    const expenseId = await ownCost(tripId);
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("Guy");
    await editCost(ton(), tripId, expenseId, { title: "มัดจำโรงแรม" });
    await deleteAdvance.execute(guy(), { tripId, expenseId, version: (await getAdvanceFor(guy(), tripId, expenseId))!.version });
    const { changes } = (await getChangeHistoryFor(guy(), tripId))!;
    const [deleted, edited, added] = changes.filter((c) => c.subject.kind === "ownMoneyCost");
    expect(deleted).toMatchObject({ action: "delete", actor: { displayName: "Guy" }, subject: { title: "มัดจำโรงแรม", payer: { displayName: "แพร" } } });
    expect(edited).toMatchObject({ action: "edit", actor: { displayName: "ต้น" }, subject: { title: "มัดจำโรงแรม", satang: 60_000, payer: { displayName: "แพร" } } });
    expect(edited!.subject).not.toHaveProperty("was");
    expect(added!.subject).not.toHaveProperty("payer");
  });
});
