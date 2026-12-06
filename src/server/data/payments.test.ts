import { beforeEach, describe, expect, it, vi } from "vitest";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createCollection, getCollectionFor } from "./collections";
import { addNameOnlyMember, joinTrip, moneyRecords } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getPartPayQrFor, getPayFor, hasConfirmedPayment, hasMoneyRecorded, recordPayment, voidPayment } from "./payments";
import * as poolWallets from "./pool-wallets";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const { acceptMoneyHolder, getMoneyHolderMemberId, moneyHolderLock, proposeMoneyHolder } = poolWallets;

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";
const PRAE_PROMPTPAY = "0898765432";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });

const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/** ต้น's Trip: แพร is Money holder, กาย a Member, น้อง a name-only Member. One ฿10,000 Collection. */
async function setup() {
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
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: PRAE_PROMPTPAY });
  const { collectionId } = await createCollection.execute(ton(), {
    tripId,
    amount: "10,000",
    dueDate: "2027-01-15",
    amounts: { [memberIdOf("ต้น")]: "0" },
  });
  return { tripId, collectionId };
}

const payment = (tripId: string, collectionId: string, extra: Record<string, unknown> = {}) => ({
  tripId,
  collectionId,
  memberId: memberIdOf("กาย"),
  amount: "10,000",
  receivedDate: "2026-12-01",
  method: "transfer",
  ...extra,
});

const standingOf = async (tripId: string, collectionId: string, name: string) =>
  (await getCollectionFor(ton(), tripId, collectionId))!.members.find((m) => m.displayName === name)!;

beforeEach(() => {
  fake = fakeTablesDb();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("recordPayment: who may record", () => {
  it("lets the Money holder and the Trip creator record, with who recorded it", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "4,000", method: "cash" }));
    await recordPayment.execute(ton(), payment(tripId, collectionId, { amount: "6,000" }));
    expect(fake.tables("payments")).toEqual([
      expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 400000, status: "confirmed", via: "manual", method: "cash", recordedByMemberId: memberIdOf("แพร") }),
      expect.objectContaining({ amountSatang: 600000, method: "transfer", recordedByMemberId: memberIdOf("ต้น") }),
    ]);
    expect(await standingOf(tripId, collectionId, "กาย")).toMatchObject({ status: "paid", paidSatang: 1000000, latestPaidSatang: 600000, recordedByName: "ต้น" });
  });

  it("refuses a plain Member, a non-member, a signed-out person and a Closed Trip, and never writes", async () => {
    const { tripId, collectionId } = await setup();
    for (const ctx of [guy(), stranger(), as(null)]) {
      await expect(recordPayment.execute(ctx, payment(tripId, collectionId))).rejects.toBeInstanceOf(ForbiddenError);
    }
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(recordPayment.execute(ton(), payment(tripId, collectionId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("payments")).toEqual([]);
    expect(fake.tables("change_history").filter((c) => !String(c.action).startsWith("promptpay_")).map((c) => c.action)).toEqual(["member_joined", "member_joined", "member_added", "collection_created"]);
  });

  it("refuses a Member or Collection of another Trip", async () => {
    const { tripId, collectionId } = await setup();
    const { tripId: other } = await createTrip.execute(stranger(), {
      details: { name: "อื่น", destination: "Osaka", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "KIX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    await expect(recordPayment.execute(ton(), payment(tripId, collectionId, { memberId: memberIdOf("คนอื่น") }))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(recordPayment.execute(stranger(), payment(other, collectionId, { memberId: memberIdOf("คนอื่น") }))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(fake.tables("payments")).toEqual([]);
  });

  it("refuses while a new Money holder is asked and hasn't answered", async () => {
    const { tripId, collectionId } = await setup();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId))).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getCollectionFor(ton(), tripId, collectionId))!.isHolderChangePending).toBe(true);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("refuses when the request arrives between authorize and the write", async () => {
    const { tripId, collectionId } = await setup();
    const listRows = fake.db.listRows.bind(fake.db);
    let walletReads = 0;
    vi.spyOn(fake.db, "listRows").mockImplementation(async (params) => {
      const result = await listRows(params as never);
      // authorize read no request; the Trip creator asks a new Money holder before run reads again.
      if ((params as unknown as { tableId: string }).tableId === "pool_wallets" && ++walletReads === 1) {
        await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
      }
      return result as never;
    });
    // Nothing is confirmed while the request is open.
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(walletReads).toBeGreaterThanOrEqual(2);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("refuses when the Trip closes between authorize and the write", async () => {
    const { tripId, collectionId } = await setup();
    const getRow = fake.db.getRow.bind(fake.db);
    let tripReads = 0;
    vi.spyOn(fake.db, "getRow").mockImplementation(async (params) => {
      const row = { ...(await getRow(params as never)) };
      // authorize read an open Trip; the Trip creator closes it before the write.
      if ((params as unknown as { tableId: string }).tableId === "trips" && ++tripReads === 1) fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
      return row as never;
    });
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId))).rejects.toBeInstanceOf(ForbiddenError);
    // At least once in authorize and again in run (actorMemberRow reads the Trip too, SUC-29).
    expect(tripReads).toBeGreaterThanOrEqual(2);
    expect(fake.tables("payments")).toEqual([]);
  });
});

