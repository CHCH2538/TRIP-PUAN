import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { createTrip, createTripInput, getTripFor, listTripsFor, tripNameFor, updateTripLook } from "./trips";

const LINE_ID = "U0123456789abcdef0123456789abcdef";
const OTHER_LINE_ID = "Ufedcba9876543210fedcba9876543210";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const creator = () => as({ userId: LINE_ID, name: "ต้น" });
const other = () => as({ userId: OTHER_LINE_ID, name: "แพร" });
const signedOut = () => as(null);

function newTrip(overrides: Partial<{ name: string; startDate: string; endDate: string; promptPayId: string }> = {}) {
  return {
    details: {
      name: overrides.name ?? "  ญี่ปุ่นหน้าหนาว  ",
      destination: "Tokyo",
      startDate: overrides.startDate ?? "2027-04-03",
      endDate: overrides.endDate ?? "2027-04-07",
    },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: overrides.promptPayId ?? "081-234-5678",
  };
}
const look = { code: "PUA", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "moai" };

beforeEach(() => {
  fake = fakeTablesDb();
});
afterEach(() => vi.useRealTimers());

describe("createTripInput", () => {
  it("trims names and normalizes the PromptPay ID", () => {
    const parsed = createTripInput.parse(newTrip());
    expect(parsed.details.name).toBe("ญี่ปุ่นหน้าหนาว");
    expect(parsed.account).toEqual({ source: "separate", method: { kind: "promptpay", id: { kind: "phone", value: "0812345678" } } });
  });

  it("refuses an end date before the start, a bad code, a bad mixed colour or a bad PromptPay ID", () => {
    const base = newTrip();
    expect(createTripInput.safeParse({ ...base, details: { ...base.details, endDate: "2027-04-02" } }).success).toBe(false);
    expect(createTripInput.safeParse({ ...base, look: { ...base.look, code: "hnd" } }).success).toBe(false);
    expect(createTripInput.safeParse({ ...base, look: { ...base.look, theme: { kind: "mix", hue: 360, tone: "sod" } } }).success).toBe(false);
    expect(createTripInput.safeParse({ ...base, promptPayId: "12345" }).success).toBe(false);
  });

  it("accepts only themes, tones and stickers the pickers offer", () => {
    const base = newTrip();
    const withLook = (lookPatch: object) => ({ ...base, look: { ...base.look, ...lookPatch } });
    expect(createTripInput.safeParse(withLook({ theme: { kind: "preset", id: "cream" } })).success).toBe(true);
    expect(createTripInput.safeParse(withLook({ theme: { kind: "preset", id: "rainbow" } })).success).toBe(false);
    expect(createTripInput.safeParse(withLook({ theme: { kind: "mix", hue: 10, tone: "vivid" } })).success).toBe(false);
    expect(createTripInput.safeParse(withLook({ sticker: "money_with_wings" })).success).toBe(true);
    expect(createTripInput.safeParse(withLook({ sticker: "not_a_sticker" })).success).toBe(false);
  });
});

describe("createTrip with the Money holder's own QR (SUC-48)", () => {
  const noId = { details: newTrip().details, look: newTrip().look };
  const qr = promptPayPayload(parsePromptPayId("1101700230708")!);

  it("takes the PromptPay ID out of the QR and records it as set, masked", async () => {
    const { tripId } = await createTrip.execute(creator(), { ...noId, promptPayQr: qr });
    expect(fake.tables("pool_wallets")[0]).toMatchObject({ tripId, promptPayId: "1101700230708" });
    const set = fake.tables("change_history").filter((c) => c.action === "promptpay_set");
    expect(set).toHaveLength(1);
    expect(JSON.stringify(set)).not.toContain("1101700230708");
  });

  it("records a typed ID as set too, masked", async () => {
    await createTrip.execute(creator(), newTrip());
    const set = fake.tables("change_history").filter((c) => c.action === "promptpay_set");
    expect(JSON.stringify(set)).toContain("xxx-xxx-5678");
    expect(JSON.stringify(set)).not.toContain("0812345678");
  });

  it("refuses a typed ID and a QR together, and a QR that isn't a PromptPay receive code", () => {
    expect(createTripInput.safeParse({ ...newTrip(), promptPayQr: qr }).success).toBe(false);
    expect(createTripInput.safeParse({ ...noId, promptPayQr: "hello" }).success).toBe(false);
    expect(createTripInput.safeParse(noId).success).toBe(false);
  });
});

