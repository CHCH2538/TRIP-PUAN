import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import { signedInJustNow as fresh } from "@/test/fresh-sign-in";
import { as, at, fake, guy, issuesOf, memberIdOf, prae, resetSlipTrip, send, slipImage, stranger, ton } from "@/test/slip-trip";
import { getMyDataFor } from "./account-export";
import { getMyPersonalAccountFor, removeMyPersonalAccount, setMyPersonalAccount } from "./account-promptpay";
import { createCollection, getNewCollectionFor } from "./collections";
import { joinTrip } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getPartPayQrFor, getPayFor, recordPayment, revealTripAccountForCollection, type PayView } from "./payments";
import { getNewPoolExpenseFor, recordPoolExpense } from "./pool-expenses";
import * as poolWallets from "./pool-wallets";
import { PERSONAL_ACCOUNT_DELAY_MS, TRIP_ACCOUNT_DELAY_MS } from "./receiving-account-delay";
import { getSettlementFor, revealTripAccountInSettlement, startSettlement, tripBankAccountInSettlementOf, type SettlementView } from "./settlement";
import * as tripAccount from "./trip-account";
import { getTripHomeFor } from "./trip-home";
import { archiveTrip } from "./trip-lifecycle";
import { createTrip } from "./trips";

const {
  acceptMoneyHolder,
  cancelMoneyHolderRequest,
  changeReceivingAccount,
  declineMoneyHolderRequest,
  getEffectiveReceivingAccount,
  getReceivingAccountFor,
  getTripAccountFor,
  getWaitingReceivingAccountFor,
  proposeMoneyHolder,
  receivingAccountChangeWaitsFor,
  receivingAccountNoticeFacts,
} = poolWallets;

/**
 * SUC-86, ADR 0008 sections 1, 5 and 6: the Trip account is chosen for the Trip, apart from the Personal
 * account, and a Trip can exist with none yet. One describe per rule of the ticket; each test fails
 * without its rule.
 */

// Obviously fake test values only (the repo is public): no real person, PromptPay ID or account number.
const PHONE = "0812345678";
const OTHER_PHONE = "0898765432";
const PERSONAL_PHONE = "0822222222";
const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
const MASKED_BANK = { bankCode: "004", last4: "7890", shortName: "บุญมา ส." };
/** Anything of the bank account above that a page must not carry: the whole number, the full name. */
const WHOLE_BANK = /1234567890|สมใจ/;
const NEW_TRIP = {
  details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
  look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
} as const;
const REAUTH = [{ path: "signIn", code: "reauth" }];
const SEALED = /^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/;
const NOT_SET = "not-set";
const IS_BANK = "bank";
/** The columns SUC-86 adds to pool_wallets. */
const NEW_COLUMNS = ["receivingMethod", "bankCode", "bankAccountNumber", "bankAccountName", "pendingReceivingMethod", "pendingBankCode", "pendingBankAccountNumber", "pendingBankAccountName"];

const wallet = () => fake.tables("pool_wallets")[0]!;
const history = (action: string) => fake.tables("change_history").filter((c) => c.action === action);
const stale = (ctx: MutationContext): MutationContext => ({ ...ctx, actor: ctx.actor && { ...ctx.actor, signedInAt: new Date(Date.now() - 11 * 60_000).toISOString() } });
const later = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));
/** The Trip account payers are sent to now, as digits: a PromptPay ID's, or a bank account's number. */
const inUse = async (tripId: string) => {
  const account = (await getEffectiveReceivingAccount(fake.db, tripId))?.account;
  return account ? (account.kind === "bank" ? account.account.number : account.id.value) : null;
};
const qrPays = (view: PayView | null) => readPromptPayQr((view as { payload: string }).payload);

