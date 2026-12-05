import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { createCollection } from "./collections";
import { addNameOnlyMember, joinTrip } from "./members";
import { ForbiddenError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { recordPoolExpense } from "./pool-expenses";
import { getChangeHistoryFor } from "./pool-log";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { recordSideExpense } from "./side-expenses";
import { getSettlementFor, markTransferReceived, markTransferSent, startSettlement, undoTransferSent, type SettlementView } from "./settlement";
import { createTrip } from "./trips";

// SUC-82: a transfer to a Name-only Member is confirmed on their behalf, and the payer can take back
// "โอนแล้ว" until the transfer is received.

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const STRANGER = "U22222222222222222222222222222222";

let fake: ReturnType<typeof fakeTablesDb>;
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "Guy" });
const stranger = () => as({ userId: STRANGER, name: "คนอื่น" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const rowsOf = (table: string, tripId: string) => fake.tables(table).filter((r) => r.tripId === tripId);
const historyOf = (tripId: string, action: string) => rowsOf("change_history", tripId).filter((r) => r.action === action);
const viewOf = async (ctx: MutationContext, tripId: string) => (await getSettlementFor(ctx, tripId)) as SettlementView;
const isChanged = { issues: [{ path: "version", code: "changed" }] };

beforeEach(() => {
  fake = fakeTablesDb();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

/**
 * ต้น creates the Trip and adds น้อง by name; `others` join by the Invite link. Everyone pays a ฿500
 * Collection; a ฿400 Pool expense is charged to the LINE Members only, so น้อง is owed ฿500 of Pool
 * money. The Money holder (ต้น, or แพร when `holder` says so) pays it out. Started, in the Settling phase.
 */
async function nameOnlyTrip({ others, holder = "ต้น" }: { others: Array<"แพร" | "Guy">; holder?: "ต้น" | "แพร" }) {
  at("2027-01-01T03:00:00Z");
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-01-10", endDate: "2027-01-12" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  if (others.includes("แพร")) await joinTrip.execute(prae(), { token });
  if (others.includes("Guy")) await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "น้อง" });
  if (holder === "แพร") {
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
  }
  const holderCtx = holder === "แพร" ? prae() : ton();
  const { collectionId } = await createCollection.execute(ton(), { tripId, name: "", amount: "500", dueDate: "2027-01-05" });
  const line = ["ต้น", ...others];
  at("2027-01-02T03:00:00Z");
  for (const name of [...line, "น้อง"]) {
    await recordPayment.execute(holderCtx, { tripId, collectionId, memberId: memberIdOf(name), amount: "500", receivedDate: "2027-01-02", method: "cash" });
  }
  await recordPoolExpense.execute(holderCtx, {
    tripId,
    title: "ที่พัก",
    amount: "400",
    spentOn: "2027-01-02",
    categoryId: "other",
    note: "",
    chargedTo: "some",
    member: line.map(memberIdOf),
  });
  at("2027-01-13T03:00:00Z");
  await startSettlement.execute(ton(), { tripId });
  const view = await viewOf(ton(), tripId);
  const nong = memberIdOf("น้อง");
  const transfer = view.transfers.find((t) => t.to.kind === "member" && t.to.memberId === nong)!;
  return { tripId, version: view.version, transferId: transfer.transferId, input: { tripId, transferId: transfer.transferId, version: view.version } };
}

const toNong = (view: SettlementView) => view.transfers.find((t) => t.to.kind === "member" && t.to.displayName === "น้อง")!;

describe("confirming a transfer on behalf of a Name-only Member", () => {
  it("the Trip creator confirms it; the payer, a plain Member and a stranger are refused", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    for (const ctx of [prae(), guy(), stranger(), as(null)]) {
      await expect(markTransferReceived.execute(ctx, input)).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(rowsOf("settlement_transfers", tripId)).toEqual([]);

    const { transferId } = await markTransferReceived.execute(ton(), input);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([
      expect.objectContaining({ $id: transferId, toMemberId: memberIdOf("น้อง"), fromMemberId: memberIdOf("แพร"), amountSatang: 50_000, receivedByMemberId: memberIdOf("ต้น") }),
    ]);
    // Its own action, naming the confirmer and the receiver; never the receiver's plain "received".
    expect(historyOf(tripId, "settlement_transfer_received")).toEqual([]);
    expect(historyOf(tripId, "settlement_transfer_received_on_behalf")).toEqual([
      expect.objectContaining({
        memberId: memberIdOf("ต้น"),
        memberName: "ต้น",
        targetId: transferId,
        fields: JSON.stringify([
          { field: "amountSatang", after: 50_000, memberId: memberIdOf("น้อง") },
          { field: "payer", memberId: memberIdOf("แพร") },
        ]),
      }),
    ]);
    expect(toNong(await viewOf(guy(), tripId))).toEqual(expect.objectContaining({ status: "received", receivedOnBehalf: { by: "ต้น", sole: false } }));
  });

  it("tells each viewer who confirms: the Trip creator by name, and only they may", async () => {
    const { tripId } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    expect(toNong(await viewOf(ton(), tripId)).onBehalf).toEqual({ by: "creator", mayConfirm: true, confirmerName: "ต้น" });
    expect(toNong(await viewOf(prae(), tripId)).onBehalf).toEqual({ by: "creator", mayConfirm: false, confirmerName: "ต้น" });
    // A transfer to a Member with an account carries none.
    const others = (await viewOf(ton(), tripId)).transfers.filter((t) => t !== undefined && !(t.to.kind === "member" && t.to.displayName === "น้อง"));
    expect(others.length).toBeGreaterThan(0);
    for (const t of others) expect(t.onBehalf).toBeUndefined();
  });

  it("a receiver who has an account is never confirmed on behalf, by the Trip creator either", async () => {
    const { tripId, version } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    const view = await viewOf(ton(), tripId);
    const toGuy = view.transfers.find((t) => t.to.kind === "member" && t.to.displayName === "Guy")!;
    await expect(markTransferReceived.execute(ton(), { tripId, transferId: toGuy.transferId, version })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("once the Name-only Member has an account, the on-behalf path closes: decided from the Member row at action time", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    fake.tables("members").find((m) => m.name === "น้อง")!.userId = STRANGER;
    await expect(markTransferReceived.execute(ton(), input)).rejects.toBeInstanceOf(ForbiddenError);
    await markTransferReceived.execute(stranger(), input);
    expect(historyOf(tripId, "settlement_transfer_received")).toHaveLength(1);
    expect(historyOf(tripId, "settlement_transfer_received_on_behalf")).toEqual([]);
  });

  it("a Trip creator who is a Left member is refused; any other LINE Member who is not the payer confirms", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    // The Trip creator can't be marked as a Left member by hand; deleting their account makes them one.
    fake.tables("members").find((m) => m.name === "ต้น")!.leftAt = "2027-01-13T03:30:00.000Z";
    const { version } = await viewOf(guy(), tripId);
    const now = { ...input, version };
    for (const ctx of [ton(), prae()]) await expect(markTransferReceived.execute(ctx, now)).rejects.toBeInstanceOf(ForbiddenError);
    expect(toNong(await viewOf(guy(), tripId)).onBehalf).toEqual({ by: "member", mayConfirm: true });
    await markTransferReceived.execute(guy(), now);
    expect(historyOf(tripId, "settlement_transfer_received_on_behalf")).toEqual([expect.objectContaining({ memberId: memberIdOf("Guy") })]);
  });

  it("when the Trip creator is the payer, any other LINE Member confirms, never the creator", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["Guy"] });
    await expect(markTransferReceived.execute(ton(), input)).rejects.toBeInstanceOf(ForbiddenError);
    expect(toNong(await viewOf(ton(), tripId)).onBehalf).toEqual({ by: "member", mayConfirm: false });
    await markTransferReceived.execute(guy(), input);
    expect(rowsOf("settlement_transfers", tripId)).toEqual([expect.objectContaining({ receivedByMemberId: memberIdOf("Guy") })]);
  });

  it("a solo Trip: the payer's own confirm closes it, and the history row says nobody else could", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: [] });
    expect(toNong(await viewOf(ton(), tripId)).onBehalf).toEqual({ by: "payer", mayConfirm: true });
    const { transferId, settled } = await markTransferReceived.execute(ton(), input);
    expect(settled).toBe(true);
    expect(historyOf(tripId, "settlement_transfer_received_on_behalf")).toEqual([
      expect.objectContaining({
        memberId: memberIdOf("ต้น"),
        targetId: transferId,
        fields: JSON.stringify([
          { field: "amountSatang", after: 50_000, memberId: memberIdOf("น้อง") },
          { field: "payer", memberId: memberIdOf("ต้น") },
          { field: "soleConfirmer" },
        ]),
      }),
    ]);
    expect(toNong(await viewOf(ton(), tripId))).toEqual(expect.objectContaining({ status: "received", receivedOnBehalf: { by: "ต้น", sole: true } }));
    const history = (await getChangeHistoryFor(ton(), tripId))!;
    expect(history.changes.find((c) => c.subject.kind === "settlementReceivedOnBehalf")?.subject).toEqual(expect.objectContaining({ sole: true }));
  });

  it("checks the version like any confirm, and a double tap stores one transfer and one history row", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await expect(markTransferReceived.execute(ton(), { ...input, version: "0".repeat(16) })).rejects.toMatchObject(isChanged);
    await markTransferReceived.execute(ton(), input);
    await expect(markTransferReceived.execute(ton(), input)).rejects.toMatchObject(isChanged);
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(1);
    expect(historyOf(tripId, "settlement_transfer_received_on_behalf")).toHaveLength(1);
  });

  it("shows in the Change history who confirmed for whom", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await markTransferReceived.execute(ton(), input);
    const history = (await getChangeHistoryFor(guy(), tripId))!;
    expect(history.changes.find((c) => c.subject.kind === "settlementReceivedOnBehalf")).toEqual(
      expect.objectContaining({
        actor: expect.objectContaining({ displayName: "ต้น" }),
        action: "create",
        subject: expect.objectContaining({
          member: expect.objectContaining({ displayName: "น้อง" }),
          payer: expect.objectContaining({ displayName: "แพร" }),
          satang: 50_000,
          sole: false,
        }),
        fields: [],
      }),
    );
  });
});