describe("createTrip", () => {
  it("creates the Trip, the creator as first Member, and one Pool wallet held by them", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());

    expect(fake.tables("trips")[0]).toMatchObject({ $id: tripId, name: "ญี่ปุ่นหน้าหนาว", code: "HND", themeId: "tomato", mixHue: null, creatorUserId: LINE_ID });
    const member = fake.tables("members")[0]!;
    expect(member).toMatchObject({ tripId, userId: LINE_ID, name: "ต้น" });
    expect(fake.tables("pool_wallets")).toEqual([
      expect.objectContaining({ tripId, moneyHolderMemberId: member.$id, promptPayId: "0812345678" }),
    ]);
    expect(fake.tables("invites")).toEqual([expect.objectContaining({ tripId, token: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/) })]);
  });

  it.each(["pool_wallets", "invites"])("leaves nothing behind when the %s row fails", async (failing) => {
    fake = fakeTablesDb({ failOnCreate: (table) => table === failing });
    await expect(createTrip.execute(creator(), newTrip())).rejects.toThrow("boom");
    for (const table of ["trips", "members", "pool_wallets", "invites"]) expect(fake.tables(table)).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses a 21st Trip that is not Closed, as an invalid-input issue on the trip", async () => {
    // One every 15 minutes: under the hourly limit (SUC-40), which has its own tests.
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 0, 5, 0, 15 * i)));
      await createTrip.execute(creator(), newTrip({ name: `ทริป ${i}` }));
    }
    const refused = createTrip.execute(creator(), newTrip({ name: "ทริปที่ 21" }));
    await expect(refused).rejects.toBeInstanceOf(InvalidInputError);
    await expect(refused).rejects.toMatchObject({ issues: [{ path: "trip", code: "too_many_trips" }] });
    expect(fake.tables("trips")).toHaveLength(20);

    await createTrip.execute(other(), newTrip({ name: "คนอื่นยังสร้างได้" }));
    fake.tables("trips")[0]!.closedAt = "2027-02-01T00:00:00.000Z";
    await createTrip.execute(creator(), newTrip({ name: "ปิดไปหนึ่ง สร้างได้อีกหนึ่ง" }));
    expect(fake.tables("trips")).toHaveLength(22);
  });

  it("counts every open Trip, also past the first 100 Trips the person is in (SUC-40)", async () => {
    // 100 Closed Trips first, then 20 open ones: a count of the first 100 alone would find none open.
    for (let i = 0; i < 120; i++) {
      fake.tables("trips").push({ $id: `t${i}`, closedAt: i < 100 ? "2026-01-01T00:00:00.000Z" : null, archivedAt: null, deletingAt: null });
      fake.tables("members").push({ $id: `m${i}`, tripId: `t${i}`, userId: LINE_ID, name: "ต้น" });
    }
    await expect(createTrip.execute(creator(), newTrip())).rejects.toMatchObject({ issues: [{ path: "trip", code: "too_many_trips" }] });
    // Archived and being-deleted Trips don't count, as before.
    fake.tables("trips")[100]!.archivedAt = "2026-02-01T00:00:00.000Z";
    await createTrip.execute(creator(), newTrip());
    expect(fake.tables("trips")).toHaveLength(121);
  });

  it("lets only one of two creates at the same moment take the last open slot, leaving nothing of the other (SUC-40)", async () => {
    for (let i = 0; i < 19; i++) {
      fake.tables("trips").push({ $id: `t${i}`, closedAt: null, archivedAt: null, deletingAt: null });
      fake.tables("members").push({ $id: `m${i}`, tripId: `t${i}`, userId: LINE_ID, name: "ต้น" });
    }
    const results = await Promise.allSettled([createTrip.execute(creator(), newTrip()), createTrip.execute(creator(), newTrip())]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // The loser gets a refusal the form shows as "try again", not an error (security, #153).
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { issues: [{ path: "trip", code: "busy" }] } });
    expect(fake.tables("trips")).toHaveLength(20);
    expect(fake.tables("members")).toHaveLength(20);
    expect(fake.tables("pool_wallets")).toHaveLength(1);
    expect(fake.tables("invites")).toHaveLength(1);
    expect(fake.openTransactions()).toBe(0);
    // The person who lost the race sees why when they try again.
    await expect(createTrip.execute(creator(), newTrip())).rejects.toMatchObject({ issues: [{ path: "trip", code: "too_many_trips" }] });
    // Someone else, starting from the same nothing, is not held up by it.
    await Promise.all([createTrip.execute(other(), newTrip()), createTrip.execute(as({ userId: "Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", name: "จูน" }), newTrip())]);
  });

  it("saves the planned collections as Collections 1, 2… with the default name, in the same transaction", async () => {
    const { tripId } = await createTrip.execute(creator(), {
      ...newTrip(),
      collections: [
        { amount: "10,000", dueDate: "2027-01-15" },
        { amount: "5,000.50", dueDate: "2027-03-01" },
      ],
    });
    expect(fake.tables("collections")).toEqual([
      expect.objectContaining({ tripId, number: 1, name: null, dueDate: "2027-01-15", amountSatang: 1000000 }),
      expect.objectContaining({ tripId, number: 2, name: null, dueDate: "2027-03-01", amountSatang: 500050 }),
    ]);
    expect(fake.tables("change_history").filter((c) => !String(c.action).startsWith("promptpay_")).map((c) => [c.action, c.memberId])).toEqual([
      ["collection_created", fake.tables("members")[0]!.$id],
      ["collection_created", fake.tables("members")[0]!.$id],
    ]);
  });

  // SUC-111: a round can repeat weekly or monthly (ADR 0012), saved as one plan of ordinary Collections.
  it("saves a repeating round as its plan's Collections, named and sharing one planId, numbered in round order", async () => {
    const { tripId } = await createTrip.execute(creator(), {
      ...newTrip(),
      planNames: { weekly: "ออมรายสัปดาห์", monthly: "ออมรายเดือน" },
      collections: [
        { amount: "1,000", dueDate: "2027-01-02" },
        { amount: "500", dueDate: "2027-01-08", repeat: "weekly", untilDate: "2027-04-03", target: "1,200" },
        { amount: "2,000", dueDate: "2027-01-31", repeat: "monthly", untilDate: "2027-03-31", target: "" },
      ],
    });
    const rows = fake.tables("collections").sort((a, b) => Number(a.number) - Number(b.number));
    expect(rows.map((c) => [c.number, c.name, c.dueDate, c.amountSatang])).toEqual([
      [1, null, "2027-01-02", 100000],
      [2, "ออมรายสัปดาห์ 1/3", "2027-01-08", 50000],
      [3, "ออมรายสัปดาห์ 2/3", "2027-01-15", 50000],
      [4, "ออมรายสัปดาห์ 3/3", "2027-01-22", 20000],
      [5, "ออมรายเดือน 1/3", "2027-01-31", 200000],
      [6, "ออมรายเดือน 2/3", "2027-02-28", 200000],
      [7, "ออมรายเดือน 3/3", "2027-03-31", 200000],
    ]);
    expect(rows.every((c) => c.tripId === tripId)).toBe(true);
    expect(rows[0]!.planId ?? null).toBeNull();
    const weeklyPlan = rows[1]!.planId;
    const monthlyPlan = rows[4]!.planId;
    expect(weeklyPlan).toEqual(expect.any(String));
    expect(monthlyPlan).toEqual(expect.any(String));
    expect(weeklyPlan).not.toBe(monthlyPlan);
    expect(rows.slice(1, 4).every((c) => c.planId === weeklyPlan)).toBe(true);
    expect(rows.slice(4).every((c) => c.planId === monthlyPlan)).toBe(true);
    expect(fake.tables("change_history").filter((c) => c.action === "collection_created")).toHaveLength(7);
    expect(fake.openTransactions()).toBe(0);
  });

  it("refuses a repeating round that can't be made, on its own fields, and saves nothing", async () => {
    const round = { amount: "500", dueDate: "2027-01-08", repeat: "weekly" as const, untilDate: "", target: "" };
    const refused = (collections: object[]) =>
      createTrip.execute(creator(), { ...newTrip(), collections }).catch((e: unknown) => (e as InvalidInputError).issues);
    expect(await refused([round])).toEqual([{ path: "collections.0.stop", code: "required" }]);
    expect(await refused([{ ...round, untilDate: "2027-01-01" }])).toEqual([{ path: "collections.0.untilDate", code: "before_first" }]);
    expect(await refused([{ ...round, untilDate: "2027-12-31" }])).toEqual([{ path: "collections.0.stop", code: "too_many" }]);
    expect(await refused([{ ...round, target: "0" }])).toEqual([{ path: "collections.0.target", code: "too_small" }]);
    const plan = { ...round, untilDate: "2027-02-05" };
    expect(await refused([plan, plan, plan, plan])).toEqual([{ path: "collections.3.stop", code: "too_many_plans" }]);
    // 24 weeks twice is 48 Collections: more than one save holds (5 + 2 each, of 100).
    const long = { ...round, untilDate: "2027-06-18" };
    expect(await refused([long, long])).toEqual([{ path: "collections.1.stop", code: "too_big" }]);
    expect(fake.tables("trips")).toEqual([]);
  });

  it("fits the most Collections one save holds", async () => {
    const long = { amount: "500", dueDate: "2027-01-08", repeat: "weekly" as const, untilDate: "2027-06-18", target: "" }; // 24 weeks
    await createTrip.execute(creator(), { ...newTrip(), collections: [long, { ...long, untilDate: "2027-06-11" }] }); // 24 + 23 = 47
    expect(fake.tables("collections")).toHaveLength(47);
  });

  it("a one-off round ignores repeat fields it doesn't use", async () => {
    await createTrip.execute(creator(), { ...newTrip(), collections: [{ amount: "1", dueDate: "2027-01-15", repeat: "once", untilDate: "2027-02-01", target: "9" }] });
    expect(fake.tables("collections")).toEqual([expect.objectContaining({ number: 1, name: null, dueDate: "2027-01-15" })]);
  });

  it("allows no collections at all", async () => {
    await createTrip.execute(creator(), newTrip());
    await createTrip.execute(creator(), { ...newTrip({ name: "อีกทริป" }), collections: [] });
    expect(fake.tables("collections")).toEqual([]);
  });

  it("leaves nothing behind when a collection fails to save", async () => {
    fake = fakeTablesDb({ failOnCreate: (table) => table === "collections" });
    await expect(createTrip.execute(creator(), { ...newTrip(), collections: [{ amount: "1", dueDate: "2027-01-15" }] })).rejects.toThrow("boom");
    for (const table of ["trips", "members", "pool_wallets", "invites", "collections"]) expect(fake.tables(table)).toEqual([]);
  });

  it("names what to fix in each collection", async () => {
    const refused = await createTrip
      .execute(creator(), {
        ...newTrip(),
        collections: [
          { amount: "", dueDate: "2027-01-15" },
          { amount: "0", dueDate: "2020-01-01" },
          { amount: "abc", dueDate: "" },
        ],
      })
      .catch((e: unknown) => e);
    expect((refused as InvalidInputError).issues).toEqual([
      { path: "collections.0.amount", code: "required" },
      { path: "collections.1.amount", code: "too_small" },
      { path: "collections.1.dueDate", code: "past" },
      { path: "collections.2.amount", code: "invalid" },
      { path: "collections.2.dueDate", code: "required" },
    ]);
    const tooMany = Array.from({ length: 13 }, () => ({ amount: "1", dueDate: "2027-01-15" }));
    await expect(createTrip.execute(creator(), { ...newTrip(), collections: tooMany })).rejects.toBeInstanceOf(InvalidInputError);
    expect(fake.tables("trips")).toEqual([]);
  });

  it("needs a signed-in person and valid input", async () => {
    await expect(createTrip.execute(signedOut(), newTrip())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createTrip.execute(creator(), newTrip({ promptPayId: "nope" }))).rejects.toBeInstanceOf(InvalidInputError);
    expect(fake.tables("trips")).toEqual([]);
  });
});