/** ต้น makes the Trip with this money choice; แพร and กาย join. */
async function tripWith(choice: Record<string, unknown>) {
  at("2026-12-01T03:00:00.000Z");
  const { tripId } = await createTrip.execute(ton(), { ...NEW_TRIP, ...choice });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  return tripId;
}
const laterTrip = () => tripWith({ tripAccount: "later" });
const collectionOf = async (tripId: string) => (await createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-01-15" })).collectionId;
/** Something was paid: a Slip waits for the Money holder. */
const someSlip = (tripId: string) => fake.tables("slips").push({ $id: `slip-${fake.tables("slips").length}`, tripId, memberId: memberIdOf("กาย"), status: "waiting" });

beforeEach(resetSlipTrip);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("rule 1: the Trip account is a copy stored on the Trip", () => {
  it("'use my Personal account' copies it on the server: the request carries no number, and one sent with it is refused", async () => {
    await setMyPersonalAccount.execute(fresh(ton()), { promptPayId: PERSONAL_PHONE });
    for (const sent of [{ promptPayId: OTHER_PHONE }, { receivingMethod: "bank" }, { bankAccountNumber: "1234567890" }, { bankCode: "004" }, { bankAccountName: "ก" }]) {
      expect(await issuesOf(createTrip.execute(ton(), { ...NEW_TRIP, tripAccount: "personal", ...sent }))).toEqual([{ path: "tripAccount", code: "both" }]);
    }
    expect(fake.tables("trips")).toEqual([]);

    const tripId = await tripWith({ tripAccount: "personal" });
    expect(await inUse(tripId)).toBe(PERSONAL_PHONE);
    expect(history("promptpay_set").map((c) => String(c.fields))).toEqual([expect.stringContaining("xxx-xxx-2222")]);
  });

  it("is always the signed-in person's own: a new Money holder's 'personal' copies theirs, not the Trip creator's", async () => {
    await setMyPersonalAccount.execute(fresh(ton()), { promptPayId: PERSONAL_PHONE });
    await setMyPersonalAccount.execute(fresh(prae()), BANK);
    const tripId = await tripWith({ tripAccount: "personal" });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(fresh(prae()), { tripId, tripAccount: "personal" });
    expect(await inUse(tripId)).toBe(BANK.bankAccountNumber);
  });

  it("refuses 'personal' with no Personal account in use, writing nothing; one still waiting is never the copy", async () => {
    expect(await issuesOf(createTrip.execute(ton(), { ...NEW_TRIP, tripAccount: "personal" }))).toEqual([{ path: "tripAccount", code: "no_personal" }]);
    expect(fake.tables("trips")).toEqual([]);
    expect(fake.tables("pool_wallets")).toEqual([]);

    at("2026-12-01T03:00:00.000Z");
    await setMyPersonalAccount.execute(fresh(ton()), { promptPayId: PERSONAL_PHONE });
    // A replace waits its hour: the copy is the one in use.
    await setMyPersonalAccount.execute(fresh(ton()), { promptPayId: OTHER_PHONE });
    const { tripId } = await createTrip.execute(ton(), { ...NEW_TRIP, tripAccount: "personal" });
    expect(await inUse(tripId)).toBe(PERSONAL_PHONE);
  });

  it("a later change or removal of the Personal account leaves the Trip's alone, and the other way round", async () => {
    await setMyPersonalAccount.execute(fresh(ton()), { promptPayId: PERSONAL_PHONE });
    const tripId = await tripWith({ tripAccount: "personal" });
    const collectionId = await collectionOf(tripId);

    await setMyPersonalAccount.execute(fresh(ton()), BANK);
    later(PERSONAL_ACCOUNT_DELAY_MS + 60_000);
    expect((await getMyPersonalAccountFor(ton()))?.method).toMatchObject({ kind: "bank" });
    expect(await inUse(tripId)).toBe(PERSONAL_PHONE);
    expect(qrPays(await getPayFor(guy(), tripId, collectionId))).toMatchObject({ ok: true, id: { value: PERSONAL_PHONE } });

    await removeMyPersonalAccount.execute(fresh(ton()), {});
    expect(await inUse(tripId)).toBe(PERSONAL_PHONE);

    // And the other way: replacing the Trip account never touches the Personal account.
    await setMyPersonalAccount.execute(fresh(prae()), { promptPayId: OTHER_PHONE });
    const before = JSON.stringify(fake.tables("account_promptpay"));
    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
    expect(JSON.stringify(fake.tables("account_promptpay"))).toBe(before);
  });

  it("is stored encrypted under the Trip's own columns, never the Personal account's value copied across", async () => {
    vi.stubEnv("PROMPTPAY_KEY", randomBytes(32).toString("hex"));
    await setMyPersonalAccount.execute(fresh(ton()), BANK);
    const tripId = await tripWith({ tripAccount: "personal" });
    const personal = fake.tables("account_promptpay")[0]!;
    // The marker is plain; the number and the name are each encrypted again under pool_wallets' columns.
    expect(wallet()).toMatchObject({ promptPayId: IS_BANK, receivingMethod: "bank", bankCode: "004" });
    expect(wallet().bankAccountNumber).toMatch(SEALED);
    expect(wallet().bankAccountName).toMatch(SEALED);
    expect(wallet().bankAccountNumber).not.toBe(personal.bankAccountNumber);
    expect(wallet().bankAccountName).not.toBe(personal.bankAccountName);
    expect(JSON.stringify(fake.tables("pool_wallets"))).not.toMatch(WHOLE_BANK);
    expect(await inUse(tripId)).toBe(BANK.bankAccountNumber);
    // Change history keeps the bank and the last 4 digits, never the number or the name.
    expect(JSON.stringify(fake.tables("change_history"))).toContain("bank:004 xxxx-7890");
    expect(JSON.stringify(fake.tables("change_history"))).not.toMatch(/1234567890|บุญมา/);
  });
});

// pool-wallets.test.ts keeps SUC-48's own: the 10-minute edge, and the check made again in run.
describe("rule 2: only the Money holder sets or changes the Trip account, with a fresh sign-in", () => {
  it("on a Trip with none yet: a Member and an outsider are not allowed; the holder with an old sign-in, or none, gets reauth", async () => {
    const tripId = await laterTrip();
    for (const ctx of [fresh(guy()), fresh(prae()), fresh(stranger()), as(null)]) {
      await expect(changeReceivingAccount.execute(ctx, { tripId, promptPayId: PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    }
    for (const ctx of [stale(ton()), ton()]) {
      expect(await issuesOf(changeReceivingAccount.execute(ctx, { tripId, promptPayId: PHONE }))).toEqual(REAUTH);
      expect(await issuesOf(changeReceivingAccount.execute(ctx, { tripId, tripAccount: "personal" }))).toEqual(REAUTH);
    }
    expect(wallet().promptPayId).toBe(NOT_SET);
    expect(await getTripAccountFor(fresh(guy()), tripId)).toBeNull();
  });

  it("once another Member holds the money, the Trip creator can't set or change their account", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(fresh(prae()), { tripId, promptPayId: OTHER_PHONE });
    await expect(changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getTripAccountFor(fresh(ton()), tripId)).toBeNull();
    expect(await inUse(tripId)).toBe(OTHER_PHONE);
  });
});

describe("rule 3: the first Trip account never waits; every replace follows the 12-hour rule; nothing removes one", () => {
  it("a first set takes effect at once even after money moved, with promptpay_set and no waiting account", async () => {
    const tripId = await laterTrip();
    await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });
    someSlip(tripId);
    expect(await receivingAccountChangeWaitsFor(fresh(ton()), tripId)).toBe(false);

    expect(await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE })).toEqual({ effectiveAt: null, firstSet: true });
    expect(await inUse(tripId)).toBe(PHONE);
    expect(wallet().pendingPromptPayEffectiveAt ?? null).toBeNull();
    expect(await getWaitingReceivingAccountFor(guy(), tripId)).toBeNull();
    // Created with none (after: null), then the first set. Never a "changed" or a "requested" row.
    expect(history("promptpay_set").map((c) => String(c.fields))).toEqual([expect.not.stringContaining("xxx"), expect.stringContaining("xxx-xxx-5678")]);
    expect(history("promptpay_changed")).toEqual([]);
    expect(history("promptpay_change_requested")).toEqual([]);
    expect(fake.openTransactions()).toBe(0);
  });

  it("the replace after it waits 12 hours once anything was paid, and payers keep the first account meanwhile", async () => {
    const tripId = await laterTrip();
    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
    someSlip(tripId);
    expect(await receivingAccountChangeWaitsFor(fresh(ton()), tripId)).toBe(true);
    const due = new Date(Date.now() + TRIP_ACCOUNT_DELAY_MS).toISOString();
    expect(await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: OTHER_PHONE })).toEqual({ effectiveAt: due });
    expect(await inUse(tripId)).toBe(PHONE);
    later(TRIP_ACCOUNT_DELAY_MS + 1);
    expect(await inUse(tripId)).toBe(OTHER_PHONE);
  });

  it("with nothing paid a replace is still a replace: promptpay_changed, and no firstSet", async () => {
    const tripId = await laterTrip();
    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
    expect(await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: OTHER_PHONE })).toEqual({ effectiveAt: null });
    expect(history("promptpay_changed")).toHaveLength(1);
  });

  it("has no remove path: no mutation clears a Trip account, and an empty or 'later' choice is refused", async () => {
    const mutationsOf = (module: object) =>
      Object.entries(module)
        .filter(([, value]) => value !== null && typeof value === "object" && typeof (value as { execute?: unknown }).execute === "function")
        .map(([name]) => name)
        .toSorted();
    expect(mutationsOf(poolWallets)).toEqual([
      "acceptMoneyHolder",
      "cancelMoneyHolderRequest",
      "cancelReceivingAccountChange",
      "changeReceivingAccount",
      "declineMoneyHolderRequest",
      "proposeMoneyHolder",
    ]);
    expect(mutationsOf(tripAccount)).toEqual([]);

    const tripId = await tripWith({ promptPayId: PHONE });
    for (const sent of [{}, { promptPayId: "" }, { tripAccount: "later" }, { tripAccount: "none" }, { receivingMethod: "none" }, { promptPayId: NOT_SET }, { promptPayId: "removed" }]) {
      await expect(changeReceivingAccount.execute(fresh(ton()), { tripId, ...sent })).rejects.toBeInstanceOf(InvalidInputError);
    }
    expect(await inUse(tripId)).toBe(PHONE);
  });
});

