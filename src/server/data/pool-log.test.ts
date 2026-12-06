import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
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

  it("searches Member names and Collection names, the default name included, ignoring case", async () => {
    const { tripId, p1, p2, p3, p4 } = await newTrip();
    const ids = async (q: string) => (await getPoolLogFor(ton(), tripId, { q }))!.entries.map((e) => e.entryId);
    expect(await ids("guy")).toEqual([p4, p2]);
    expect(await ids("ที่พัก")).toEqual([p3]);
    expect(await ids("รอบที่ 1")).toEqual([p4, p2, p1]);
    expect(await ids("บอล")).toEqual([]);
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
