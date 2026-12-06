import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { advanceVersionOf, approveAdvance, recordAdvance, recordAdvanceRepayment, type AdvanceRow } from "./advances";
import { joinTrip, listMembersFor } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { recordPoolExpense } from "./pool-expenses";
import * as poolWallets from "./pool-wallets";
import { recordSideExpense } from "./side-expenses";
import { createTrip } from "./trips";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";

const {
  acceptMoneyHolder,
  cancelMoneyHolderRequest,
  declineMoneyHolderRequest,
  getMoneyHolderMemberId,
  getMoneyHolderRequestFor,
  proposeMoneyHolder,
} = poolWallets;

const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
/** Signed in with LINE just now (SUC-48: a fresh sign-in), unless the test says otherwise. */
const signedInAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ton = (signedInAt = signedInAgo(0)) => as({ userId: TON, name: "ต้น", signedInAt });
const prae = (signedInAt = signedInAgo(0)) => as({ userId: PRAE, name: "แพร", signedInAt });
const REAUTH = [{ path: "signIn", code: "reauth" }];
/** The issues a refused change came back with (an InvalidInputError). */
async function issuesOf(change: Promise<unknown>) {
  const error = await change.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues;
}
/**
 * The actor signed in 9 minutes ago and the clock crosses 10 minutes between authorize and run: both
 * start by reading the Trip, so the second read moves time on 2 minutes. Fake timers must be on.
 */
function crossingTenMinutesBeforeRun(actor: (signedInAt: string) => MutationContext) {
  const ctx = actor(signedInAgo(9));
  let tripReads = 0;
  const db = new Proxy(fake.db, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (prop !== "getRow") return value;
      return (args: { tableId: string }) => {
        if (args.tableId === "trips" && ++tripReads === 2) vi.setSystemTime(Date.now() + 2 * 60_000);
        return (value as (a: unknown) => Promise<unknown>).call(target, args);
      };
    },
  });
  return { ctx: { ...ctx, db }, tripReads: () => tripReads };
}
const guy = () => as({ userId: GUY, name: "กาย", signedInAt: signedInAgo(0) });

/** A Trip by ต้น (Money holder, PromptPay 0812345678) with แพร and กาย (LINE) and จูน (Name-only Member). */
async function trip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const members = fake.tables("members");
  members.push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร" });
  members.push({ $id: "m-guy", tripId, userId: GUY, name: "กาย" });
  members.push({ $id: "m-june", tripId, userId: null, name: "จูน" });
  return { tripId, tonMemberId: members[0]!.$id };
}

const wallet = () => fake.tables("pool_wallets")[0]!;
const lock = () => vi.spyOn(poolWallets.moneyHolderLock, "hasMoneyMoved").mockResolvedValue(true);

beforeEach(() => {
  fake = fakeTablesDb();
  vi.restoreAllMocks();
});

