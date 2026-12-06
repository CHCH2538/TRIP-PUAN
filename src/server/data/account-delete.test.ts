import { beforeEach, describe, expect, it, vi } from "vitest";
import { openPromptPayId, REMOVED_PROMPTPAY_ID } from "@/server/crypto/promptpay-cipher";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { as, at, fake, GUY, guy, memberIdOf, MINT, mint, PRAE, prae, resetSlipTrip, setup, TON, ton } from "@/test/slip-trip";
import { accountDeletion, deleteAccount, getDeleteBlockersFor } from "./account-delete";
import { setMyPersonalAccount } from "./account-promptpay";
import { listBalancesFor } from "./balance";
import { joinTrip } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getPayFor, recordPayment } from "./payments";
import { recordPoolExpense } from "./pool-expenses";
import { getReceivingAccountFor, proposeMoneyHolder } from "./pool-wallets";
import { FORMER_MEMBER } from "./member-name";
import { maskedAccountOf, tripPromptPayIdOf } from "./receiving-account";
import { TABLES } from "./schema";
import { getSettlementFor, startSettlement, type SettlementView } from "./settlement";
import { createTrip } from "./trips";

// SUC-54 delete my account. ต้น created the Trip, แพร holds the money, กาย and มิ้นท์ are Members, น้อง is
// name-only; one ฿10,000 Collection (the shared Slip-trip set-up).

const FORMER = FORMER_MEMBER;
const CONFIRM = { confirm: "ลบบัญชี" };
const REAUTH = [{ path: "signIn", code: "reauth" }];
/** Deleting needs a LINE sign-in in the last 10 minutes (SUC-59). */
const fresh = signedInJustNow;

let deletedUsers: string[];

beforeEach(() => {
  resetSlipTrip();
  deletedUsers = [];
  vi.spyOn(accountDeletion, "deleteUser").mockImplementation(async (userId) => void deletedUsers.push(userId));
});

const row = (memberId: string) => fake.tables("members").find((m) => m.$id === memberId);
const trip = () => fake.tables("trips")[0]!;
/** Every row of every table, as text: a LINE user ID found here was not removed. */
const everyTable = () => JSON.stringify(Object.values(TABLES).map((t) => fake.tables(t)));
const balances = async (tripId: string, viewer = prae()) => [...(await listBalancesFor(viewer, tripId))!.balances.entries()];