describe("rule 4: a Trip with no Trip account cannot start a Collection", () => {
  it("createCollection is refused on the server, for the Trip creator too, and there is no form to open", async () => {
    const tripId = await laterTrip();
    expect(await issuesOf(createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-01-15" }))).toEqual([{ path: "trip", code: "no_account" }]);
    expect(fake.tables("collections")).toEqual([]);
    expect(await getNewCollectionFor(ton(), tripId)).toBeNull();

    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
    expect(await getNewCollectionFor(ton(), tripId)).not.toBeNull();
    await collectionOf(tripId);
    expect(fake.tables("collections")).toHaveLength(1);
  });

  it("Create Trip with 'later' and planned Collections is refused, writing nothing", async () => {
    const planned = { collections: [{ amount: "500", dueDate: "2027-01-15" }] };
    expect(await issuesOf(createTrip.execute(ton(), { ...NEW_TRIP, tripAccount: "later", ...planned }))).toEqual([{ path: "collections", code: "no_account" }]);
    for (const table of ["trips", "members", "pool_wallets", "collections"]) expect(fake.tables(table)).toEqual([]);
  });
});

describe("rule 5: with 'someone else / decide later' the Trip creator holds the role until another Member accepts", () => {
  it("the Trip is made with the creator as Money holder and no Trip account, nobody asked", async () => {
    const tripId = await laterTrip();
    expect(wallet()).toMatchObject({ tripId, moneyHolderMemberId: memberIdOf("ต้น"), promptPayId: NOT_SET });
    expect(wallet().pendingHolderMemberId ?? null).toBeNull();
    for (const key of NEW_COLUMNS) expect(wallet()[key] ?? null).toBeNull();
    expect(await getTripAccountFor(fresh(ton()), tripId)).toEqual({ method: null });
  });

  it("asking a Member changes nothing; declining or cancelling leaves the creator holding it, still with no account", async () => {
    const tripId = await laterTrip();
    const praeId = memberIdOf("แพร");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: praeId });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: memberIdOf("ต้น"), pendingHolderMemberId: praeId, promptPayId: NOT_SET });
    await declineMoneyHolderRequest.execute(prae(), { tripId });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: memberIdOf("ต้น"), pendingHolderMemberId: null, promptPayId: NOT_SET });
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: praeId });
    await cancelMoneyHolderRequest.execute(ton(), { tripId });
    expect(wallet()).toMatchObject({ moneyHolderMemberId: memberIdOf("ต้น"), pendingHolderMemberId: null, promptPayId: NOT_SET });
  });

  it("accepting needs an account: none, 'later' or a missing Personal account is refused and the role does not move", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    for (const sent of [{}, { tripAccount: "later" }, { promptPayId: "" }]) {
      await expect(acceptMoneyHolder.execute(fresh(prae()), { tripId, ...sent })).rejects.toBeInstanceOf(InvalidInputError);
    }
    expect(await issuesOf(acceptMoneyHolder.execute(fresh(prae()), { tripId, tripAccount: "personal" }))).toEqual([{ path: "tripAccount", code: "no_personal" }]);
    expect(wallet()).toMatchObject({ moneyHolderMemberId: memberIdOf("ต้น"), pendingHolderMemberId: memberIdOf("แพร"), promptPayId: NOT_SET });
    // Nobody takes the role for someone else, and nobody who wasn't asked.
    await expect(acceptMoneyHolder.execute(fresh(ton()), { tripId, promptPayId: PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(acceptMoneyHolder.execute(fresh(guy()), { tripId, promptPayId: PHONE })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("the role and the Trip account move in one write when the asked Member accepts", async () => {
    const tripId = await laterTrip();
    const praeId = memberIdOf("แพร");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: praeId });
    const writes: Record<string, unknown>[] = [];
    const db = new Proxy(fake.db, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver) as (...a: unknown[]) => Promise<unknown>;
        if (prop !== "updateRow") return value;
        return (args: { tableId: string; data: Record<string, unknown> }) => {
          if (args.tableId === "pool_wallets") writes.push(args.data);
          return value.call(target, args);
        };
      },
    });
    await acceptMoneyHolder.execute({ ...fresh(prae()), db }, { tripId, ...BANK });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ moneyHolderMemberId: praeId, promptPayId: IS_BANK, receivingMethod: "bank", pendingHolderMemberId: null });
    expect(await inUse(tripId)).toBe(BANK.bankAccountNumber);
    expect(await getNewCollectionFor(ton(), tripId)).not.toBeNull();
  });
});

