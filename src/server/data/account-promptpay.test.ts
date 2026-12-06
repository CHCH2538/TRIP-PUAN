import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { promptPayPayload } from "@/domain/promptpay-qr";
import { readPromptPayQr } from "@/domain/promptpay-qr-read";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { getMyPersonalAccountFor, getPayeeAccountChangedFor, getPayeePromptPayFor, removeMyPersonalAccount, setMyPersonalAccount } from "./account-promptpay";
import { getBalanceFor, listBalancesFor } from "./balance";
import { listMembersFor } from "./members";
import { ForbiddenError, InvalidInputError, type MutationContext } from "./mutation";
import { getReceivingAccountFor } from "./pool-wallets";
import { getSettlementFor } from "./settlement";
import { getTripHomeFor } from "./trip-home";
import { SCHEMA } from "./schema";
import { createTrip } from "./trips";

// Obviously fake test values only (the repo is public).
const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const OUTSIDER = "U22222222222222222222222222222222";
const PRAE_PHONE = "0898765432";
const PRAE_NATIONAL_ID = "1101700230708";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
/** Signed in with LINE just now (SUC-48: a fresh sign-in), unless the test says otherwise. */
const signedInAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ton = () => as({ userId: TON, name: "ต้น", signedInAt: signedInAgo(0) });
const prae = (signedInAt = signedInAgo(0)) => as({ userId: PRAE, name: "แพร", signedInAt });
const guy = () => as({ userId: GUY, name: "กาย", signedInAt: signedInAgo(0) });
const outsider = () => as({ userId: OUTSIDER, name: "คนนอก", signedInAt: signedInAgo(0) });

/** Trip dates 2027-04-03..07: Settling from 2027-04-08 (Bangkok day). */
const SETTLING = "2027-04-10";
const DURING = "2027-04-05";

/** A Trip by ต้น (Money holder) with แพร and กาย (LINE) and จูน (Name-only Member). */
async function trip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const members = fake.tables("members");
  members.push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร", leftAt: null });
  members.push({ $id: "m-guy", tripId, userId: GUY, name: "กาย", leftAt: null });
  members.push({ $id: "m-june", tripId, userId: null, name: "จูน", leftAt: null });
  return { tripId, tonMemberId: members[0]!.$id };
}

/** `paidBy` paid a Side expense of `satang` for `forMember` alone: paidBy +satang, forMember −satang. */
function sideExpense(tripId: string, paidBy: string, forMember: string, satang: number) {
  const id = `se-${fake.tables("side_expenses").length + 1}`;
  fake.tables("side_expenses").push({ $id: id, $createdAt: "2027-04-05T03:00:00.000Z", tripId, title: "ค่านวด", amountSatang: satang, spentOn: "2027-04-05", categoryId: "other", note: null, paidByMemberId: paidBy });
  fake.tables("side_expense_shares").push({ $id: `${id}-s`, tripId, sideExpenseId: id, memberId: forMember, amountSatang: satang });
}

const stored = () => fake.tables("account_promptpay");
const codesOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
};
const qrOf = (digits: string) => promptPayPayload(parsePromptPayId(digits)!);

beforeEach(() => {
  fake = fakeTablesDb();
});