describe("acceptMoneyHolder against a payment confirmed at the same time", () => {
  it("puts the old Money holder back when a payment was confirmed while it wrote", async () => {
    const { tripId } = await setup();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    // Not locked at authorize or at the pre-write check; locked by the time the write lands.
    vi.spyOn(moneyHolderLock, "hasMoneyMoved").mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    await expect(acceptMoneyHolder.execute(signedInJustNow(guy()), { tripId, promptPayId: "0811112222" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getMoneyHolderMemberId(fake.db, tripId)).toBe(memberIdOf("แพร"));
    expect(fake.tables("pool_wallets")[0]).toMatchObject({ promptPayId: PRAE_PROMPTPAY, pendingHolderMemberId: null });
  });

  it("is refused once a payment is confirmed", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId));
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("recordPayment: amounts", () => {
  it("leaves a Member part paid when less than owed", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "2,500.50" }));
    expect(await standingOf(tripId, collectionId, "กาย")).toMatchObject({ status: "partial", paidSatang: 250050, remainingSatang: 749950 });
  });

  it("records an overpayment in full: paid, and the next Collection still asks the full amount", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "12,000" }));
    expect(await standingOf(tripId, collectionId, "กาย")).toMatchObject({ status: "paid", paidSatang: 1200000, remainingSatang: 0 });
    expect((await getCollectionFor(ton(), tripId, collectionId))!.totals.collectedSatang).toBe(1200000);

    const { collectionId: next } = await createCollection.execute(ton(), { tripId, amount: "5,000", dueDate: "2027-03-01" });
    expect(await standingOf(tripId, next, "กาย")).toMatchObject({ status: "unpaid", remainingSatang: 500000 });
  });

  it("records for a name-only Member", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(ton(), payment(tripId, collectionId, { memberId: memberIdOf("น้อง"), method: "cash" }));
    expect(await standingOf(tripId, collectionId, "น้อง")).toMatchObject({ status: "paid", recordedByName: "ต้น" });
  });

  it("keeps an exempt Member exempt and out of the counts, even if money comes in", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { memberId: memberIdOf("ต้น"), amount: "100" }));
    const view = (await getCollectionFor(guy(), tripId, collectionId))!;
    expect(view.members.find((m) => m.displayName === "ต้น")).toMatchObject({ status: "exempt", owedSatang: 0, remainingSatang: 0 });
    expect(view.totals).toMatchObject({ memberCount: 3, paidCount: 0, totalSatang: 3000000, collectedSatang: 10000 });
  });

  it("writes the payment and its change-history row, with the amounts in satang", async () => {
    const { tripId, collectionId } = await setup();
    const { paymentId } = await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "1,234.5", note: "  เจอกันที่ออฟฟิศ " }));
    expect(fake.tables("payments")[0]).toMatchObject({ note: "เจอกันที่ออฟฟิศ", receivedDate: "2026-12-01" });
    const change = fake.tables("change_history").find((c) => c.action === "payment_recorded")!;
    expect(change).toMatchObject({ tripId, memberId: memberIdOf("แพร"), targetId: paymentId, reason: null });
    expect(JSON.parse(change.fields as string)).toEqual([
      { field: "amountSatang", after: 123450, memberId: memberIdOf("กาย") },
      { field: "method", after: "transfer" },
      { field: "receivedDate", after: "2026-12-01" },
      { field: "note", after: "เจอกันที่ออฟฟิศ" },
    ]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("parses the typed baht on the server and names what to fix", async () => {
    const { tripId, collectionId } = await setup();
    const issues = async (extra: Record<string, unknown>) =>
      ((await recordPayment.execute(prae(), payment(tripId, collectionId, extra)).catch((e: unknown) => e)) as InvalidInputError).issues;

    expect(await issues({ amount: "" })).toEqual([{ path: "amount", code: "required" }]);
    expect(await issues({ amount: 1000000 })).toEqual([{ path: "amount", code: "invalid_type" }]);
    expect(await issues({ amount: "-5" })).toEqual([{ path: "amount", code: "invalid" }]);
    expect(await issues({ amount: "0.00" })).toEqual([{ path: "amount", code: "too_small" }]);
    expect(await issues({ receivedDate: "" })).toEqual([{ path: "receivedDate", code: "invalid" }]);
    expect(await issues({ receivedDate: "2099-01-01" })).toEqual([{ path: "receivedDate", code: "future" }]);
    expect(await issues({ method: "" })).toEqual([{ path: "method", code: "required" }]);
    expect(await issues({ method: "crypto" })).toEqual([{ path: "method", code: "required" }]);
    expect(await issues({ note: "ก".repeat(201) })).toEqual([{ path: "note", code: "too_big" }]);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("takes today on the Bangkok calendar as the latest received date", async () => {
    const { tripId, collectionId } = await setup();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-14T18:00:00Z")); // 15 Jan, 01:00 in Bangkok
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId, { receivedDate: "2027-01-15" }))).resolves.toBeDefined();
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId, { receivedDate: "2027-01-16" }))).rejects.toBeInstanceOf(
      InvalidInputError,
    );
  });
});