describe("rule 6: while there is no Trip account, no surface shows a stale or placeholder number", () => {
  /** A Trip with a Collection whose account is then not set, with stale values left in every other column. */
  async function noAccountWithLeftovers() {
    const tripId = await tripWith({ promptPayId: PHONE });
    const collectionId = await collectionOf(tripId);
    Object.assign(wallet(), { promptPayId: NOT_SET, receivingMethod: "bank", bankCode: "004", bankAccountNumber: BANK.bankAccountNumber, bankAccountName: BANK.bankAccountName, pendingPromptPayId: OTHER_PHONE });
    return { tripId, collectionId };
  }

  it("Pay is its own state with no QR and no number; the show / copy read and a Slip are refused", async () => {
    const { tripId, collectionId } = await noAccountWithLeftovers();
    // Who is reading and the Trip creator's name, for the words on the screen: nothing of an account.
    for (const ctx of [guy(), prae()]) expect(await getPayFor(ctx, tripId, collectionId)).toEqual({ state: "no_account", isCreator: false, creatorName: "ต้น" });
    expect(await getPayFor(ton(), tripId, collectionId)).toEqual({ state: "no_account", isCreator: true, creatorName: "ต้น" });
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toBeNull();
    expect(await issuesOf(send(guy(), { tripId, collectionId, image: await slipImage("REF0860") }))).toEqual([{ path: "slip", code: "no_account" }]);
    expect(fake.tables("slips")).toEqual([]);
    expect(fake.tables("payments")).toEqual([]);
  });

  it("the Money holder's own screens, the notices' facts and the data export carry nothing of an account", async () => {
    const { tripId } = await noAccountWithLeftovers();
    const seen = {
      effective: await getEffectiveReceivingAccount(fake.db, tripId),
      mine: await getTripAccountFor(fresh(ton()), tripId),
      promptPay: await getReceivingAccountFor(fresh(ton()), tripId),
      waiting: await getWaitingReceivingAccountFor(ton(), tripId),
      notice: await receivingAccountNoticeFacts(fake.db, tripId).then((facts) => facts && { last4: facts.last4, waiting: facts.waiting }),
      exported: (await getMyDataFor(ton()))!.trips,
    };
    expect(seen).toMatchObject({ effective: { account: null }, mine: { method: null }, promptPay: null, waiting: null, notice: { last4: null, waiting: null } });
    expect(seen.exported[0]).not.toHaveProperty("receivingPromptPayId");
    expect(seen.exported[0]).not.toHaveProperty("receivingBankAccount");
    // Whole values and key names only: a row ID is random and may hold any four digits.
    expect(JSON.stringify(seen)).not.toMatch(/812345678|898765432|1234567890|บุญมา|xxx-|bankCode|shortName|"last4":"/);
  });

  it("the Settlement gives a payer into the Pool wallet no QR and no account details", async () => {
    const tripId = await laterTrip();
    await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const view = (await getSettlementFor(guy(), tripId)) as SettlementView;
    const toPool = view.transfers.filter((t) => t.to.kind === "pool");
    expect(toPool).toHaveLength(2);
    expect(view.transfers.filter((t) => t.qr)).toEqual([]);
    expect(await tripBankAccountInSettlementOf(guy(), tripId)).toBeNull();
    expect(await revealTripAccountInSettlement(guy(), tripId)).toBeNull();
  });
});

describe("the Trip home while there is no Trip account", () => {
  it("says so to every Member, names the Trip creator, and offers nobody a new Collection", async () => {
    const tripId = await laterTrip();
    for (const ctx of [ton(), prae(), guy()]) {
      const home = (await getTripHomeFor(ctx, tripId))!;
      expect(home.noTripAccount).toEqual({ creatorName: "ต้น", askedName: null, locked: false });
      // The Trip creator too: the server would refuse the Collection (rule 4), so the home offers none.
      expect(home.viewer.canCreateCollection).toBe(false);
      expect(home.collections).toEqual([]);
    }
  });

  it("names the Member who was asked while they have not answered, and nobody once they decline", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    for (const ctx of [ton(), prae(), guy()]) expect((await getTripHomeFor(ctx, tripId))!.noTripAccount).toEqual({ creatorName: "ต้น", askedName: "แพร", locked: false });
    await declineMoneyHolderRequest.execute(prae(), { tripId });
    expect((await getTripHomeFor(guy(), tripId))!.noTripAccount).toEqual({ creatorName: "ต้น", askedName: null, locked: false });
  });

  it("is locked with the Trip creator once money has moved through the Pool wallet", async () => {
    const tripId = await laterTrip();
    vi.spyOn(poolWallets.moneyHolderLock, "hasMoneyMoved").mockResolvedValue(true);
    for (const ctx of [ton(), prae()]) expect((await getTripHomeFor(ctx, tripId))!.noTripAccount).toEqual({ creatorName: "ต้น", askedName: null, locked: true });
  });

  it("is over once a Trip account is set, by the Trip creator or by the Member who accepts", async () => {
    const mine = await laterTrip();
    await changeReceivingAccount.execute(fresh(ton()), { tripId: mine, promptPayId: PHONE });
    const home = (await getTripHomeFor(ton(), mine))!;
    expect(home.noTripAccount).toBeNull();
    expect(home.viewer.canCreateCollection).toBe(true);

    resetSlipTrip();
    const theirs = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId: theirs, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(fresh(prae()), { tripId: theirs, promptPayId: OTHER_PHONE });
    for (const ctx of [ton(), prae(), guy()]) expect((await getTripHomeFor(ctx, theirs))!.noTripAccount).toBeNull();
    expect((await getTripHomeFor(guy(), theirs))!.moneyHolderName).toBe("แพร");
  });

  it("a Trip made with an account never shows it, and an archived Trip with none has nothing left to choose", async () => {
    const withAccount = await tripWith({ promptPayId: PHONE });
    expect((await getTripHomeFor(guy(), withAccount))!.noTripAccount).toBeNull();

    resetSlipTrip();
    const tripId = await laterTrip();
    await archiveTrip.execute(ton(), { tripId });
    expect((await getTripHomeFor(ton(), tripId))!.noTripAccount).toBeNull();
  });

  it("carries nothing of an account, whatever is left in the other columns (an AI app's tool returns this view)", async () => {
    const tripId = await laterTrip();
    Object.assign(wallet(), { receivingMethod: "bank", bankCode: "004", bankAccountNumber: BANK.bankAccountNumber, bankAccountName: BANK.bankAccountName, pendingPromptPayId: OTHER_PHONE });
    for (const ctx of [ton(), guy()]) {
      const all = JSON.stringify(await getTripHomeFor(ctx, tripId));
      expect(all).not.toMatch(/1234567890|898765432|บุญมา|not-set|bankCode|bankAccount|promptPay|last4/);
    }
  });
});

