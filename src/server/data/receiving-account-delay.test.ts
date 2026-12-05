import { beforeEach, describe, expect, it } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import {
  NO_DELAY_WHILE_NOTHING_PAID,
  RECEIVING_ACCOUNT_DELAY_MS,
  receivingAccountDelay,
  receivingAccountDelayRule,
} from "./receiving-account-delay";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const TRIP = "trip1";

let fake = fakeTablesDb();
beforeEach(() => {
  fake = fakeTablesDb();
});

describe("the receiving-account delay rule (SUC-62, security 12188 and 12191)", () => {
  it("is 12 hours", () => {
    expect(RECEIVING_ACCOUNT_DELAY_MS).toBe(TWELVE_HOURS);
  });

  it("security accepted PM's point (12191): no delay while nothing has been paid yet", () => {
    expect(NO_DELAY_WHILE_NOTHING_PAID).toBe(true);
  });

  it.each([
    // replacing, nothing paid yet, no-delay-while-nothing-paid → delay
    [false, true, true, 0],
    [false, false, true, 0],
    [false, true, false, 0],
    [false, false, false, 0],
    [true, true, true, 0],
    [true, false, true, TWELVE_HOURS],
    [true, true, false, TWELVE_HOURS],
    [true, false, false, TWELVE_HOURS],
  ])("replacing %s, nothing paid yet %s, no delay while nothing paid %s: %i ms", (replacing, nothingPaidYet, flag, delayMs) => {
    expect(receivingAccountDelayRule({ replacing, nothingPaidYet }, flag)).toEqual({ delayMs });
  });
});

describe("receivingAccountDelay reads 'nothing paid yet' wider than the Money holder lock", () => {
  const delay = (replacing = true) => receivingAccountDelay(fake.db, TRIP, { replacing });
  const add = (tableId: string, row: Record<string, unknown>) => fake.tables(tableId).push({ $id: `${tableId}-${fake.tables(tableId).length}`, tripId: TRIP, ...row });

  it("no delay on a Trip with nothing paid, or for a first-time set", async () => {
    expect(await delay()).toEqual({ delayMs: 0 });
    add("slips", { status: "waiting", memberId: "m1" });
    expect(await delay(false)).toEqual({ delayMs: 0 });
  });

  it.each(["draft", "waiting", "confirmed", "rejected"])("waits 12 hours once any Slip exists, even a %s one", async (status) => {
    add("slips", { status, memberId: "m1" });
    expect(await delay()).toEqual({ delayMs: TWELVE_HOURS });
  });

  it("waits once the Money holder recorded a payment by hand, or any payment waits", async () => {
    add("payments", { status: "waiting", via: "manual", memberId: "m1", amountSatang: 100 });
    expect(await delay()).toEqual({ delayMs: TWELVE_HOURS });
  });

  it("waits once a voided payment exists (it was paid once)", async () => {
    add("payments", { status: "confirmed", via: "manual", memberId: "m1", amountSatang: 100, voidedAt: "2027-04-01T00:00:00.000Z" });
    expect(await delay()).toEqual({ delayMs: TWELVE_HOURS });
  });

  it("waits once a Pool expense or an Advance pay-back exists (the Money holder lock's own facts)", async () => {
    add("pool_expenses", { title: "ข้าว", amountSatang: 100 });
    expect(await delay()).toEqual({ delayMs: TWELVE_HOURS });
    fake = fakeTablesDb();
    add("advance_repayments", { amountSatang: 100 });
    expect(await delay()).toEqual({ delayMs: TWELVE_HOURS });
  });

  it("only this Trip's records count", async () => {
    fake.tables("slips").push({ $id: "s-other", tripId: "trip2", status: "waiting", memberId: "m1" });
    fake.tables("payments").push({ $id: "p-other", tripId: "trip2", status: "confirmed", memberId: "m1", amountSatang: 1 });
    expect(await delay()).toEqual({ delayMs: 0 });
  });
});
