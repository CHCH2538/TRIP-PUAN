import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_SATANG } from "./schema";
import {
  as,
  at,
  guy,
  historyOf,
  memberIdOf,
  moveOf,
  newTrip,
  payOf,
  paymentRow,
  prae,
  resetWorld,
  sideExpenseOf,
  stranger,
  tables,
  ton,
  world,
} from "@/test/side-payment-trip";
import { markMemberLeft } from "./members";
import { createTrip } from "./trips";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import {
  cancelSideExpensePayment,
  confirmSideExpensePayment,
  createSideExpensePayment,
  markSideExpensePaymentNotReceived,
  markSideExpensePaymentSent,
  undoSideExpensePaymentSent,
} from "./side-payments";
import { deleteSideExpense, updateSideExpense } from "./side-expenses";
import { itemRowIdOf, moveHistoryRowIdOf } from "./side-payment-rows";
import { startTheSettlement } from "@/test/side-payment-trip";

// SUC-85, ADR 0010: the record and its checks (section 1: tests 1 to 6), the lock (section 2: tests 7 to
// 10 and 35), the moves and who may make them (sections 1 and 4: tests 11 to 15), and the history (30, 31).
// Names: ต้น created the Trip, แพร and กาย joined, น้อง is Name-only.

beforeEach(resetWorld);
afterEach(() => vi.useRealTimers());

const issuesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => `${i.path}: ${i.code}`);
};
const refused = async (promise: Promise<unknown>) => expect(await promise.catch((e: unknown) => e)).toBeInstanceOf(ForbiddenError);
const payments = () => tables("side_expense_payments");
const items = () => tables("side_expense_payment_items");
const nothingWritten = () => {
  expect(payments()).toHaveLength(0);
  expect(items()).toHaveLength(0);
  expect(tables("change_history").filter((r) => String(r.action).startsWith("side_payment"))).toHaveLength(0);
};

/** Guy owes แพร: a ฿100 Side expense แพร paid, shared by แพร and กาย (฿50 each). */
async function guyOwesPrae() {
  const world_ = await newTrip();
  const { tripId, ids } = world_;
  const a = await sideExpenseOf(prae(), tripId, "100", [ids.prae, ids.guy]);
  const b = await sideExpenseOf(prae(), tripId, "30", [ids.prae, ids.guy], "ค่ากาแฟ");
  return { ...world_, a, b };
}

/** How many reads the data layer makes while `run` is called: a refused call's reads are the authorize's. */
function watchReads() {
  let count = 0;
  const hooks = new Map<number, () => void>();
  const db = world.fake.db as unknown as Record<"getRow" | "listRows", (params: unknown) => Promise<unknown>>;
  for (const method of ["getRow", "listRows"] as const) {
    const original = db[method].bind(db);
    vi.spyOn(db, method).mockImplementation(async (params) => {
      count += 1;
      hooks.get(count)?.();
      return original(params);
    });
  }
  return {
    count: () => count,
    reset: () => void (count = 0),
    at: (n: number, hook: () => void) => hooks.set(n, hook),
  };
}

/** Counts the writes staged in transactions, per kind and table. */
function watchWrites() {
  const writes: Array<{ kind: "create" | "update" | "delete"; tableId: string; rowId: string; inTransaction: boolean }> = [];
  const db = world.fake.db as unknown as Record<"createRow" | "updateRow" | "deleteRow", (params: { tableId: string; rowId: string; transactionId?: string }) => Promise<unknown>>;
  for (const [method, kind] of [["createRow", "create"], ["updateRow", "update"], ["deleteRow", "delete"]] as const) {
    const original = db[method].bind(db);
    vi.spyOn(db, method).mockImplementation(async (params) => {
      writes.push({ kind, tableId: params.tableId, rowId: params.rowId, inTransaction: Boolean(params.transactionId) });
      return original(params);
    });
  }
  return writes;
}

