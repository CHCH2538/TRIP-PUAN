import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { fake, guy, memberIdOf, prae, resetSlipTrip, setup, ton } from "@/test/slip-trip";
import { accountDeletion, deleteAccount } from "./account-delete";
import { approveAdvance, getAdvanceFor, recordAdvance } from "./advances";
import { getBalanceFor, listBalancesFor } from "./balance";
import { getCollectionFor, listCollectionsFor } from "./collections";
import { FORMER_MEMBER } from "./member-name";
import { bringBackMember, listMembersFor, markMemberLeft } from "./members";
import { InvalidInputError } from "./mutation";
import { recordPayment } from "./payments";
import { getPoolLogFor, getChangeHistoryFor } from "./pool-log";
import { getAccountChangedNotice } from "./pool-wallets";
import { receiptViewOf } from "./receipts";
import { getSettlementFor } from "./settlement";
import { getSlipPageFor } from "./slips";
import { getTripHomeFor } from "./trip-home";

// SUC-54: a deleted account's Member is stored under the FORMER_MEMBER marker and every screen that
// names Members shows the former-member label instead, in the reader's language. ต้น (Trip creator) reads.

/** The reader's language during a page render; the test switches it as getLocale() would. */
const reader = vi.hoisted(() => ({ en: false }));
vi.mock("@/strings/use-strings", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/strings/use-strings")>();
  const { locales } = await import("@/strings");
  return {
    ...real,
    getRequestStrings: () => (reader.en ? locales.en : real.getRequestStrings()),
    getRawRequestStrings: () => (reader.en ? locales.en : real.getRawRequestStrings()),
  };
});

beforeEach(() => {
  resetSlipTrip();
  reader.en = false;
  vi.spyOn(accountDeletion, "deleteUser").mockResolvedValue();
});