describe("createTrip: at most 5 new Trips an hour per person (SUC-40)", () => {
  const at = (iso: string) => vi.setSystemTime(new Date(iso));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  it("refuses the 6th within an hour, as an invalid-input issue on the trip, and allows it once the 1st is an hour old", async () => {
    for (const minute of ["00", "10", "20", "30", "40"]) {
      at(`2026-12-05T10:${minute}:00.000Z`);
      await createTrip.execute(creator(), newTrip());
    }
    at("2026-12-05T10:59:59.999Z");
    const refused = createTrip.execute(creator(), newTrip());
    await expect(refused).rejects.toBeInstanceOf(InvalidInputError);
    await expect(refused).rejects.toMatchObject({ issues: [{ path: "trip", code: "rate_limited" }] });
    expect(fake.tables("trips")).toHaveLength(5);
    // Only theirs: someone else creates freely.
    await createTrip.execute(other(), newTrip());

    at("2026-12-05T11:00:00.000Z");
    await createTrip.execute(creator(), newTrip());
    await expect(createTrip.execute(creator(), newTrip())).rejects.toMatchObject({ issues: [{ path: "trip", code: "rate_limited" }] });
  });

  it("still counts a Trip created this hour after it is Closed, archived or deleted", async () => {
    at("2026-12-05T10:00:00.000Z");
    for (let i = 0; i < 5; i++) await createTrip.execute(creator(), newTrip());
    const [a, b, c] = fake.tables("trips");
    a!.closedAt = "2026-12-05T10:01:00.000Z";
    b!.archivedAt = "2026-12-05T10:01:00.000Z";
    c!.deletingAt = "2026-12-05T10:01:00.000Z";
    at("2026-12-05T10:30:00.000Z");
    await expect(createTrip.execute(creator(), newTrip())).rejects.toMatchObject({ issues: [{ path: "trip", code: "rate_limited" }] });
  });
});