describe("creating a Side payment (ADR 0010 section 1)", () => {
  it("test 1: takes only the Trip and the Side expense IDs: a Member, an amount, a status or a receiver is refused", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    for (const extra of [{ memberId: ids.guy }, { amount: "1" }, { amountSatang: 1 }, { status: "confirmed" }, { receiver: ids.prae }, { toMemberId: ids.prae }, { fromMemberId: ids.guy }]) {
      expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a], ...extra }))).toEqual([": unrecognized_keys"]);
    }
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [] }))).toEqual(["sideExpenseIds: too_small"]);
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a, a] }))).toEqual(["sideExpenseIds: duplicate"]);
    nothingWritten();
  });

  it("test 2: refuses a Side expense of another Trip, one with no share, one with a 0 satang share, one the actor paid, a mix of payers and a Left member", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    // Another Trip's.
    const { tripId: elsewhere } = await createTrip.execute(stranger(), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const strangerMemberId = tables("members").find((m) => m.tripId === elsewhere)!.$id;
    // Written straight in: Guy has a share of a Side expense of another Trip.
    tables("side_expenses").push({ $id: "foreign-se", $createdAt: "2027-01-02T00:00:00.000Z", tripId: elsewhere, title: "x", amountSatang: 100, spentOn: "2027-01-02", categoryId: "food", note: null, paidByMemberId: strangerMemberId });
    tables("side_expense_shares").push({ $id: "foreign-sh", tripId: elsewhere, sideExpenseId: "foreign-se", memberId: ids.guy, amountSatang: 100 });
    await refused(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: ["foreign-se"] }));
    await refused(createSideExpensePayment.execute(guy(), { tripId: elsewhere, sideExpenseIds: ["foreign-se"] }));

    // One the actor has no share of.
    const notGuys = await sideExpenseOf(prae(), tripId, "100", [ids.prae, ids.ton]);
    await refused(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [notGuys] }));
    // A share of 0 satang: ฿0.01 split three ways gives the first Member in Trip order the satang.
    const penny = await sideExpenseOf(prae(), tripId, "0.01", [ids.ton, ids.guy, ids.prae]);
    expect(tables("side_expense_shares").find((s) => s.sideExpenseId === penny && s.memberId === ids.guy)!.amountSatang).toBe(0);
    await refused(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [penny] }));
    // One the actor paid: the payer's own share is never owed.
    await refused(createSideExpensePayment.execute(prae(), { tripId, sideExpenseIds: [a] }));
    // A mix of payers.
    const tons = await sideExpenseOf(ton(), tripId, "60", [ids.ton, ids.guy]);
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a, tons] }))).toEqual(["sideExpenseIds: mixed_payers"]);
    // A Left member as the sender.
    await markMemberLeft.execute(ton(), { tripId, memberId: ids.guy });
    await refused(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a, b] }));
    nothingWritten();
  });

  it("test 3: the total is the sum of the share rows in whole satang, and equals the sum of the items", async () => {
    const { tripId, ids } = await newTrip();
    // ฿100 shared by three: 33.34, 33.33, 33.33 in Trip order (ต้น, แพร, กาย).
    const thirds = await sideExpenseOf(guy(), tripId, "100", [ids.ton, ids.prae, ids.guy]);
    const half = await sideExpenseOf(guy(), tripId, "10.01", [ids.ton, ids.guy]);
    const shares = tables("side_expense_shares");
    expect(shares.filter((s) => s.sideExpenseId === thirds).map((s) => s.amountSatang)).toEqual([3334, 3333, 3333]);
    const paymentId = await payOf(ton(), tripId, [thirds, half]);
    const shareOf = (id: string) => shares.find((s) => s.sideExpenseId === id && s.memberId === ids.ton)!.amountSatang as number;
    expect(paymentRow(paymentId)).toMatchObject({ fromMemberId: ids.ton, toMemberId: ids.guy, status: "to_pay", step: 0, itemCount: 2, amountSatang: 3334 + 501 });
    expect(shareOf(thirds) + shareOf(half)).toBe(paymentRow(paymentId).amountSatang);
    expect(items().map((i) => i.amountSatang).reduce((x, y) => (x as number) + (y as number), 0)).toBe(paymentRow(paymentId).amountSatang);
    expect(items().map((i) => i.$id).toSorted()).toEqual([itemRowIdOf(thirds, ids.ton), itemRowIdOf(half, ids.ton)].toSorted());
  });

  it("test 4: a Side expense already in a Side payment can't be ticked again: the same call twice, again, at once", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a, a] }))).toEqual(["sideExpenseIds: duplicate"]);
    await payOf(guy(), tripId, [a]);
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a] }))).toEqual(["sideExpenseIds: in_payment"]);
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a, b] }))).toEqual(["sideExpenseIds: in_payment"]);
    expect(payments()).toHaveLength(1);
    expect(items()).toHaveLength(1);
    // Two taps, or two tabs, at the same moment: one Side payment.
    const results = await Promise.allSettled([createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [b] }), createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [b] })]);
    expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(payments()).toHaveLength(2);
    expect(items()).toHaveLength(2);
    expect(world.fake.openTransactions()).toBe(0);
    expect(ids.guy).toBeTruthy();
  });

  it("test 5: refuses 50 Side expenses, and 49 fit one transaction (100 operations)", async () => {
    const { tripId, ids } = await newTrip();
    const all: string[] = [];
    for (let i = 0; i < 50; i += 1) all.push(await sideExpenseOf(prae(), tripId, "10", [ids.prae, ids.guy], `รายการ ${i}`));
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: all }))).toEqual(["sideExpenseIds: too_big"]);
    nothingWritten();
    const writes = watchWrites();
    await createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: all.slice(0, 49) });
    expect(writes.filter((w) => w.inTransaction)).toHaveLength(2 * 49 + 2);
    expect(items()).toHaveLength(49);
  });

  it("test 6: a role, membership or Trip state that changed between authorize and run is refused", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const c = await sideExpenseOf(prae(), tripId, "20", [ids.prae, ids.guy], "ค่าน้ำ");
    const d = await sideExpenseOf(prae(), tripId, "20", [ids.prae, ids.guy], "ค่าขนม");
    const e = await sideExpenseOf(prae(), tripId, "20", [ids.prae, ids.guy], "ค่ารถ");
    const f = await sideExpenseOf(prae(), tripId, "20", [ids.prae, ids.guy], "ค่าตั๋ว");
    // How many reads authorize makes: a call refused at its last check reads what authorize reads.
    await payOf(guy(), tripId, [f]);
    const reads = watchReads();
    await createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [f] }).catch(() => undefined);
    const authorizeReads = reads.count();
    expect(authorizeReads).toBeGreaterThan(5);

    const between = async (sideExpenseId: string, flip: () => void) => {
      reads.reset();
      reads.at(authorizeReads + 1, flip);
      return createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [sideExpenseId] }).catch((error: unknown) => error);
    };
    // A Left member.
    expect(await between(c, () => void (tables("members").find((m) => m.$id === ids.guy)!.leftAt = "2027-01-03T00:00:00.000Z"))).toBeInstanceOf(ForbiddenError);
    tables("members").find((m) => m.$id === ids.guy)!.leftAt = null;
    // A Closed Trip.
    expect(await between(d, () => void (tables("trips").find((t) => t.$id === tripId)!.closedAt = "2027-01-03T00:00:00.000Z"))).toBeInstanceOf(ForbiddenError);
    tables("trips").find((t) => t.$id === tripId)!.closedAt = null;
    // An archived Trip.
    expect(await between(e, () => void (tables("trips").find((t) => t.$id === tripId)!.archivedAt = "2027-01-03T00:00:00.000Z"))).toBeInstanceOf(ForbiddenError);
    tables("trips").find((t) => t.$id === tripId)!.archivedAt = null;
    // A Settlement that started: test 23's create.
    const started = await between(a, () => tables("settlements").push({ $id: tripId, tripId, startedAt: "2027-01-03T00:00:00.000Z", startedByMemberId: ids.ton, settledAt: null }));
    expect(started).toBeInstanceOf(InvalidInputError);
    expect((started as InvalidInputError).issues).toEqual([{ path: "settlement", code: "settlement_started" }]);
    // Only the one made before is stored.
    expect(payments()).toHaveLength(1);
    expect(b).toBeTruthy();
  });

  it("test 36: a total over MAX_SATANG is refused as too_big before anything is written, in authorize and in run; exactly MAX_SATANG is allowed", async () => {
    const { tripId, ids } = await newTrip();
    const put = (id: string, shareSatang: number) => {
      tables("side_expenses").push({ $id: id, $createdAt: "2027-01-02T00:00:00.000Z", tripId, title: "ก้อนใหญ่", amountSatang: MAX_SATANG, spentOn: "2027-01-02", categoryId: "food", note: null, paidByMemberId: ids.prae });
      tables("side_expense_shares").push({ $id: `${id}-s`, tripId, sideExpenseId: id, memberId: ids.guy, amountSatang: shareSatang });
    };
    put("big-1", MAX_SATANG - 1);
    put("big-2", 2);
    expect(await issuesOf(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: ["big-1", "big-2"] }))).toEqual(["total: too_big"]);
    nothingWritten();
    // Exactly MAX_SATANG is allowed, and stored whole.
    put("big-3", MAX_SATANG);
    await createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: ["big-3"] });
    expect(payments()).toHaveLength(1);
    expect(payments()[0]!.amountSatang).toBe(MAX_SATANG);
    // How many reads authorize makes: the same call again is refused at its last check (in_payment).
    const reads = watchReads();
    await createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: ["big-3"] }).catch(() => undefined);
    const authorizeReads = reads.count();
    // authorize passes, then the share grows before run: run refuses it too.
    put("big-4", 1);
    reads.reset();
    reads.at(authorizeReads + 1, () => void (tables("side_expense_shares").find((s) => s.$id === "big-4-s")!.amountSatang = MAX_SATANG + 1));
    const error = await createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: ["big-4"] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidInputError);
    expect((error as InvalidInputError).issues).toEqual([{ path: "total", code: "too_big" }]);
    expect(payments()).toHaveLength(1);
    expect(items()).toHaveLength(1);
  });
});