describe("a Trip account that is a bank account (ADR 0008 sections 1 and 7)", () => {
  it("Pay carries the bank, the last 4 digits and the shortened name: no QR, no whole number, no full name", async () => {
    const tripId = await tripWith(BANK);
    const collectionId = await collectionOf(tripId);
    expect(wallet()).toMatchObject({ promptPayId: IS_BANK, receivingMethod: "bank", bankCode: "004" });
    const view = await getPayFor(guy(), tripId, collectionId);
    expect(view).toEqual({
      state: "owes_bank",
      satang: 50_000,
      holder: { displayName: "ต้น", account: MASKED_BANK },
      collection: { number: 1, name: null, dueDate: "2027-01-15" },
      isEarly: expect.any(Boolean),
    });
    expect(JSON.stringify(view)).not.toMatch(WHOLE_BANK);
    expect(await getTripAccountFor(fresh(ton()), tripId)).toMatchObject({ method: { kind: "bank", account: MASKED_BANK } });
    // The PromptPay-only read of the change screen has nothing to say about a bank account.
    expect(await getReceivingAccountFor(fresh(ton()), tripId)).toBeNull();
  });

  it("the show / copy read gives the whole number and name only to a Member who still owes, right now", async () => {
    const tripId = await tripWith(BANK);
    const collectionId = await collectionOf(tripId);
    const whole = { kind: "bank", number: BANK.bankAccountNumber, name: BANK.bankAccountName };
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toEqual(whole);
    for (const ctx of [stranger(), as(null)]) expect(await revealTripAccountForCollection(ctx, tripId, collectionId)).toBeNull();
    expect(await revealTripAccountForCollection(guy(), tripId, "nosuchcollection")).toBeNull();

    // While a new Money holder is asked, nobody knows whose account to pay.
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toBeNull();
    await cancelMoneyHolderRequest.execute(ton(), { tripId });
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toEqual(whole);

    // Paid in full: nothing owed, nothing shown.
    await recordPayment.execute(ton(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "500", receivedDate: "2026-12-01", method: "cash" });
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toBeNull();
    // An archived Trip takes no payment.
    expect(await revealTripAccountForCollection(prae(), tripId, collectionId)).toEqual(whole);
    await archiveTrip.execute(ton(), { tripId });
    expect(await revealTripAccountForCollection(prae(), tripId, collectionId)).toBeNull();
  });

  it("a bank Trip account has no part-pay QR: refused, and nothing of the account leaves (SUC-105)", async () => {
    const tripId = await tripWith(BANK);
    const collectionId = await collectionOf(tripId);
    const refusal = await getPartPayQrFor(guy(), tripId, collectionId, 10_000);
    expect(refusal).toEqual({ ok: false, reason: "refused" });
    expect(JSON.stringify(refusal)).not.toMatch(/payload|1234567890|บุญมา/);
  });

  it("a PromptPay Trip account is never handed out by the show / copy read: it is paid by its QR", async () => {
    const tripId = await tripWith({ promptPayId: PHONE });
    const collectionId = await collectionOf(tripId);
    expect(await revealTripAccountForCollection(guy(), tripId, collectionId)).toBeNull();
  });

  it("the same bank account again is refused as `same`; replacing it with a PromptPay ID clears the bank fields", async () => {
    const tripId = await tripWith(BANK);
    expect(await issuesOf(changeReceivingAccount.execute(fresh(ton()), { tripId, ...BANK }))).toEqual([{ path: "bankAccountNumber", code: "same" }]);
    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
    expect(wallet()).toMatchObject({ promptPayId: PHONE, receivingMethod: "promptpay", bankCode: null, bankAccountNumber: null, bankAccountName: null });
    expect(await inUse(tripId)).toBe(PHONE);
  });

  it("a replacing bank account waits its 12 hours in its own columns, then takes effect once; history keeps masked values only", async () => {
    const tripId = await tripWith({ promptPayId: PHONE });
    const collectionId = await collectionOf(tripId);
    someSlip(tripId);
    const due = new Date(Date.now() + TRIP_ACCOUNT_DELAY_MS).toISOString();
    expect(await changeReceivingAccount.execute(fresh(ton()), { tripId, ...BANK })).toEqual({ effectiveAt: due });
    expect(wallet()).toMatchObject({ promptPayId: PHONE, pendingReceivingMethod: "bank", pendingBankCode: "004" });
    expect(qrPays(await getPayFor(prae(), tripId, collectionId))).toMatchObject({ ok: true, id: { value: PHONE } });
    expect(await revealTripAccountForCollection(prae(), tripId, collectionId)).toBeNull();
    expect(await getWaitingReceivingAccountFor(guy(), tripId)).toMatchObject({ last4: "7890", oldLast4: "5678" });
    // The waiting one again is still `same`.
    expect(await issuesOf(changeReceivingAccount.execute(fresh(ton()), { tripId, ...BANK }))).toEqual([{ path: "bankAccountNumber", code: "same" }]);

    later(TRIP_ACCOUNT_DELAY_MS + 1);
    expect(await getPayFor(prae(), tripId, collectionId)).toMatchObject({ state: "owes_bank", holder: { account: MASKED_BANK } });
    expect(wallet()).toMatchObject({ promptPayId: IS_BANK, receivingMethod: "bank", pendingReceivingMethod: null, pendingBankCode: null, pendingBankAccountNumber: null, pendingBankAccountName: null, pendingPromptPayEffectiveAt: null });
    expect(history("promptpay_changed").map((c) => String(c.fields))).toEqual([expect.stringMatching(/xxx-xxx-5678.*bank:004 xxxx-7890/)]);
    expect(JSON.stringify(fake.tables("change_history"))).not.toMatch(/1234567890|บุญมา/);
  });

  it("the Settlement view carries nothing of it; its payer reads the masked details and the whole number through their own gate", async () => {
    at("2026-12-01T03:00:00.000Z");
    const tripId = await tripWith(BANK);
    await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    // Before the Settlement starts there is nothing to pay yet.
    expect(await tripBankAccountInSettlementOf(guy(), tripId)).toBeNull();
    expect(await revealTripAccountInSettlement(guy(), tripId)).toBeNull();
    await startSettlement.execute(ton(), { tripId });

    for (const ctx of [guy(), prae(), ton()]) {
      const view = (await getSettlementFor(ctx, tripId)) as SettlementView;
      expect(view.transfers.filter((t) => t.qr)).toEqual([]);
      expect(JSON.stringify(view)).not.toMatch(/1234567890|บุญมา|bankCode|last4|shortName/);
    }
    const whole = { kind: "bank", number: BANK.bankAccountNumber, name: BANK.bankAccountName };
    for (const payer of [guy(), prae()]) {
      expect(await tripBankAccountInSettlementOf(payer, tripId)).toEqual(MASKED_BANK);
      expect(await revealTripAccountInSettlement(payer, tripId)).toEqual(whole);
    }
    // The Money holder receives: no transfer of theirs goes into the Pool wallet. Nor an outsider's.
    for (const ctx of [ton(), stranger(), as(null)]) {
      expect(await tripBankAccountInSettlementOf(ctx, tripId)).toBeNull();
      expect(await revealTripAccountInSettlement(ctx, tripId)).toBeNull();
    }
    await archiveTrip.execute(ton(), { tripId });
    expect(await tripBankAccountInSettlementOf(guy(), tripId)).toBeNull();
    expect(await revealTripAccountInSettlement(guy(), tripId)).toBeNull();
  });

  it("the Money holder's own data export has it in full; nobody else's export has any of it", async () => {
    await tripWith(BANK);
    const mine = (await getMyDataFor(ton()))!.trips[0]!;
    expect(mine.receivingBankAccount).toEqual({ bankCode: "004", accountNumber: BANK.bankAccountNumber, accountName: BANK.bankAccountName });
    expect(mine).not.toHaveProperty("receivingPromptPayId");
    const theirs = await getMyDataFor(guy());
    expect(theirs!.trips).toHaveLength(1);
    expect(JSON.stringify(theirs)).not.toMatch(/1234567890|บุญมา|receivingBankAccount|bankCode/);
  });
});