describe("listTripsFor", () => {
  it("lists only the actor's Trips, grouped by date, with Member counts", async () => {
    await createTrip.execute(creator(), newTrip({ name: "ทริปหน้า", startDate: "2027-06-01", endDate: "2027-06-03" }));
    await createTrip.execute(creator(), newTrip({ name: "ทริปนี้", startDate: "2027-04-01", endDate: "2027-04-10" }));
    await createTrip.execute(other(), newTrip({ name: "ของคนอื่น" }));

    const trips = await listTripsFor(creator(), "2027-04-05");
    expect(trips.map((t) => [t.name, t.group, t.phase, t.memberCount])).toEqual([
      ["ทริปนี้", "current", "trip", 1],
      ["ทริปหน้า", "upcoming", "pre-trip", 1],
    ]);
  });

  it("never includes LINE user IDs, and is empty when signed out", async () => {
    await createTrip.execute(creator(), newTrip());
    const trips = await listTripsFor(creator(), "2027-04-05");
    expect(JSON.stringify(trips)).not.toContain(LINE_ID);
    expect(trips[0]!.isCreator).toBe(true);
    expect(await listTripsFor(signedOut())).toEqual([]);
  });
});

describe("listTripsFor: what the viewer still owes (A-5)", () => {
  const OTHER = "Ufedcba9876543210fedcba9876543210";
  let seq = 0;
  const memberOf = (tripId: string, userId: string) =>
    fake.tables("members").find((m) => m.tripId === tripId && m.userId === userId)!.$id as string;
  const collectionsOf = (tripId: string) =>
    fake
      .tables("collections")
      .filter((c) => c.tripId === tripId)
      .toSorted((a, b) => (a.number as number) - (b.number as number))
      .map((c) => c.$id);
  const pay = (tripId: string, collectionId: string | null, memberId: string, amountSatang: number, status = "confirmed") =>
    fake.tables("payments").push({ $id: `p${++seq}`, tripId, collectionId, memberId, amountSatang, status, via: "manual" });
  const joinAs = (tripId: string, userId: string, name: string) =>
    fake.tables("members").push({ $id: `m${++seq}`, tripId, userId, name });
  const tripWith = async (name: string, collections: Array<{ amount: string; dueDate: string }>) =>
    (await createTrip.execute(creator(), { ...newTrip({ name }), collections })).tripId;

  it("sums the viewer's own remaining amount across the Trip's Collections, waiting Slips still owed", async () => {
    const tripId = await tripWith("ญี่ปุ่น", [
      { amount: "10,000", dueDate: "2027-01-15" },
      { amount: "5,000", dueDate: "2027-02-15" },
    ]);
    joinAs(tripId, OTHER, "แพร");
    const [first, second] = collectionsOf(tripId);
    const me = memberOf(tripId, LINE_ID);
    pay(tripId, first!, me, 1_000_000);
    pay(tripId, second!, me, 200_000, "waiting");
    // Someone else's payments and a Slip with no Collection never change the viewer's amount.
    pay(tripId, second!, memberOf(tripId, OTHER), 500_000);
    pay(tripId, null, me, 300_000);

    const [card] = await listTripsFor(creator(), "2027-01-01");
    expect(card!.viewerRemainingSatang).toBe(500_000);
    expect(card!.viewerWaitingSatang).toBe(200_000);
  });

  it("counts a waiting Slip only up to what its Collection still asks", async () => {
    const tripId = await tripWith("ญี่ปุ่น", [
      { amount: "1,000", dueDate: "2027-01-15" },
      { amount: "2,000", dueDate: "2027-02-15" },
    ]);
    const [first, second] = collectionsOf(tripId);
    const me = memberOf(tripId, LINE_ID);
    // More than Collection 1 asks waits for it; Collection 2 is still owed in full.
    pay(tripId, first!, me, 150_000, "waiting");
    let [card] = await listTripsFor(creator(), "2027-01-01");
    expect(card!.viewerRemainingSatang).toBe(300_000);
    expect(card!.viewerWaitingSatang).toBe(100_000);

    pay(tripId, second!, me, 200_000, "waiting");
    [card] = await listTripsFor(creator(), "2027-01-01");
    expect(card!.viewerWaitingSatang).toBe(card!.viewerRemainingSatang);
  });

  it("uses the viewer's own amount when they have one, and gives each viewer only their own", async () => {
    const tripId = await tripWith("ญี่ปุ่น", [
      { amount: "10,000", dueDate: "2027-01-15" },
      { amount: "5,000", dueDate: "2027-02-15" },
    ]);
    joinAs(tripId, OTHER, "แพร");
    const [first, second] = collectionsOf(tripId);
    const prae = memberOf(tripId, OTHER);
    fake.tables("collection_amounts").push(
      { $id: "a1", tripId, collectionId: first!, memberId: prae, amountSatang: 0 },
      { $id: "a2", tripId, collectionId: second!, memberId: prae, amountSatang: 300_000 },
    );
    pay(tripId, second!, prae, 100_000);

    expect((await listTripsFor(other(), "2027-01-01"))[0]!.viewerRemainingSatang).toBe(200_000);
    // The Trip creator still owes both Collections in full: Prae's own amounts are hers alone.
    expect((await listTripsFor(creator(), "2027-01-01"))[0]!.viewerRemainingSatang).toBe(1_500_000);
  });

  it("is 0 when everything is paid, an overpayment never lowering another Collection", async () => {
    const tripId = await tripWith("ญี่ปุ่น", [
      { amount: "1,000", dueDate: "2027-01-15" },
      { amount: "1,000", dueDate: "2027-02-15" },
    ]);
    const [first, second] = collectionsOf(tripId);
    const me = memberOf(tripId, LINE_ID);
    pay(tripId, first!, me, 150_000);
    expect((await listTripsFor(creator(), "2027-01-01"))[0]!.viewerRemainingSatang).toBe(100_000);
    pay(tripId, second!, me, 100_000);
    expect((await listTripsFor(creator(), "2027-01-01"))[0]!.viewerRemainingSatang).toBe(0);
  });

  it("is null when nothing is asked of the viewer: no Collections, exempt from all, or the Trip is Closed", async () => {
    await tripWith("ไม่มีรอบ", []);
    const exempt = await tripWith("ไม่ต้องจ่าย", [{ amount: "1,000", dueDate: "2027-01-15" }]);
    fake.tables("collection_amounts").push({
      $id: "a1",
      tripId: exempt,
      collectionId: collectionsOf(exempt)[0]!,
      memberId: memberOf(exempt, LINE_ID),
      amountSatang: 0,
    });
    const closed = await tripWith("ปิดแล้ว", [{ amount: "1,000", dueDate: "2027-01-15" }]);
    fake.tables("trips").find((t) => t.$id === closed)!.closedAt = "2027-05-01T00:00:00.000Z";

    const byName = Object.fromEntries((await listTripsFor(creator(), "2027-01-01")).map((t) => [t.name, t.viewerRemainingSatang]));
    expect(byName).toEqual({ ไม่มีรอบ: null, ไม่ต้องจ่าย: null, ปิดแล้ว: null });
  });

  it("reads the same number of times however many Trips and Collections there are", async () => {
    const countReads = async () => {
      const listRows = fake.db.listRows.bind(fake.db);
      let reads = 0;
      fake.db.listRows = ((...args: Parameters<typeof listRows>) => {
        reads += 1;
        return listRows(...args);
      }) as typeof listRows;
      try {
        await listTripsFor(creator(), "2027-01-01");
      } finally {
        fake.db.listRows = listRows;
      }
      return reads;
    };
    await tripWith("หนึ่ง", [{ amount: "1,000", dueDate: "2027-01-15" }]);
    const oneTrip = await countReads();
    for (const name of ["สอง", "สาม", "สี่"]) {
      await tripWith(name, [
        { amount: "1,000", dueDate: "2027-01-15" },
        { amount: "2,000", dueDate: "2027-02-15" },
        { amount: "3,000", dueDate: "2027-03-15" },
      ]);
    }
    expect(await countReads()).toBe(oneTrip);
  });
});

