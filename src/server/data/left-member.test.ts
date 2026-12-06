import { beforeEach, describe, expect, it, vi } from "vitest";
import { as, bucket, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipDeps, slipImage, stranger, ton } from "@/test/slip-trip";
import { deleteAdvance, getAdvanceFor, getNewAdvanceFor, recordAdvance } from "./advances";
import { getBalanceFor, getLeftViewerFor, listBalancesFor } from "./balance";
import { createCollection, getCollectionFor, getNewCollectionFor } from "./collections";
import { createGroupLinkCode } from "./group-links";
import { createInviteLink } from "./invites";
import { saveItineraryItem } from "./itinerary";
import { bringBackMember, listMembersFor, markMemberLeft, moneyRecords, removeMember } from "./members";
import { ForbiddenError } from "./mutation";
import { getPayFor, recordPayment } from "./payments";
import { getNewPoolExpenseFor, getPoolExpenseFor, getTopUpFor, recordPoolExpense } from "./pool-expenses";
import { getChangeHistoryFor, getPoolLogFor } from "./pool-log";
import { proposeMoneyHolder } from "./pool-wallets";
import { attachReceipt } from "./receipts";
import { deleteSideExpense, getNewSideExpenseFor, listSideExpensesFor, recordSideExpense, updateSideExpense } from "./side-expenses";
import { getSlipPageFor, receiveSlip } from "./slips";
import { getTripHomeFor } from "./trip-home";
import { archiveTrip } from "./trip-lifecycle";

// SUC-26 Left member. ต้น created the Trip, แพร holds the money, กาย and มิ้นท์ are Members, น้อง is
// name-only; one ฿10,000 Collection (the shared Slip-trip set-up).

beforeEach(() => {
  resetSlipTrip();
  vi.restoreAllMocks();
});

const row = (name: string) => fake.tables("members").find((m) => m.name === name)!;
const changes = () => fake.tables("change_history").filter((c) => ["member_left", "member_brought_back"].includes(String(c.action)));