describe("the lock on a Side expense in a Side payment (ADR 0010 section 2)", () => {
  const form = (tripId: string, patch: Record<string, unknown> = {}) => ({
    tripId,
    title: "ค่านวด",
    amount: "100",
    spentOn: "2027-01-01",
    categoryId: "food",
    note: "",
    chargedTo: "some",
    ...patch,
  });

  it("test 7: while an item exists (to_pay, sent, confirmed) delete, the amount and who shares it are refused as in_payment; the title, date, category and note are not", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const own = (patch: Record<string, unknown> = {}) => form(tripId, { sideExpenseId: a, member: [ids.prae, ids.guy], ...patch });
    const paymentId = await payOf(guy(), tripId, [a]);
    const states: Array<() => Promise<void>> = [
      async () => undefined,
      async () => markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)).then(() => undefined),
      async () => confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId)).then(() => undefined),
    ];
    for (const next of states) {
      await next();
      expect(await issuesOf(deleteSideExpense.execute(prae(), { tripId, sideExpenseId: a }))).toEqual(["sideExpense: in_payment"]);
      expect(await issuesOf(updateSideExpense.execute(prae(), own({ amount: "120" })))).toEqual(["sideExpense: in_payment"]);
      expect(await issuesOf(updateSideExpense.execute(prae(), own({ member: [ids.prae, ids.guy, ids.ton] })))).toEqual(["sideExpense: in_payment"]);
    }
    // Money-free changes still go through.
    await updateSideExpense.execute(prae(), own({ title: "นวดเท้า", spentOn: "2026-12-31", categoryId: "other", note: "ร้านหน้าโรงแรม" }));
    expect(tables("side_expenses").find((s) => s.$id === a)).toMatchObject({ title: "นวดเท้า", spentOn: "2026-12-31", categoryId: "other", note: "ร้านหน้าโรงแรม", amountSatang: 10_000 });
    expect(tables("side_expenses").find((s) => s.$id === a)).toBeTruthy();
  });

  it("the whole Side expense is locked: one item by one sender locks the amount and split for the others too", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const c = await sideExpenseOf(prae(), tripId, "90", [ids.ton, ids.prae, ids.guy]);
    await payOf(guy(), tripId, [c]);
    expect(await issuesOf(updateSideExpense.execute(prae(), form(tripId, { sideExpenseId: c, amount: "99", member: [ids.ton, ids.prae, ids.guy] })))).toEqual(["sideExpense: in_payment"]);
    // ต้น has not paid, but can't see his own share change either; a different Side expense is free.
    await updateSideExpense.execute(prae(), form(tripId, { sideExpenseId: a, amount: "110", member: [ids.prae, ids.guy] }));
    expect(tables("side_expenses").find((s) => s.$id === a)!.amountSatang).toBe(11_000);
  });

  it("test 8: a cancelled Side payment releases its Side expenses: they can be ticked, edited and deleted again", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a, b]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
    expect(items()).toHaveLength(0);
    expect(paymentRow(paymentId)).toMatchObject({ status: "cancelled", step: 1 });
    await updateSideExpense.execute(prae(), form(tripId, { sideExpenseId: a, amount: "120", member: [ids.prae, ids.guy] }));
    const again = await payOf(guy(), tripId, [a]);
    expect(paymentRow(again).amountSatang).toBe(6_000);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, again));
    await deleteSideExpense.execute(prae(), { tripId, sideExpenseId: a });
    expect(tables("side_expenses").find((s) => s.$id === a)).toBeUndefined();
  });

  it("test 9 and 35: the Side expense rows are staged in create, sent and confirm; a Side expense changed or gone under an item refuses sent and confirm as changed", async () => {
    // On the fake database this is not proof of Appwrite's behaviour for a staged row that changed
    // (NOT VERIFIED; security tests it live): it shows each move stages the update, and the re-check refuses.
    const { tripId, ids, a, b } = await guyOwesPrae();
    const writes = watchWrites();
    const paymentId = await payOf(guy(), tripId, [a, b]);
    const stagedOnSideExpenses = () => writes.filter((w) => w.kind === "update" && w.tableId === "side_expenses" && w.inTransaction).map((w) => w.rowId).toSorted();
    expect(stagedOnSideExpenses()).toEqual([a, b].toSorted());
    writes.length = 0;
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(stagedOnSideExpenses()).toEqual([a, b].toSorted());
    writes.length = 0;
    // Share changed under the item: the re-check refuses, and the Side payment did not move.
    tables("side_expense_shares").find((s) => s.sideExpenseId === a && s.memberId === ids.guy)!.amountSatang = 4_000;
    expect(await issuesOf(confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(paymentRow(paymentId)).toMatchObject({ status: "sent", step: 1 });
    tables("side_expense_shares").find((s) => s.sideExpenseId === a && s.memberId === ids.guy)!.amountSatang = 5_000;
    // Side expense gone: undo "sent" first, then try to send again.
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const gone = tables("side_expenses").findIndex((s) => s.$id === b);
    tables("side_expenses").splice(gone, 1);
    expect(await issuesOf(markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(paymentRow(paymentId)).toMatchObject({ status: "to_pay", step: 2 });
    expect(world.fake.openTransactions()).toBe(0);
  });

  it("test 35: a move on 49 items is 51 operations and fits one transaction", async () => {
    const { tripId, ids } = await newTrip();
    const all: string[] = [];
    for (let i = 0; i < 49; i += 1) all.push(await sideExpenseOf(prae(), tripId, "10", [ids.prae, ids.guy], `รายการ ${i}`));
    const paymentId = await payOf(guy(), tripId, all);
    const writes = watchWrites();
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(writes.filter((w) => w.inTransaction)).toHaveLength(49 + 2);
    writes.length = 0;
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(writes.filter((w) => w.inTransaction)).toHaveLength(49 + 2);
    expect(paymentRow(paymentId)).toMatchObject({ status: "confirmed", step: 2 });
  });

  it("test 10: the sender or the receiver can cancel a to_pay Side payment, nobody else, and nobody a sent one", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const first = await payOf(guy(), tripId, [a]);
    await refused(cancelSideExpensePayment.execute(ton(), moveOf(tripId, first)));
    await refused(cancelSideExpensePayment.execute(stranger(), moveOf(tripId, first)));
    await cancelSideExpensePayment.execute(prae(), moveOf(tripId, first));
    expect(historyOf("side_payment_cancelled").map((r) => r.memberId)).toEqual([ids.prae]);
    const second = await payOf(guy(), tripId, [a, b]);
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, second));
    expect(historyOf("side_payment_cancelled").map((r) => r.memberId)).toEqual([ids.prae, ids.guy]);
    const third = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, third));
    expect(await issuesOf(cancelSideExpensePayment.execute(guy(), moveOf(tripId, third)))).toEqual(["payment: sent"]);
    expect(await issuesOf(cancelSideExpensePayment.execute(prae(), moveOf(tripId, third)))).toEqual(["payment: sent"]);
    expect(paymentRow(third).status).toBe("sent");
    // Once released by the sender undoing it, it can be cancelled again.
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, third));
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, third));
    expect(paymentRow(third).status).toBe("cancelled");
    // A cancelled one can't be cancelled twice.
    expect(await issuesOf(cancelSideExpensePayment.execute(guy(), moveOf(tripId, third)))).toEqual(["step: changed"]);
  });
});