describe("undoTransferSent: the payer takes back โอนแล้ว", () => {
  it("only the payer may, while it is not received: the heads-up goes, with a Change history row", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await markTransferSent.execute(prae(), input);
    const sentId = rowsOf("settlement_sent", tripId)[0]!.$id;
    for (const ctx of [ton(), guy(), stranger(), as(null)]) {
      await expect(undoTransferSent.execute(ctx, input)).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(toNong(await viewOf(guy(), tripId)).status).toBe("sent");

    await undoTransferSent.execute(prae(), input);
    expect(rowsOf("settlement_sent", tripId)).toEqual([]);
    expect(toNong(await viewOf(guy(), tripId))).toEqual(expect.objectContaining({ status: "todo" }));
    expect(toNong(await viewOf(guy(), tripId)).sentAt).toBeUndefined();
    expect(historyOf(tripId, "settlement_transfer_sent_undone")).toEqual([
      expect.objectContaining({
        memberId: memberIdOf("แพร"),
        targetId: sentId,
        fields: JSON.stringify([{ field: "amountSatang", before: 50_000, memberId: memberIdOf("น้อง") }]),
      }),
    ]);
    // It changes no transfer: the same version still confirms it, and it can be sent again.
    expect((await viewOf(guy(), tripId)).version).toBe(input.version);
    await markTransferSent.execute(prae(), input);
    expect(toNong(await viewOf(guy(), tripId)).status).toBe("sent");
  });

  it("the receiver of a transfer may not undo its payer's heads-up", async () => {
    const { tripId, version } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    const toGuy = (await viewOf(guy(), tripId)).transfers.find((t) => t.to.kind === "member" && t.to.displayName === "Guy")!;
    const input = { tripId, transferId: toGuy.transferId, version };
    await markTransferSent.execute(prae(), input);
    await expect(undoTransferSent.execute(guy(), input)).rejects.toBeInstanceOf(ForbiddenError);
    expect(rowsOf("settlement_sent", tripId)).toHaveLength(1);
  });

  it("after it is received the undo is refused as `received`: received is final, and the heads-up stays", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await markTransferSent.execute(prae(), input);
    // An old version with nothing received is the plain `changed`.
    await expect(undoTransferSent.execute(prae(), { ...input, version: "0".repeat(16) })).rejects.toMatchObject(isChanged);
    await markTransferReceived.execute(ton(), input);
    const isReceived = { issues: [{ path: "transfer", code: "received" }] };
    await expect(undoTransferSent.execute(prae(), input)).rejects.toMatchObject(isReceived);
    const { version } = await viewOf(prae(), tripId);
    await expect(undoTransferSent.execute(prae(), { ...input, version })).rejects.toMatchObject(isReceived);
    expect(rowsOf("settlement_sent", tripId)).toHaveLength(1);
    expect(rowsOf("settlement_transfers", tripId)).toHaveLength(1);
    expect(historyOf(tripId, "settlement_transfer_sent_undone")).toEqual([]);
  });

  it("a stale undo is `changed`, not `received`, when the pair was received before and is open again", async () => {
    const { tripId, version } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    const toGuyOf = (view: SettlementView) => view.transfers.filter((t) => t.to.kind === "member" && t.to.displayName === "Guy");
    const first = toGuyOf(await viewOf(guy(), tripId))[0]!;
    const input = { tripId, transferId: first.transferId, version };
    await markTransferSent.execute(prae(), input);
    await markTransferReceived.execute(guy(), input);
    // Guy then records a ฿100 coffee he paid for แพร: the same two Members have a transfer to make again.
    await recordSideExpense.execute(guy(), { tripId, title: "กาแฟ", amount: "100", spentOn: "2027-01-12", categoryId: "food", note: "", chargedTo: "some", member: [memberIdOf("แพร")] });
    const view = await viewOf(prae(), tripId);
    const open = toGuyOf(view).find((t) => t.status === "todo")!;
    expect(open.transferId).toBe(first.transferId);
    // The old page's undo: the transfer it names is still to make, so the truth is `changed`.
    await expect(undoTransferSent.execute(prae(), input)).rejects.toMatchObject(isChanged);
    // With the current version there is no heads-up for the new amount: nothing to undo, nothing removed.
    await undoTransferSent.execute(prae(), { ...input, version: view.version });
    expect(rowsOf("settlement_sent", tripId)).toHaveLength(1);
    expect(historyOf(tripId, "settlement_transfer_sent_undone")).toEqual([]);
  });

  it("with nothing to undo it does nothing, twice too", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await undoTransferSent.execute(prae(), input);
    await markTransferSent.execute(prae(), input);
    await undoTransferSent.execute(prae(), input);
    await undoTransferSent.execute(prae(), input);
    expect(historyOf(tripId, "settlement_transfer_sent_undone")).toHaveLength(1);
  });

  it("shows in the Change history as the heads-up taken back, by its receiver", async () => {
    const { tripId, input } = await nameOnlyTrip({ others: ["แพร", "Guy"], holder: "แพร" });
    await markTransferSent.execute(prae(), input);
    await undoTransferSent.execute(prae(), input);
    const history = (await getChangeHistoryFor(guy(), tripId))!;
    expect(history.changes.find((c) => c.subject.kind === "settlementTransfer" && c.action === "edit")).toEqual(
      expect.objectContaining({
        actor: expect.objectContaining({ displayName: "แพร" }),
        subject: expect.objectContaining({ member: expect.objectContaining({ displayName: "น้อง" }) }),
        fields: [],
      }),
    );
  });
});