describe("proposeMoneyHolder", () => {
  it("asks a Member with LINE to hold the money; nothing changes until they accept", async () => {
    const { tripId, tonMemberId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678", pendingHolderMemberId: "m-prae" });
    expect(await getMoneyHolderMemberId(fake.db, tripId)).toBe(tonMemberId);
  });

  it("refuses anyone but the Trip creator, a Closed Trip and a locked Money holder", async () => {
    const { tripId } = await trip();
    await expect(proposeMoneyHolder.execute(prae(), { tripId, memberId: "m-guy" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(proposeMoneyHolder.execute(as(null), { tripId, memberId: "m-guy" })).rejects.toBeInstanceOf(ForbiddenError);
    lock();
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" })).rejects.toBeInstanceOf(ForbiddenError);
    vi.restoreAllMocks();
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().pendingHolderMemberId ?? null).toBeNull();
  });

  it("re-checks the lock just before writing: money that moved since authorize stops it", async () => {
    const { tripId } = await trip();
    vi.spyOn(poolWallets.moneyHolderLock, "hasMoneyMoved").mockResolvedValueOnce(false).mockResolvedValue(true);
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().pendingHolderMemberId ?? null).toBeNull();
  });

  it("never asks a Name-only Member, the current Money holder or a Member of another Trip", async () => {
    const { tripId, tonMemberId } = await trip();
    fake.tables("members").push({ $id: "m-else", tripId: "other", userId: "Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", name: "x" });
    for (const memberId of ["m-june", tonMemberId, "m-else", "missing"]) {
      await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId })).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
});

describe("acceptMoneyHolder: sets where Pool money goes, so it needs a fresh LINE sign-in (SUC-48)", () => {
  const accept = (ctx: MutationContext, tripId: string) => issuesOf(acceptMoneyHolder.execute(ctx, { tripId, promptPayId: "0899991234" }));

  it("accepts with a sign-in 9 minutes old; refuses one 11 minutes old, or none, with reauth, changing nothing", async () => {
    const { tripId, tonMemberId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    expect(await accept(prae(signedInAgo(11)), tripId)).toEqual(REAUTH);
    expect(await accept(as({ userId: PRAE, name: "แพร" }), tripId)).toEqual(REAUTH);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678", pendingHolderMemberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(signedInAgo(9)), { tripId, promptPayId: "0899991234" });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: "m-prae", promptPayId: "0899991234" });
  });

  it("refuses in run when the sign-in turns 10 minutes old after authorize passed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { tripId, tonMemberId } = await trip();
      await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
      const crossing = crossingTenMinutesBeforeRun(prae);
      expect(await accept(crossing.ctx, tripId)).toEqual(REAUTH);
      expect(crossing.tripReads()).toBe(2);
      expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("still tells anyone who wasn't asked 'not allowed', fresh or not", async () => {
    const { tripId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await expect(acceptMoneyHolder.execute(as({ userId: GUY, name: "กาย", signedInAt: signedInAgo(11) }), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("acceptMoneyHolder", () => {
  it("makes the nominee the Money holder with their own PromptPay ID, in one write", async () => {
    const { tripId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "089-999-1234" });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: "m-prae", promptPayId: "0899991234", pendingHolderMemberId: null });
  });

  it("records when the new holder took over in the same write as the change (SUC-13 check b)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:00:00.000Z"));
    const { tripId } = await trip();
    expect(wallet().holderSince).toBe("2026-12-01T03:00:00.000Z");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    vi.setSystemTime(new Date("2026-12-02T05:00:00.000Z"));
    const updateRow = vi.spyOn(fake.db, "updateRow");
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" });
    expect(updateRow).toHaveBeenCalledTimes(1);
    expect((updateRow.mock.calls[0]![0] as unknown as { data: object }).data).toMatchObject({ moneyHolderMemberId: "m-prae", holderSince: "2026-12-02T05:00:00.000Z" });
    vi.useRealTimers();
  });

  it("puts holderSince back with the holder when a confirmed payment wins the race", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:00:00.000Z"));
    const { tripId, tonMemberId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    vi.setSystemTime(new Date("2026-12-02T05:00:00.000Z"));
    // Unlocked for authorize and the first re-check, locked once the change is written.
    vi.spyOn(poolWallets.moneyHolderLock, "hasMoneyMoved").mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, holderSince: "2026-12-01T03:00:00.000Z" });
    vi.useRealTimers();
  });

  it("is the nominee's only: not the Trip creator, not another Member, not without a request", async () => {
    const { tripId, tonMemberId } = await trip();
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await expect(acceptMoneyHolder.execute(ton(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(acceptMoneyHolder.execute(guy(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(acceptMoneyHolder.execute(as(null), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678" });
  });

  it("needs a valid PromptPay ID", async () => {
    const { tripId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "12345" })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(acceptMoneyHolder.execute(prae(), { tripId })).rejects.toBeInstanceOf(InvalidInputError);
  });

  it("re-checks the lock and the Trip: a confirmed payment or a Closed Trip stops it", async () => {
    const { tripId, tonMemberId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    lock();
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    vi.restoreAllMocks();
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678" });
  });

  it("refuses an old nominee once the Trip creator asked someone else", async () => {
    const { tripId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-guy" });
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().pendingHolderMemberId).toBe("m-guy");
  });
});

describe("cancelMoneyHolderRequest and declineMoneyHolderRequest", () => {
  it("let the Trip creator cancel and the nominee decline, nobody else", async () => {
    const { tripId } = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await expect(cancelMoneyHolderRequest.execute(prae(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(declineMoneyHolderRequest.execute(guy(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(declineMoneyHolderRequest.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().pendingHolderMemberId).toBe("m-prae");

    await declineMoneyHolderRequest.execute(prae(), { tripId });
    expect(wallet().pendingHolderMemberId).toBeNull();

    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-guy" });
    await cancelMoneyHolderRequest.execute(ton(), { tripId });
    expect(wallet().pendingHolderMemberId).toBeNull();
    await expect(cancelMoneyHolderRequest.execute(ton(), { tripId })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("getMoneyHolderRequestFor", () => {
  it("tells only the nominee, with who asked, and never a PromptPay ID", async () => {
    const { tripId } = await trip();
    expect(await getMoneyHolderRequestFor(prae(), tripId)).toBeNull();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });

    const request = await getMoneyHolderRequestFor(prae(), tripId);
    expect(request).toEqual({ requestedBy: "ต้น", currentHolder: "ต้น" });
    expect(JSON.stringify(request)).not.toContain("0812345678");
    expect(await getMoneyHolderRequestFor(guy(), tripId)).toBeNull();
    expect(await getMoneyHolderRequestFor(ton(), tripId)).toBeNull();
    expect(await getMoneyHolderRequestFor(as(null), tripId)).toBeNull();
    expect(await getMoneyHolderRequestFor(prae(), "../x")).toBeNull();
  });
});

describe("the Money holder lock: any money through the Pool wallet (SUC-56 M2)", () => {
  const { hasMoneyMoved } = poolWallets.moneyHolderLock;

  /** ต้น's Trip (Trip creator and Money holder), joined by แพร and กาย through the Invite link. */
  async function joinedTrip() {
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2026-12-01", endDate: "2026-12-03" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const token = fake.tables("invites")[0]!.token as string;
    for (const ctx of [prae(), guy()]) await joinTrip.execute(ctx, { token });
    const idOf = (userId: string) => fake.tables("members").find((m) => m.userId === userId)!.$id;
    return { tripId, tonMemberId: idOf(TON), praeMemberId: idOf(PRAE), guyMemberId: idOf(GUY) };
  }
  /** ต้น pays ฿2,000 for everyone from the Pool wallet. */
  const poolExpense = (tripId: string) =>
    recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "2,000", spentOn: "2026-12-01", categoryId: "food", note: "", chargedTo: "all" });
  /** แพร's ฿400 Advance for everyone, approved by ต้น: owed by the Pool wallet, but no money moved yet. */
  async function approvedAdvance(tripId: string) {
    const { expenseId } = await recordAdvance.execute(prae(), { tripId, title: "แท็กซี่", amount: "400", spentOn: "2026-12-01", categoryId: "transport", note: "", chargedTo: "all" });
    const row = fake.tables("pool_expenses").find((e) => e.$id === expenseId)!;
    row.receiptFileId = "receipt-1";
    const versionNow = () =>
      advanceVersionOf(
        row as unknown as AdvanceRow,
        fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId) as never,
        fake.tables("advance_repayments").filter((r) => r.expenseId === expenseId) as never,
      );
    await approveAdvance.execute(ton(), { tripId, expenseId, version: versionNow() });
    return { expenseId, versionNow };
  }

  it("refuses the change once the Money holder paid a Pool expense from their own money, before anyone paid in", async () => {
    const { tripId, tonMemberId, praeMemberId } = await joinedTrip();
    await poolExpense(tripId);
    // The Shortfall is ต้น's own ฿2,000: making แพร the holder would move it to her.
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: praeMemberId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678" });
    expect(wallet().pendingHolderMemberId ?? null).toBeNull();
  });

  it("refuses the nominee's accept when a Pool expense was recorded after the request", async () => {
    const { tripId, tonMemberId, praeMemberId } = await joinedTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: praeMemberId });
    await poolExpense(tripId);
    await expect(acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: tonMemberId, promptPayId: "0812345678" });
  });

  it("locks once an Advance is paid back from the Pool wallet", async () => {
    const { tripId, guyMemberId } = await joinedTrip();
    const { expenseId, versionNow } = await approvedAdvance(tripId);
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(false);
    await recordAdvanceRepayment.execute(ton(), { tripId, expenseId, amount: "100", paidOn: "2026-12-01", method: "transfer", version: versionNow() });
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(true);
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: guyMemberId })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("locks once the Money holder takes money back from the Pool wallet: a take-back row alone is money out (SUC-84)", async () => {
    const { tripId, guyMemberId } = await joinedTrip();
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(false);
    fake.tables("advance_repayments").push({ $id: "r1", tripId, expenseId: "gone", memberId: guyMemberId, amountSatang: 100, takeBackId: "t-0" });
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(true);
    await expect(proposeMoneyHolder.execute(ton(), { tripId, memberId: guyMemberId })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("locks once a payment into the Pool wallet is confirmed, not while it waits (SUC-10; more in payments.test.ts)", async () => {
    const { tripId, guyMemberId } = await joinedTrip();
    fake.tables("payments").push({ $id: "p1", tripId, memberId: guyMemberId, status: "waiting" });
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(false);
    fake.tables("payments").push({ $id: "p2", tripId, memberId: guyMemberId, status: "confirmed" });
    expect(await hasMoneyMoved(fake.db, tripId)).toBe(true);
  });

  it("still allows the change while no money moved through the Pool wallet", async () => {
    const { tripId, praeMemberId, guyMemberId } = await joinedTrip();
    // None of these is money in or out of the Pool wallet.
    fake.tables("payments").push({ $id: "p1", tripId, memberId: guyMemberId, status: "waiting" });
    await approvedAdvance(tripId);
    await recordSideExpense.execute(prae(), {
      tripId,
      title: "กาแฟ",
      amount: "200",
      spentOn: "2026-12-01",
      categoryId: "food",
      note: "",
      chargedTo: "some",
      member: [praeMemberId, guyMemberId],
    });
    // Another Trip's money never locks this one.
    fake.tables("pool_expenses").push({ $id: "x1", tripId: "other", amountSatang: 100_000, paidByMemberId: null });
    fake.tables("advance_repayments").push({ $id: "x2", tripId: "other", expenseId: "x", memberId: "m", amountSatang: 100 });

    expect(await hasMoneyMoved(fake.db, tripId)).toBe(false);
    expect((await listMembersFor(ton(), tripId))?.isMoneyHolderLocked).toBe(false);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: praeMemberId });
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0899991234" });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: praeMemberId, promptPayId: "0899991234" });
  });

  it("is what S16 reads to stop offering the change", async () => {
    const { tripId } = await joinedTrip();
    await poolExpense(tripId);
    expect((await listMembersFor(ton(), tripId))?.isMoneyHolderLocked).toBe(true);
  });
});

describe("changeReceivingAccount (SUC-48)", () => {
  const { changeReceivingAccount, getReceivingAccountFor, getAccountChangedNotice, ACCOUNT_CHANGED_NOTICE_MS } = poolWallets;
  const qrOf = (digits: string) => promptPayPayload(parsePromptPayId(digits)!);
  const changes = () => fake.tables("change_history").filter((c) => c.action === "promptpay_changed");

  it("lets the Money holder change it, typed or from their own QR, and keeps only masked values in history", async () => {
    const { tripId } = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0898765432" });
    expect(wallet().promptPayId).toBe("0898765432");
    await changeReceivingAccount.execute(ton(), { tripId, promptPayQr: qrOf("1101700230708") });
    expect(wallet().promptPayId).toBe("1101700230708");
    const history = JSON.stringify(changes());
    expect(changes()).toHaveLength(2);
    for (const full of ["0812345678", "0898765432", "1101700230708"]) expect(history).not.toContain(full);
    expect(fake.openTransactions()).toBe(0);
  });

  it("works after payments are confirmed (the holder stays locked, the account may change), after a 12-hour wait (SUC-62)", async () => {
    const { tripId } = await trip();
    lock();
    const { effectiveAt } = await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0898765432" });
    expect(effectiveAt).not.toBeNull();
    expect(wallet().promptPayId).toBe("0812345678");
    expect(wallet().pendingPromptPayId).toBe("0898765432");
  });

  it("refuses anyone but the current Money holder, and a Closed Trip", async () => {
    const { tripId } = await trip();
    await expect(changeReceivingAccount.execute(prae(), { tripId, promptPayId: "0898765432" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(changeReceivingAccount.execute(as(null), { tripId, promptPayId: "0898765432" })).rejects.toBeInstanceOf(ForbiddenError);
    wallet().moneyHolderMemberId = "m-prae";
    // The creator can't change the new holder's account.
    await expect(changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0898765432" })).rejects.toBeInstanceOf(ForbiddenError);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: "0898765432" });
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(changeReceivingAccount.execute(prae(), { tripId, promptPayId: "0811111111" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().promptPayId).toBe("0898765432");
  });

  it("refuses both fields, the same account, a bad number and a QR that isn't a PromptPay receive code", async () => {
    const { tripId } = await trip();
    const codeOf = async (input: object) => {
      const error = await changeReceivingAccount.execute(ton(), { tripId, ...input }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(InvalidInputError);
      return (error as InvalidInputError).issues.map((i) => i.code);
    };
    expect(await codeOf({ promptPayId: "0898765432", promptPayQr: qrOf("0898765432") })).toEqual(["both"]);
    expect(await codeOf({ promptPayId: "081-234-5678" })).toEqual(["same"]);
    expect(await codeOf({ promptPayQr: qrOf("0812345678") })).toEqual(["same"]);
    expect(await codeOf({ promptPayId: "12345" })).toEqual(["invalid"]);
    expect(await codeOf({})).toEqual(["required"]);
    expect(await codeOf({ promptPayQr: "https://example.com" })).toEqual(["qr-not-payment"]);
    expect(await codeOf({ promptPayQr: `${qrOf("0898765432").slice(0, -4)}0000` })).toEqual(["qr-damaged"]);
    expect(await codeOf({ promptPayQr: "0".repeat(513) })).toHaveLength(1);
    expect(wallet().promptPayId).toBe("0812345678");
    expect(changes()).toHaveLength(0);
  });

  it("shows the account masked to its holder only", async () => {
    const { tripId } = await trip();
    expect(await getReceivingAccountFor(ton(), tripId)).toEqual({ kind: "phone", masked: "xxx-xxx-5678", last4: "5678" });
    expect(await getReceivingAccountFor(prae(), tripId)).toBeNull();
    expect(await getReceivingAccountFor(ton(), "bad id!")).toBeNull();
  });

  it("tells Members it changed for 7 days, with no ID", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-04-01T03:00:00.000Z"));
      const { tripId } = await trip();
      expect(await getAccountChangedNotice(fake.db, tripId)).toBeNull();
      await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0898765432" });
      const notice = await getAccountChangedNotice(fake.db, tripId);
      expect(notice).toEqual({ holderName: "ต้น", changedOn: "2027-04-01", bank: false });
      const later = Date.parse("2027-04-01T03:00:00.000Z") + ACCOUNT_CHANGED_NOTICE_MS;
      expect(await getAccountChangedNotice(fake.db, tripId, later - 1)).not.toBeNull();
      expect(await getAccountChangedNotice(fake.db, tripId, later)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes an e-Wallet ID from the holder's own QR, never typed, and shows it masked (e-Wallet)", async () => {
    const { tripId } = await trip();
    const ewalletQr = promptPayPayload({ kind: "ewallet", value: "140000898765432" });
    const typed = await changeReceivingAccount.execute(ton(), { tripId, promptPayId: "140000898765432" }).catch((e: unknown) => e);
    expect((typed as InvalidInputError).issues.map((i) => i.code)).toEqual(["invalid"]);
    await changeReceivingAccount.execute(ton(), { tripId, promptPayQr: ewalletQr });
    expect(wallet().promptPayId).toBe("140000898765432");
    expect(await getReceivingAccountFor(ton(), tripId)).toEqual({ kind: "ewallet", masked: "xxx-xxxx-xxxx-5432", last4: "5432" });
    expect(JSON.stringify(changes())).not.toContain("140000898765432");
  });

  describe("needs a fresh LINE sign-in (SUC-48, security LOW from #116)", () => {
    const change = (ctx: MutationContext, input: object) => issuesOf(changeReceivingAccount.execute(ctx, input));

    it("changes with a sign-in 9 minutes old; refuses one 11 minutes old with reauth, changing nothing", async () => {
      const { tripId } = await trip();
      expect(await change(ton(signedInAgo(11)), { tripId, promptPayId: "0898765432" })).toEqual(REAUTH);
      expect(wallet().promptPayId).toBe("0812345678");
      expect(changes()).toHaveLength(0);
      await changeReceivingAccount.execute(ton(signedInAgo(9)), { tripId, promptPayId: "0898765432" });
      expect(wallet().promptPayId).toBe("0898765432");
    });

    it("refuses in run when the sign-in turns 10 minutes old after authorize passed", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const { tripId } = await trip();
        const crossing = crossingTenMinutesBeforeRun(ton);
        expect(await change(crossing.ctx, { tripId, promptPayId: "0898765432" })).toEqual(REAUTH);
        expect(crossing.tripReads()).toBe(2);
        expect(wallet().promptPayId).toBe("0812345678");
        expect(changes()).toHaveLength(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it("refuses an actor with no sign-in time (the bot, a connection)", async () => {
      const { tripId } = await trip();
      expect(await change(as({ userId: TON, name: "ต้น" }), { tripId, promptPayId: "0898765432" })).toEqual(REAUTH);
      expect(wallet().promptPayId).toBe("0812345678");
    });

    it("asks for a sign-in before saying the account is the same one (no guessing the full number)", async () => {
      const { tripId } = await trip();
      expect(await change(ton(signedInAgo(11)), { tripId, promptPayId: "0812345678" })).toEqual(REAUTH);
    });

    it("still tells anyone who isn't the Money holder 'not allowed', fresh or not", async () => {
      const { tripId } = await trip();
      const stalePrae = as({ userId: PRAE, name: "แพร", signedInAt: signedInAgo(11) });
      await expect(changeReceivingAccount.execute(stalePrae, { tripId, promptPayId: "0898765432" })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("setting the account for the first time, when making the Trip, needs no fresh sign-in", async () => {
      await createTrip.execute(as({ userId: TON, name: "ต้น", signedInAt: signedInAgo(60) }), {
        details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
        look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
        promptPayId: "0812345678",
      });
      expect(wallet().promptPayId).toBe("0812345678");
    });
  });

  it("refuses an archived Trip, and shows the change screen to nobody there (SUC-46)", async () => {
    const { tripId } = await trip();
    fake.tables("trips")[0]!.archivedAt = "2027-05-01T00:00:00.000Z";
    await expect(changeReceivingAccount.execute(ton(), { tripId, promptPayId: "0898765432" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getReceivingAccountFor(ton(), tripId)).toBeNull();
    expect(wallet().promptPayId).toBe("0812345678");
  });
});
