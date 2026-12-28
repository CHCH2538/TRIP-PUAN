import { beforeEach, describe, expect, it } from "vitest";
import { as, at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, stranger, ton } from "@/test/slip-trip";
import { getCollectionFor } from "./collections";
import { listConfirmedSlipsFor } from "./confirmed-slips";
import { recordPayment } from "./payments";
import { getPoolLogFor } from "./pool-log";
import { confirmSlip, rejectSlip } from "./slip-review";

beforeEach(resetSlipTrip);

type Ids = { tripId: string; collectionId: string };

async function paid(who: ReturnType<typeof guy>, ids: Ids, ref: string, amount: string, when: string) {
  await send(who, { ...ids, image: await slipImage(ref) });
  const slipId = slipRow().$id;
  at(when);
  await confirmSlip.execute(prae(), { tripId: ids.tripId, slipId, amount });
  return slipId;
}

describe("listConfirmedSlipsFor (SUC-117: the eye on a paid row)", () => {
  it("gives the Money holder every confirmed Slip, newest first, and each sender only their own", async () => {
    const ids = await setup();
    const first = await paid(guy(), ids, "REF0900", "4,000", "2026-12-03T04:00:00.000Z");
    const second = await paid(guy(), ids, "REF0901", "6,000", "2026-12-03T05:00:00.000Z");
    const mints = await paid(mint(), ids, "REF0902", "10,000", "2026-12-03T06:00:00.000Z");
    const src = (slipId: string) => `/api/trips/${ids.tripId}/slips/${slipId}/image`;

    expect((await listConfirmedSlipsFor(prae(), ids.tripId)).map((s) => s.imageSrc)).toEqual([src(mints), src(second), src(first)]);
    const mine = await listConfirmedSlipsFor(guy(), ids.tripId);
    expect(mine.map((s) => s.imageSrc)).toEqual([src(second), src(first)]);
    expect(mine[0]).toMatchObject({ memberId: memberIdOf("กาย"), collectionId: ids.collectionId });
    // The paymentId is the Pool log entry's own ID.
    const log = (await getPoolLogFor(guy(), ids.tripId))!;
    expect(log.entries.map((e) => e.entryId)).toContain(mine[0]!.paymentId);
    expect((await listConfirmedSlipsFor(mint(), ids.tripId)).map((s) => s.imageSrc)).toEqual([src(mints)]);
  });

  it("gives nothing to the Trip creator, a stranger or someone signed out", async () => {
    const ids = await setup();
    await paid(guy(), ids, "REF0910", "10,000", "2026-12-03T04:00:00.000Z");
    for (const who of [ton(), stranger(), as(null)]) expect(await listConfirmedSlipsFor(who, ids.tripId)).toEqual([]);
    expect(await listConfirmedSlipsFor(prae(), "otherTrip")).toEqual([]);
  });

  it("leaves out a waiting Slip, a rejected one and a payment recorded by hand", async () => {
    const ids = await setup();
    await send(guy(), { ...ids, image: await slipImage("REF0920") });
    expect(await listConfirmedSlipsFor(prae(), ids.tripId)).toEqual([]);
    await rejectSlip.execute(prae(), { tripId: ids.tripId, slipId: slipRow().$id, reason: "ยอดไม่ตรง" });
    await recordPayment.execute(prae(), { ...ids, memberId: memberIdOf("มิ้นท์"), amount: "10,000", receivedDate: "2026-12-02", method: "cash" });
    expect(await listConfirmedSlipsFor(prae(), ids.tripId)).toEqual([]);
  });

  it("is the only read that holds them: what the AI tools return has no Slip ID and no image address (ADR 0007)", async () => {
    const ids = await setup();
    const slipId = await paid(guy(), ids, "REF0930", "10,000", "2026-12-03T04:00:00.000Z");
    for (const view of [await getCollectionFor(prae(), ids.tripId, ids.collectionId), await getPoolLogFor(prae(), ids.tripId)]) {
      expect(view).not.toBeNull();
      expect(JSON.stringify(view)).not.toContain(slipId);
    }
    expect(fake.tables("slips")).toHaveLength(1);
  });
});