describe.each([
  ["plain", false],
  ["encrypted", true],
])("a Trip saved before SUC-86 (%s row, none of the new columns) reads exactly as before", (_, withKey) => {
  /** What every reader of the Trip account says. */
  async function everyRead(tripId: string, collectionId: string) {
    return {
      pay: await getPayFor(guy(), tripId, collectionId),
      effective: await getEffectiveReceivingAccount(fake.db, tripId),
      holder: await getReceivingAccountFor(fresh(ton()), tripId),
      tripAccount: await getTripAccountFor(fresh(ton()), tripId),
      waits: await receivingAccountChangeWaitsFor(fresh(ton()), tripId),
      newCollection: await getNewCollectionFor(ton(), tripId),
      notice: await receivingAccountNoticeFacts(fake.db, tripId).then((facts) => facts?.last4),
      exported: (await getMyDataFor(ton()))!.trips[0]!.receivingPromptPayId,
    };
  }

  it("every read gives what it gave, and a replace is a replace", async () => {
    if (withKey) vi.stubEnv("PROMPTPAY_KEY", randomBytes(32).toString("hex"));
    // What every form sent before SUC-86: a PromptPay ID and no choice.
    const tripId = await tripWith({ promptPayId: PHONE });
    const collectionId = await collectionOf(tripId);
    const withNewColumns = await everyRead(tripId, collectionId);
    for (const key of NEW_COLUMNS) delete wallet()[key];
    expect(Object.keys(wallet()).filter((key) => NEW_COLUMNS.includes(key))).toEqual([]);

    const read = await everyRead(tripId, collectionId);
    expect(read).toEqual(withNewColumns);
    expect(read).toMatchObject({
      pay: { state: "owes", satang: 50_000, holder: { displayName: "ต้น", maskedPromptPayId: "xxx-xxx-5678" } },
      effective: { account: { kind: "promptpay", id: { kind: "phone", value: PHONE } } },
      holder: { kind: "phone", masked: "xxx-xxx-5678", last4: "5678" },
      waits: false,
      notice: "5678",
      exported: PHONE,
    });
    expect(read.newCollection).not.toBeNull();
    expect(qrPays(read.pay)).toMatchObject({ ok: true, id: { value: PHONE } });

    expect(await issuesOf(changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: "081-234-5678" }))).toEqual([{ path: "promptPayId", code: "same" }]);
    someSlip(tripId);
    const due = new Date(Date.now() + TRIP_ACCOUNT_DELAY_MS).toISOString();
    expect(await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: OTHER_PHONE })).toEqual({ effectiveAt: due });
    expect(await inUse(tripId)).toBe(PHONE);
    expect(history("promptpay_change_requested")).toHaveLength(1);
    if (withKey) expect(wallet().promptPayId).toMatch(SEALED);
  });
});

