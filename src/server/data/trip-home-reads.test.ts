import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TablesDB } from "node-appwrite";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { getMyPersonalAccountFor } from "./account-promptpay";
import { recordAdvance, listPendingAdvancesFor } from "./advances";
import { getLeftViewerFor } from "./balance";
import { createCollection } from "./collections";
import { getItineraryFor, saveItineraryItem } from "./itinerary";
import { addNameOnlyMember, joinTrip } from "./members";
import type { MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { recordPoolExpense } from "./pool-expenses";
import { acceptMoneyHolder, getMoneyHolderRequestFor, getReceivingAccountStatusFor, proposeMoneyHolder } from "./pool-wallets";
import { getSettlementFor } from "./settlement";
import { getSidePaymentChoicesFor } from "./side-payment-views";
import { recordSideExpense } from "./side-expenses";
import { listSlipsToReviewFor } from "./slip-review";
import { myRejectionsFor } from "./slips";
import { dedupeReads } from "./dedupe-reads";
import { getTripHomeFor } from "./trip-home";
import { wasTripDeletedFor } from "./trip-lifecycle";
import { createTrip, getTripFor, tripNameFor } from "./trips";

const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"], db: TablesDB = fake.db): MutationContext => ({ actor, db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));

async function typicalTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const collections = [];
  for (const [name, dueDate] of [["ค่าตั๋ว", "2027-01-15"], ["ค่าที่พัก", "2027-02-01"], ["ค่ากิน", "2027-03-01"]] as const) {
    collections.push((await createCollection.execute(prae(), { tripId, name, amount: "5,000", dueDate })).collectionId);
  }
  for (const member of ["ต้น", "แพร", "กาย"]) {
    await recordPayment.execute(prae(), { tripId, collectionId: collections[0]!, memberId: memberIdOf(member), amount: "5,000", receivedDate: "2027-01-01", method: "cash" });
  }
  const spend = { spentOn: "2027-01-01", note: "", chargedTo: "all" };
  await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "1,200", categoryId: "food", ...spend });
  await recordPoolExpense.execute(prae(), { tripId, title: "รถไฟ", amount: "800", categoryId: "transport", ...spend });
  await recordAdvance.execute(guy(), { tripId, title: "ค่าแท็กซี่", amount: "500", categoryId: "transport", ...spend });
  await recordSideExpense.execute(guy(), { tripId, title: "ค่านวด", amount: "300", categoryId: "food", ...spend });
  await saveItineraryItem.execute(ton(), { tripId, date: "2027-04-03", time: "", title: "ซูชิ", note: "", mapUrl: "" });
  return { tripId };
}

/** Counts every call that reaches the database. */
function counting(db: TablesDB) {
  const calls: string[] = [];
  const counted = new Proxy(db, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (params: object) => {
        calls.push(String(prop));
        return value.call(target, params);
      };
    },
  });
  return { db: counted as TablesDB, calls };
}

/**
 * The reads one Trip home load makes, as the Trip layout, its generateMetadata and the Trip home page
 * make them, all with the one request context (getReadContext).
 */
async function loadTripHome(ctx: MutationContext, tripId: string, today: string) {
  const name = await tripNameFor(ctx, tripId);
  const [trip, left] = await Promise.all([getTripFor(ctx, tripId), getLeftViewerFor(ctx, tripId)]);
  const deleted = trip ? false : await wasTripDeletedFor(ctx, tripId);
  const page = await Promise.all([
    getTripHomeFor(ctx, tripId, today),
    getMoneyHolderRequestFor(ctx, tripId),
    listSlipsToReviewFor(ctx, tripId),
    myRejectionsFor(ctx, tripId),
    listPendingAdvancesFor(ctx, tripId),
    getReceivingAccountStatusFor(ctx, tripId),
    // SUC-95: the viewer's own Personal account, for the waiting-change banner (and the Settlement's cards).
    getMyPersonalAccountFor(ctx),
    // SUC-85: the pay box's Side payment rows and the "รอคุณยืนยัน" section.
    getSidePaymentChoicesFor(ctx, tripId),
  ]);
  const phase = page[0]?.phaseInfo.phase;
  // SUC-102: only the Trip phase reads the Itinerary (today's items).
  const plan = phase === "trip" ? await getItineraryFor(ctx, tripId, today) : null;
  const settling = phase === "settling" || phase === "closed" ? await getSettlementFor(ctx, tripId, { today }) : null;
  return { name, trip, left, deleted, page, plan, settling };
}