describe("getTripFor", () => {
  it("returns the Trip to a Member and null to anyone else", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());

    const trip = await getTripFor(creator(), tripId, "2027-04-01");
    expect(trip).toMatchObject({ id: tripId, phase: "pre-trip", isCreator: true });
    expect(JSON.stringify(trip)).not.toContain(LINE_ID);

    expect(await getTripFor(other(), tripId)).toBeNull();
    expect(await getTripFor(signedOut(), tripId)).toBeNull();
    expect(await getTripFor(creator(), "missing")).toBeNull();
    expect(await getTripFor(creator(), "../etc")).toBeNull();
  });

  it("gives a Closed Trip the Bangkok day it closed, and an open one none", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());
    expect(await getTripFor(creator(), tripId, "2027-04-01")).not.toHaveProperty("closedOn");

    fake.tables("trips")[0]!.closedAt = "2027-04-20T18:30:00.000Z";
    expect(await getTripFor(creator(), tripId, "2027-04-01")).toMatchObject({ closed: true, closedOn: "2027-04-21" });
  });
});

describe("updateTripLook", () => {
  it("lets only the Trip creator change the look, switching between a theme and a mixed colour", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());

    await expect(updateTripLook.execute(other(), { tripId, look })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateTripLook.execute(signedOut(), { tripId, look })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("trips")[0]).toMatchObject({ code: "HND" });

    await updateTripLook.execute(creator(), { tripId, look });
    expect((await getTripFor(creator(), tripId))?.look).toEqual(look);

    await updateTripLook.execute(creator(), { tripId, look: { ...look, theme: { kind: "preset", id: "mint" } } });
    expect((await getTripFor(creator(), tripId))?.look.theme).toEqual({ kind: "preset", id: "mint" });
  });

  it("refuses a Closed Trip and a Trip that does not exist", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());
    fake.tables("trips")[0]!.closedAt = "2027-02-01T00:00:00.000Z";
    await expect(updateTripLook.execute(creator(), { tripId, look })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateTripLook.execute(creator(), { tripId: "nope", look })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("tripNameFor (the browser tab title)", () => {
  it("gives the name to a Member only; anyone else, signed out, or a bad ID gets null", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());
    expect(await tripNameFor(creator(), tripId)).toBe("ญี่ปุ่นหน้าหนาว");
    expect(await tripNameFor(other(), tripId)).toBeNull();
    expect(await tripNameFor(signedOut(), tripId)).toBeNull();
    expect(await tripNameFor(creator(), "../trips")).toBeNull();
    expect(await tripNameFor(creator(), "nope")).toBeNull();
  });
});

