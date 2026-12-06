import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TablesDB } from "node-appwrite";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { getTakeBackFor, recordAdvance } from "./advances";
import { getLeftViewerFor } from "./balance";
import { createCollection } from "./collections";
import { saveItineraryItem } from "./itinerary";
import { addNameOnlyMember, joinTrip } from "./members";
import type { MutationContext } from "./mutation";
import { canVoidPaymentsFor, recordPayment } from "./payments";
import { canRecordPoolExpenseFor, recordPoolExpense } from "./pool-expenses";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { listSideExpensesFor, recordSideExpense } from "./side-expenses";
import { dedupeReads } from "./dedupe-reads";
import { getTripHomeFor } from "./trip-home";
import { getPoolLogFor } from "./pool-log";
import { getTripTabBadgesFor } from "./trip-tab-badges";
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

/** What the Trip layout reads for every Trip screen, with the page's request context. */
async function layoutReads(ctx: MutationContext, tripId: string) {
  await tripNameFor(ctx, tripId);
  await Promise.all([getTripFor(ctx, tripId), getLeftViewerFor(ctx, tripId)]);
}

/** The reads the Pool log page already made. */
async function poolLogBefore(ctx: MutationContext, tripId: string) {
  return Promise.all([
    getPoolLogFor(ctx, tripId, {}),
    canRecordPoolExpenseFor(ctx, tripId),
    canVoidPaymentsFor(ctx, tripId),
    getTakeBackFor(ctx, tripId),
  ]);
}

/** The same page now: one deduped request context, plus what the กองกลาง tab shows above the log. */
async function poolLogAfter(ctx: MutationContext, tripId: string, today: string) {
  return Promise.all([poolLogBefore(ctx, tripId), getTripHomeFor(ctx, tripId, today), listSideExpensesFor(ctx, tripId), getTripTabBadgesFor(ctx, tripId)]);
}

/**
 * The most database calls one Pool log page load may make, with the Money holder viewing (the most reads).
 * Before slice 2 the page read on its own undeduped context: 27 calls (33 for the Money holder), without the กองกลาง tab's figures.
 */
const MOST_CALLS = { "pre-trip": 18, settling: 18 };

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("Pool log page: database calls per load (SUC-102 slice 2)", () => {
  it.each([
    ["pre-trip", "2027-01-10"],
    ["settling", "2027-04-10"],
  ] as const)("shares one request context with the layout: at most so many calls, %s", async (phase, today) => {
    const { tripId } = await typicalTrip();
    at(`${today}T03:00:00Z`);
    for (const viewer of [PRAE, GUY]) {
      const { db, calls } = counting(fake.db);
      // The Trip layout and the page read through the one context (getReadContext).
      const ctx = as({ userId: viewer, name: "x" }, dedupeReads(db));
      await layoutReads(ctx, tripId);
      const [[view], home, side] = await poolLogAfter(ctx, tripId, today);
      expect(home?.phaseInfo.phase).toBe(phase);
      expect(view).not.toBeNull();
      expect(side?.sideExpenses).toHaveLength(1);
      expect(calls.length).toBeLessThanOrEqual(MOST_CALLS[phase]);
      expect(calls.every((c) => c === "getRow" || c === "listRows")).toBe(true);
    }
  });

  it("makes no more calls for more Collections (no read per row)", async () => {
    const { tripId } = await typicalTrip();
    at("2027-01-10T03:00:00Z");
    const callsNow = async () => {
      const { db, calls } = counting(fake.db);
      const ctx = as({ userId: PRAE, name: "x" }, dedupeReads(db));
      await layoutReads(ctx, tripId);
      await poolLogAfter(ctx, tripId, "2027-01-10");
      return calls.length;
    };
    const before = await callsNow();
    for (const dueDate of ["2027-03-10", "2027-03-20"]) {
      await createCollection.execute(prae(), { tripId, name: "เพิ่ม", amount: "1,000", dueDate });
    }
    expect(await callsNow()).toBe(before);
  });
});