describe("recordPayment once the Settlement has started (SUC-56 M5)", () => {
  /** The Settlement's row, as startSettlement writes it: one per Trip, its ID the Trip's. */
  const startSettlement = (tripId: string) =>
    fake.tables("settlements").push({ $id: tripId, tripId, startedAt: "2027-04-10T03:00:00.000Z", startedByMemberId: memberIdOf("แพร"), settledAt: null });

  it("refuses: its transfers are paid instead, so one bank transfer can't count twice", async () => {
    const { tripId, collectionId } = await setup();
    startSettlement(tripId);
    const error = (await recordPayment.execute(prae(), payment(tripId, collectionId)).catch((e: unknown) => e)) as InvalidInputError;
    expect(error).toBeInstanceOf(InvalidInputError);
    expect(error.issues).toEqual([{ path: "amount", code: "settling" }]);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("refuses when the Settlement starts between authorize and the write", async () => {
    const { tripId, collectionId } = await setup();
    const getRow = fake.db.getRow.bind(fake.db);
    let settlementReads = 0;
    vi.spyOn(fake.db, "getRow").mockImplementation(async (params) => {
      const read = getRow(params as never);
      // authorize finds none; it starts before run reads again.
      if ((params as unknown as { tableId: string }).tableId === "settlements" && ++settlementReads === 1) {
        await read.catch(() => undefined);
        startSettlement(tripId);
      }
      return read as never;
    });
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId))).rejects.toBeInstanceOf(InvalidInputError);
    expect(settlementReads).toBeGreaterThanOrEqual(2);
    expect(fake.tables("payments")).toEqual([]);
  });
});