/** กาย paid ฿4,000, recorded by แพร: money is recorded for him. */
async function guyPaid() {
  const ids = await setup();
  await recordPayment.execute(prae(), { ...ids, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
  return ids;
}

describe("deleteAccount: the gate", () => {
  it("needs a LINE sign-in in the last 10 minutes: refuses one 11 minutes old, or none, with reauth, changing nothing", async () => {
    await setup();
    const before = everyTable();
    const reauthOf = (ctx: MutationContext) => deleteAccount.execute(ctx, CONFIRM).catch((e: unknown) => (e as InvalidInputError).issues);
    expect(await reauthOf(guy())).toEqual(REAUTH);
    const signedIn = fresh(guy());
    at(new Date(Date.now() + 11 * 60_000).toISOString());
    expect(await reauthOf(signedIn)).toEqual(REAUTH);
    expect(everyTable()).toBe(before);
    expect(deletedUsers).toEqual([]);

    const nineMinutesAgo = fresh(guy());
    at(new Date(Date.now() + 9 * 60_000).toISOString());
    await deleteAccount.execute(nineMinutesAgo, CONFIRM);
    expect(deletedUsers).toEqual([GUY]);
  });

  it("checks the sign-in again just before writing", async () => {
    await setup();
    const before = everyTable();
    const signedIn = fresh(guy());
    // The first read after `authorize` checked the sign-in: 11 minutes pass before `run` checks it again.
    const listRows = fake.db.listRows.bind(fake.db);
    vi.spyOn(fake.db, "listRows").mockImplementationOnce(async (args) => {
      at(new Date(Date.now() + 11 * 60_000).toISOString());
      return listRows(args as never);
    });
    const error = await deleteAccount.execute(signedIn, CONFIRM).catch((e: unknown) => e);
    expect((error as InvalidInputError).issues).toEqual(REAUTH);
    expect(everyTable()).toBe(before);
    expect(deletedUsers).toEqual([]);
  });

  it("needs the typed phrase, in either language", async () => {
    await setup();
    const error = await deleteAccount.execute(fresh(guy()), { confirm: "ลบ" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidInputError);
    expect((error as InvalidInputError).issues).toEqual([expect.objectContaining({ path: "confirm" })]);
    await expect(deleteAccount.execute(fresh(guy()), {})).rejects.toBeInstanceOf(InvalidInputError);

    await deleteAccount.execute(fresh(guy()), { confirm: "  Delete   MY account " });
    expect(deletedUsers).toEqual([GUY]);
  });

  it("refuses anyone signed out", async () => {
    await expect(deleteAccount.execute(as(null), CONFIRM)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("blockers: a Trip that isn't Closed still needs its Trip creator and Money holder", () => {
  it("names the Trip and the role, and the delete is refused until it is Closed", async () => {
    const { tripId } = await setup();
    expect(await getDeleteBlockersFor(ton())).toEqual([{ tripId, tripName: "ญี่ปุ่น", role: "creator", todo: "closeLater" }]);
    expect(await getDeleteBlockersFor(prae())).toEqual([{ tripId, tripName: "ญี่ปุ่น", role: "holder", todo: "handOver" }]);
    expect(await getDeleteBlockersFor(guy())).toEqual([]);
    expect(await getDeleteBlockersFor(as(null))).toBeNull();

    const before = everyTable();
    await expect(deleteAccount.execute(fresh(ton()), CONFIRM)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteAccount.execute(fresh(prae()), CONFIRM)).rejects.toBeInstanceOf(ForbiddenError);
    expect(everyTable()).toBe(before);
    expect(deletedUsers).toEqual([]);
  });

  it("says both when the Trip creator also holds the money, and an archived Trip still blocks", async () => {
    const { tripId } = await setup();
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    trip().archivedAt = "2026-12-03T00:00:00.000Z";
    expect(await getDeleteBlockersFor(ton())).toEqual([{ tripId, tripName: "ญี่ปุ่น", role: "both", todo: "unarchive" }]);
  });

  it("always gives a way out: what to do depends on the archive, the phase and whether money moved", async () => {
    await guyPaid();
    const todo = async (ctx: ReturnType<typeof ton>) => (await getDeleteBlockersFor(ctx))!.map((b) => b.todo);
    // Before the Settling phase the Trip creator can't close yet: close later, or delete now.
    expect(await todo(ton())).toEqual(["closeLater"]);
    // Money has moved: the Money holder can no longer change, so only the Trip creator can end it.
    expect(await todo(prae())).toEqual(["askCreator"]);
    // Settling phase: the Trip creator can close it.
    at("2027-04-10T03:00:00.000Z");
    expect(await todo(ton())).toEqual(["close"]);
    // Archived: brought back first (only then does it close), or deleted; the Money holder asks the creator.
    trip().archivedAt = "2027-04-10T00:00:00.000Z";
    expect(await todo(ton())).toEqual(["unarchive"]);
    expect(await todo(prae())).toEqual(["askCreator"]);
  });

  it("lets go once the Trip is Closed", async () => {
    await setup();
    trip().closedAt = "2027-05-01T00:00:00.000Z";
    expect(await getDeleteBlockersFor(ton())).toEqual([]);
    expect(await getDeleteBlockersFor(prae())).toEqual([]);
  });
});

describe("deleteAccount never changes anyone's money", () => {
  it("makes a Member with money recorded a Left member under a neutral name; payments and every Balance stay", async () => {
    const { tripId } = await guyPaid();
    const guyId = memberIdOf("กาย");
    const before = await balances(tripId);
    const payments = JSON.stringify(fake.tables("payments"));

    await deleteAccount.execute(fresh(guy()), CONFIRM);

    expect(row(guyId)).toEqual(expect.objectContaining({ name: FORMER, leftAt: "2026-12-03T03:00:00.000Z" }));
    expect(row(guyId)!.userId).not.toBe(GUY);
    expect(row(guyId)!.userId).not.toBeNull(); // never a Name-only Member someone could claim
    expect(JSON.stringify(fake.tables("payments"))).toBe(payments);
    expect(await balances(tripId)).toEqual(before);
    expect(everyTable()).not.toContain(GUY);
    expect(deletedUsers).toEqual([GUY]);
  });

  it("writes the delete to the Change history with no personal data", async () => {
    const { tripId } = await guyPaid();
    const guyId = memberIdOf("กาย");
    await deleteAccount.execute(fresh(guy()), CONFIRM);

    const written = fake.tables("change_history").filter((c) => c.action === "account_deleted");
    expect(written).toEqual([expect.objectContaining({ tripId, memberId: guyId, memberName: FORMER, targetId: guyId, fields: null, reason: null })]);
    expect(JSON.stringify(written)).not.toContain("กาย");
  });

  it("removes a Member with nothing recorded, as removeMember would, and cancels a Money holder request to them", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: mintId });
    const before = await balances(tripId);

    await deleteAccount.execute(fresh(mint()), CONFIRM);

    expect(row(mintId)).toBeUndefined();
    expect(fake.tables("pool_wallets")[0]!.pendingHolderMemberId ?? null).toBeNull();
    expect(everyTable()).not.toContain(MINT);
    expect(new Map(await balances(tripId))).toEqual(new Map(before.filter(([id]) => id !== mintId)));
  });

  it("removes their own PromptPay", async () => {
    await setup();
    await setMyPersonalAccount.execute(fresh(guy()), { promptPayId: "0811111111" });
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(fake.tables("account_promptpay")).toEqual([]);
  });

  it("ADR 0008 §9: removes their Personal account's bank account, and one still waiting with it", async () => {
    await setup();
    // Obviously fake values only: the repo is public.
    await setMyPersonalAccount.execute(fresh(guy()), { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" });
    Object.assign(fake.tables("account_promptpay")[0]!, {
      pendingReceivingMethod: "promptpay",
      pendingPromptPayId: "0822222222",
      pendingEffectiveAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(fake.tables("account_promptpay")).toEqual([]);
    expect(everyTable()).not.toMatch(/1234567890|บุญมา สมใจ|0822222222/);
  });

  it("keeps a deleted Member from being claimed by the Invite link", async () => {
    const { tripId } = await guyPaid();
    const guyId = memberIdOf("กาย");
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    const token = fake.tables("invites")[0]!.token as string;
    const someone = as({ userId: "U44444444444444444444444444444444", name: "ใครสักคน" });
    await expect(joinTrip.execute(someone, { token, claimMemberId: guyId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(row(guyId)!.name).toBe(FORMER);
    expect(tripId).toBeTruthy();
  });
});

describe("deleteAccount in a Closed Trip", () => {
  it("lets its Money holder go: their PromptPay is blanked, their name replaced where records name them", async () => {
    const { tripId } = await guyPaid();
    const praeId = memberIdOf("แพร");
    fake.tables("slips").push({ $id: "slip1", tripId, memberId: memberIdOf("กาย"), status: "confirmed", decidedByMemberId: praeId, decidedByName: "แพร" });
    trip().closedAt = "2027-05-01T00:00:00.000Z";
    const before = await balances(tripId, ton());

    await deleteAccount.execute(fresh(prae()), CONFIRM);

    expect(fake.tables("pool_wallets")[0]).toEqual(expect.objectContaining({ moneyHolderMemberId: praeId, promptPayId: REMOVED_PROMPTPAY_ID }));
    expect(row(praeId)).toEqual(expect.objectContaining({ name: FORMER }));
    expect(fake.tables("slips")[0]!.decidedByName).toBe(FORMER);
    const byPrae = fake.tables("change_history").filter((c) => c.memberId === praeId);
    expect(byPrae.length).toBeGreaterThan(1);
    for (const change of byPrae) expect(change.memberName).toBe(FORMER);
    expect(everyTable()).not.toContain(PRAE);
    expect(everyTable()).not.toContain("0898765432");
    expect(await balances(tripId, ton())).toEqual(before);
  });

  it("drops a waiting receiving account too (SUC-62): no sealed PromptPay stays behind", async () => {
    await guyPaid();
    const praeId = memberIdOf("แพร");
    Object.assign(fake.tables("pool_wallets")[0]!, {
      pendingPromptPayId: "sealed-waiting-account",
      pendingPromptPayEffectiveAt: "2027-05-02T00:00:00.000Z",
      pendingPromptPayRequestedBy: praeId,
    });
    trip().closedAt = "2027-05-01T00:00:00.000Z";

    await deleteAccount.execute(fresh(prae()), CONFIRM);

    expect(fake.tables("pool_wallets")[0]).toEqual(
      expect.objectContaining({ promptPayId: REMOVED_PROMPTPAY_ID, pendingPromptPayId: null, pendingPromptPayEffectiveAt: null, pendingPromptPayRequestedBy: null }),
    );
    expect(everyTable()).not.toContain("sealed-waiting-account");
  });

  it("blanks a Trip account that is a bank account (SUC-86): no number or name stays behind, in use or waiting", async () => {
    await guyPaid();
    const praeId = memberIdOf("แพร");
    Object.assign(fake.tables("pool_wallets")[0]!, {
      promptPayId: "bank",
      receivingMethod: "bank",
      bankCode: "004",
      bankAccountNumber: "sealed-number-in-use",
      bankAccountName: "sealed-name-in-use",
      pendingReceivingMethod: "bank",
      pendingBankCode: "014",
      pendingBankAccountNumber: "sealed-number-waiting",
      pendingBankAccountName: "sealed-name-waiting",
      pendingPromptPayEffectiveAt: "2027-05-02T00:00:00.000Z",
      pendingPromptPayRequestedBy: praeId,
    });
    trip().closedAt = "2027-05-01T00:00:00.000Z";

    await deleteAccount.execute(fresh(prae()), CONFIRM);

    expect(fake.tables("pool_wallets")[0]).toMatchObject({
      promptPayId: REMOVED_PROMPTPAY_ID,
      receivingMethod: null,
      bankCode: null,
      bankAccountNumber: null,
      bankAccountName: null,
      pendingReceivingMethod: null,
      pendingBankCode: null,
      pendingBankAccountNumber: null,
      pendingBankAccountName: null,
      pendingPromptPayEffectiveAt: null,
    });
    expect(everyTable()).not.toMatch(/sealed-(number|name)/);
  });

  it("lets its Trip creator go: the Trip no longer carries their LINE ID", async () => {
    const { tripId } = await guyPaid();
    const tonId = memberIdOf("ต้น");
    trip().closedAt = "2027-05-01T00:00:00.000Z";
    const before = await balances(tripId);

    await deleteAccount.execute(fresh(ton()), CONFIRM);

    expect(trip().creatorUserId).not.toBe(TON);
    expect(trip().creatorUserId).toBe(row(tonId)!.userId); // still shown as the Trip creator
    expect(row(tonId)).toEqual(expect.objectContaining({ name: FORMER }));
    expect(everyTable()).not.toContain(TON);
    expect(await balances(tripId)).toEqual(before);
  });
});

describe("deleteAccount and Claude connections (SUC-29)", () => {
  it("removes the person's grants with their codes and tokens, and nobody else's", async () => {
    await guyPaid();
    fake.tables("claude_grants").push({ $id: "g-guy", userId: GUY }, { $id: "g-mint", userId: MINT });
    fake.tables("oauth_tokens").push(
      { $id: "t-guy-1", grantId: "g-guy", kind: "access" },
      { $id: "t-guy-2", grantId: "g-guy", kind: "refresh" },
      { $id: "t-mint", grantId: "g-mint", kind: "access" },
    );

    await deleteAccount.execute(fresh(guy()), CONFIRM);

    expect(fake.tables("claude_grants").map((g) => g.$id)).toEqual(["g-mint"]);
    expect(fake.tables("oauth_tokens").map((t) => t.$id)).toEqual(["t-mint"]);
  });
});

describe("REMOVED_PROMPTPAY_ID: a Closed Trip's receiving account once its Money holder deleted their account", () => {
  it("is not digits, and every reader takes it as no account: no ID, no mask, so no QR", async () => {
    expect(REMOVED_PROMPTPAY_ID).not.toMatch(/\d/);
    expect(tripPromptPayIdOf(REMOVED_PROMPTPAY_ID)).toBeNull();
    expect(maskedAccountOf(REMOVED_PROMPTPAY_ID)).toBeNull();
    expect(tripPromptPayIdOf("0898765432")).toEqual(expect.objectContaining({ value: "0898765432" }));
    // SUC-53's cipher passes it through, neither opening nor sealing it.
    expect(openPromptPayId("pool_wallets.promptPayId", REMOVED_PROMPTPAY_ID)).toBe(REMOVED_PROMPTPAY_ID);
  });

  it("shows the Money holder's change screen in its no-receiving-account state (pool-wallets)", async () => {
    const { tripId } = await setup();
    expect(await getReceivingAccountFor(prae(), tripId)).not.toBeNull();
    fake.tables("pool_wallets")[0]!.promptPayId = REMOVED_PROMPTPAY_ID;
    expect(await getReceivingAccountFor(prae(), tripId)).toBeNull();
  });

  it("never gives a Pay QR for it (payments): a Closed Trip ends first, and an open one has no QR to give", async () => {
    const { tripId, collectionId } = await setup();
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual(expect.objectContaining({ state: "owes", payload: expect.any(String) }));
    fake.tables("pool_wallets")[0]!.promptPayId = REMOVED_PROMPTPAY_ID;
    // SUC-86: an account that isn't there is its own state, with no QR and no number in it.
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "no_account", isCreator: false, creatorName: expect.any(String) });
    trip().closedAt = "2027-05-01T00:00:00.000Z";
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "trip_ended" });
  });

  it("never gives a Settlement QR into the Pool wallet for it (settlement)", async () => {
    // Everyone paid ฿100 and the Pool spent ฿900: a Shortfall แพร covered, so ต้น pays the Pool ฿80.
    const ids = await setup();
    const { tripId } = ids;
    for (const name of ["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"]) {
      await recordPayment.execute(prae(), { ...ids, memberId: memberIdOf(name), amount: "100", receivedDate: "2026-12-02", method: "cash" });
    }
    await recordPoolExpense.execute(prae(), { tripId, title: "ข้าว", amount: "900", spentOn: "2026-12-03", categoryId: "food", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const toPool = async () => ((await getSettlementFor(ton(), tripId)) as SettlementView).transfers.find((t) => t.to.kind === "pool" && t.from.kind === "member" && t.from.isMe)!;
    expect((await toPool()).qr).toBeDefined();

    fake.tables("pool_wallets")[0]!.promptPayId = REMOVED_PROMPTPAY_ID;
    expect((await toPool()).qr).toBeUndefined();
  });
});

describe("deleteAccount: what else goes, and what survives a cut-off", () => {
  it("deletes the claims the person made, and nobody else's", async () => {
    await setup();
    fake.tables("claims").push(
      { $id: "c-guy", tripId: "elsewhere", memberId: "m1", userId: GUY, name: "กาย", status: "pending" },
      { $id: "c-mint", tripId: "elsewhere", memberId: "m2", userId: MINT, name: "มิ้นท์", status: "pending" },
    );
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(fake.tables("claims").map((c) => c.$id)).toEqual(["c-mint"]);
  });

  it("deletes a sign-in of theirs still waiting for 'continue as', and nobody else's", async () => {
    await setup();
    fake.tables("pending_sign_ins").push(
      { $id: "p-guy", lineUserId: GUY, displayName: "กาย", pictureUrl: "https://example.test/guy.jpg", returnTo: "/" },
      { $id: "p-mint", lineUserId: MINT, displayName: "มิ้นท์", pictureUrl: null, returnTo: "/" },
    );
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(fake.tables("pending_sign_ins").map((p) => p.$id)).toEqual(["p-mint"]);
  });

  it("deletes the fresh sign-ins that hold their LINE user ID (SUC-59), and nobody else's", async () => {
    await setup();
    fake.tables("fresh_sessions").push({ $id: "f-guy", userId: GUY }, { $id: "f-guy-2", userId: GUY }, { $id: "f-mint", userId: MINT });
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(fake.tables("fresh_sessions").map((f) => f.$id)).toEqual(["f-mint"]);
  });

  it("gives each Trip its own stand-in ID, so their rows in different Trips can't be linked", async () => {
    const { tripId } = await guyPaid();
    const { tripId: ownTripId } = await createTrip.execute(guy(), {
      details: { name: "เขาใหญ่", destination: "Khao Yai", startDate: "2027-02-01", endDate: "2027-02-02" },
      look: { code: "KYI", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    fake.tables("trips").find((t) => t.$id === ownTripId)!.closedAt = "2027-03-01T00:00:00.000Z";

    await deleteAccount.execute(fresh(guy()), CONFIRM);

    const standIn = (id: string) => fake.tables("members").find((m) => m.tripId === id && m.name === FORMER)!.userId;
    expect(standIn(tripId)).not.toBe(standIn(ownTripId));
    expect(fake.tables("trips").find((t) => t.$id === ownTripId)!.creatorUserId).toBe(standIn(ownTripId));
  });

  it("keeps the Appwrite account when a step fails part way, so trying again finishes the delete", async () => {
    await guyPaid();
    const failing = vi.spyOn(fake.db, "createTransaction").mockRejectedValueOnce(Object.assign(new Error("boom"), { code: 500 }));
    await expect(deleteAccount.execute(fresh(guy()), CONFIRM)).rejects.toThrow("boom");
    expect(deletedUsers).toEqual([]);
    expect(fake.tables("members").some((m) => m.userId === GUY)).toBe(true); // still linked: found again next time

    failing.mockRestore();
    await deleteAccount.execute(fresh(guy()), CONFIRM);
    expect(deletedUsers).toEqual([GUY]);
    expect(everyTable()).not.toContain(GUY);
  });
});