describe("setMyPersonalAccount (SUC-38)", () => {
  it("validates like the Money holder's number: typed or own QR, never both", async () => {
    expect(await codesOf(setMyPersonalAccount.execute(prae(), {}))).toEqual(["required"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: "12345" }))).toEqual(["invalid"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: "1101700230709" }))).toEqual(["invalid"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE, promptPayQr: qrOf(PRAE_PHONE) }))).toEqual(["both"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayQr: "https://example.com" }))).toEqual(["qr-not-payment"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayQr: `${qrOf(PRAE_PHONE).slice(0, -4)}0000` }))).toEqual(["qr-damaged"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: "140000898765432" }))).toEqual(["invalid"]);
    expect(stored()).toHaveLength(0);
  });

  it("refuses a signed-out person", async () => {
    await expect(setMyPersonalAccount.execute(as(null), { promptPayId: PRAE_PHONE })).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toHaveLength(0);
  });

  it("sets, changes and removes only the actor's own number, keeping digits only", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: "089-876-5432" });
    expect(stored()).toEqual([expect.objectContaining({ userId: PRAE, promptPayId: PRAE_PHONE })]);

    // Reusing the SUC-48 QR parse: the QR's text is read on the server; only the ID is kept. A replace
    // waits (ADR 0008 §6): the number in use stays, and the new one sits in the waiting columns.
    await setMyPersonalAccount.execute(prae(), { promptPayQr: qrOf(PRAE_NATIONAL_ID) });
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ userId: PRAE, promptPayId: PRAE_PHONE, pendingReceivingMethod: "promptpay", pendingPromptPayId: PRAE_NATIONAL_ID, pendingEffectiveAt: expect.any(String) });
    // Which Receiving method it is (ADR 0008): no bank account, in use or waiting, and no column the schema doesn't have.
    expect(stored()[0]).toMatchObject({ receivingMethod: "promptpay", bankCode: null, bankAccountNumber: null, bankAccountName: null });
    expect(Object.entries(stored()[0]!).filter(([k, v]) => k.startsWith("pendingBank") && v !== null)).toEqual([]);
    const columns = SCHEMA.find((t) => t.id === "account_promptpay")!.columns.map((c) => c.key);
    expect(Object.keys(stored()[0]!).filter((k) => !k.startsWith("$") && !columns.includes(k))).toEqual([]);

    await setMyPersonalAccount.execute(guy(), { promptPayId: "0811111111" });
    await removeMyPersonalAccount.execute(prae(), {});
    // The number goes, and the one that waited; the row stays, so a number added later is a replace.
    expect(stored()).toEqual([
      expect.objectContaining({ userId: PRAE, promptPayId: null, pendingPromptPayId: null, pendingEffectiveAt: null }),
      expect.objectContaining({ userId: GUY, promptPayId: "0811111111" }),
    ]);
    // Removing twice, or when there was never one, is fine.
    await removeMyPersonalAccount.execute(prae(), {});
    // Removing needs no fresh sign-in: it sends nobody's money anywhere.
    await removeMyPersonalAccount.execute(as({ userId: OUTSIDER, name: "คนนอก" }), {});
    await expect(removeMyPersonalAccount.execute(as(null), {})).rejects.toBeInstanceOf(ForbiddenError);
    expect(stored()).toHaveLength(2);
    expect(stored()[0]).toMatchObject({ userId: PRAE, promptPayId: null });
  });

  it("a first save is `saved`; after a removal any save is a replace that waits, the same number too", async () => {
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE })).toBe("saved");
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE })).toBe("waiting");
    expect(stored()).toEqual([expect.objectContaining({ userId: PRAE, promptPayId: null, pendingPromptPayId: PRAE_PHONE, pendingEffectiveAt: expect.any(String) })]);
    // The number that waits is `same` again.
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE }))).toEqual(["same"]);
  });

  it("a second tab that saved first, or one whose number was removed, is replaced through the unique index, and waits", async () => {
    // Both tabs read no row; the other tab's create lands first, so this one's create is refused (409).
    const otherTab = (promptPayId: string | null): MutationContext["db"] => {
      let first = true;
      return new Proxy(fake.db, {
        get(target, prop, receiver) {
          if (prop !== "listRows") return Reflect.get(target, prop, receiver);
          return async (args: unknown) => {
            if (!first) return (target.listRows as (a: unknown) => Promise<unknown>)(args);
            first = false;
            stored().push({ $id: "other-tab", userId: PRAE, promptPayId, changedAt: null });
            return { rows: [], total: 0 };
          };
        },
      });
    };
    expect(await setMyPersonalAccount.execute({ actor: prae().actor, db: otherTab(PRAE_PHONE) }, { promptPayId: PRAE_NATIONAL_ID })).toBe("waiting");
    expect(stored()).toEqual([expect.objectContaining({ $id: "other-tab", promptPayId: PRAE_PHONE, pendingPromptPayId: PRAE_NATIONAL_ID })]);

    fake = fakeTablesDb();
    expect(await setMyPersonalAccount.execute({ actor: prae().actor, db: otherTab(null) }, { promptPayId: PRAE_PHONE })).toBe("waiting");
    expect(stored()).toEqual([expect.objectContaining({ $id: "other-tab", promptPayId: null, pendingPromptPayId: PRAE_PHONE })]);
  });

  it("says whether it was a first save or a replace that waits, and refuses the same number again as `same`", async () => {
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE })).toBe("saved");
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayId: "089-876-5432" }))).toEqual(["same"]);
    expect(await codesOf(setMyPersonalAccount.execute(prae(), { promptPayQr: qrOf(PRAE_PHONE) }))).toEqual(["same"]);
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NATIONAL_ID })).toBe("waiting");
    // Another person's number being the same is no concern of this one's.
    expect(await setMyPersonalAccount.execute(guy(), { promptPayId: PRAE_NATIONAL_ID })).toBe("saved");
  });

  describe("every set needs a fresh LINE sign-in, the first one too (SUC-48, ADR 0008 §4)", () => {
    const REAUTH = ["reauth"];

    it("refuses the first number on an old sign-in, and changing it until signed in again", async () => {
      expect(await codesOf(setMyPersonalAccount.execute(prae(signedInAgo(60)), { promptPayId: PRAE_PHONE }))).toEqual(REAUTH);
      expect(await codesOf(setMyPersonalAccount.execute(as({ userId: PRAE, name: "แพร" }), { promptPayId: PRAE_PHONE }))).toEqual(REAUTH);
      expect(stored()).toHaveLength(0);
      expect(await setMyPersonalAccount.execute(prae(signedInAgo(9)), { promptPayId: PRAE_PHONE })).toBe("saved");
      expect(await codesOf(setMyPersonalAccount.execute(prae(signedInAgo(11)), { promptPayId: PRAE_NATIONAL_ID }))).toEqual(REAUTH);
      // Before `same`, too: an old session can't test guesses against the number on file.
      expect(await codesOf(setMyPersonalAccount.execute(prae(signedInAgo(11)), { promptPayId: PRAE_PHONE }))).toEqual(REAUTH);
      expect(stored()).toEqual([expect.objectContaining({ promptPayId: PRAE_PHONE })]);
      expect(await setMyPersonalAccount.execute(prae(signedInAgo(9)), { promptPayId: PRAE_NATIONAL_ID })).toBe("waiting");
    });

    it("a number added after a removal is a change, so it needs one too; removing doesn't", async () => {
      await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
      await removeMyPersonalAccount.execute(prae(signedInAgo(60)), {});
      expect(stored()[0]).toMatchObject({ promptPayId: null });
      expect(await codesOf(setMyPersonalAccount.execute(prae(signedInAgo(60)), { promptPayId: PRAE_NATIONAL_ID }))).toEqual(REAUTH);
      expect(stored()[0]).toMatchObject({ promptPayId: null });
    });

    it("refuses a change from an actor with no sign-in time (the bot, a connection)", async () => {
      await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
      expect(await codesOf(setMyPersonalAccount.execute(as({ userId: PRAE, name: "แพร" }), { promptPayId: PRAE_NATIONAL_ID }))).toEqual(REAUTH);
    });
  });

  it("ignores any userId sent in the input: the row is the session's", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE, userId: GUY });
    expect(stored()).toEqual([expect.objectContaining({ userId: PRAE })]);
    await removeMyPersonalAccount.execute(guy(), { userId: PRAE });
    expect(stored()).toHaveLength(1);
  });

  it("takes an e-Wallet ID from the person's own QR, like the Money holder's", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayQr: promptPayPayload({ kind: "ewallet", value: "140000898765432" }) });
    expect(stored()[0]).toMatchObject({ promptPayId: "140000898765432" });
  });

  it("works for a Left member, who may still be owed money", async () => {
    const { tripId } = await trip();
    fake.tables("members").find((m) => m.$id === "m-prae")!.leftAt = "2027-04-04T00:00:00.000Z";
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    expect((await getMyPersonalAccountFor(prae()))?.method).toEqual({ kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" });
    sideExpense(tripId, "m-prae", "m-guy", 50_000);
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).not.toBeNull();
  });
});

