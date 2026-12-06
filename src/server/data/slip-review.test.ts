import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  as,
  at,
  bucket,
  fake,
  guy,
  issuesOf,
  memberIdOf,
  mint,
  prae,
  resetSlipTrip,
  send,
  setup,
  slipDeps,
  slipImage,
  slipRow,
  standing,
  stranger,
  ton,
} from "@/test/slip-trip";
import { createCollection, getCollectionFor } from "./collections";
import { ForbiddenError } from "./mutation";
import { countPendingApprovals, getPayFor } from "./payments";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { confirmSlip, getSlipDecisionFor, listSlipsToReviewFor, rejectSlip } from "./slip-review";
import { getSlipPageFor, myRejectionsFor, receiveSlip, sendUnreadableSlip } from "./slips";
import { signedInJustNow } from "@/test/fresh-sign-in";

beforeEach(resetSlipTrip);

async function waiting() {
  const ids = await setup();
  await send(guy(), { ...ids, image: await slipImage("REF0200") });
  return { ...ids, slipId: slipRow().$id };
}

describe("confirmSlip (S14 amount)", () => {
  it("cancels a Money holder request still waiting, with one row (SUC-86)", async () => {
    const { tripId, slipId } = await waiting();
    // A confirm is refused while a request waits, so it only meets one asked in the gap between its checks
    // and its write: made here, just as the write begins.
    const open = fake.db.createTransaction.bind(fake.db);
    vi.spyOn(fake.db, "createTransaction").mockImplementationOnce(async () => {
      fake.tables("pool_wallets")[0]!.pendingHolderMemberId = memberIdOf("กาย");
      return open();
    });
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" });
    expect(fake.tables("pool_wallets")[0]!.pendingHolderMemberId).toBeNull();
    expect(fake.tables("change_history").filter((c) => c.action === "holder_request_cancelled")).toEqual([
      expect.objectContaining({ tripId, targetId: memberIdOf("กาย"), memberId: memberIdOf("กาย") }),
    ]);
  });

  it("marks the Member paid, with who confirmed, and writes payment_confirmed to the change history", async () => {
    const { tripId, collectionId, slipId } = await waiting();
    at("2026-12-03T05:00:00.000Z");
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" });
    expect(fake.tables("payments")[0]).toMatchObject({ status: "confirmed", amountSatang: 1_000_000, recordedByMemberId: memberIdOf("แพร"), confirmedAt: "2026-12-03T05:00:00.000Z" });
    expect(slipRow()).toMatchObject({ status: "confirmed", decidedByMemberId: memberIdOf("แพร") });
    expect(fake.tables("change_history").at(-1)).toMatchObject({ action: "payment_confirmed", memberId: memberIdOf("แพร"), targetId: fake.tables("payments")[0]!.$id });
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "paid", paidVia: "slip" });
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toEqual({
      status: "confirmed",
      slipId,
      confirmedAt: "2026-12-03T05:00:00.000Z",
      satang: 1_000_000,
      remainingSatang: 0,
    });
    expect((await countPendingApprovals(fake.db, tripId)).count).toBe(0);
  });

  it("confirms once: a double submit that passed the checks together writes nothing more", async () => {
    const { tripId, slipId } = await waiting();
    const [first, second] = await Promise.allSettled([
      confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" }),
      confirmSlip.execute(prae(), { tripId, slipId, amount: "9,000" }),
    ]);
    expect(first.status).toBe("fulfilled");
    expect(second).toMatchObject({ status: "rejected", reason: expect.any(ForbiddenError) });
    expect(fake.tables("payments")).toHaveLength(1);
    expect(fake.tables("payments")[0]).toMatchObject({ status: "confirmed", amountSatang: 1_000_000 });
    expect(fake.tables("change_history").filter((h) => h.action === "payment_confirmed")).toHaveLength(1);
    expect(fake.openTransactions()).toBe(0);
  });

  it("records less as part paid, and more in full (the excess stays in the Member's Balance)", async () => {
    const { tripId, collectionId, slipId } = await waiting();
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "6,000" });
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "partial", paidSatang: 600_000, remainingSatang: 400_000 });
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toMatchObject({ status: "confirmed", satang: 600_000, remainingSatang: 400_000 });

    await send(mint(), { tripId, collectionId, image: await slipImage("REF0201") });
    await confirmSlip.execute(prae(), { tripId, slipId: slipRow().$id, amount: "12,000" });
    expect(await standing(tripId, collectionId, "มิ้นท์")).toMatchObject({ status: "paid", paidSatang: 1_200_000, remainingSatang: 0 });
  });

  it("is the current Money holder's only: not the Trip creator, not the sender, not a stranger", async () => {
    const { tripId, slipId } = await waiting();
    for (const who of [ton(), guy(), stranger(), as(null)]) {
      await expect(confirmSlip.execute(who, { tripId, slipId, amount: "10,000" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(slipRow().status).toBe("waiting");
  });

  it("is refused while a Money holder change is pending, and for a Slip decided already", async () => {
    const { tripId, slipId } = await waiting();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    await expect(confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(slipRow().status).toBe("waiting");
    fake.tables("pool_wallets")[0]!.pendingHolderMemberId = null;
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" });
    await expect(confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(rejectSlip.execute(prae(), { tripId, slipId, reason: "ไม่ใช่" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("re-reads the holder inside run: a change after authorize refuses it", async () => {
    const { tripId, slipId } = await waiting();
    const getRow = fake.db.getRow.bind(fake.db) as unknown as (args: { tableId: string }) => Promise<never>;
    let reads = 0;
    // Between authorize and run, the Trip creator asks a new Money holder.
    vi.spyOn(fake.db, "getRow").mockImplementation((async (args: { tableId: string }) => {
      const row = await getRow(args);
      // authorize has read the Slip; the request lands before run reads again.
      if (args.tableId === "slips" && ++reads === 1) fake.tables("pool_wallets")[0]!.pendingHolderMemberId = memberIdOf("มิ้นท์");
      return row;
    }) as never);
    await expect(confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(slipRow().status).toBe("waiting");
  });

  it("never confirms a Slip sent to an earlier Money holder: it stays waiting", async () => {
    const { tripId, slipId } = await waiting();
    slipRow().holderMemberId = memberIdOf("ต้น");
    await expect(confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(slipRow().status).toBe("waiting");
    expect((await listSlipsToReviewFor(prae(), tripId))!.slips[0]).toMatchObject({ isForEarlierHolder: true });
  });

  it("checks the amount like a manual record", async () => {
    const { tripId, slipId } = await waiting();
    expect(await issuesOf(confirmSlip.execute(prae(), { tripId, slipId, amount: "" }))).toEqual([{ path: "amount", code: "required" }]);
    expect(await issuesOf(confirmSlip.execute(prae(), { tripId, slipId, amount: "0" }))).toEqual([{ path: "amount", code: "too_small" }]);
  });
});

describe("check b: pay A's QR, B takes over, then the Slip arrives (security)", () => {
  it("flags the Slip on the server and confirms it only with checkedBank: true", async () => {
    const { tripId, collectionId } = await setup();
    // กาย pays แพร's QR (the Collection exists, so the Pay sheet showed it). Then มิ้นท์ accepts.
    expect((await getPayFor(guy(), tripId, collectionId))!.state).toBe("owes");
    at("2026-12-05T03:00:00.000Z");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    await acceptMoneyHolder.execute(signedInJustNow(mint()), { tripId, promptPayId: "0811111111" });
    at("2026-12-05T04:00:00.000Z");
    // The request can't set the flag.
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0300"), holderChanged: false });
    expect(slipRow()).toMatchObject({ holderChanged: true, holderMemberId: memberIdOf("มิ้นท์") });
    const slipId = slipRow().$id;
    expect((await listSlipsToReviewFor(mint(), tripId))!.slips[0]).toMatchObject({ holderChanged: true, needsBankCheck: true });

    expect(await issuesOf(confirmSlip.execute(mint(), { tripId, slipId, amount: "10,000" }))).toEqual([{ path: "checkedBank", code: "required" }]);
    expect(await issuesOf(confirmSlip.execute(mint(), { tripId, slipId, amount: "10,000", checkedBank: false }))).toEqual([
      { path: "checkedBank", code: "required" },
    ]);
    expect(slipRow().status).toBe("waiting");
    await confirmSlip.execute(mint(), { tripId, slipId, amount: "10,000", checkedBank: true });
    expect(slipRow().status).toBe("confirmed");
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "paid" });
  });

  it("does not flag a Slip for a Collection made after the holder took over", async () => {
    const { tripId } = await setup();
    at("2026-12-05T03:00:00.000Z");
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });
    await acceptMoneyHolder.execute(signedInJustNow(mint()), { tripId, promptPayId: "0811111111" });
    at("2026-12-06T03:00:00.000Z");
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-01-15" });
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0301") });
    expect(slipRow().holderChanged).toBe(false);
    await confirmSlip.execute(mint(), { tripId, slipId: slipRow().$id, amount: "500" });
    expect(slipRow().status).toBe("confirmed");
  });
});

describe("rejectSlip (S14 reject)", () => {
  it("needs a reason the Member sees; nothing counts and the same transfer stays used", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0400") });
    const slipId = slipRow().$id;
    expect(await issuesOf(rejectSlip.execute(prae(), { tripId, slipId, reason: "   " }))).toEqual([{ path: "reason", code: "required" }]);
    expect(await issuesOf(rejectSlip.execute(prae(), { tripId, slipId, reason: "ก".repeat(201) }))).toEqual([{ path: "reason", code: "too_long" }]);
    await expect(rejectSlip.execute(ton(), { tripId, slipId, reason: "ไม่ใช่" })).rejects.toBeInstanceOf(ForbiddenError);

    at("2026-12-03T06:00:00.000Z");
    await rejectSlip.execute(prae(), { tripId, slipId, reason: " ชื่อบัญชีคนรับไม่ใช่แพร " });
    expect(fake.tables("payments")).toHaveLength(0);
    expect(slipRow()).toMatchObject({ status: "rejected", rejectReason: "ชื่อบัญชีคนรับไม่ใช่แพร", decidedByMemberId: memberIdOf("แพร") });
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "unpaid" });
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toEqual({
      status: "rejected",
      rejectedAt: "2026-12-03T06:00:00.000Z",
      reason: "ชื่อบัญชีคนรับไม่ใช่แพร",
      byName: "แพร",
    });
    expect(slipRow()).toMatchObject({ decidedByName: "แพร" });
    // แพร leaves the Trip: the Slip still names her, marked as left, never the Money holder now.
    const members = fake.tables("members");
    members.splice(members.findIndex((m) => m.$id === memberIdOf("แพร")), 1);
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toMatchObject({ byName: "แพร (ออกจากทริปแล้ว)" });
    // An older Slip with no name kept names nobody.
    slipRow().decidedByName = null;
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toMatchObject({ byName: "" });
    expect(await send(guy(), { tripId, collectionId, image: await slipImage("REF0400") })).toMatchObject({ outcome: "used" });
    expect((await send(guy(), { tripId, collectionId, image: await slipImage("REF0401") })).outcome).toBe("sent");
  });

  it("only the sender ever sees the reason: the history row (SUC-61) says who rejected whose Slip, everyone else sees unpaid", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0410") });
    const before = fake.tables("change_history").length;
    at("2026-12-03T06:00:00.000Z");
    await rejectSlip.execute(prae(), { tripId, slipId: slipRow().$id, reason: "ยอดไม่ตรง" });

    expect(fake.tables("change_history").slice(before)).toEqual([
      expect.objectContaining({ action: "slip_rejected", memberId: memberIdOf("แพร"), targetId: memberIdOf("กาย"), reason: null }),
    ]);
    expect(await myRejectionsFor(guy(), tripId)).toEqual(
      new Map([[collectionId, { byName: "แพร", reason: "ยอดไม่ตรง", rejectedAt: "2026-12-03T06:00:00.000Z" }]]),
    );
    for (const viewer of [ton(), prae(), mint()]) expect((await myRejectionsFor(viewer, tripId)).size).toBe(0);
    for (const viewer of [ton(), prae(), mint()]) {
      const guyRow = (await getCollectionFor(viewer, tripId, collectionId))!.members.find((m) => m.displayName === "กาย")!;
      expect(guyRow.status).toBe("unpaid");
    }
    // A newer Slip replaces the rejection on the Trip home.
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0411") });
    expect((await myRejectionsFor(guy(), tripId)).size).toBe(0);
  });
});

describe("a Slip with no Collection (the bot, SUC-17)", () => {
  const now = new Date("2026-12-03T05:00:00.000Z");

  it("needs the bank tick, and confirmed only adds to the Member's Balance", async () => {
    const { tripId, collectionId } = await setup();
    const memberId = memberIdOf("กาย");
    await receiveSlip(fake.db, { tripId, collectionId: null, memberId, bytes: await slipImage("REF0602"), now }, slipDeps());
    const slipId = slipRow().$id;
    const queue = (await listSlipsToReviewFor(prae(), tripId))!.slips;
    expect(queue).toEqual([expect.objectContaining({ slipId, collection: null, owedSatang: 0, needsBankCheck: true, holderChanged: false })]);
    expect((await countPendingApprovals(fake.db, tripId)).count).toBe(1);

    expect(await issuesOf(confirmSlip.execute(prae(), { tripId, slipId, amount: "1,500" }))).toEqual([{ path: "checkedBank", code: "required" }]);
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "1,500", checkedBank: true });
    const payment = fake.tables("payments")[0]!;
    expect(payment).toMatchObject({ collectionId: null, memberId, amountSatang: 150_000, status: "confirmed", via: "slip", slipId });
    expect(slipRow()).toMatchObject({ status: "confirmed", paymentId: payment.$id });
    expect(fake.tables("change_history").at(-1)).toMatchObject({ action: "payment_confirmed", targetId: payment.$id });
    // It lowers no Collection: กาย still owes the whole ฿10,000.
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "unpaid", paidSatang: 0 });
  });

  it("rejected, it leaves nothing behind", async () => {
    const { tripId } = await setup();
    await receiveSlip(fake.db, { tripId, collectionId: null, memberId: memberIdOf("กาย"), bytes: await slipImage("REF0604"), now }, slipDeps());
    await rejectSlip.execute(prae(), { tripId, slipId: slipRow().$id, reason: "ยังไม่เห็นเงินเข้า" });
    expect(slipRow()).toMatchObject({ status: "rejected" });
    expect(fake.tables("payments")).toHaveLength(0);
  });
});