describe("the moves (ADR 0010 sections 1 and 4)", () => {
  it("test 11: to_pay to sent to confirmed, and each refused move", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    // Confirm from to_pay, undo from to_pay.
    expect(await issuesOf(confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(await issuesOf(undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(await issuesOf(markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(paymentRow(paymentId)).toMatchObject({ status: "sent", step: 1, sentAt: expect.any(String), notReceivedAt: null });
    // Send twice.
    expect(await issuesOf(markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(paymentRow(paymentId)).toMatchObject({ status: "confirmed", step: 2, confirmedAt: expect.any(String), confirmedByMemberId: ids.prae });
    // Send from confirmed, cancel from confirmed, undo from confirmed (refused as `confirmed`).
    expect(await issuesOf(markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(await issuesOf(cancelSideExpensePayment.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(await issuesOf(undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId)))).toEqual(["payment: confirmed"]);
    expect(await issuesOf(confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId)))).toEqual(["step: changed"]);
    expect(paymentRow(paymentId)).toMatchObject({ status: "confirmed", step: 2 });
    // Only the sender sends or undoes.
    const b = await sideExpenseOf(prae(), tripId, "40", [ids.prae, ids.guy]);
    const second = await payOf(guy(), tripId, [b]);
    await refused(markSideExpensePaymentSent.execute(prae(), moveOf(tripId, second)));
    await refused(markSideExpensePaymentSent.execute(ton(), moveOf(tripId, second)));
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, second));
    await refused(undoSideExpensePaymentSent.execute(prae(), moveOf(tripId, second)));
  });

  it("test 12: undo and confirm at the same moment: one wins; two confirms store one; a stale step is changed", async () => {
    const { tripId, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    const input = moveOf(tripId, paymentId);
    const raced = await Promise.allSettled([undoSideExpensePaymentSent.execute(guy(), input), confirmSideExpensePayment.execute(prae(), input)]);
    expect(raced.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    const lost = raced.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((lost.reason as InvalidInputError).issues).toEqual([{ path: "step", code: "changed" }]);
    expect(paymentRow(paymentId).step).toBe(2);
    expect(historyOf("side_payment_confirmed").length + historyOf("side_payment_sent_undone").length).toBe(1);
    expect(world.fake.openTransactions()).toBe(0);

    // Two confirms at once store one.
    const b = await sideExpenseOf(prae(), tripId, "40", [(tables("members").find((m) => m.name === "แพร")!.$id) as string, memberIdOf("กาย")], "อีกอัน");
    const second = await payOf(guy(), tripId, [b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, second));
    const twice = moveOf(tripId, second);
    const both = await Promise.allSettled([confirmSideExpensePayment.execute(prae(), twice), confirmSideExpensePayment.execute(prae(), twice)]);
    expect(both.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(historyOf("side_payment_confirmed").filter((r) => r.targetId === second)).toHaveLength(1);
    // A stale step, with the status right: the Side payment went back to to_pay and was sent again.
    const c = await sideExpenseOf(prae(), tripId, "40", [memberIdOf("แพร"), memberIdOf("กาย")], "อีกอัน 2");
    const third = await payOf(guy(), tripId, [c]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, third));
    const stale = moveOf(tripId, third);
    await markSideExpensePaymentNotReceived.execute(prae(), stale);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, third));
    expect(await issuesOf(confirmSideExpensePayment.execute(prae(), stale))).toEqual(["step: changed"]);
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, third));
  });

  it("test 13: only the receiver confirms: the sender, the Trip creator, the Money holder and a stranger are refused", async () => {
    const { tripId, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    // ต้น is both the Trip creator and the Money holder.
    for (const who of [guy(), ton(), stranger(), as(null)]) {
      await refused(confirmSideExpensePayment.execute(who, moveOf(tripId, paymentId)));
      await refused(markSideExpensePaymentNotReceived.execute(who, moveOf(tripId, paymentId)));
    }
    expect(paymentRow(paymentId).status).toBe("sent");
    // A Left member receiver may confirm: it only lowers what they are owed.
    await markMemberLeft.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, paymentId));
    expect(paymentRow(paymentId).status).toBe("confirmed");
  });

  describe("test 14: a Name-only receiver follows SUC-82", () => {
    /** Prae paid; she deleted her account: no user on her Member row, a Left member. */
    async function receiverWithoutAccount() {
      const w = await guyOwesPrae();
      const paymentId = await payOf(guy(), w.tripId, [w.a]);
      await markSideExpensePaymentSent.execute(guy(), moveOf(w.tripId, paymentId));
      const row = tables("members").find((m) => m.$id === w.ids.prae)!;
      row.userId = null;
      row.leftAt = "2027-01-03T00:00:00.000Z";
      return { ...w, paymentId };
    }

    it("the Trip creator confirms, and nobody else while the creator can", async () => {
      const { tripId, ids, paymentId } = await receiverWithoutAccount();
      await refused(confirmSideExpensePayment.execute(guy(), moveOf(tripId, paymentId)));
      await refused(confirmSideExpensePayment.execute(stranger(), moveOf(tripId, paymentId)));
      await confirmSideExpensePayment.execute(ton(), moveOf(tripId, paymentId));
      expect(historyOf("side_payment_confirmed_on_behalf")).toEqual([expect.objectContaining({ targetId: paymentId, memberId: ids.ton })]);
      expect(historyOf("side_payment_confirmed")).toHaveLength(0);
      expect(paymentRow(paymentId)).toMatchObject({ status: "confirmed", confirmedByMemberId: ids.ton });
      expect(JSON.parse(historyOf("side_payment_confirmed_on_behalf")[0]!.fields as string)).not.toContainEqual({ field: "soleConfirmer" });
    });

    it("else any other active Member; never a Left member", async () => {
      const { tripId, ids, paymentId } = await receiverWithoutAccount();
      // The creator left: กาย is the sender, nobody else is active, so กาย is the sole confirmer: tested next.
      // With a third active Member (นุ่น) present, she confirms and กาย may not.
      const now = tables("members");
      now.push({ $id: "m-nun", $createdAt: "2027-01-01T03:00:09.000Z", tripId, userId: "Unun0000000000000000000000000001", name: "นุ่น", leftAt: null });
      now.find((m) => m.$id === ids.ton)!.leftAt = "2027-01-03T00:00:00.000Z";
      await refused(confirmSideExpensePayment.execute(guy(), moveOf(tripId, paymentId)));
      await refused(confirmSideExpensePayment.execute(ton(), moveOf(tripId, paymentId)));
      await confirmSideExpensePayment.execute(as({ userId: "Unun0000000000000000000000000001", name: "นุ่น" }), moveOf(tripId, paymentId));
      expect(historyOf("side_payment_confirmed_on_behalf")).toEqual([expect.objectContaining({ memberId: "m-nun" })]);
    });

    it("else the sender, only when nobody else can, and the row says so", async () => {
      const { tripId, ids, paymentId } = await receiverWithoutAccount();
      tables("members").find((m) => m.$id === ids.ton)!.leftAt = "2027-01-03T00:00:00.000Z";
      await confirmSideExpensePayment.execute(guy(), moveOf(tripId, paymentId));
      const row = historyOf("side_payment_confirmed_on_behalf")[0]!;
      expect(row.memberId).toBe(ids.guy);
      expect(JSON.parse(row.fields as string)).toContainEqual({ field: "soleConfirmer" });
    });

    it("a Name-only receiver's cancel and 'not received' follow the same rule", async () => {
      const w = await guyOwesPrae();
      const c = await sideExpenseOf(prae(), w.tripId, "40", [w.ids.prae, w.ids.guy], "สอง");
      const toPay = await payOf(guy(), w.tripId, [w.a]);
      const sent = await payOf(guy(), w.tripId, [c]);
      await markSideExpensePaymentSent.execute(guy(), moveOf(w.tripId, sent));
      const row = tables("members").find((m) => m.$id === w.ids.prae)!;
      row.userId = null;
      row.leftAt = "2027-01-03T00:00:00.000Z";
      await refused(cancelSideExpensePayment.execute(stranger(), moveOf(w.tripId, toPay)));
      await cancelSideExpensePayment.execute(ton(), moveOf(w.tripId, toPay));
      await markSideExpensePaymentNotReceived.execute(ton(), moveOf(w.tripId, sent));
      expect(paymentRow(sent).status).toBe("to_pay");
    });

    it("the same function serves the Settlement and the Side payment", async () => {
      const { readFileSync } = await import("node:fs");
      const source = (file: string) => readFileSync(`${process.cwd()}/src/server/data/${file}`, "utf8");
      for (const file of ["settlement.ts", "side-payments.ts"]) {
        expect(source(file)).toContain('from "./on-behalf"');
        expect(source(file)).not.toMatch(/import[^;]*onBehalfConfirmers/);
      }
    });
  });

  it("test 15: 'ยังไม่เข้า': the Side payment is to_pay again, the bills stay locked, notReceivedAt is set, sending again clears it, no Balance moved", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const paymentId = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, paymentId));
    expect(paymentRow(paymentId)).toMatchObject({ status: "to_pay", step: 2, sentAt: null, notReceivedAt: expect.any(String) });
    expect(items()).toHaveLength(1);
    expect(await issuesOf(deleteSideExpense.execute(prae(), { tripId, sideExpenseId: a }))).toEqual(["sideExpense: in_payment"]);
    expect(historyOf("side_payment_not_received")).toEqual([expect.objectContaining({ memberId: ids.prae, targetId: paymentId })]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId));
    expect(paymentRow(paymentId)).toMatchObject({ status: "sent", step: 3, notReceivedAt: null });
    const { listBalancesFor } = await import("./balance");
    const balances = await listBalancesFor(prae(), tripId);
    expect(balances!.balances.get(ids.guy)!.balanceSatang).toBe(-6_500);
    expect(balances!.balances.get(ids.prae)!.balanceSatang).toBe(6_500);
  });
});