/** กาย paid ฿4,000 and deleted his account; then แพร, Money holder, did too once the Trip closed. */
async function tripWithFormerMembers() {
  const ids = await setup();
  const guyId = memberIdOf("กาย");
  const praeId = memberIdOf("แพร");
  await recordPayment.execute(prae(), { ...ids, memberId: guyId, amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
  fake.tables("slips").push({ $id: "slip1", tripId: ids.tripId, memberId: guyId, status: "confirmed", decidedByMemberId: praeId, decidedByName: "แพร" });
  const advance = { tripId: ids.tripId, title: "ค่าแท็กซี่", amount: "500", spentOn: "2026-12-03", categoryId: "transport", note: "", chargedTo: "all" };
  const { expenseId } = await recordAdvance.execute(guy(), advance);
  // แพร waived its Receipt, then approved it: both records keep her name.
  Object.assign(fake.tables("pool_expenses").find((e) => e.$id === expenseId)!, { receiptWaivedAt: "2026-12-03T03:00:00.000Z", receiptWaivedByMemberId: praeId, receiptWaivedByName: "แพร" });
  const { version } = (await getAdvanceFor(prae(), ids.tripId, expenseId))!;
  await approveAdvance.execute(prae(), { tripId: ids.tripId, expenseId, version });
  // แพร changed the receiving account just now: Members see who did, for 7 days.
  fake.tables("change_history").push({ $id: "pp1", $createdAt: new Date().toISOString(), tripId: ids.tripId, memberId: praeId, memberName: "แพร", action: "promptpay_changed", targetId: ids.tripId, fields: null, reason: null });
  await deleteAccount.execute(signedInJustNow(guy()), { confirm: "ลบบัญชี" });
  fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
  await deleteAccount.execute(signedInJustNow(prae()), { confirm: "ลบบัญชี" });
  // A change by someone who later deleted their account while having nothing recorded: their Member
  // row is gone, only the record keeps the marker.
  fake.tables("change_history").push({ $id: "gone1", $createdAt: "2026-12-02T03:00:00.000Z", tripId: ids.tripId, memberId: "gone-member", memberName: FORMER_MEMBER, action: "collection_created", targetId: ids.collectionId, fields: null, reason: null });
  fake.tables("slips").push({ $id: "slip2", $createdAt: "2026-12-02T03:00:00.000Z", tripId: ids.tripId, collectionId: ids.collectionId, memberId: memberIdOf("ต้น"), status: "rejected", sentAt: "2026-12-02T03:00:00.000Z", decidedAt: "2026-12-02T04:00:00.000Z", rejectReason: "ยอดไม่ตรง", decidedByMemberId: "gone-member", decidedByName: FORMER_MEMBER });
  return { ...ids, guyId, praeId, expenseId };
}

/** Every screen that names Members, as the text it sends to the browser. */
async function everyScreen({ tripId, collectionId, guyId, expenseId }: { tripId: string; collectionId: string; guyId: string; expenseId: string }) {
  const views = {
    advance: await getAdvanceFor(ton(), tripId, expenseId),
    slipPage: await getSlipPageFor(ton(), tripId, collectionId),
    accountChanged: await getAccountChangedNotice(fake.db, tripId),
    receipt: receiptViewOf({ $id: "e1", tripId, receiptFileId: null, receiptWaivedAt: "2026-12-02T03:00:00.000Z", receiptWaivedByMemberId: "gone-member", receiptWaivedByName: FORMER_MEMBER } as never, []),
    tripHome: await getTripHomeFor(ton(), tripId),
    members: await listMembersFor(ton(), tripId),
    balances: await listBalancesFor(ton(), tripId),
    balance: await getBalanceFor(ton(), tripId, guyId),
    settlement: await getSettlementFor(ton(), tripId),
    collections: await listCollectionsFor(ton(), tripId),
    collection: await getCollectionFor(ton(), tripId, collectionId),
    poolLog: await getPoolLogFor(ton(), tripId),
    changeHistory: await getChangeHistoryFor(ton(), tripId),
  };
  return Object.fromEntries(
    Object.entries(views).map(([screen, view]) => [screen, JSON.stringify(view, (_k, v: unknown) => (v instanceof Map ? [...v.entries()] : v))]),
  );
}

describe("a deleted account's Member on every screen", () => {
  it("never shows the stored marker", async () => {
    const ids = await tripWithFormerMembers();
    for (const [screen, text] of Object.entries(await everyScreen(ids))) {
      expect(text, screen).not.toContain(FORMER_MEMBER);
    }
  });

  it("shows อดีตสมาชิก to a Thai reader and Former member to an English one", async () => {
    const ids = await tripWithFormerMembers();
    const thai = await everyScreen(ids);
    for (const screen of ["members", "balance", "collection", "poolLog", "changeHistory", "advance", "slipPage", "accountChanged", "receipt"]) {
      expect(thai[screen], screen).toContain("อดีตสมาชิก");
    }

    reader.en = true;
    const english = await everyScreen(ids);
    for (const screen of ["members", "balance", "collection", "poolLog", "changeHistory", "advance", "slipPage", "accountChanged", "receipt"]) {
      expect(english[screen], screen).toContain("Former member");
      expect(english[screen], screen).not.toContain("อดีตสมาชิก");
    }
  });
});

describe("bringing back a deleted account's Member", () => {
  /** กาย paid ฿4,000, so leaving keeps him as a Left member. */
  async function guyPaid() {
    const ids = await setup();
    const guyId = memberIdOf("กาย");
    await recordPayment.execute(prae(), { ...ids, memberId: guyId, amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    return { ...ids, guyId };
  }

  it("is refused with account_deleted, in authorize and again in run, and writes nothing", async () => {
    const { tripId, guyId } = await guyPaid();
    await deleteAccount.execute(signedInJustNow(guy()), { confirm: "ลบบัญชี" });
    const before = JSON.stringify([fake.tables("members"), fake.tables("change_history")]);

    const error = await bringBackMember.execute(ton(), { tripId, memberId: guyId }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidInputError);
    expect((error as InvalidInputError).issues).toEqual([{ path: "memberId", code: "account_deleted" }]);
    expect(JSON.stringify([fake.tables("members"), fake.tables("change_history")])).toBe(before);
  });

  it("still brings back a Left member who kept their account", async () => {
    const { tripId, guyId } = await guyPaid();
    await markMemberLeft.execute(ton(), { tripId, memberId: guyId });
    await bringBackMember.execute(ton(), { tripId, memberId: guyId });
    expect(fake.tables("members").find((m) => m.$id === guyId)!.leftAt).toBeNull();
  });

  it("hides bring-back for them: the Members screen marks the deleted account", async () => {
    const { tripId, guyId } = await guyPaid();
    await deleteAccount.execute(signedInJustNow(guy()), { confirm: "ลบบัญชี" });
    const members = (await listMembersFor(ton(), tripId))!.members;
    expect(members.find((m) => m.id === guyId)).toEqual(expect.objectContaining({ isLeft: true, isDeletedAccount: true }));
    expect(members.filter((m) => m.isDeletedAccount)).toHaveLength(1);
  });
});