describe("the queue and the badge", () => {
  it("S14 lists waiting Slips oldest first, for the Money holder only; the badge counts them", async () => {
    const { tripId, collectionId } = await setup();
    await send(mint(), { tripId, collectionId, image: await slipImage("REF0500") });
    at("2026-12-03T04:00:00.000Z");
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0501") });
    const queue = await listSlipsToReviewFor(prae(), tripId);
    expect(queue!.holderName).toBe("แพร");
    expect(queue!.slips.map((s) => s.memberName)).toEqual(["มิ้นท์", "กาย"]);
    expect(queue!.slips[0]).toMatchObject({ owedSatang: 1_000_000, isUnchecked: false, holderChanged: false, needsBankCheck: false, collection: { number: 1 } });
    expect(JSON.stringify(queue)).not.toMatch(/qrKey|0898765432/);
    expect(await listSlipsToReviewFor(ton(), tripId)).toBeNull();
    expect(await listSlipsToReviewFor(guy(), tripId)).toBeNull();
    expect((await countPendingApprovals(fake.db, tripId)).count).toBe(2);
  });

  it("lists a Slip for any of a Trip's Collections, past the first 100 read too (SUC-57 L8)", async () => {
    const { tripId, collectionId } = await setup();
    // 100 other Collections, read before the Slip's own (#2 to #101; numbers go up to 1000).
    const others = Array.from({ length: 100 }, (_, i) => ({
      $id: `other${String(i).padStart(4, "0")}`,
      $createdAt: "2026-12-01T03:00:00.000Z",
      tripId,
      number: i + 2,
      name: null,
      dueDate: "2027-01-01",
      amountSatang: 0,
    }));
    fake.tables("collections").unshift(...others);
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0502") });
    const queue = await listSlipsToReviewFor(prae(), tripId);
    expect(queue!.slips.map((s) => ({ memberName: s.memberName, collection: s.collection }))).toEqual([
      { memberName: "กาย", collection: { id: collectionId, number: 1, name: null } },
    ]);
  });

  it("marks a Slip sent anyway as 'reuse not checked'", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    await sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId: slipRow().$id });
    expect((await listSlipsToReviewFor(prae(), tripId))!.slips[0]).toMatchObject({ isUnchecked: true, needsBankCheck: true });
    expect(bucket.files.size).toBe(1);
  });

  it("confirms a Slip sent anyway only with the bank tick", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    const slipId = slipRow().$id;
    await sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId });
    expect(await issuesOf(confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" }))).toEqual([{ path: "checkedBank", code: "required" }]);
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000", checkedBank: true });
    expect(slipRow()).toMatchObject({ status: "confirmed" });
    expect(fake.tables("change_history").at(-1)!.fields).toContain("checkedBank");
  });
});