describe("recordPayment: the form's one-time key (SUC-56 M5)", () => {
  const KEY = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
  const recorded = () => fake.tables("change_history").filter((c) => c.action === "payment_recorded");

  it("saves a double submit once and answers both with the same payment", async () => {
    const { tripId, collectionId } = await setup();
    const first = await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    const second = await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    expect(second).toEqual(first);
    expect(fake.tables("payments")).toHaveLength(1);
    expect(recorded()).toHaveLength(1);
    expect(await standingOf(tripId, collectionId, "กาย")).toMatchObject({ paidSatang: 1000000 });
    expect(fake.openTransactions()).toBe(0);
  });

  it("saves two sends at the same moment once: the second fails, and sent again gets the first's answer", async () => {
    const { tripId, collectionId } = await setup();
    const [first, second] = await Promise.allSettled([
      recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY })),
      recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY })),
    ]);
    expect(first.status).toBe("fulfilled");
    expect(second).toMatchObject({ status: "rejected", reason: { code: 409 } });
    expect(fake.tables("payments")).toHaveLength(1);
    expect(recorded()).toHaveLength(1);
    expect(fake.openTransactions()).toBe(0);
    const retry = await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    expect(retry).toEqual((first as PromiseFulfilledResult<unknown>).value);
  });

  it("derives a row ID Appwrite takes from the Trip and the key, so another Trip's key never collides", async () => {
    const { tripId, collectionId } = await setup();
    const { paymentId } = await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    expect(paymentId).toMatch(/^[0-9a-f]{36}$/);
    // Another form (another key) is another payment.
    await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: "0e1d2c3b-4a59-4687-9a6b-5c4d3e2f1a0b", amount: "1" }));
    expect(fake.tables("payments")).toHaveLength(2);
  });

  it("refuses the same key sent with another payment, and changes nothing", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    await expect(
      recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY, memberId: memberIdOf("น้อง") })),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY, amount: "1" }))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 1000000 })]);
  });

  it("refuses the same form sent again after its payment was voided: never a saved answer for a payment that doesn't count", async () => {
    const { tripId, collectionId } = await setup();
    const { paymentId } = await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }));
    await voidPayment.execute(prae(), { tripId, paymentId, reason: "" });
    await expect(recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: KEY }))).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ $id: paymentId, voidedAt: expect.any(String) })]);
    expect(recorded()).toHaveLength(1);
  });

  it("takes only a UUID as the key", async () => {
    const { tripId, collectionId } = await setup();
    const error = (await recordPayment.execute(prae(), payment(tripId, collectionId, { requestKey: "../x" })).catch((e: unknown) => e)) as InvalidInputError;
    expect(error.issues).toEqual([{ path: "requestKey", code: "invalid_format" }]);
    expect(fake.tables("payments")).toEqual([]);
  });
});

describe("hasMoneyRecorded and hasConfirmedPayment", () => {
  it("hasMoneyRecorded is true for a Member with any payment, and only for them", async () => {
    const { tripId, collectionId } = await setup();
    expect(await hasMoneyRecorded(fake.db, tripId, memberIdOf("กาย"))).toBe(false);
    await recordPayment.execute(prae(), payment(tripId, collectionId));
    expect(await hasMoneyRecorded(fake.db, tripId, memberIdOf("กาย"))).toBe(true);
    expect(await hasMoneyRecorded(fake.db, tripId, memberIdOf("น้อง"))).toBe(false);
    expect(await moneyRecords.hasMoneyRecorded(fake.db, tripId, memberIdOf("กาย"))).toBe(true);
  });

  it("hasMoneyRecorded counts a waiting Slip too", async () => {
    const { tripId, collectionId } = await setup();
    fake.tables("payments").push({ $id: "p1", tripId, collectionId, memberId: memberIdOf("กาย"), amountSatang: 100, status: "waiting" });
    expect(await hasMoneyRecorded(fake.db, tripId, memberIdOf("กาย"))).toBe(true);
    expect(await hasConfirmedPayment(fake.db, tripId)).toBe(false);
  });

  it("hasConfirmedPayment is true once a payment into this Trip's Pool wallet is confirmed", async () => {
    const { tripId, collectionId } = await setup();
    expect(await hasConfirmedPayment(fake.db, tripId)).toBe(false);
    await recordPayment.execute(prae(), payment(tripId, collectionId));
    expect(await hasConfirmedPayment(fake.db, tripId)).toBe(true);
    expect(await moneyHolderLock.hasMoneyMoved(fake.db, tripId)).toBe(true);
    expect(await hasConfirmedPayment(fake.db, "another-trip")).toBe(false);
  });
});