/**
 * The most database calls one Trip home load may make, with the Money holder viewing (the most reads).
 * Before SUC-65: 81 before the Trip and 107 while Settling. Before SUC-102 slice 3: 24 and 27. Before the
 * last SUC-65 cut (one Slips read, the waiting payments from the Trip's payments, a missing Settlement row
 * read once): 21 and 24.
 */
const MOST_CALLS = { "pre-trip": 19, settling: 21 };

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("Trip home: database calls per load (SUC-65)", () => {
  it.each([
    ["pre-trip", "2027-01-10"],
    ["settling", "2027-04-10"],
  ] as const)("reads each row or list once per request: at most so many calls, %s", async (phase, today) => {
    const { tripId } = await typicalTrip();
    at(`${today}T03:00:00Z`);
    for (const viewer of [PRAE, GUY]) {
      const { db, calls } = counting(fake.db);
      const { page } = await loadTripHome(as({ userId: viewer, name: "x" }, dedupeReads(db)), tripId, today);
      expect(page[0]?.phaseInfo.phase).toBe(phase);
      expect(calls.length).toBeLessThanOrEqual(MOST_CALLS[phase]);
      expect(calls.every((c) => c === "getRow" || c === "listRows")).toBe(true);
    }
  });

  it("makes no more calls for more Collections and more waiting Advances (no read per row)", async () => {
    const { tripId } = await typicalTrip();
    at("2027-01-10T03:00:00Z");
    const callsNow = async () => {
      const counts = [];
      for (const viewer of [PRAE, GUY]) {
        const { db, calls } = counting(fake.db);
        await loadTripHome(as({ userId: viewer, name: "x" }, dedupeReads(db)), tripId, "2027-01-10");
        counts.push(calls.length);
      }
      return counts;
    };
    const before = await callsNow();
    for (const dueDate of ["2027-03-10", "2027-03-20", "2027-03-30"]) {
      await createCollection.execute(prae(), { tripId, name: "เพิ่ม", amount: "1,000", dueDate, amounts: { [memberIdOf("น้อง")]: "0" } });
    }
    const spend = { spentOn: "2027-01-10", note: "", chargedTo: "all" };
    await recordAdvance.execute(ton(), { tripId, title: "ค่าตั๋วรถ", amount: "300", categoryId: "transport", ...spend });
    await recordAdvance.execute(guy(), { tripId, title: "ค่าน้ำ", amount: "90", categoryId: "food", ...spend });
    expect(await callsNow()).toEqual(before);
  });

  it("shows exactly what it showed before, to the Money holder and to a plain Member, before the Trip and while Settling", async () => {
    const { tripId } = await typicalTrip();
    for (const today of ["2027-01-10", "2027-04-10"]) {
      at(`${today}T03:00:00Z`);
      for (const viewer of [{ userId: PRAE, name: "แพร" }, { userId: GUY, name: "กาย" }]) {
        const once = await loadTripHome(as(viewer, dedupeReads(fake.db)), tripId, today);
        expect(once).toEqual(await loadTripHome(as(viewer), tripId, today));
        expect(once.page[0]).not.toBeNull();
      }
    }
  });

  it("still shows nothing to someone who isn't a Member", async () => {
    const { tripId } = await typicalTrip();
    const stranger = { userId: "U22222222222222222222222222222222", name: "x" };
    const once = await loadTripHome(as(stranger, dedupeReads(fake.db)), tripId, "2027-01-10");
    expect({ name: once.name, trip: once.trip, home: once.page[0] }).toEqual({ name: null, trip: null, home: null });
    expect(once).toEqual(await loadTripHome(as(stranger), tripId, "2027-01-10"));
  });
});