describe("the add Pool expense form while there is no Trip account (designer 12322 point 4)", () => {
  it("asks the Trip creator to set the Money holder first, and says so to nobody else", async () => {
    const tripId = await laterTrip();
    expect((await getNewPoolExpenseFor(ton(), tripId))!.askToSetHolder).toBe(true);
    // Only the Trip creator can hand the role over, and only the Trip creator or Money holder gets the form.
    expect(await getNewPoolExpenseFor(prae(), tripId)).toBeNull();
  });

  it("is over once a Trip account is set, by the Trip creator or by the Member who accepts", async () => {
    const mine = await laterTrip();
    await changeReceivingAccount.execute(fresh(ton()), { tripId: mine, promptPayId: PHONE });
    expect((await getNewPoolExpenseFor(ton(), mine))!.askToSetHolder).toBe(false);

    resetSlipTrip();
    const theirs = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId: theirs, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(fresh(prae()), { tripId: theirs, promptPayId: OTHER_PHONE });
    expect((await getNewPoolExpenseFor(prae(), theirs))!.askToSetHolder).toBe(false);
    expect((await getNewPoolExpenseFor(ton(), theirs))!.askToSetHolder).toBe(false);
  });

  it("a Trip made with an account never asks", async () => {
    const tripId = await tripWith({ promptPayId: PHONE });
    expect((await getNewPoolExpenseFor(ton(), tripId))!.askToSetHolder).toBe(false);
  });
});