describe("getPayFor", () => {
  it("builds the QR from the Money holder's stored PromptPay ID and what the Member still owes", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "2,500" }));
    const view = await getPayFor(guy(), tripId, collectionId, "2027-01-05");
    expect(view).toEqual({
      state: "owes",
      satang: 750000,
      payload: promptPayPayload({ kind: "phone", value: PRAE_PROMPTPAY }, 750000),
      holder: { displayName: "แพร", maskedPromptPayId: "xxx-xxx-5432" },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: false,
    });
    // The raw ID is only inside the payload (as 0066…), never as a plain value.
    const shown = { ...(view as Extract<typeof view, { state: "owes" }>), payload: undefined };
    expect(JSON.stringify(shown)).not.toContain(PRAE_PROMPTPAY);
    expect(JSON.stringify(shown)).not.toContain(GUY);
  });

  it("pays an e-Wallet ID read from the holder's own QR, with the exact amount (SUC-48)", async () => {
    const { tripId, collectionId } = await setup();
    fake.tables("pool_wallets")[0]!.promptPayId = "140000898765432";
    const view = await getPayFor(guy(), tripId, collectionId, "2027-01-05");
    expect(view).toMatchObject({
      payload: promptPayPayload({ kind: "ewallet", value: "140000898765432" }, 1_000_000),
      holder: { maskedPromptPayId: "xxx-xxxx-xxxx-5432" },
    });
  });

  it("says early for a later Collection while an earlier one is still to come", async () => {
    const { tripId } = await setup();
    const { collectionId: second } = await createCollection.execute(ton(), { tripId, amount: "5,000", dueDate: "2027-03-01" });
    expect(await getPayFor(guy(), tripId, second, "2027-01-05")).toMatchObject({ satang: 500000, isEarly: true });
    expect(await getPayFor(guy(), tripId, second, "2027-01-16")).toMatchObject({ isEarly: false });
  });

  it("has nothing to pay for a paid or exempt Member", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "11,000" }));
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "nothing" });
    expect(await getPayFor(ton(), tripId, collectionId)).toEqual({ state: "nothing" });
  });

  it("shows no QR while a new Money holder is asked and hasn't answered", async () => {
    const { tripId, collectionId } = await setup();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "holder_changing" });
    expect(await getPayFor(prae(), tripId, collectionId)).toEqual({ state: "holder_changing" });
  });

  it.each([
    ["Closed", { closedAt: "2027-05-01T00:00:00.000Z" }],
    ["archived", { archivedAt: "2027-05-01T00:00:00.000Z" }],
  ])("shows no QR on a %s Trip: a payment there can never be recorded", async (_name, ended) => {
    const { tripId, collectionId } = await setup();
    Object.assign(fake.tables("trips")[0]!, ended);
    for (const who of [guy(), prae(), ton()]) {
      const view = await getPayFor(who, tripId, collectionId);
      expect(view).toEqual({ state: "trip_ended" });
      expect(JSON.stringify(view)).not.toContain("payload");
    }
    // Still hidden from a non-member.
    expect(await getPayFor(stranger(), tripId, collectionId)).toBeNull();
  });

  it("works for the Money holder paying their own share", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPayFor(prae(), tripId, collectionId)).toMatchObject({ state: "owes", satang: 1000000 });
  });

  it("is null for a non-member, a signed-out person, a bad ID and another Trip's Collection", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPayFor(stranger(), tripId, collectionId)).toBeNull();
    expect(await getPayFor(as(null), tripId, collectionId)).toBeNull();
    expect(await getPayFor(guy(), tripId, "../x")).toBeNull();
    expect(await getPayFor(guy(), "../x", collectionId)).toBeNull();
    const { tripId: other } = await createTrip.execute(stranger(), {
      details: { name: "อื่น", destination: "Osaka", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "KIX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    expect(await getPayFor(stranger(), other, collectionId)).toBeNull();
  });
});

