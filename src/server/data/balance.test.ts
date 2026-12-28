import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { advanceVersionOf, approveAdvance, recordAdvance, recordAdvanceRepayment, rejectAdvance, type AdvanceRow } from "./advances";
import { getBalanceFor, getLeftViewerFor, listBalancesFor, type BalanceItemView } from "./balance";
import { createCollection } from "./collections";
import { addNameOnlyMember, joinTrip, markMemberLeft } from "./members";
import type { MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { recordPoolExpense } from "./pool-expenses";
import { getPoolLogFor } from "./pool-log";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { recordSideExpense } from "./side-expenses";
import { getTripHomeFor } from "./trip-home";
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
 * ต้น's Trip: ต้น, แพร (Money holder), Guy, น้อง (name-only). Collection 1 is ฿3,000 each.
 * ต้น pays ฿3,000, Guy ฿1,000 (cash), แพร's ฿3,000 Slip waits. Then ฿1,000 of ราเมน for everyone
 * and ฿0.03 of ขนม for Guy and น้อง.
 */
async function newTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "3,000", dueDate: "2027-01-05" });
  at("2027-01-02T03:00:00Z");
  const { paymentId: tonPaid } = await recordPayment.execute(prae(), {
    tripId,
    collectionId,
    memberId: memberIdOf("ต้น"),
    amount: "3,000",
    receivedDate: "2027-01-02",
    method: "transfer",
  });
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("Guy"), amount: "1,000", receivedDate: "2027-01-02", method: "cash" });
  fake.tables("payments").push({
    $id: "waiting1",
    $createdAt: "2027-01-02T04:00:00.000Z",
    tripId,
    collectionId,
    memberId: memberIdOf("แพร"),
    amountSatang: 300_000,
    status: "waiting",
    via: "slip",
  });
  at("2027-01-03T03:00:00Z");
  const { expenseId: ramen } = await recordPoolExpense.execute(prae(), {
    tripId,
    title: "ราเมน",
    amount: "1,000",
    spentOn: "2027-01-03",
    categoryId: "food",
    note: "",
    chargedTo: "all",
  });
  at("2027-01-03T05:00:00Z");
  const { expenseId: snack } = await recordPoolExpense.execute(prae(), {
    tripId,
    title: "ขนม",
    amount: "0.03",
    spentOn: "2027-01-03",
    categoryId: "other",
    note: "",
    chargedTo: "some",
    member: [memberIdOf("น้อง"), memberIdOf("Guy")],
  });
  return { tripId, collectionId, tonPaid, ramen, snack };
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("getBalanceFor (S16 breakdown)", () => {
  it("is paid in minus shares, with every record behind it, newest first", async () => {
    const { tripId, collectionId, tonPaid, ramen, snack } = await newTrip();
    const guyId = memberIdOf("Guy");
    const view = (await getBalanceFor(ton(), tripId, guyId, "2027-01-04"))!;
    expect(view).toEqual(
      expect.objectContaining({
        member: { memberId: guyId, displayName: "Guy", isLeft: false },
        isViewer: false,
        // ฿1,000 in − (฿250 + 2 satang) = ฿749.98
        balanceSatang: 74_998,
        totals: { paidInSatang: 100_000, advancesSatang: 0, sideExpensesPaidSatang: 0, sidePaymentsSatang: 0, repaidSatang: 0, sharesSatang: 25_002 },
        phase: "pre-trip",
        moneyHolderName: "แพร",
      }),
    );
    expect(view.pendingSatang).toBeUndefined();
    expect(view.items.map((i) => i.kind)).toEqual(["poolExpenseShare", "poolExpenseShare", "collectionPayment"]);
    expect(view.items[0]).toEqual(
      expect.objectContaining({
        kind: "poolExpenseShare",
        satang: 2,
        expense: { expenseId: snack, title: "ขนม", satang: 3, shareCount: 2, categoryName: "อื่นๆ" },
      }),
    );
    expect(view.items[1]).toEqual(expect.objectContaining({ satang: 25_000, expense: expect.objectContaining({ expenseId: ramen, shareCount: 4 }) }));
    expect(view.items[2]).toEqual(
      expect.objectContaining({ kind: "collectionPayment", satang: 100_000, collection: { collectionId, collectionNumber: 1, name: "เก็บเงินรอบที่ 1" } }),
    );
    expect(view.items[2]!.itemId).not.toBe(tonPaid);
  });

  it("is the viewer's own screen for themselves, and shows their Slip still waiting", async () => {
    const { tripId } = await newTrip();
    const view = (await getBalanceFor(prae(), tripId, memberIdOf("แพร"), "2027-01-04"))!;
    expect(view.isViewer).toBe(true);
    expect(view.balanceSatang).toBe(-25_000);
    expect(view.pendingSatang).toBe(300_000);
  });

  it("is null for anyone who isn't a Member, and for a memberId that isn't one of this Trip's", async () => {
    const { tripId } = await newTrip();
    const guyId = memberIdOf("Guy");
    expect(await getBalanceFor(stranger(), tripId, guyId)).toBeNull();
    expect(await getBalanceFor(as(null), tripId, guyId)).toBeNull();
    expect(await getBalanceFor(guy(), tripId, "nope")).toBeNull();
    expect(await getBalanceFor(guy(), tripId, "../x")).toBeNull();
    // Guy's own Trip: his Member row there is not a Member of ต้น's Trip.
    const other = await createTrip.execute(guy(), {
      details: { name: "อื่น", destination: "Bangkok", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "BKK", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    const guyElsewhere = fake.tables("members").find((m) => m.tripId === other.tripId)!.$id;
    expect(await getBalanceFor(ton(), tripId, guyElsewhere)).toBeNull();
    expect(await getBalanceFor(ton(), other.tripId, guyId)).toBeNull();
  });
});

describe("a confirmed payment with no Collection (a Slip sent in chat while none was open)", () => {
  async function withChatSlip() {
    const trip = await newTrip();
    fake.tables("payments").push({
      $id: "chatpay1",
      $createdAt: "2027-01-04T02:00:00.000Z",
      tripId: trip.tripId,
      collectionId: null,
      memberId: memberIdOf("Guy"),
      amountSatang: 50_000,
      status: "confirmed",
      via: "slip",
      receivedDate: "2027-01-04",
      confirmedAt: "2027-01-04T03:00:00.000Z",
      slipId: "slip1",
    });
    return trip;
  }

  it("is listed and counts in the figures", async () => {
    const { tripId } = await withChatSlip();
    const view = (await getBalanceFor(guy(), tripId, memberIdOf("Guy")))!;
    expect(view.items[0]).toEqual({
      kind: "poolPayment",
      itemId: "chatpay1",
      at: "2027-01-04T03:00:00.000Z",
      satang: 50_000,
      receivedDate: "2027-01-04",
      via: "slip",
      slipId: "slip1",
    });
    expect(view.totals.paidInSatang).toBe(150_000);
  });

  it("links its Slip only for whoever may see the Slip: the sender and the Money holder, not the Trip creator (SUC-117)", async () => {
    const { tripId } = await withChatSlip();
    const guyId = memberIdOf("Guy");
    const slipOf = async (ctx: MutationContext) => (await getBalanceFor(ctx, tripId, guyId))!.items.find((i) => i.kind === "poolPayment");
    expect(await slipOf(guy())).toMatchObject({ slipId: "slip1" });
    expect(await slipOf(prae())).toMatchObject({ slipId: "slip1" });
    expect(await slipOf(ton())).toMatchObject({ slipId: null });
    await joinTrip.execute(stranger(), { token: fake.tables("invites")[0]!.token as string });
    expect(await slipOf(stranger())).toMatchObject({ slipId: null });
  });
});

describe("listBalancesFor (S16 summary)", () => {
  it("gives every Member of this Trip their Balance; together they are what the Pool wallet holds", async () => {
    const { tripId } = await newTrip();
    const summary = (await listBalancesFor(guy(), tripId))!;
    expect(summary.balances).toEqual(
      new Map([
        [memberIdOf("ต้น"), { balanceSatang: 275_000, hasShares: true }],
        [memberIdOf("แพร"), { balanceSatang: -25_000, hasShares: true }],
        [memberIdOf("Guy"), { balanceSatang: 74_998, hasShares: true }],
        [memberIdOf("น้อง"), { balanceSatang: -25_001, hasShares: true }],
      ]),
    );
    // ฿4,000 in, ฿1,000.03 out: ฿2,999.97 in the Pool wallet.
    expect(summary).toEqual(expect.objectContaining({ poolSatang: 299_997, shortfallSatang: 0 }));
    const total = [...summary.balances.values()].reduce((sum, b) => sum + b.balanceSatang!, 0);
    expect(total).toBe(summary.poolSatang - summary.shortfallSatang);
  });

  it("says nothing is recorded for a Member with no money yet, and is null for non-Members", async () => {
    const { tripId } = await newTrip();
    const token = fake.tables("invites")[0]!.token as string;
    const MINT = "U33333333333333333333333333333333";
    await joinTrip.execute(as({ userId: MINT, name: "มิ้นท์" }), { token });
    const summary = (await listBalancesFor(guy(), tripId))!;
    expect(summary.balances.get(memberIdOf("มิ้นท์"))).toEqual({ balanceSatang: null, hasShares: false });
    expect(await listBalancesFor(stranger(), tripId)).toBeNull();
  });
});

describe("the Trip home's Balance", () => {
  it("uses the same calculation, and gives the bot's 1:1 card figures once the Trip has a Pool expense", async () => {
    const { tripId } = await newTrip();
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-04"))!;
    expect(home.myBalance).toEqual({ satang: 74_998, hasShares: true });
    expect(home.balance).toEqual({
      satang: 74_998,
      asOf: "2027-01-04",
      paidInSatang: 100_000,
      advancesSatang: 0,
      sideExpensesSatang: 0,
      shareSatang: 25_002,
      settlementSatang: 0,
      settledOn: null,
    });
  });

  it("before any expense: the home shows what was paid in, the bot its pre-Balance reply", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const home = (await getTripHomeFor(ton(), tripId, "2027-01-02"))!;
    expect(home.myBalance).toEqual({ satang: 0, hasShares: false });
    expect(home.balance).toBeNull();
  });
});

const MINT = "U33333333333333333333333333333333"; // joins late, pays part, then leaves
const mint = () => as({ userId: MINT, name: "มิ้นท์" });

/** advanceVersionOf the Advance as it is now: what a screen opened just before the action would bind. */
function versionNow(expenseId: string) {
  const row = fake.tables("pool_expenses").find((r) => r.$id === expenseId)!;
  const shares = fake.tables("pool_expense_shares").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[1];
  const repaid = fake.tables("advance_repayments").filter((r) => r.expenseId === expenseId) as unknown as Parameters<typeof advanceVersionOf>[2];
  return advanceVersionOf(row as unknown as AdvanceRow, shares, repaid);
}

async function advanceBy(
  ctx: MutationContext,
  tripId: string,
  title: string,
  amount: string,
  split: { chargedTo: "all" } | { chargedTo: "some"; member: string[] },
) {
  const { expenseId } = await recordAdvance.execute(ctx, { tripId, title, amount, spentOn: "2027-01-03", categoryId: "transport", note: "", ...split });
  // SUC-21's Receipt, as attachReceipt leaves it: approval needs one.
  fake.tables("pool_expenses").find((e) => e.$id === expenseId)!.receiptFileId = `receipt-${expenseId}`;
  return expenseId;
}

const repay = (tripId: string, expenseId: string, amount: string) =>
  recordAdvanceRepayment.execute(prae(), { tripId, expenseId, amount, paidOn: "2027-01-03", method: "transfer", version: versionNow(expenseId) });

/**
 * newTrip, then every kind of money record. In Trip order: ต้น, แพร (Money holder), Guy, น้อง, มิ้นท์.
 * - มิ้นท์ joins and pays ฿500 of Collection 1 (part-paid), and later leaves (a Left member).
 * - Guy's ฿600 Advance for all five, approved; ฿200 of it paid back early (part).
 * - ต้น's ฿90 Advance for Guy and น้อง, approved; all ฿90 paid back early (full).
 * - Guy's ฿999 Advance waits; ต้น's ฿777 Advance was rejected. Neither counts anywhere.
 * - Guy's ฿100 Side expense for ต้น and himself; แพร's ฿30.01 Side expense for all five.
 */
async function fullTrip() {
  const trip = await newTrip();
  const { tripId, collectionId } = trip;
  await joinTrip.execute(mint(), { token: fake.tables("invites")[0]!.token as string });
  await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "500", receivedDate: "2027-01-03", method: "cash" });

  at("2027-01-03T06:00:00Z");
  const guysAdvance = await advanceBy(guy(), tripId, "ค่าแท็กซี่", "600", { chargedTo: "all" });
  await approveAdvance.execute(prae(), { tripId, expenseId: guysAdvance, version: versionNow(guysAdvance) });
  at("2027-01-03T07:00:00Z");
  const { repaymentId: guyRepaid } = await repay(tripId, guysAdvance, "200");

  at("2027-01-03T08:00:00Z");
  const tonsAdvance = await advanceBy(ton(), tripId, "ค่ารถไฟ", "90", { chargedTo: "some", member: [memberIdOf("Guy"), memberIdOf("น้อง")] });
  await approveAdvance.execute(prae(), { tripId, expenseId: tonsAdvance, version: versionNow(tonsAdvance) });
  await repay(tripId, tonsAdvance, "90");

  const waiting = await advanceBy(guy(), tripId, "รอ", "999", { chargedTo: "all" });
  const rejected = await advanceBy(ton(), tripId, "ไม่ผ่าน", "777", { chargedTo: "all" });
  await rejectAdvance.execute(prae(), { tripId, expenseId: rejected, reason: "ซ้ำ", version: versionNow(rejected) });

  at("2027-01-03T09:00:00Z");
  const side = { spentOn: "2027-01-03", categoryId: "food", note: "" };
  const { sideExpenseId: guysSide } = await recordSideExpense.execute(guy(), {
    tripId,
    ...side,
    title: "กาแฟ",
    amount: "100",
    chargedTo: "some",
    member: [memberIdOf("ต้น"), memberIdOf("Guy")],
  });
  const { sideExpenseId: praesSide } = await recordSideExpense.execute(prae(), { tripId, ...side, title: "ขนมปัง", amount: "30.01", chargedTo: "all" });

  await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
  return { ...trip, guysAdvance, guyRepaid, tonsAdvance, waiting, rejected, guysSide, praesSide };
}