describe("getMyPersonalAccountFor, a PromptPay", () => {
  it("shows the actor their own number, masked; nothing for anyone else", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    expect(await getMyPersonalAccountFor(prae())).toEqual({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" }, waiting: null, rowWithNoMethodInUse: false });
    expect(await getMyPersonalAccountFor(guy())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: false });
    expect(await getMyPersonalAccountFor(as(null))).toBeNull();
  });

  it("shows none once the actor removed theirs", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await getMyPersonalAccountFor(prae())).toEqual({ method: null, waiting: null, rowWithNoMethodInUse: true });
  });
});

describe("getPayeePromptPayFor: the visibility gate", () => {
  /** แพร paid ฿500 for กาย: กาย owes, แพร is owed. แพร has a PromptPay; so does กาย. */
  async function owed() {
    const { tripId } = await trip();
    sideExpense(tripId, "m-prae", "m-guy", 50_000);
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    await setMyPersonalAccount.execute(guy(), { promptPayId: "0811111111" });
    return { tripId };
  }

  it("shows the payee's QR to a Member who owes them, in the Settling phase", async () => {
    const { tripId } = await owed();
    const view = await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING);
    expect(view).toEqual({ payee: { memberId: "m-prae", displayName: "แพร", maskedPromptPayId: "xxx-xxx-5432", last4: "5432" }, payload: expect.any(String) });
    // The QR pays the payee's number, with no amount baked in.
    expect(readPromptPayQr(view!.payload)).toMatchObject({ ok: true, id: { kind: "phone", value: PRAE_PHONE }, hadAmount: false });
  });

  it("refuses a Member who doesn't owe the payee", async () => {
    const { tripId } = await owed();
    // ต้น's Balance is zero: owes nobody.
    expect(await getPayeePromptPayFor(ton(), tripId, "m-prae", SETTLING)).toBeNull();
    // กาย is owed nothing, so แพร (who is owed) sees nothing of กาย's.
    expect(await getPayeePromptPayFor(prae(), tripId, "m-guy", SETTLING)).toBeNull();
  });

  it("refuses outside the Settling phase, on a Closed or archived Trip", async () => {
    const { tripId } = await owed();
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", DURING)).toBeNull();
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", "2027-03-01")).toBeNull();
    const tripRow = fake.tables("trips")[0]!;
    tripRow.archivedAt = "2027-04-09T00:00:00.000Z";
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).toBeNull();
    tripRow.archivedAt = null;
    tripRow.closedAt = "2027-04-09T00:00:00.000Z";
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).toBeNull();
  });

  it("refuses a non-Member, a signed-out person, and bad or foreign IDs", async () => {
    const { tripId } = await owed();
    expect(await getPayeePromptPayFor(outsider(), tripId, "m-prae", SETTLING)).toBeNull();
    expect(await getPayeePromptPayFor(as(null), tripId, "m-prae", SETTLING)).toBeNull();
    expect(await getPayeePromptPayFor(guy(), "bad id!", "m-prae", SETTLING)).toBeNull();
    expect(await getPayeePromptPayFor(guy(), tripId, "bad id!", SETTLING)).toBeNull();
    expect(await getPayeePromptPayFor(guy(), tripId, "m-nobody", SETTLING)).toBeNull();
    // A Member of another Trip is not this Trip's payee.
    const other = await createTrip.execute(prae(), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    const praeInOther = fake.tables("members").find((m) => m.tripId === other.tripId)!.$id;
    expect(await getPayeePromptPayFor(guy(), tripId, praeInOther, SETTLING)).toBeNull();
  });

  it("never shows the payee their own number through it", async () => {
    const { tripId } = await owed();
    expect(await getPayeePromptPayFor(prae(), tripId, "m-prae", SETTLING)).toBeNull();
  });

  it("is null when the payee has no number, or is a Name-only Member", async () => {
    const { tripId } = await owed();
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).toBeNull();
    sideExpense(tripId, "m-june", "m-guy", 10_000);
    expect(await getPayeePromptPayFor(guy(), tripId, "m-june", SETTLING)).toBeNull();
  });

  it("follows SUC-27's transfers: the Money holder pays out Pool money left over, though their own Balance is zero", async () => {
    const { tripId } = await trip();
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    // แพร paid ฿1,000 into the Pool wallet and nothing was spent: ต้น (Money holder) pays it back.
    fake.tables("payments").push({ $id: "p1", $createdAt: "2027-04-01T03:00:00.000Z", tripId, collectionId: null, memberId: "m-prae", amountSatang: 100_000, status: "confirmed", via: "manual" });
    expect(await getPayeePromptPayFor(ton(), tripId, "m-prae", SETTLING)).toMatchObject({ payee: { memberId: "m-prae" } });
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).toBeNull();
  });

  it("follows the Balances as they change: settled up means no QR", async () => {
    const { tripId } = await owed();
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).not.toBeNull();
    sideExpense(tripId, "m-guy", "m-prae", 50_000);
    expect(await getPayeePromptPayFor(guy(), tripId, "m-prae", SETTLING)).toBeNull();
  });
});