describe("history and reach (ADR 0010 section 7)", () => {
  it("test 30: each of the eight actions writes its row in the same transaction, with the fixed row ID, and no title or account detail", async () => {
    const { tripId, ids, a, b } = await guyOwesPrae();
    const c = await sideExpenseOf(prae(), tripId, "50", [ids.prae, ids.guy], "ลับ");
    const first = await payOf(guy(), tripId, [a]);
    const rows = () => tables("change_history");
    expect(rows().find((r) => r.$id === moveHistoryRowIdOf(first, -1))).toMatchObject({ action: "side_payment_created", memberId: ids.guy, targetId: first, memberName: "กาย" });
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, first));
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await undoSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await cancelSideExpensePayment.execute(guy(), moveOf(tripId, first));
    const second = await payOf(guy(), tripId, [b]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, second));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, second));
    const expectedIds: Array<[string, string]> = [
      ["side_payment_sent", moveHistoryRowIdOf(first, 0)],
      ["side_payment_not_received", moveHistoryRowIdOf(first, 1)],
      ["side_payment_sent", moveHistoryRowIdOf(first, 2)],
      ["side_payment_sent_undone", moveHistoryRowIdOf(first, 3)],
      ["side_payment_cancelled", moveHistoryRowIdOf(first, 4)],
      ["side_payment_confirmed", moveHistoryRowIdOf(second, 1)],
    ];
    for (const [action, id] of expectedIds) expect(rows().find((r) => r.$id === id)).toMatchObject({ action });
    // The eighth: the Settlement starts with a Side payment not confirmed.
    const third = await payOf(guy(), tripId, [c]);
    await startTheSettlement(tripId);
    expect(historyOf("side_payments_cancelled")).toEqual([expect.objectContaining({ targetId: tripId, memberId: ids.ton })]);
    expect(third).toBeTruthy();
    // The confirmed_on_behalf one is in test 14. Every row: the amount, the count and the Members; no title, no account.
    for (const row of rows().filter((r) => String(r.action).startsWith("side_payment"))) {
      const json = JSON.stringify(row);
      expect(json).not.toMatch(/ค่านวด|ค่ากาแฟ|ลับ|0898765432|0812345678|promptPay|bank/i);
      if (row.action !== "side_payments_cancelled") {
        expect(JSON.parse(row.fields as string)).toEqual(
          expect.arrayContaining([expect.objectContaining({ field: "amountSatang" }), { field: "sender", memberId: ids.guy }, { field: "receiver", memberId: ids.prae }]),
        );
      }
    }
    expect(JSON.parse(historyOf("side_payments_cancelled")[0]!.fields as string)).toEqual([{ field: "count", after: 1 }]);
  });

  it("a move and its history row are one transaction: a failed history write moves nothing", async () => {
    const { tripId, ids, a } = await guyOwesPrae();
    const failing = (db: MutationContext["db"]) => {
      const original = (db as unknown as { createRow: (p: { tableId: string }) => Promise<unknown> }).createRow.bind(db);
      vi.spyOn(db as unknown as { createRow: (p: { tableId: string }) => Promise<unknown> }, "createRow").mockImplementation(async (params) => {
        if (params.tableId === "change_history") throw Object.assign(new Error("boom"), { code: 500 });
        return original(params);
      });
    };
    failing(world.fake.db);
    await expect(createSideExpensePayment.execute(guy(), { tripId, sideExpenseIds: [a] })).rejects.toThrow("boom");
    nothingWritten();
    vi.restoreAllMocks();
    const paymentId = await payOf(guy(), tripId, [a]);
    failing(world.fake.db);
    await expect(markSideExpensePaymentSent.execute(guy(), moveOf(tripId, paymentId))).rejects.toThrow("boom");
    expect(paymentRow(paymentId)).toMatchObject({ status: "to_pay", step: 0 });
    expect(world.fake.openTransactions()).toBe(0);
    expect(ids.guy).toBeTruthy();
  });

  it("test 31: no mutation itself sends a LINE message, makes a network call or writes push_log (SUC-116: its Server Action tells the other side 1:1)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { tripId, ids, a, b } = await guyOwesPrae();
    const first = await payOf(guy(), tripId, [a]);
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await markSideExpensePaymentNotReceived.execute(prae(), moveOf(tripId, first));
    await markSideExpensePaymentSent.execute(guy(), moveOf(tripId, first));
    await confirmSideExpensePayment.execute(prae(), moveOf(tripId, first));
    const second = await payOf(guy(), tripId, [b]);
    await cancelSideExpensePayment.execute(prae(), moveOf(tripId, second));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(tables("push_log")).toHaveLength(0);
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(`${process.cwd()}/src/server/data/side-payments.ts`, "utf8") + readFileSync(`${process.cwd()}/src/server/data/side-payment-rows.ts`, "utf8");
    expect(source).not.toMatch(/from "\.\.\/line|push-log|pushText|group-disclosure|fetch\(/);
    expect(ids.ton).toBeTruthy();
    at("2027-01-01T03:00:00Z");
  });
});
