import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  actorMemberRow,
  createCollection,
  deleteCollection,
  getCollectionFor,
  getNewCollectionFor,
  listCollectionsFor,
  updateCollection,
} from "./collections";
import { joinTrip, addNameOnlyMember } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder once handed over
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/** ต้น's Trip with แพร (Money holder), กาย and a name-only Member น้อง. */
async function newTrip() {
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
  return tripId;
}

const input = (tripId: string, extra: Record<string, unknown> = {}) => ({
  tripId,
  name: "",
  amount: "10,000",
  dueDate: "2027-01-15",
  ...extra,
});

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useRealTimers();
});

describe("createCollection", () => {
  it("lets the Trip creator ask every Member for the same amount, numbered from 1", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));

    const view = await getCollectionFor(guy(), tripId, collectionId, "2027-01-01");
    expect(view).toMatchObject({ number: 1, name: null, dueDate: "2027-01-15", isOverdue: false, canManage: false });
    expect(view!.members.map((m) => [m.displayName, m.owedSatang, m.status])).toEqual([
      ["ต้น", 1000000, "unpaid"],
      ["แพร", 1000000, "unpaid"],
      ["กาย", 1000000, "unpaid"],
      ["น้อง", 1000000, "unpaid"],
    ]);
    expect(view!.totals).toEqual({ totalSatang: 4000000, collectedSatang: 0, memberCount: 4, paidCount: 0 });
  });

  it("lets the Money holder create one too, and numbers the next one after the last", async () => {
    const tripId = await newTrip();
    await createCollection.execute(ton(), input(tripId));
    const { collectionId } = await createCollection.execute(prae(), input(tripId, { name: "  ค่าที่พัก  " }));
    const view = await getCollectionFor(prae(), tripId, collectionId);
    expect(view).toMatchObject({ number: 2, name: "ค่าที่พัก", canManage: true });
  });

  it("keeps each Member's own amount, 0 meaning they don't pay this time", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(
      ton(),
      input(tripId, { amounts: { [memberIdOf("กาย")]: "5,000.50", [memberIdOf("น้อง")]: "0" } }),
    );
    const view = (await getCollectionFor(ton(), tripId, collectionId))!;
    expect(view.members.find((m) => m.displayName === "กาย")).toMatchObject({ owedSatang: 500050, status: "unpaid" });
    expect(view.members.find((m) => m.displayName === "น้อง")).toMatchObject({ owedSatang: 0, status: "exempt", remainingSatang: 0 });
    expect(view.totals).toEqual({ totalSatang: 2500050, collectedSatang: 0, memberCount: 3, paidCount: 0 });
  });

  it("asks a Member who joins later for the Collection's amount", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    await joinTrip.execute(stranger(), { token: fake.tables("invites")[0]!.token as string });
    const view = (await getCollectionFor(stranger(), tripId, collectionId))!;
    expect(view.members.find((m) => m.isViewer)).toMatchObject({ owedSatang: 1000000, status: "unpaid" });
  });

  it("writes the Collection and a change-history row together", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    expect(fake.tables("change_history").filter((c) => !/^(promptpay_|member_)/.test(String(c.action)))).toEqual([
      expect.objectContaining({ tripId, memberId: memberIdOf("ต้น"), action: "collection_created", targetId: collectionId }),
    ]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses a plain Member, a non-member, a signed-out person and a Closed Trip, and never writes", async () => {
    const tripId = await newTrip();
    for (const ctx of [guy(), stranger(), as(null)]) {
      await expect(createCollection.execute(ctx, input(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    }
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(createCollection.execute(ton(), input(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("collections")).toEqual([]);
  });

  it("names what to fix: amount, due date, a Member's amount, the name", async () => {
    const tripId = await newTrip();
    const issues = async (extra: Record<string, unknown>) =>
      ((await createCollection.execute(ton(), input(tripId, extra)).catch((e: unknown) => e)) as InvalidInputError).issues;

    expect(await issues({ amount: "" })).toEqual([{ path: "amount", code: "required" }]);
    expect(await issues({ amount: "ten" })).toEqual([{ path: "amount", code: "invalid" }]);
    expect(await issues({ amount: "1.234" })).toEqual([{ path: "amount", code: "invalid" }]);
    expect(await issues({ amount: "0" })).toEqual([{ path: "amount", code: "too_small" }]);
    expect(await issues({ dueDate: "" })).toEqual([{ path: "dueDate", code: "required" }]);
    expect(await issues({ dueDate: "2027-02-30" })).toEqual([{ path: "dueDate", code: "invalid" }]);
    expect(await issues({ dueDate: "2020-01-01" })).toEqual([{ path: "dueDate", code: "past" }]);
    expect(await issues({ amounts: { [memberIdOf("กาย")]: "-5" } })).toEqual([{ path: `amounts.${memberIdOf("กาย")}`, code: "invalid" }]);
    expect(await issues({ name: "ก".repeat(61) })).toEqual([{ path: "name", code: "too_long" }]);
    expect(await issues({ amounts: { someoneElse: "5" } })).toEqual([{ path: "amounts.someoneElse", code: "invalid" }]);
    expect(fake.tables("collections")).toEqual([]);
  });

  it("allows a due date of today on the Bangkok calendar", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-14T18:00:00Z")); // 15 Jan, 01:00 in Bangkok
    const tripId = await newTrip();
    await expect(createCollection.execute(ton(), input(tripId, { dueDate: "2027-01-15" }))).resolves.toBeDefined();
    await expect(createCollection.execute(ton(), input(tripId, { dueDate: "2027-01-14" }))).rejects.toBeInstanceOf(InvalidInputError);
  });
});

describe("getCollectionFor", () => {
  it("is null for a non-member, a signed-out person, another Trip's Collection and a bad ID", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    expect(await getCollectionFor(stranger(), tripId, collectionId)).toBeNull();
    expect(await getCollectionFor(as(null), tripId, collectionId)).toBeNull();
    expect(await getCollectionFor(ton(), tripId, "../x")).toBeNull();
    expect(await getCollectionFor(ton(), tripId, "missing")).toBeNull();

    const { tripId: otherTrip } = await createTrip.execute(stranger(), {
      details: { name: "อื่น", destination: "Osaka", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "KIX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    expect(await getCollectionFor(stranger(), otherTrip, collectionId)).toBeNull();
  });

  it("is overdue only after the due date, and marks the viewer and the Money holder", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    expect((await getCollectionFor(guy(), tripId, collectionId, "2027-01-15"))!.isOverdue).toBe(false);
    const view = (await getCollectionFor(guy(), tripId, collectionId, "2027-01-16"))!;
    expect(view.isOverdue).toBe(true);
    expect(view.members.filter((m) => m.isViewer).map((m) => m.displayName)).toEqual(["กาย"]);
    expect(view.members.filter((m) => m.isMoneyHolder).map((m) => m.displayName)).toEqual(["แพร"]);
    expect(view.holderName).toBe("แพร");
    expect(JSON.stringify(view)).not.toContain(TON);
  });

  it("says who recorded the latest payment, how and when", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    await recordPayment.execute(prae(), {
      tripId,
      collectionId,
      memberId: memberIdOf("กาย"),
      amount: "5,000",
      receivedDate: "2026-12-01",
      method: "cash",
    });
    const view = (await getCollectionFor(guy(), tripId, collectionId))!;
    expect(view.members.find((m) => m.displayName === "กาย")).toMatchObject({
      status: "partial",
      paidSatang: 500000,
      remainingSatang: 500000,
      paidVia: "manual",
      method: "cash",
      recordedByName: "แพร",
      confirmedAt: expect.any(String),
    });
    expect(view.canDelete).toBe(false);
  });
});

describe("listCollectionsFor and getNewCollectionFor", () => {
  it("lists a Trip's Collections in order for its Members, and says who may add one", async () => {
    const tripId = await newTrip();
    await createCollection.execute(ton(), input(tripId, { dueDate: "2027-03-01" }));
    await createCollection.execute(ton(), input(tripId, { name: "มัดจำ" }));
    expect(await listCollectionsFor(guy(), tripId)).toEqual({
      canManage: false,
      collections: [
        expect.objectContaining({ number: 1, name: null, dueDate: "2027-03-01" }),
        expect.objectContaining({ number: 2, name: "มัดจำ" }),
      ],
    });
    expect((await listCollectionsFor(prae(), tripId))!.canManage).toBe(true);
    expect(await listCollectionsFor(stranger(), tripId)).toBeNull();
  });

  it("a Trip being deleted: actorMemberRow is null, so no Member reads it any more", async () => {
    const tripId = await newTrip();
    expect(await actorMemberRow(guy(), tripId)).not.toBeNull();
    fake.tables("trips").find((t) => t.$id === tripId)!.deletingAt = "2027-01-01T00:00:00.000Z";
    for (const ctx of [ton(), prae(), guy()]) {
      expect(await actorMemberRow(ctx, tripId)).toBeNull();
      expect(await listCollectionsFor(ctx, tripId)).toBeNull();
    }
  });

  it("gives the New Collection form every Member and the next number, only to the Trip creator or Money holder", async () => {
    const tripId = await newTrip();
    await createCollection.execute(ton(), input(tripId));
    expect(await getNewCollectionFor(prae(), tripId)).toEqual({
      collectionNumber: 2,
      members: ["ต้น", "แพร", "กาย", "น้อง"].map((name) => ({ memberId: memberIdOf(name), displayName: name })),
      leftMembers: [],
      tripStartDate: "2027-04-03",
    });
    expect(await getNewCollectionFor(guy(), tripId)).toBeNull();
    expect(await getNewCollectionFor(stranger(), tripId)).toBeNull();
  });
});

describe("updateCollection and deleteCollection", () => {
  it("lets the Trip creator or Money holder rename a Collection and move its due date", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    await updateCollection.execute(prae(), { tripId, collectionId, name: "มัดจำ", dueDate: "2027-02-01" });
    expect(await getCollectionFor(ton(), tripId, collectionId)).toMatchObject({ name: "มัดจำ", dueDate: "2027-02-01" });
    await expect(updateCollection.execute(guy(), { tripId, collectionId, name: "", dueDate: "2027-02-01" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(fake.tables("change_history").filter((c) => !/^(promptpay_|member_)/.test(String(c.action))).map((c) => c.action)).toEqual(["collection_created", "collection_updated"]);
  });

  it("deletes a Collection with nothing paid, with its own amounts", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId, { amounts: { [memberIdOf("น้อง")]: "0" } }));
    await expect(deleteCollection.execute(guy(), { tripId, collectionId })).rejects.toBeInstanceOf(ForbiddenError);
    await deleteCollection.execute(prae(), { tripId, collectionId });
    expect(fake.tables("collections")).toEqual([]);
    expect(fake.tables("collection_amounts")).toEqual([]);
    expect(fake.tables("change_history").filter((c) => !/^(promptpay_|member_)/.test(String(c.action))).map((c) => c.action)).toEqual(["collection_created", "collection_deleted"]);
  });

  it("keeps per-field changes in the change history: money in satang, dates as YYYY-MM-DD", async () => {
    const tripId = await newTrip();
    const nong = memberIdOf("น้อง");
    const { collectionId } = await createCollection.execute(ton(), input(tripId, { amounts: { [nong]: "0", [memberIdOf("กาย")]: "10,000" } }));
    await updateCollection.execute(prae(), { tripId, collectionId, name: "มัดจำ", dueDate: "2027-01-15" });
    await deleteCollection.execute(prae(), { tripId, collectionId });
    const fields = fake.tables("change_history").filter((c) => !/^(promptpay_|member_)/.test(String(c.action))).map((c) => [c.action, JSON.parse(c.fields as string)]);
    expect(fields).toEqual([
      [
        "collection_created",
        [
          { field: "dueDate", after: "2027-01-15" },
          { field: "amountSatang", after: 1000000 },
          { field: "amountSatang", after: 0, memberId: nong },
        ],
      ],
      ["collection_updated", [{ field: "name", before: null, after: "มัดจำ" }]],
      [
        "collection_deleted",
        [
          { field: "number", before: 1 },
          { field: "name", before: "มัดจำ" },
          { field: "dueDate", before: "2027-01-15" },
          { field: "amountSatang", before: 1000000 },
          { field: "amountSatang", before: 0, memberId: nong },
        ],
      ],
    ]);
  });

  it("refuses to delete when a payment lands between authorize and the write", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    const listRows = fake.db.listRows.bind(fake.db);
    let paymentReads = 0;
    vi.spyOn(fake.db, "listRows").mockImplementation(async (params) => {
      const result = await listRows(params as never);
      // Right after authorize saw no payments, a Slip arrives.
      if ((params as unknown as { tableId: string }).tableId === "payments" && ++paymentReads === 1) {
        fake.tables("payments").push({ $id: "p1", tripId, collectionId, memberId: memberIdOf("น้อง"), amountSatang: 100, status: "waiting" });
      }
      return result as never;
    });
    await expect(deleteCollection.execute(ton(), { tripId, collectionId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(paymentReads).toBe(2);
    expect(fake.tables("collections")).toHaveLength(1);
    expect(fake.tables("change_history").filter((c) => !/^(promptpay_|member_)/.test(String(c.action))).map((c) => c.action)).toEqual(["collection_created"]);
  });

  it("refuses to delete a Collection once anything is paid against it, or on a Closed Trip", async () => {
    const tripId = await newTrip();
    const { collectionId } = await createCollection.execute(ton(), input(tripId));
    const { collectionId: other } = await createCollection.execute(ton(), input(tripId));
    await recordPayment.execute(ton(), {
      tripId,
      collectionId,
      memberId: memberIdOf("น้อง"),
      amount: "1",
      receivedDate: "2026-12-01",
      method: "transfer",
    });
    await expect(deleteCollection.execute(ton(), { tripId, collectionId })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(deleteCollection.execute(ton(), { tripId, collectionId: other })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("collections")).toHaveLength(2);
  });
});