// Security review of #287 (LOW 1, 3 and 4).
describe("security LOW 1: a first set is written only while the Trip account is still not set", () => {
  it("two first sets racing: the one that lost is a replace, and waits once anything was paid", async () => {
    const tripId = await laterTrip();
    const open = fake.db.createTransaction.bind(fake.db);
    let raced = false;
    // The first set has read the wallet as "not set" and is about to write it. Meanwhile the other first
    // set lands, and a payer pays into it.
    vi.spyOn(fake.db, "createTransaction").mockImplementation(async () => {
      if (!raced) {
        raced = true;
        await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE });
        someSlip(tripId);
      }
      return open();
    });
    const result = await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: OTHER_PHONE });
    expect(result.effectiveAt).not.toBeNull();
    expect(result).not.toHaveProperty("firstSet");
    // The account payers were sent to stays in use; the loser waits its 12 hours.
    expect(await inUse(tripId)).toBe(PHONE);
    // Created with none (after: null), then one first set that took: the loser left no second one.
    expect(history("promptpay_set").filter((c) => String(c.fields).includes("xxx-"))).toHaveLength(1);
    expect(history("promptpay_change_requested")).toHaveLength(1);
  });
});

describe("security LOW 3: a transfer into the Pool wallet has a PromptPay only when the Trip account is one", () => {
  const poolTransfers = async (tripId: string) => {
    await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    return ((await getSettlementFor(guy(), tripId)) as SettlementView).transfers.filter((t) => t.to.kind === "pool");
  };

  it("false with no Trip account and with a bank account, true with a PromptPay ID", async () => {
    const none = await poolTransfers(await laterTrip());
    expect(none.length).toBeGreaterThan(0);
    expect(none.map((t) => t.receiverHasPromptPay)).toEqual(none.map(() => false));

    resetSlipTrip();
    const bank = await poolTransfers(await tripWith(BANK));
    expect(bank.map((t) => t.receiverHasPromptPay)).toEqual(bank.map(() => false));

    resetSlipTrip();
    const promptPay = await poolTransfers(await tripWith({ promptPayId: PHONE }));
    expect(promptPay.map((t) => t.receiverHasPromptPay)).toEqual(promptPay.map(() => true));
  });
});

describe("security LOW 4: a Member who has left is not the Money holder for the Trip account", () => {
  it("can't set or change it, and has no Trip account screen", async () => {
    const tripId = await laterTrip();
    fake.tables("members").find((m) => m.$id === memberIdOf("ต้น"))!.leftAt = new Date().toISOString();
    await expect(changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await getTripAccountFor(fresh(ton()), tripId)).toBeNull();
    expect(wallet().promptPayId).toBe(NOT_SET);
  });
});

describe("the lock cancels a waiting Money holder request (SUC-86, PM's rule)", () => {
  const spend = (tripId: string) =>
    recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });

  it("the first money through the Pool wallet cancels it, with one Change history row, and sends nothing to LINE", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    expect(wallet().pendingHolderMemberId).toBe(memberIdOf("แพร"));
    const sent = vi.spyOn(globalThis, "fetch");
    await spend(tripId);
    expect(wallet().pendingHolderMemberId).toBeNull();
    const rows = history("holder_request_cancelled");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tripId, targetId: memberIdOf("แพร"), memberId: memberIdOf("แพร") });
    expect(sent).not.toHaveBeenCalled();
  });

  it("accepting after the lock is refused, even from a page opened before", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await spend(tripId);
    await expect(acceptMoneyHolder.execute(fresh(prae()), { tripId, promptPayId: OTHER_PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    expect(wallet().moneyHolderMemberId).toBe(memberIdOf("ต้น"));
    expect(wallet().promptPayId).toBe(NOT_SET);
  });

  it("the asked Member sees on their next visit that it was cancelled, and who stays Money holder; nobody else does", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await spend(tripId);
    expect(await poolWallets.getHolderRequestCancelledFor(prae(), tripId)).toEqual({ holder: "ต้น" });
    expect(await poolWallets.getHolderRequestCancelledFor(guy(), tripId)).toBeNull();
    expect(await poolWallets.getHolderRequestCancelledFor(ton(), tripId)).toBeNull();
    expect(await poolWallets.getHolderRequestCancelledFor(prae(), tripId, Date.now() + 25 * 60 * 60_000)).toBeNull();
  });

  it("a payment the Money holder records cancels it too, with one row", async () => {
    const tripId = await tripWith({ promptPayId: PHONE });
    const collectionId = await collectionOf(tripId);
    // A request is refused while one waits, so the payment only meets one when it is asked in the gap
    // between the payment's checks and its write: made here, just as the write begins.
    const open = fake.db.createTransaction.bind(fake.db);
    vi.spyOn(fake.db, "createTransaction").mockImplementationOnce(async () => {
      wallet().pendingHolderMemberId = memberIdOf("แพร");
      return open();
    });
    await recordPayment.execute(ton(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "500", receivedDate: "2026-12-01", method: "cash" });
    expect(wallet().pendingHolderMemberId).toBeNull();
    expect(history("holder_request_cancelled")).toEqual([expect.objectContaining({ tripId, targetId: memberIdOf("แพร"), memberId: memberIdOf("แพร") })]);
  });

  it("the Account changed notice says bank for a bank Trip account, and not for a PromptPay one", async () => {
    const tripId = await tripWith({ promptPayId: PHONE });
    await changeReceivingAccount.execute(fresh(ton()), { tripId, ...BANK });
    expect(await poolWallets.getAccountChangedNotice(fake.db, tripId)).toMatchObject({ bank: true });
    await changeReceivingAccount.execute(fresh(ton()), { tripId, promptPayId: OTHER_PHONE });
    expect(await poolWallets.getAccountChangedNotice(fake.db, tripId)).toMatchObject({ bank: false });
  });

  it("writes nothing when no request is waiting", async () => {
    const tripId = await laterTrip();
    await spend(tripId);
    expect(history("holder_request_cancelled")).toHaveLength(0);
  });
});