describe("getPayeeAccountChangedFor: SUC-48's notice, for a transfer to a Member", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());
  const DAY = 24 * 60 * 60_000;

  /**
   * แพร paid ฿500 for กาย: กาย owes แพร. แพร set her number on 1 Apr; `changedOn`, she changed it. Before
   * the Settling phase (8 Apr) that is in use at once; from then on it waits first (ADR 0008 §6), and
   * `changedAt` is when it took effect. The clock is left at `changedOn`.
   */
  async function owed(changedOn?: string) {
    vi.setSystemTime(new Date("2027-04-01T03:00:00Z"));
    const { tripId } = await trip();
    sideExpense(tripId, "m-prae", "m-guy", 50_000);
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    if (changedOn) {
      vi.setSystemTime(new Date(changedOn));
      await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NATIONAL_ID });
    }
    return { tripId };
  }
  /** The clock moves to `now`, as every read's own clock does: a waiting change has taken effect by then. */
  const changedFor = (ctx: MutationContext, tripId: string, now: number, today = SETTLING) => {
    vi.setSystemTime(new Date(now));
    return getPayeeAccountChangedFor(ctx, tripId, "m-prae", today, now);
  };

  it("a first save keeps no change time", async () => {
    await owed();
    expect(stored()[0]!.changedAt ?? null).toBeNull();
  });

  it("tells the payer the payee changed their number 3 days ago: who and the Bangkok day, never the number", async () => {
    // 17:30 UTC on 7 Apr is 00:30 on 8 Apr in Bangkok.
    const { tripId } = await owed("2027-04-07T17:30:00Z");
    const now = Date.parse("2027-04-07T17:30:00Z") + 3 * DAY;
    expect(await changedFor(guy(), tripId, now)).toEqual({ holderName: "แพร", changedOn: "2027-04-08" });
  });

  it("says nothing after 7 days", async () => {
    const { tripId } = await owed("2027-04-02T03:00:00Z");
    const now = Date.parse("2027-04-02T03:00:00Z") + 8 * DAY;
    expect(await getPayeeAccountChangedFor(guy(), tripId, "m-prae", SETTLING, now)).toBeNull();
  });

  it("says nothing for a first save", async () => {
    const { tripId } = await owed();
    expect(await getPayeeAccountChangedFor(guy(), tripId, "m-prae", SETTLING, Date.parse("2027-04-02T03:00:00Z"))).toBeNull();
  });

  it("a number added after removing the old one is a change: the payer is told", async () => {
    const { tripId } = await owed();
    vi.setSystemTime(new Date("2027-04-08T03:00:00Z"));
    await removeMyPersonalAccount.execute(prae(), {});
    // กาย owes her in the Settling phase: remove-then-set is a replace, so it waits (ADR 0008 §6).
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_NATIONAL_ID })).toBe("waiting");
    const now = Date.parse("2027-04-09T03:00:00Z");
    expect(await changedFor(guy(), tripId, now)).toEqual({ holderName: "แพร", changedOn: "2027-04-08" });
  });

  it("the same number added again after removing it is a change too: a number was there before", async () => {
    const { tripId } = await owed();
    vi.setSystemTime(new Date("2027-04-08T03:00:00Z"));
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE })).toBe("waiting");
    const now = Date.parse("2027-04-09T03:00:00Z");
    expect(await changedFor(guy(), tripId, now)).toEqual({ holderName: "แพร", changedOn: "2027-04-08" });
  });

  it("says nothing once the number is removed, though it changed lately: there is no number to pay", async () => {
    const { tripId } = await owed("2027-04-08T03:00:00Z");
    await removeMyPersonalAccount.execute(prae(), {});
    expect(await getPayeeAccountChangedFor(guy(), tripId, "m-prae", SETTLING, Date.parse("2027-04-09T03:00:00Z"))).toBeNull();
  });

  it("passes the same gate as the QR: nothing for a non-payer, outside the Settling phase, or for anyone else", async () => {
    const { tripId } = await owed("2027-04-08T03:00:00Z");
    const now = Date.parse("2027-04-09T03:00:00Z");
    expect(await changedFor(guy(), tripId, now)).not.toBeNull();
    // ต้น owes แพร nothing.
    expect(await getPayeeAccountChangedFor(ton(), tripId, "m-prae", SETTLING, now)).toBeNull();
    expect(await getPayeeAccountChangedFor(prae(), tripId, "m-prae", SETTLING, now)).toBeNull();
    expect(await getPayeeAccountChangedFor(guy(), tripId, "m-prae", DURING, now)).toBeNull();
    expect(await getPayeeAccountChangedFor(outsider(), tripId, "m-prae", SETTLING, now)).toBeNull();
    expect(await getPayeeAccountChangedFor(as(null), tripId, "m-prae", SETTLING, now)).toBeNull();
    expect(await getPayeeAccountChangedFor(guy(), tripId, "bad id!", SETTLING, now)).toBeNull();
  });
});

describe("no leak in other reads", () => {
  it("no other Trip read carries the number, for any viewer", async () => {
    const { tripId } = await trip();
    sideExpense(tripId, "m-prae", "m-guy", 50_000);
    await setMyPersonalAccount.execute(prae(), { promptPayId: PRAE_PHONE });
    for (const viewer of [ton(), prae(), guy()]) {
      const reads = await Promise.all([
        listMembersFor(viewer, tripId),
        getBalanceFor(viewer, tripId, "m-prae", SETTLING),
        listBalancesFor(viewer, tripId),
        getTripHomeFor(viewer, tripId, SETTLING),
        getReceivingAccountFor(viewer, tripId),
        getSettlementFor(viewer, tripId, { today: SETTLING }),
      ]);
      const text = JSON.stringify(reads);
      expect(text).not.toContain(PRAE_PHONE);
      // Appwrite row IDs are 20 hex characters and can contain "5432" by
      // chance, so they are removed before the last-4 check.
      expect(text.replace(/\b[0-9a-f]{20}\b/g, "")).not.toContain("5432");
    }
  });
});