describe("getSlipDecisionFor (the S14 toast, read back from the records)", () => {
  it("a confirmed Slip: the Member, the amount, and what is left or extra in that Collection", async () => {
    const { tripId, collectionId, slipId } = await waiting();
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "6,000" });
    expect(await getSlipDecisionFor(prae(), tripId, slipId)).toEqual({
      status: "confirmed",
      memberName: "กาย",
      amountSatang: 600_000,
      hasCollection: true,
      leftSatang: 400_000,
      extraSatang: 0,
    });

    await send(mint(), { tripId, collectionId, image: await slipImage("REF0701") });
    const over = slipRow().$id;
    await confirmSlip.execute(prae(), { tripId, slipId: over, amount: "12,000" });
    expect(await getSlipDecisionFor(prae(), tripId, over)).toMatchObject({ memberName: "มิ้นท์", amountSatang: 1_200_000, leftSatang: 0, extraSatang: 200_000 });
  });

  it("a confirmed Slip with no Collection goes to the Balance", async () => {
    const { tripId } = await setup();
    const now = new Date("2026-12-03T05:00:00.000Z");
    await receiveSlip(fake.db, { tripId, collectionId: null, memberId: memberIdOf("กาย"), bytes: await slipImage("REF0702"), now }, slipDeps());
    const slipId = slipRow().$id;
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "1,500", checkedBank: true });
    expect(await getSlipDecisionFor(prae(), tripId, slipId)).toEqual({
      status: "confirmed",
      memberName: "กาย",
      amountSatang: 150_000,
      hasCollection: false,
      leftSatang: 0,
      extraSatang: 0,
    });
  });

  it("a rejected Slip names the Member only: the reason is the sender's alone", async () => {
    const { tripId, slipId } = await waiting();
    await rejectSlip.execute(prae(), { tripId, slipId, reason: "ชื่อบัญชีคนรับไม่ใช่แพร" });
    const decision = await getSlipDecisionFor(prae(), tripId, slipId);
    expect(decision).toEqual({ status: "rejected", memberName: "กาย" });
  });

  it("is null for a waiting Slip, another Trip's id, or anyone but the Money holder who decided it", async () => {
    const { tripId, slipId } = await waiting();
    expect(await getSlipDecisionFor(prae(), tripId, slipId)).toBeNull();
    await confirmSlip.execute(prae(), { tripId, slipId, amount: "10,000" });
    for (const who of [ton(), guy(), mint(), stranger(), as(null)]) expect(await getSlipDecisionFor(who, tripId, slipId)).toBeNull();
    expect(await getSlipDecisionFor(prae(), "other-trip", slipId)).toBeNull();
    expect(await getSlipDecisionFor(prae(), tripId, "no-such-slip")).toBeNull();
    expect(await getSlipDecisionFor(prae(), tripId, "../x")).toBeNull();
  });
});