// SUC-105: S09's "เปลี่ยนจำนวน". The same gate as getPayFor; the Member is always the viewer; the
// amount is the only thing the request chooses, and it can only be less than or equal to what is owed.
describe("getPartPayQrFor (SUC-105)", () => {
  it("makes a QR for the part amount asked, and says what is owed", async () => {
    const { tripId, collectionId } = await setup();
    const part = await getPartPayQrFor(guy(), tripId, collectionId, 400_000, "2027-01-05");
    expect(part).toEqual({ ok: true, payload: promptPayPayload({ kind: "phone", value: PRAE_PROMPTPAY }, 400_000), satang: 400_000, owedSatang: 1_000_000 });
    // EMVCo tag 54 (amount), length 07: "4000.00". Not the full ฿10,000.
    expect((part as { payload: string }).payload).toContain("54074000.00");
    expect((part as { payload: string }).payload).not.toContain("10000.00");
  });

  it("works for the whole amount owed, and for one satang", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 1_000_000)).toMatchObject({ ok: true, satang: 1_000_000, owedSatang: 1_000_000 });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 1)).toMatchObject({ ok: true, satang: 1 });
  });

  it("goes by what is still owed after a part was paid", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "2,500" }));
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 750_000)).toMatchObject({ ok: true, owedSatang: 750_000 });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 750_001)).toEqual({ ok: false, reason: "owed_changed", owedSatang: 750_000 });
  });

  it("refuses more than is owed, and tells the client what is owed now", async () => {
    const { tripId, collectionId } = await setup();
    const refusal = await getPartPayQrFor(guy(), tripId, collectionId, 1_000_001);
    expect(refusal).toEqual({ ok: false, reason: "owed_changed", owedSatang: 1_000_000 });
    expect(JSON.stringify(refusal)).not.toContain("payload");
  });

  it.each([0, -1, -500_000, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses %s: no QR", async (amount) => {
    const { tripId, collectionId } = await setup();
    const refusal = await getPartPayQrFor(guy(), tripId, collectionId, amount);
    expect(refusal).toEqual({ ok: false, reason: "invalid" });
    expect(JSON.stringify(refusal)).not.toContain("payload");
  });

  it("is always for the viewer: there is no member argument, and each Member gets their own owed", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "9,000" })); // for กาย
    // (ctx, tripId, collectionId, amountSatang, today?): nothing names another Member.
    expect(getPartPayQrFor.length).toBeLessThanOrEqual(5);
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100_000)).toMatchObject({ ok: true, owedSatang: 100_000 });
    expect(await getPartPayQrFor(prae(), tripId, collectionId, 100_000)).toMatchObject({ ok: true, owedSatang: 1_000_000 });
  });

  it("refuses a non-member, a signed-out person, a bad ID and another Trip's Collection", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPartPayQrFor(stranger(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
    expect(await getPartPayQrFor(as(null), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
    expect(await getPartPayQrFor(guy(), tripId, "../x", 100)).toEqual({ ok: false, reason: "refused" });
    expect(await getPartPayQrFor(guy(), "../x", collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses a Left member", async () => {
    const { tripId, collectionId } = await setup();
    fake.tables("members").find((m) => m.name === "กาย")!.leftAt = "2027-01-02T00:00:00.000Z";
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });

  it.each([
    ["Closed", { closedAt: "2027-05-01T00:00:00.000Z" }],
    ["archived", { archivedAt: "2027-05-01T00:00:00.000Z" }],
  ])("refuses on a %s Trip", async (_name, ended) => {
    const { tripId, collectionId } = await setup();
    Object.assign(fake.tables("trips")[0]!, ended);
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses while a Slip waits for the Money holder", async () => {
    const { tripId, collectionId } = await setup();
    fake.tables("payments").push({ $id: "p-waiting", tripId, collectionId, memberId: memberIdOf("กาย"), amountSatang: 100_000, status: "waiting", via: "slip" });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses when nothing is owed", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), payment(tripId, collectionId, { amount: "10,000" }));
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });

  it("refuses while a new Money holder is asked and hasn't answered", async () => {
    const { tripId, collectionId } = await setup();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    expect(await getPartPayQrFor(guy(), tripId, collectionId, 100)).toEqual({ ok: false, reason: "refused" });
  });
});