/** กาย paid ฿4,000 (recorded by แพร): money is recorded for him. */
async function guyPaidSome() {
  const trip = await setup();
  await recordPayment.execute(prae(), { ...trip, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
  return trip;
}

/** กาย has money recorded and the Trip creator marked him as a Left member. */
async function guyLeft() {
  const trip = await guyPaidSome();
  await markMemberLeft.execute(ton(), { tripId: trip.tripId, memberId: memberIdOf("กาย") });
  return trip;
}

describe("markMemberLeft", () => {
  it("lets the Trip creator mark a Member with money recorded as Left: the Member and their money stay", async () => {
    const { tripId } = await guyPaidSome();
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });

    expect(row("กาย").leftAt).toBe("2026-12-03T03:00:00.000Z");
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 400_000 })]);
    expect(changes()).toEqual([
      expect.objectContaining({ tripId, action: "member_left", memberId: memberIdOf("ต้น"), memberName: "ต้น", targetId: memberIdOf("กาย") }),
    ]);
  });

  it("refuses a Member with nothing recorded (remove them instead)", async () => {
    const { tripId } = await setup();
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(row("มิ้นท์").leftAt ?? null).toBeNull();
  });

  it("never marks the Trip creator, the Money holder or a pending Money holder", async () => {
    const { tripId } = await setup();
    vi.spyOn(moneyRecords, "hasMoneyRecorded").mockResolvedValue(true);
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("ต้น") })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("แพร") })).rejects.toBeInstanceOf(ForbiddenError);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("members").filter((m) => m.leftAt)).toEqual([]);
    expect(changes()).toEqual([]);
  });

  it("is for the Trip creator of an open Trip only, and only for a Member of that Trip not already Left", async () => {
    const { tripId } = await guyPaidSome();
    const guyId = memberIdOf("กาย");
    await expect(markMemberLeft.execute(prae(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(markMemberLeft.execute(stranger(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(markMemberLeft.execute(as(null), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: "missing" })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.archivedAt = "2026-12-03T00:00:00.000Z";
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.archivedAt = null;
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = null;

    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(changes()).toHaveLength(1);
  });

  it("checks again just before writing: money gone since authorize (a Member to remove instead) writes nothing", async () => {
    const { tripId } = await setup();
    vi.spyOn(moneyRecords, "hasMoneyRecorded").mockResolvedValueOnce(true).mockResolvedValue(false);
    await expect(markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(row("มิ้นท์").leftAt ?? null).toBeNull();
    expect(changes()).toEqual([]);
  });
});

describe("bringBackMember", () => {
  it("lets the Trip creator bring a Left member back, with a Change history row", async () => {
    const { tripId } = await guyLeft();
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    expect(row("กาย").leftAt).toBeNull();
    expect(changes().map((c) => c.action)).toEqual(["member_left", "member_brought_back"]);
    expect(changes()[1]).toMatchObject({ memberId: memberIdOf("ต้น"), targetId: memberIdOf("กาย") });
  });

  it("refuses anyone but the Trip creator, a Closed Trip, and a Member who hasn't left", async () => {
    const { tripId } = await guyLeft();
    const guyId = memberIdOf("กาย");
    await expect(bringBackMember.execute(guy(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(bringBackMember.execute(prae(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") })).rejects.toBeInstanceOf(ForbiddenError);
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(bringBackMember.execute(ton(), { tripId, memberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(row("กาย").leftAt).toBe("2026-12-03T03:00:00.000Z");
  });
});

describe("a Left member is read-only on the server (security, SUC-26)", () => {
  const sideExpense = (tripId: string) => ({
    tripId,
    title: "ข้าวเย็น",
    amount: "300",
    spentOn: "2026-12-02",
    categoryId: "food",
    note: "",
    chargedTo: "some",
    member: [memberIdOf("กาย"), memberIdOf("มิ้นท์")],
  });
  const advance = (tripId: string) => ({ tripId, title: "ค่าแท็กซี่", amount: "500", spentOn: "2026-12-02", categoryId: "transport", note: "", chargedTo: "all" });
  const VERSION = "0123456789abcdef";

  /** Before leaving, กาย recorded a Side expense and an Advance of his own. */
  async function guyLeftWithRecords() {
    const trip = await guyPaidSome();
    const { sideExpenseId } = await recordSideExpense.execute(guy(), sideExpense(trip.tripId));
    const { expenseId } = await recordAdvance.execute(guy(), advance(trip.tripId));
    await markMemberLeft.execute(ton(), { tripId: trip.tripId, memberId: memberIdOf("กาย") });
    return { ...trip, sideExpenseId, expenseId };
  }

  it("refuses their Slips, from the app and from the bot", async () => {
    const { tripId, collectionId } = await guyLeft();
    const image = await slipImage("REF0100");
    await expect(send(guy(), { tripId, collectionId, image })).rejects.toBeInstanceOf(ForbiddenError);
    const fromBot = { tripId, collectionId, memberId: memberIdOf("กาย"), bytes: image, now: new Date() };
    await expect(receiveSlip(fake.db, fromBot, slipDeps())).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("slips")).toEqual([]);
    expect(bucket.files.size).toBe(0);
  });

  it("refuses Side expenses: a new one, and changing their own", async () => {
    const { tripId, sideExpenseId } = await guyLeftWithRecords();
    await expect(recordSideExpense.execute(guy(), sideExpense(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateSideExpense.execute(guy(), { ...sideExpense(tripId), sideExpenseId, amount: "200" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteSideExpense.execute(guy(), { tripId, sideExpenseId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("side_expenses")).toHaveLength(1);
    expect(await getNewSideExpenseFor(guy(), tripId)).toBeNull();
    const list = await listSideExpensesFor(guy(), tripId);
    expect(list?.canRecord).toBe(false);
    expect(list?.sideExpenses[0]?.canManage).toBe(false);
  });

  it("refuses Advances and their Receipts: a new one, and changing their own", async () => {
    const { tripId, expenseId } = await guyLeftWithRecords();
    await expect(recordAdvance.execute(guy(), advance(tripId))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteAdvance.execute(guy(), { tripId, expenseId, version: VERSION })).rejects.toBeInstanceOf(ForbiddenError);
    const receipt = attachReceipt({ images: bucket.images });
    await expect(receipt.execute(guy(), { tripId, expenseId, image: await slipImage(null) })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getNewAdvanceFor(guy(), tripId)).toBeNull();
    expect(await getAdvanceFor(guy(), tripId, expenseId)).toMatchObject({ canEdit: false, canDelete: false });
  });

  it("can't be asked to become Money holder (no payment is confirmed yet, so the holder could still change)", async () => {
    const { tripId } = await setup();
    await recordSideExpense.execute(guy(), sideExpense(tripId));
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("pool_wallets")[0]!.pendingHolderMemberId ?? null).toBeNull();
    // Someone who hasn't left can still be asked.
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
  });

  it("stays refused where only the Trip creator or Money holder may write", async () => {
    const { tripId, collectionId } = await guyLeft();
    const refused = [
      createCollection.execute(guy(), { tripId, amount: "100", dueDate: "2027-01-20" }),
      recordPayment.execute(guy(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "1", receivedDate: "2026-12-02", method: "cash" }),
      recordPoolExpense.execute(guy(), { ...advance(tripId), title: "ตั๋ว" }),
      saveItineraryItem.execute(guy(), { tripId, date: "2027-04-03", time: "", title: "ซูชิ", note: "", mapUrl: "" }),
      createInviteLink.execute(guy(), { tripId }),
      createGroupLinkCode.execute(guy(), { tripId }),
      removeMember.execute(guy(), { tripId, memberId: memberIdOf("มิ้นท์") }),
    ];
    for (const write of refused) await expect(write).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("gets no QR and no Slip picker for what they still owe: the Money holder records it", async () => {
    const { tripId, collectionId } = await guyLeft();
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "view_only" });
    expect(await getSlipPageFor(guy(), tripId, collectionId)).toMatchObject({ viewOnly: true, remainingSatang: 600_000 });
    // A Member who hasn't left still pays here.
    expect(await getPayFor(mint(), tripId, collectionId)).toMatchObject({ state: "owes" });
    expect(await getSlipPageFor(mint(), tripId, collectionId)).toMatchObject({ viewOnly: false });
  });

  it("says on their Balance whether the Trip is Archived (its banner then stands alone)", async () => {
    const { tripId } = await guyLeft();
    expect(await getBalanceFor(guy(), tripId, memberIdOf("กาย"))).toMatchObject({ archived: false });
    await archiveTrip.execute(ton(), { tripId });
    expect(await getBalanceFor(guy(), tripId, memberIdOf("กาย"))).toMatchObject({ archived: true });
  });

  it("still opens the Trip: the home, their Balance and the Pool log", async () => {
    const { tripId } = await guyLeft();
    expect(await getTripHomeFor(guy(), tripId)).not.toBeNull();
    expect(await getBalanceFor(guy(), tripId, memberIdOf("กาย"))).toMatchObject({ balanceSatang: 400_000, isViewer: true });
    expect(await getPoolLogFor(guy(), tripId)).not.toBeNull();
  });
});

describe('"everyone" is the Members who haven\'t left', () => {
  const expense = (tripId: string, patch: Record<string, unknown> = {}) => ({
    tripId,
    title: "ค่ารถตู้",
    amount: "900",
    spentOn: "2026-12-03",
    categoryId: "transport",
    note: "",
    chargedTo: "all",
    ...patch,
  });
  const shareIds = (table: string, key: string, id: string) =>
    fake.tables(table).filter((s) => s[key] === id).map((s) => s.memberId);

  it("for a Pool expense: a Left member isn't charged, unless chosen by hand", async () => {
    const { tripId } = await guyLeft();
    const everyone = ["ต้น", "แพร", "มิ้นท์", "น้อง"].map(memberIdOf);
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    expect(shareIds("pool_expense_shares", "expenseId", expenseId)).toEqual(everyone);
    expect(fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId).map((s) => s.amountSatang)).toEqual([22_500, 22_500, 22_500, 22_500]);

    const chosen = [memberIdOf("กาย"), memberIdOf("มิ้นท์")];
    const { expenseId: byHand } = await recordPoolExpense.execute(prae(), expense(tripId, { chargedTo: "some", member: chosen }));
    expect(shareIds("pool_expense_shares", "expenseId", byHand)).toEqual(chosen);
  });

  it("for a Side expense and an Advance too", async () => {
    const { tripId } = await guyLeft();
    const everyone = ["ต้น", "แพร", "มิ้นท์", "น้อง"].map(memberIdOf);
    const { sideExpenseId } = await recordSideExpense.execute(mint(), expense(tripId));
    expect(shareIds("side_expense_shares", "sideExpenseId", sideExpenseId)).toEqual(everyone);
    const { expenseId } = await recordAdvance.execute(mint(), expense(tripId));
    expect(shareIds("pool_expense_shares", "expenseId", expenseId)).toEqual(everyone);
  });

  it("shows a split as 'everyone' while it is exactly the Members who haven't left, and flags the Left member", async () => {
    const { tripId } = await guyPaidSome();
    const { expenseId: before } = await recordPoolExpense.execute(prae(), expense(tripId));
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    const { expenseId: after } = await recordPoolExpense.execute(prae(), expense(tripId));

    const old = await getPoolExpenseFor(prae(), tripId, before);
    expect(old?.expense.chargedToAll).toBe(false);
    expect(old?.expense.shares.find((s) => s.member.memberId === memberIdOf("กาย"))?.member).toEqual({ memberId: memberIdOf("กาย"), displayName: "กาย", isLeft: true });
    expect(old?.form?.initial.chargedTo).toEqual(["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"].map(memberIdOf));
    expect((await getPoolExpenseFor(prae(), tripId, after))?.expense.chargedToAll).toBe(true);
  });

  it("gives the expense forms every Left member, marked isLeft, new and edit", async () => {
    const { tripId } = await guyLeft();
    const guyRef = { memberId: memberIdOf("กาย"), displayName: "กาย", isLeft: true };
    expect((await getNewPoolExpenseFor(prae(), tripId))?.members).toContainEqual(guyRef);
    const { expenseId } = await recordPoolExpense.execute(prae(), expense(tripId));
    expect((await getPoolExpenseFor(prae(), tripId, expenseId))?.form?.members.filter((m) => m.memberId === guyRef.memberId)).toEqual([guyRef]);
    expect((await getNewSideExpenseFor(mint(), tripId))?.members).toContainEqual(guyRef);
    expect((await getNewAdvanceFor(mint(), tripId))?.members).toContainEqual(guyRef);
  });
});

describe("Collections", () => {
  const owing = async (tripId: string, collectionId: string) =>
    Object.fromEntries((await getCollectionFor(ton(), tripId, collectionId))!.members.map((m) => [m.displayName, [m.status, m.owedSatang, m.isLeft]]));

  it("doesn't ask a Left member to pay in a new Collection, whatever amount is sent for them", async () => {
    const { tripId } = await guyLeft();
    const { collectionId } = await createCollection.execute(ton(), {
      tripId,
      amount: "1,000",
      dueDate: "2027-02-01",
      amounts: { [memberIdOf("กาย")]: "500" },
    });
    expect(await owing(tripId, collectionId)).toEqual({
      ต้น: ["unpaid", 100_000, false],
      แพร: ["unpaid", 100_000, false],
      กาย: ["exempt", 0, true],
      มิ้นท์: ["unpaid", 100_000, false],
      น้อง: ["unpaid", 100_000, false],
    });
  });

  it("keeps what a Left member owes on a Collection already open, flagged on their row", async () => {
    const { tripId, collectionId } = await guyLeft();
    expect((await owing(tripId, collectionId)).กาย).toEqual(["partial", 1_000_000, true]);
  });

  it("asks a Member brought back to pay in Collections made after", async () => {
    const { tripId } = await guyLeft();
    await bringBackMember.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "1,000", dueDate: "2027-02-01" });
    expect((await owing(tripId, collectionId)).กาย).toEqual(["unpaid", 100_000, false]);
  });

  it("gives the new Collection form the Members who haven't left, and the Left members apart", async () => {
    const { tripId } = await guyLeft();
    const form = await getNewCollectionFor(prae(), tripId);
    expect(form?.members.map((m) => m.displayName)).toEqual(["ต้น", "แพร", "มิ้นท์", "น้อง"]);
    expect(form?.leftMembers).toEqual([{ memberId: memberIdOf("กาย"), displayName: "กาย" }]);
  });

  it("divides the suggested top-up among the Members who haven't left", async () => {
    const { tripId } = await guyLeft();
    // ฿4,000 in; a ฿6,000 Pool expense leaves a ฿2,000 Shortfall, over 4 Members: ฿500 each.
    await recordPoolExpense.execute(prae(), { tripId, title: "ที่พัก", amount: "6,000", spentOn: "2026-12-03", categoryId: "transport", note: "", chargedTo: "all" });
    expect(await getTopUpFor(prae(), tripId)).toEqual({ shortfallSatang: 200_000, suggestedPerMemberSatang: 50_000 });
  });
});

describe("Balances and the Pool log keep a Left member", () => {
  it("keeps their Balance among everyone's, flagged on their breakdown", async () => {
    const { tripId } = await guyLeft();
    expect((await listBalancesFor(mint(), tripId))?.balances.get(memberIdOf("กาย"))).toEqual({ balanceSatang: 400_000, hasShares: false });
    expect((await getBalanceFor(mint(), tripId, memberIdOf("กาย")))?.member).toEqual({ memberId: memberIdOf("กาย"), displayName: "กาย", isLeft: true });
    expect((await getBalanceFor(mint(), tripId, memberIdOf("มิ้นท์")))?.member).toEqual({ memberId: memberIdOf("มิ้นท์"), displayName: "มิ้นท์", isLeft: false });
  });

  it("keeps their payments in the Pool log, with the Member flagged there and in the filter", async () => {
    const { tripId } = await guyLeft();
    const log = await getPoolLogFor(mint(), tripId);
    const guyRef = { memberId: memberIdOf("กาย"), displayName: "กาย", isViewer: false, isLeft: true };
    expect(log?.entries).toEqual([expect.objectContaining({ kind: "collectionPayment", satang: 400_000, member: guyRef })]);
    expect(log?.filterOptions.members).toContainEqual(guyRef);
    expect(log?.filterOptions.members.find((m) => m.displayName === "มิ้นท์")).toEqual({ memberId: memberIdOf("มิ้นท์"), displayName: "มิ้นท์", isViewer: true });
  });

  it("names the split 'everyone' in the Change history only while it is the Members who haven't left", async () => {
    const { tripId } = await guyLeft();
    const pay = { tripId, title: "ค่ารถตู้", amount: "900", spentOn: "2026-12-03", categoryId: "transport", note: "" };
    await recordPoolExpense.execute(prae(), { ...pay, chargedTo: "all" });
    const [entry] = (await getChangeHistoryFor(mint(), tripId))!.changes;
    expect(entry?.fields).toContainEqual({ field: "chargedTo", after: "all" });
  });

  it("gives the Left member's own banner their Balance; nobody else gets one", async () => {
    const { tripId } = await guyLeft();
    expect(await getLeftViewerFor(guy(), tripId)).toEqual({ memberId: memberIdOf("กาย"), balanceSatang: 400_000, hasShares: false });
    expect(await getLeftViewerFor(mint(), tripId)).toBeNull();
    expect(await getLeftViewerFor(stranger(), tripId)).toBeNull();
  });
});

describe("listMembersFor", () => {
  it("flags a Left member, and the Left member still opens the list", async () => {
    const { tripId } = await guyLeft();
    const page = await listMembersFor(guy(), tripId);
    expect(page?.members.find((m) => m.name === "กาย")).toMatchObject({ isLeft: true, isMe: true, hasMoneyRecorded: true });
    expect(page?.members.find((m) => m.name === "มิ้นท์")).toMatchObject({ isLeft: false });
    expect(await listMembersFor(mint(), tripId)).not.toBeNull();
  });
});
