import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { closeTrip } from "./close-trip";
import { approveClaim, rejectClaim } from "./claims";
import { createCollection, updateCollection } from "./collections";
import { createGroupLinkCode, linkGroup, unlinkGroup } from "./group-links";
import { turnOffInviteLink } from "./invites";
import { addNameOnlyMember, joinTrip } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { addExpenseCategory, getPoolExpenseFor, recordPoolExpense, updatePoolExpense } from "./pool-expenses";
import { acceptMoneyHolder, cancelMoneyHolderRequest, declineMoneyHolderRequest, proposeMoneyHolder } from "./pool-wallets";
import { TABLES } from "./schema";
import { confirmSlip, rejectSlip } from "./slip-review";
import { sendUnreadableSlip } from "./slips";
import { getSettlementFor, markTransferReceived, markTransferSent, startSettlement, type SettlementView } from "./settlement";
import { archiveTrip } from "./trip-lifecycle";
import { createTrip } from "./trips";
import { signedInJustNow } from "@/test/fresh-sign-in";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210"; // Money holder
const GUY = "U11111111111111111111111111111111"; // a plain Member
const STRANGER = "U22222222222222222222222222222222";

let fake: ReturnType<typeof fakeTablesDb>;
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const tripRow = (tripId: string) => fake.tables("trips").find((t) => t.$id === tripId)!;
const historyOf = (tripId: string, action: string) => fake.tables("change_history").filter((r) => r.tripId === tripId && r.action === action);
/** Every table's rows, to show that nothing changed. */
const everyTable = () => JSON.stringify(Object.values(TABLES).map((t) => fake.tables(t)));
const viewOf = async (ctx: MutationContext, tripId: string) => (await getSettlementFor(ctx, tripId)) as SettlementView;

/**
 * ต้น's Trip, 10–12 Jan 2027; แพร holds the Pool wallet. ต้น and Guy paid ฿1,000 each and nothing was
 * spent, so แพร pays each of them back ฿1,000 out of the Pool wallet. Settling from 13 Jan; started.
 */
async function settlingTrip() {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  for (const ctx of [prae(), guy()]) await joinTrip.execute(ctx, { token });
  await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
  await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "1,000", dueDate: "2027-01-05" });
  at("2027-01-02T03:00:00Z");
  for (const name of ["ต้น", "Guy"]) {
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf(name), amount: "1,000", receivedDate: "2027-01-02", method: "transfer" });
  }
  at("2027-01-13T03:00:00Z");
  await startSettlement.execute(ton(), { tripId });
  const view = await viewOf(ton(), tripId);
  expect(view.transfers).toHaveLength(2);
  return { tripId, view };
}