/** An item's effect on the Balance, signed. */
const signed = (item: BalanceItemView) =>
  item.kind === "collectionPayment" || item.kind === "poolPayment" || item.kind === "advance" || item.kind === "sideExpensePaid" ? item.satang : -item.satang;

describe("Balances with Advances, pay-backs, Side expenses and a Left member", () => {
  // Worked by hand from fullTrip (satang):
  // ต้น  300,000 in + 9,000 Advance − 9,000 paid back − (25,000 + 12,000 + 5,000 + 601) shares = 257,399
  // แพร  2,401 for others − (25,000 + 12,000) shares                                      = −34,599
  // Guy  100,000 in + 60,000 Advance + 5,000 for others − 20,000 paid back
  //      − (25,000 + 2 + 12,000 + 4,500 + 600) shares                                     = 102,898
  // น้อง −(25,000 + 1 + 12,000 + 4,500 + 600)                                             = −42,101
  // มิ้นท์ 50,000 in − (12,000 + 600)                                                       = 37,400
  // Pool wallet: 450,000 in − (100,003 Pool expenses + 29,000 paid back) out              = 320,997
  const EXPECTED = { ต้น: 257_399, แพร: -34_599, Guy: 102_898, น้อง: -42_101, มิ้นท์: 37_400 } as const;

  it("gives every Member their Balance, and together they are exactly what the Pool wallet holds", async () => {
    const { tripId } = await fullTrip();
    const summary = (await listBalancesFor(guy(), tripId))!;
    for (const [name, satang] of Object.entries(EXPECTED)) {
      expect(summary.balances.get(memberIdOf(name)), name).toEqual({ balanceSatang: satang, hasShares: true });
    }
    // The summary's Pool wallet counts early pay-backs as money out, as the Pool log does.
    expect(summary).toEqual(expect.objectContaining({ poolSatang: 320_997, shortfallSatang: 0 }));
    const log = (await getPoolLogFor(guy(), tripId))!;
    expect(log.totals).toEqual({ inSatang: 450_000, outSatang: 129_003, poolSatang: 320_997, shortfallSatang: 0 });
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-04"))!;
    expect(home.pool.walletSatang).toBe(320_997);

    const total = [...summary.balances.values()].reduce((sum, b) => sum + b.balanceSatang!, 0);
    expect(total - (log.totals.poolSatang - log.totals.shortfallSatang)).toBe(0);
  });

  it("lists every item behind each Balance, and the items add up to it", async () => {
    const { tripId } = await fullTrip();
    for (const [name, satang] of Object.entries(EXPECTED)) {
      const view = (await getBalanceFor(ton(), tripId, memberIdOf(name)))!;
      expect(view.balanceSatang, name).toBe(satang);
      expect(
        view.items.reduce((sum, item) => sum + signed(item), 0),
        name,
      ).toBe(satang);
      const { paidInSatang, advancesSatang, sideExpensesPaidSatang, repaidSatang, sharesSatang } = view.totals;
      expect(paidInSatang + advancesSatang + sideExpensesPaidSatang - repaidSatang - sharesSatang, name).toBe(satang);
    }
  });

  it("shows Guy's Advance, its pay-back, his Side expense and his shares of others' records", async () => {
    const { tripId, guysAdvance, guyRepaid, tonsAdvance, guysSide, praesSide } = await fullTrip();
    const view = (await getBalanceFor(guy(), tripId, memberIdOf("Guy")))!;
    expect(view.totals).toEqual({ paidInSatang: 100_000, advancesSatang: 60_000, sideExpensesPaidSatang: 5_000, sidePaymentsSatang: 0, repaidSatang: 20_000, sharesSatang: 42_102 });
    expect(view.items).toEqual(
      expect.arrayContaining([
        {
          kind: "advance",
          itemId: guysAdvance,
          at: "2027-01-03T06:00:00.000Z",
          satang: 60_000,
          advance: { expenseId: guysAdvance, title: "ค่าแท็กซี่", shareCount: 5, categoryName: "เดินทาง" },
        },
        expect.objectContaining({
          kind: "advanceShare",
          satang: 4_500,
          advance: { expenseId: tonsAdvance, title: "ค่ารถไฟ", satang: 9_000, shareCount: 2, paidByName: "ต้น" },
        }),
        { kind: "payback", itemId: guyRepaid, at: "2027-01-03T07:00:00.000Z", satang: 20_000, advance: { expenseId: guysAdvance, title: "ค่าแท็กซี่" } },
        {
          kind: "sideExpensePaid",
          itemId: guysSide,
          at: "2027-01-03T09:00:00.000Z",
          satang: 5_000,
          sideExpense: { sideExpenseId: guysSide, title: "กาแฟ", satang: 10_000, shareCount: 2 },
        },
        expect.objectContaining({
          kind: "sideExpenseShare",
          satang: 600,
          sideExpense: { sideExpenseId: praesSide, title: "ขนมปัง", satang: 3_001, shareCount: 5, paidByName: "แพร" },
        }),
      ]),
    );
    // His own share of his own Side expense nets out: it is not listed as a share.
    expect(view.items.filter((i) => i.kind === "sideExpenseShare")).toHaveLength(1);
    expect(
      view.items
        .filter((i) => i.kind === "advanceShare")
        .map((i) => i.satang)
        .toSorted((a, b) => a - b),
    ).toEqual([4_500, 12_000]);
  });

  it("never shows a waiting or rejected Advance, to anyone, its payer included", async () => {
    const { tripId, waiting, rejected } = await fullTrip();
    const hidden = new Set([waiting, rejected]);
    const ids = (item: BalanceItemView) =>
      item.kind === "advance" || item.kind === "advanceShare" || item.kind === "payback" ? [item.itemId, item.advance.expenseId] : [item.itemId];
    for (const viewer of [ton(), prae(), guy()]) {
      for (const name of Object.keys(EXPECTED)) {
        const view = (await getBalanceFor(viewer, tripId, memberIdOf(name)))!;
        expect(view.items.flatMap(ids).filter((id) => hidden.has(id)), name).toEqual([]);
      }
    }
  });

  it("keeps the Left member's Balance, on their banner too", async () => {
    const { tripId } = await fullTrip();
    expect(await getLeftViewerFor(mint(), tripId)).toEqual({ memberId: memberIdOf("มิ้นท์"), balanceSatang: 37_400, hasShares: true });
    expect((await getBalanceFor(guy(), tripId, memberIdOf("มิ้นท์")))!.member.isLeft).toBe(true);
  });

  it("gives the Trip home and the bot's card the same Balance, and the card's rows add up to it", async () => {
    const { tripId } = await fullTrip();
    const home = (await getTripHomeFor(guy(), tripId, "2027-01-04"))!;
    expect(home.myBalance).toEqual({ satang: 102_898, hasShares: true });
    // Advances less what was paid back early: 60,000 − 20,000.
    expect(home.balance).toEqual({
      satang: 102_898,
      asOf: "2027-01-04",
      paidInSatang: 100_000,
      advancesSatang: 40_000,
      sideExpensesSatang: 5_000,
      shareSatang: 42_102,
      settlementSatang: 0,
      settledOn: null,
    });
  });

  it("gives the bot's card a Balance once the Trip has only a Side expense", async () => {
    at("2027-01-01T03:00:00Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    await joinTrip.execute(guy(), { token: fake.tables("invites")[0]!.token as string });
    await recordSideExpense.execute(guy(), { tripId, title: "กาแฟ", amount: "100", spentOn: "2027-01-01", categoryId: "food", note: "", chargedTo: "all" });
    const home = (await getTripHomeFor(ton(), tripId, "2027-01-02"))!;
    expect(home.myBalance).toEqual({ satang: -5_000, hasShares: true });
    expect(home.balance).toEqual(expect.objectContaining({ satang: -5_000, shareSatang: 5_000 }));
  });
});