// ---------------------------------------------------------------- SUC-93: Trip input limits

describe("createTrip: the Trip input limits on every field (SUC-93)", () => {
  // 6 Dec 2026 in Bangkok: Trip years 2025 to 2029 pass.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T03:00:00.000Z"));
  });

  const withDetails = (patch: Partial<Record<"name" | "destination" | "startDate" | "endDate", string>>) => {
    const base = newTrip();
    return { ...base, details: { ...base.details, ...patch } };
  };
  /** The issues createTrip refuses `input` with; nothing may be saved. */
  async function refusal(input: object) {
    const error = await createTrip.execute(creator(), input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidInputError);
    expect(fake.tables("trips")).toEqual([]);
    return (error as InvalidInputError).issues;
  }

  it.each([
    ["starts the year before last", { startDate: "2024-12-30", endDate: "2025-01-03" }, [{ path: "details.startDate", code: "too_far" }]],
    ["ends 4 years ahead", { startDate: "2029-12-30", endDate: "2030-01-02" }, [{ path: "details.endDate", code: "too_far" }]],
    [
      "starts and ends 5 years ahead",
      { startDate: "2031-01-01", endDate: "2031-01-05" },
      [
        { path: "details.startDate", code: "too_far" },
        { path: "details.endDate", code: "too_far" },
      ],
    ],
    [
      "is in the year 0001",
      { startDate: "0001-01-01", endDate: "0001-01-02" },
      [
        { path: "details.startDate", code: "too_far" },
        { path: "details.endDate", code: "too_far" },
      ],
    ],
    ["runs 367 days", { startDate: "2027-01-01", endDate: "2028-01-02" }, [{ path: "details.endDate", code: "too_long" }]],
    [
      "runs from last year to 3 years ahead",
      { startDate: "2025-01-01", endDate: "2029-12-31" },
      [{ path: "details.endDate", code: "too_long" }],
    ],
    [
      "is too far and too long at once",
      { startDate: "2024-06-01", endDate: "2026-06-01" },
      [
        { path: "details.startDate", code: "too_far" },
        { path: "details.endDate", code: "too_long" },
      ],
    ],
  ])("refuses a Trip that %s", async (_what, dates, issues) => {
    expect(await refusal(withDetails(dates))).toEqual(issues);
  });

  it.each([
    ["one day at the start of last year", { startDate: "2025-01-01", endDate: "2025-01-01" }],
    ["the last day of the year 3 years ahead", { startDate: "2029-12-25", endDate: "2029-12-31" }],
    ["exactly 366 days", { startDate: "2027-01-01", endDate: "2028-01-01" }],
    ["a whole leap year", { startDate: "2028-01-01", endDate: "2028-12-31" }],
  ])("accepts a Trip of %s", async (_what, dates) => {
    const { tripId } = await createTrip.execute(creator(), withDetails(dates));
    expect(fake.tables("trips")).toEqual([expect.objectContaining({ $id: tripId, ...dates })]);
  });

  it("goes by the Bangkok calendar year, not UTC's", async () => {
    // 1 Jan 2027, 00:30 in Bangkok: still 31 Dec 2026 in UTC.
    vi.setSystemTime(new Date("2026-12-31T17:30:00.000Z"));
    expect(await refusal(withDetails({ startDate: "2025-12-30", endDate: "2025-12-31" }))).toEqual([
      { path: "details.startDate", code: "too_far" },
      { path: "details.endDate", code: "too_far" },
    ]);
    await createTrip.execute(creator(), withDetails({ startDate: "2030-12-30", endDate: "2030-12-31" }));
    expect(fake.tables("trips")).toHaveLength(1);
  });

  // One of each refused class, written as an escape. In the middle of the text: `trim` already drops
  // some of them at the ends.
  const REFUSED: Array<[string, string]> = [
    ["a control character (tab)", "\u0009"],
    ["a control character (null)", "\u0000"],
    ["a C1 control character", "\u0085"],
    ["the Arabic letter mark", "\u061C"],
    ["a left-to-right mark", "\u200E"],
    ["a right-to-left mark", "\u200F"],
    ["a right-to-left embedding", "\u202B"],
    ["a right-to-left override", "\u202E"],
    ["a right-to-left isolate", "\u2067"],
    ["a pop directional isolate", "\u2069"],
    ["a line separator", "\u2028"],
    ["a paragraph separator", "\u2029"],
    ["a byte order mark", "\uFEFF"],
    ["a soft hyphen", "\u00AD"],
  ];

  describe.each(["name", "destination"] as const)("in the Trip's %s", (field) => {
    it.each(REFUSED)("refuses %s", async (_what, character) => {
      expect(await refusal(withDetails({ [field]: `ญี่ปุ่น${character}หน้าหนาว` }))).toEqual([{ path: `details.${field}`, code: "bad_character" }]);
    });

    it("keeps Thai with tone marks, a ZWJ emoji, a zero-width non-joiner and ordinary punctuation", async () => {
      const typed = "เที่ยวญี่ปุ่น ครั้งที่ ๒ ก๊วนเพื่อนซี้ \u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u0645\u06CC\u200C\u062E (5 วัน)!";
      const { tripId } = await createTrip.execute(creator(), withDetails({ [field]: typed }));
      expect(fake.tables("trips")).toEqual([expect.objectContaining({ $id: tripId, [field]: typed })]);
    });
  });

  it("a date that is no calendar day is still refused as before: the limits never throw on it", () => {
    for (const dates of [
      { startDate: "abc", endDate: "" },
      { startDate: "2027-02-30", endDate: "2027-13-01" },
    ]) {
      expect(createTripInput.safeParse(withDetails(dates)).success).toBe(false);
    }
  });

  it("refuses both fields and the dates in one answer, each under its own path", async () => {
    expect(await refusal(withDetails({ name: "ญี่ปุ่น\u202E", destination: "Tok\u200Eyo", startDate: "2031-01-01", endDate: "2031-01-02" }))).toEqual([
      { path: "details.name", code: "bad_character" },
      { path: "details.destination", code: "bad_character" },
      { path: "details.startDate", code: "too_far" },
      { path: "details.endDate", code: "too_far" },
    ]);
  });
});

describe("Trips saved before the input limits still load (SUC-93): no read applies them", () => {
  it("getTripFor and listTripsFor read a Trip with out-of-window dates, a 10-year range and refused characters", async () => {
    const { tripId } = await createTrip.execute(creator(), newTrip());
    const old = { name: "ทริป\u202Eเก่า\u0007", destination: "Tok\u200Eyo\u00AD", startDate: "1999-12-25", endDate: "2009-12-31" };
    Object.assign(fake.tables("trips")[0]!, old);

    expect(await getTripFor(creator(), tripId, "2026-12-06")).toMatchObject({ id: tripId, ...old });
    expect(await listTripsFor(creator(), "2026-12-06")).toEqual([expect.objectContaining({ id: tripId, ...old })]);
    expect(await tripNameFor(creator(), tripId)).toBe(old.name);
  });
});