/** Every transfer received, by its receiver. */
async function receiveAll(tripId: string) {
  for (const t of (await viewOf(ton(), tripId)).transfers) {
    const receiver = t.to.kind === "member" && t.to.displayName === "Guy" ? guy() : ton();
    await markTransferReceived.execute(receiver, { tripId, transferId: t.transferId, version: (await viewOf(ton(), tripId)).version });
  }
}

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("closeTrip: who, and when", () => {
  it("only the Trip creator closes: never the Money holder, a plain Member or anyone else", async () => {
    const { tripId } = await settlingTrip();
    await receiveAll(tripId);
    const { version } = await viewOf(ton(), tripId);
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(closeTrip.execute(ctx, { tripId, version })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(tripRow(tripId).closedAt).toBeNull();
    await closeTrip.execute(ton(), { tripId, version });
    expect(tripRow(tripId).closedAt).toBe("2027-01-13T03:00:00.000Z");
  });

  it("only in the Settling phase, on a Trip that takes changes: not before it ends, not archived, not twice", async () => {
    const { tripId } = await settlingTrip();
    await receiveAll(tripId);
    const { version } = await viewOf(ton(), tripId);
    at("2027-01-12T03:00:00Z");
    await expect(closeTrip.execute(ton(), { tripId, version })).rejects.toBeInstanceOf(ForbiddenError);
    at("2027-01-13T03:00:00Z");
    await archiveTrip.execute(ton(), { tripId });
    await expect(closeTrip.execute(ton(), { tripId, version })).rejects.toBeInstanceOf(ForbiddenError);
    tripRow(tripId).archivedAt = null;
    await closeTrip.execute(ton(), { tripId, version });
    await expect(closeTrip.execute(ton(), { tripId, version })).rejects.toBeInstanceOf(ForbiddenError);
    expect(historyOf(tripId, "trip_closed")).toHaveLength(1);
  });

  it("checks the Trip creator and the Trip again in run: archived after authorize read it, nothing is closed", async () => {
    const { tripId } = await settlingTrip();
    await receiveAll(tripId);
    const { version } = await viewOf(ton(), tripId);
    // authorize reads the Trip first; by run's read, it is archived.
    let reads = 0;
    const db = new Proxy(fake.db, {
      get(target, prop, receiver) {
        if (prop !== "getRow") return Reflect.get(target, prop, receiver);
        return async (args: { tableId: string }) => {
          const result = await (target.getRow as (a: unknown) => Promise<unknown>)(args);
          if (args.tableId === "trips" && ++reads === 1) tripRow(tripId).archivedAt = "2027-01-13T03:00:00.000Z";
          return result;
        };
      },
    });
    await expect(closeTrip.execute({ actor: ton().actor, db }, { tripId, version })).rejects.toBeInstanceOf(ForbiddenError);
    expect(tripRow(tripId).closedAt).toBeNull();
    expect(historyOf(tripId, "trip_closed")).toEqual([]);
  });

  it("comes back `changed` when the Settlement moved on since the sheet read it, and closes nothing", async () => {
    const { tripId, view } = await settlingTrip();
    await receiveAll(tripId);
    const stale = await closeTrip.execute(ton(), { tripId, version: view.version }).catch((e: unknown) => e);
    expect((stale as InvalidInputError).issues).toEqual([{ path: "version", code: "changed" }]);
    expect(tripRow(tripId).closedAt).toBeNull();
  });
});

describe("closeTrip: with transfers still open", () => {
  it("is refused without confirmUnsettled = \"1\", judged on the transfers it reads itself, not on the form", async () => {
    const { tripId, view } = await settlingTrip();
    for (const confirmUnsettled of [undefined, "", "0", "true"]) {
      const refused = await closeTrip.execute(ton(), { tripId, version: view.version, confirmUnsettled }).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(InvalidInputError);
      expect((refused as InvalidInputError).issues).toEqual([{ path: "confirmUnsettled", code: "required" }]);
    }
    expect(tripRow(tripId).closedAt).toBeNull();
    expect(historyOf(tripId, "trip_closed")).toEqual([]);
  });

  it("closes with confirmUnsettled = \"1\", and writes the close and its Change history row, with the open count, together", async () => {
    const { tripId, view } = await settlingTrip();
    await markTransferReceived.execute(guy(), { tripId, transferId: view.transfers.find((t) => t.to.kind === "member" && t.to.displayName === "Guy")!.transferId, version: view.version });
    const { version } = await viewOf(ton(), tripId);
    expect(await closeTrip.execute(ton(), { tripId, version, confirmUnsettled: "1" })).toEqual({ openTransfers: 1 });
    expect(tripRow(tripId).closedAt).toBe("2027-01-13T03:00:00.000Z");
    expect(historyOf(tripId, "trip_closed")).toEqual([
      expect.objectContaining({ memberId: memberIdOf("ต้น"), targetId: tripId, fields: JSON.stringify([{ field: "openTransfers", after: 1 }]) }),
    ]);
  });

  it("all received: closes without the tick, recording 0 open", async () => {
    const { tripId } = await settlingTrip();
    await receiveAll(tripId);
    expect(await closeTrip.execute(ton(), { tripId, version: (await viewOf(ton(), tripId)).version })).toEqual({ openTransfers: 0 });
    expect(historyOf(tripId, "trip_closed")[0]!.fields).toBe(JSON.stringify([{ field: "openTransfers", after: 0 }]));
  });

  it("two closes at once leave one close and one Change history row", async () => {
    const { tripId } = await settlingTrip();
    await receiveAll(tripId);
    const { version } = await viewOf(ton(), tripId);
    const results = await Promise.allSettled([closeTrip.execute(ton(), { tripId, version }), closeTrip.execute(ton(), { tripId, version })]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(historyOf(tripId, "trip_closed")).toHaveLength(1);
  });

  it("after an early Close the open transfers stay as they were: still shown, and neither mark is taken (`closed`)", async () => {
    const { tripId, view } = await settlingTrip();
    await closeTrip.execute(ton(), { tripId, version: view.version, confirmUnsettled: "1" });
    const after = await viewOf(guy(), tripId);
    expect(after.transfers.filter((t) => t.status !== "received")).toHaveLength(2);
    // Closed: no QR for anyone.
    expect((await viewOf(prae(), tripId)).transfers.every((t) => t.qr === undefined)).toBe(true);
    for (const t of after.transfers) {
      const receiver = t.to.kind === "member" && t.to.displayName === "Guy" ? guy() : ton();
      const input = { tripId, transferId: t.transferId, version: after.version };
      for (const [mutation, ctx] of [
        [markTransferSent, prae()],
        [markTransferReceived, receiver],
      ] as const) {
        const refused = await mutation.execute(ctx, input).catch((e: unknown) => e);
        expect((refused as InvalidInputError).issues).toEqual([{ path: "trip", code: "closed" }]);
      }
    }
    expect(fake.tables("settlement_transfers")).toEqual([]);
    expect(fake.tables("settlement_sent")).toEqual([]);
  });
});

describe("a Closed Trip refuses every change (the write paths SUC-28's audit found untested)", () => {
  const GROUP = "C00000000000000000000000000000000";
  const OTHER_GROUP = "C11111111111111111111111111111111";

  /**
   * The Settling Trip with something waiting for each write path: a Pool expense, a Money holder
   * request to Guy, a linked group and a second unused link code, a Name-only Member's pending claim,
   * a waiting Slip and an unreadable draft.
   */
  async function withEverythingWaiting() {
    const { tripId } = await settlingTrip();
    const { expenseId } = await recordPoolExpense.execute(prae(), { tripId, title: "ราเมน", amount: "300", spentOn: "2027-01-11", categoryId: "food", note: "", chargedTo: "all" });
    // proposeMoneyHolder is locked once a payment is confirmed; a request still open from before.
    fake.tables("pool_wallets").find((w) => w.tripId === tripId)!.pendingHolderMemberId = memberIdOf("Guy");
    await linkGroup.execute(ton(), { code: (await createGroupLinkCode.execute(ton(), { tripId })).code, groupId: GROUP });
    const { code } = await createGroupLinkCode.execute(ton(), { tripId });
    await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
    fake.tables("claims").push({ $id: "claim1", tripId, memberId: memberIdOf("น้อง"), userId: STRANGER, name: "คนอื่น", status: "pending" });
    const collectionId = fake.tables("collections").find((c) => c.tripId === tripId)!.$id;
    const slip = { tripId, collectionId, memberId: memberIdOf("Guy"), qrKey: null, holderMemberId: memberIdOf("แพร"), holderChanged: false, decidedByMemberId: null };
    fake.tables("payments").push({ $id: "pay1", tripId, collectionId, memberId: memberIdOf("Guy"), amountSatang: 100_000, status: "waiting", via: "slip" });
    fake.tables("slips").push({ $id: "slip1", ...slip, status: "waiting", qrStatus: "ok", sentAt: "2027-01-13T02:00:00.000Z", paymentId: "pay1" });
    fake.tables("slips").push({ $id: "slip2", ...slip, status: "draft", qrStatus: "unreadable", sentAt: null, paymentId: null });
    return { tripId, collectionId, expenseId, code };
  }

  /** Each write the audit found with no Closed test, as the person who may make it on an open Trip. */
  const writes = ({ tripId, collectionId, expenseId, code }: Awaited<ReturnType<typeof withEverythingWaiting>>) => [
    () => updateCollection.execute(ton(), { tripId, collectionId, name: "รอบใหม่", dueDate: "2027-02-01" }),
    async () => {
      const { version } = (await getPoolExpenseFor(prae(), tripId, expenseId))!;
      return updatePoolExpense.execute(prae(), { tripId, expenseId, version, title: "ราเมน", amount: "350", spentOn: "2027-01-11", categoryId: "food", note: "", chargedTo: "all" });
    },
    () => addExpenseCategory.execute(prae(), { tripId, name: "ของฝาก" }),
    () => turnOffInviteLink.execute(ton(), { tripId }),
    () => cancelMoneyHolderRequest.execute(ton(), { tripId }),
    () => declineMoneyHolderRequest.execute(guy(), { tripId }),
    () => linkGroup.execute(ton(), { code, groupId: OTHER_GROUP }),
    () => approveClaim.execute(ton(), { tripId, claimId: "claim1" }),
    () => rejectClaim.execute(ton(), { tripId, claimId: "claim1" }),
    () => confirmSlip.execute(prae(), { tripId, slipId: "slip1", amount: "1,000", checkedBank: false }),
    () => rejectSlip.execute(prae(), { tripId, slipId: "slip1", reason: "ยอดไม่ตรง" }),
    () => sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId: "slip2" }),
    () => startSettlement.execute(ton(), { tripId }),
  ];

  it("refuses each one, and nothing in any table changes", async () => {
    const waiting = await withEverythingWaiting();
    const { tripId } = waiting;
    await closeTrip.execute(ton(), { tripId, version: (await viewOf(ton(), tripId)).version, confirmUnsettled: "1" });
    const before = everyTable();
    for (const write of writes(waiting)) await expect(write()).rejects.toBeInstanceOf(ForbiddenError);
    expect(everyTable()).toBe(before);
  });

  it("the same writes on the same Trip before it closes are not refused: it is the Close that refuses them", async () => {
    const waiting = await withEverythingWaiting();
    // In order: the first of each pair that undoes the other (cancel/decline, approve/reject, confirm/reject) goes through.
    const [updateC, updateE, category, inviteOff, cancel, , link, approve, , confirm, , anyway] = writes(waiting);
    for (const write of [updateC, updateE, category, inviteOff, cancel, link, approve, confirm, anyway]) {
      // Past the gate: it may still be refused for its own reasons (the unreadable Slip: nothing owed), never Forbidden.
      expect(await write!().catch((e: unknown) => e)).not.toBeInstanceOf(ForbiddenError);
    }
  });

  it("lets go of its LINE group, the one change it still takes; a money write after it is still refused", async () => {
    const waiting = await withEverythingWaiting();
    const { tripId, collectionId } = waiting;
    await closeTrip.execute(ton(), { tripId, version: (await viewOf(ton(), tripId)).version, confirmUnsettled: "1" });
    const groupLinkOf = () => fake.tables("group_links").find((r) => r.tripId === tripId)!;
    const othersBefore = JSON.stringify(Object.values(TABLES).filter((t) => t !== TABLES.groupLinks).map((t) => fake.tables(t)));

    for (const ctx of [prae(), guy(), stranger()]) await expect(unlinkGroup.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(groupLinkOf().groupId).toBe(GROUP);
    await unlinkGroup.execute(ton(), { tripId });
    expect(groupLinkOf().groupId).toBeNull();

    await expect(
      recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("Guy"), amount: "500", receivedDate: "2027-01-13", method: "transfer" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    for (const write of writes(waiting)) await expect(write()).rejects.toBeInstanceOf(ForbiddenError);
    expect(JSON.stringify(Object.values(TABLES).filter((t) => t !== TABLES.groupLinks).map((t) => fake.tables(t)))).toBe(othersBefore);
    expect(tripRow(tripId).closedAt).toBe("2027-01-13T03:00:00.000Z");
  });
});
