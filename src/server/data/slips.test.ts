import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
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
  STRANGER,
  stranger,
  ton,
} from "@/test/slip-trip";
import { fakeSlipJpeg, slipQrText } from "@/test/fake-slip";
import { checkLimit, SLIP_IMAGES_PER_TRIP_PER_DAY } from "../limits";
import { ForbiddenError } from "./mutation";
import { countPendingApprovals, getPayFor, recordPayment } from "./payments";
import { proposeMoneyHolder } from "./pool-wallets";
import { deleteExpiredSlipDrafts, getSlipImageFor, getSlipPageFor, receiveSlip, sendUnreadableSlip } from "./slips";
import { createTrip } from "./trips";

beforeEach(resetSlipTrip);

describe("sendSlip: a readable, new Slip (SUC-12, SUC-13)", () => {
  it("stores a cleaned image privately and waits for the Money holder, for what the records say is owed", async () => {
    const { tripId, collectionId } = await setup();
    const withExif = await sharp(await fakeSlipJpeg(slipQrText("014", "REF0001"))).withMetadata({ exif: { IFD0: { Make: "Phone" } } }).jpeg().toBuffer();
    // The request carries no amount the server would use.
    const result = await send(guy(), { tripId, collectionId, image: new Uint8Array(withExif), amount: 1 });
    expect(result).toEqual({ outcome: "sent", sentAt: "2026-12-03T03:00:00.000Z", slipId: slipRow().$id });

    expect(slipRow()).toMatchObject({ status: "waiting", qrStatus: "ok", memberId: memberIdOf("กาย"), holderMemberId: memberIdOf("แพร"), holderChanged: false });
    expect(slipRow().qrKey).toMatch(/^[0-9a-f]{64}$/);
    expect(fake.tables("payments")).toEqual([
      expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 1_000_000, status: "waiting", via: "slip", slipId: slipRow().$id }),
    ]);
    const stored = bucket.files.get(slipRow().$id)!;
    expect((await sharp(stored).metadata()).exif).toBeUndefined();
    expect(await standing(tripId, collectionId, "กาย")).toMatchObject({ status: "waiting", paidSatang: 0 });
    // Not asked to pay again while it waits.
    expect(await getPayFor(guy(), tripId, collectionId)).toEqual({ state: "slip_waiting" });
  });

  it("stands for what is still owed after a part payment", async () => {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "4,000", receivedDate: "2026-12-02", method: "cash" });
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0002") });
    expect(fake.tables("payments").at(-1)).toMatchObject({ amountSatang: 600_000, status: "waiting" });
  });

  it("refuses a second Slip while one waits, and one when nothing is owed", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0003") });
    expect(await issuesOf(send(guy(), { tripId, collectionId, image: await slipImage("REF0004") }))).toEqual([{ path: "slip", code: "already_waiting" }]);
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "10,000", receivedDate: "2026-12-02", method: "cash" });
    expect(await issuesOf(send(mint(), { tripId, collectionId, image: await slipImage("REF0005") }))).toEqual([{ path: "slip", code: "nothing_owed" }]);
    expect(fake.tables("slips")).toHaveLength(1);
  });

  it("refuses files that are not a JPEG, PNG or WebP by their bytes, and over 1.5 MB; nothing is stored", async () => {
    const { tripId, collectionId } = await setup();
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(await issuesOf(send(guy(), { tripId, collectionId, image: svg }))).toEqual([{ path: "slip", code: "not_image" }]);
    expect(await issuesOf(send(guy(), { tripId, collectionId, image: new Uint8Array(1.5 * 1024 * 1024 + 1) }))).toEqual([{ path: "slip", code: "too_big" }]);
    expect(fake.tables("slips")).toHaveLength(0);
    expect(bucket.files.size).toBe(0);
  });

  it("is for Members of an open Trip only, and not while a new Money holder is asked", async () => {
    const { tripId, collectionId } = await setup();
    const image = await slipImage("REF0006");
    await expect(send(stranger(), { tripId, collectionId, image })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(send(as(null), { tripId, collectionId, image })).rejects.toBeInstanceOf(ForbiddenError);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("กาย") });
    expect(await issuesOf(send(mint(), { tripId, collectionId, image }))).toEqual([{ path: "slip", code: "holder_changing" }]);
    fake.tables("pool_wallets")[0]!.pendingHolderMemberId = null;
    fake.tables("trips")[0]!.closedAt = "2027-05-01T00:00:00.000Z";
    await expect(send(mint(), { tripId, collectionId, image })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables("slips")).toHaveLength(0);
  });
});

describe("unreadable Slips: retake or send anyway (SUC-12, SUC-13)", () => {
  it("keeps the image as a draft, then sends it flagged 'reuse not checked'", async () => {
    const { tripId, collectionId } = await setup();
    const result = await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    expect(result).toEqual({ outcome: "unreadable", slipId: slipRow().$id });
    expect(slipRow()).toMatchObject({ status: "draft", qrStatus: "unreadable", qrKey: null });
    expect(fake.tables("payments")).toHaveLength(0);
    expect(bucket.files.has(slipRow().$id)).toBe(true);

    const sent = await sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId: slipRow().$id });
    expect(sent).toEqual({ outcome: "sent", sentAt: "2026-12-03T03:00:00.000Z", slipId: slipRow().$id });
    expect(slipRow()).toMatchObject({ status: "waiting", qrStatus: "unreadable" });
    expect(fake.tables("payments")).toEqual([expect.objectContaining({ amountSatang: 1_000_000, status: "waiting" })]);
  });

  it("sends only the sender's own draft for this Collection, within 24 hours", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    const slipId = slipRow().$id;
    expect(await issuesOf(sendUnreadableSlip.execute(mint(), { tripId, collectionId, slipId }))).toEqual([{ path: "slipId", code: "invalid" }]);
    expect(await issuesOf(sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId: "nope" }))).toEqual([{ path: "slipId", code: "invalid" }]);
    at("2026-12-04T03:00:00.001Z");
    expect(await issuesOf(sendUnreadableSlip.execute(guy(), { tripId, collectionId, slipId }))).toEqual([{ path: "slipId", code: "invalid" }]);
    expect(slipRow().status).toBe("draft");
  });

  it("deletes drafts older than 24 hours with their images, and nothing else", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    const old = slipRow().$id;
    at("2026-12-03T20:00:00.000Z");
    await send(mint(), { tripId, collectionId, image: await slipImage(null) });
    await sendUnreadableSlip.execute(mint(), { tripId, collectionId, slipId: slipRow().$id });
    expect(await deleteExpiredSlipDrafts(fake.db, bucket.images, new Date("2026-12-04T04:00:00.000Z"))).toBe(1);
    expect(fake.tables("slips").map((s) => s.$id)).not.toContain(old);
    expect(bucket.files.has(old)).toBe(false);
    expect(fake.tables("slips")).toHaveLength(1);
  });

  it("goes on past a draft that was already deleted meanwhile (SUC-57 L3)", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    const first = slipRow().$id;
    await send(mint(), { tripId, collectionId, image: await slipImage(null) });
    const second = slipRow().$id;
    // Another cleanup (a Trip delete, an overlapping run) removes the first row after it was listed.
    const remove = bucket.images.remove.bind(bucket.images);
    bucket.images.remove = async (id: string) => {
      if (id === first) fake.tables("slips").splice(fake.tables("slips").findIndex((s) => s.$id === first), 1);
      return remove(id);
    };
    expect(await deleteExpiredSlipDrafts(fake.db, bucket.images, new Date("2026-12-04T04:00:00.000Z"))).toBe(2);
    expect(fake.tables("slips").map((s) => s.$id)).not.toContain(second);
    expect(bucket.files.has(second)).toBe(false);
  });
});

describe("receiveSlip: the shared intake (app and bot, SUC-17)", () => {
  const now = new Date("2026-12-03T05:00:00.000Z");

  it("takes a Member ID and bytes and returns the same outcomes as the app", async () => {
    const { tripId, collectionId } = await setup();
    const memberId = memberIdOf("กาย");
    expect(await receiveSlip(fake.db, { tripId, collectionId, memberId, bytes: await slipImage("REF0600"), now }, slipDeps())).toEqual({
      outcome: "sent",
      sentAt: "2026-12-03T05:00:00.000Z",
      slipId: expect.any(String),
    });
    expect(fake.tables("payments").at(-1)).toMatchObject({ collectionId, amountSatang: 1_000_000, status: "waiting", receivedDate: "2026-12-03" });
    expect(await receiveSlip(fake.db, { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), bytes: await slipImage(null), now }, slipDeps())).toMatchObject({
      outcome: "unreadable",
    });
  });


  it("refuses a Member of another Trip and a Collection of another Trip", async () => {
    const { tripId, collectionId } = await setup();
    const other = await createTrip.execute(as({ userId: STRANGER, name: "คนอื่น" }), {
      details: { name: "เชียงใหม่", destination: "Chiang Mai", startDate: "2027-02-01", endDate: "2027-02-03" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0811111111",
    });
    const outsider = fake.tables("members").find((m) => m.tripId === other.tripId)!.$id;
    const bytes = await slipImage("REF0601");
    await expect(receiveSlip(fake.db, { tripId, collectionId, memberId: outsider, bytes, now }, slipDeps())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(receiveSlip(fake.db, { tripId: other.tripId, collectionId, memberId: outsider, bytes, now }, slipDeps())).rejects.toBeInstanceOf(ForbiddenError);
    expect(await issuesOf(receiveSlip(fake.db, { tripId, collectionId, memberId: "../x", bytes, now }, slipDeps()))).toEqual([{ path: "memberId", code: "invalid_format" }]);
  });

  it("with no Collection: waits for the Money holder with no payment yet, one at a time", async () => {
    const { tripId } = await setup();
    const memberId = memberIdOf("กาย");
    const sent = await receiveSlip(fake.db, { tripId, collectionId: null, memberId, bytes: await slipImage("REF0602"), now }, slipDeps());
    expect(sent.outcome).toBe("sent");
    expect(slipRow()).toMatchObject({ collectionId: null, status: "waiting", paymentId: null });
    expect(fake.tables("payments")).toHaveLength(0);
    expect(await issuesOf(receiveSlip(fake.db, { tripId, collectionId: null, memberId, bytes: await slipImage("REF0603"), now }, slipDeps()))).toEqual([
      { path: "slip", code: "already_waiting" },
    ]);
  });

  it("counts every Slip waiting for the Money holder, with or without a Collection (the bot's status)", async () => {
    const { tripId, collectionId } = await setup();
    await receiveSlip(fake.db, { tripId, collectionId, memberId: memberIdOf("กาย"), bytes: await slipImage("REF0610"), now }, slipDeps());
    await receiveSlip(fake.db, { tripId, collectionId: null, memberId: memberIdOf("กาย"), bytes: await slipImage("REF0611"), now }, slipDeps());
    await receiveSlip(fake.db, { tripId, collectionId: null, memberId: memberIdOf("มิ้นท์"), bytes: await slipImage("REF0612"), now }, slipDeps());
    expect(await countPendingApprovals(fake.db, tripId)).toEqual({ count: 3, memberIds: [memberIdOf("กาย"), memberIdOf("มิ้นท์")] });
  });
});

describe("receiveSlip: a daily cap on stored Slip images per Trip (SUC-60)", () => {
  it("stores up to SLIP_IMAGES_PER_TRIP_PER_DAY images a Bangkok day, then refuses with a plain reason and stores nothing", async () => {
    const { tripId, collectionId } = await setup();
    const memberId = memberIdOf("กาย");
    const today = new Date("2026-12-03T05:00:00.000Z");
    // Earlier today, from the app or the bot: all but one of the day's images.
    for (let i = 0; i < SLIP_IMAGES_PER_TRIP_PER_DAY - 1; i++) await checkLimit(fake.db, "slip-images", tripId, { perDay: SLIP_IMAGES_PER_TRIP_PER_DAY }, today);
    // The last one is stored (an unreadable draft counts too).
    expect((await receiveSlip(fake.db, { tripId, collectionId, memberId, bytes: await slipImage(null), now: today }, slipDeps())).outcome).toBe("unreadable");
    const stored = bucket.files.size;
    expect(stored).toBe(1);
    expect(await issuesOf(receiveSlip(fake.db, { tripId, collectionId, memberId, bytes: await slipImage("REF0700"), now: today }, slipDeps()))).toEqual([
      { path: "slip", code: "too_many_today" },
    ]);
    expect(bucket.files.size).toBe(stored);
    expect(fake.tables("payments")).toHaveLength(0);
    // The next day in Bangkok (from 17:00 UTC), the Trip sends again.
    const tomorrow = new Date("2026-12-03T17:00:00.000Z");
    expect((await receiveSlip(fake.db, { tripId, collectionId, memberId, bytes: await slipImage("REF0701"), now: tomorrow }, slipDeps())).outcome).toBe("sent");
  });
});

describe("reads", () => {

  it("opens a Slip image only for its sender and the Money holder, not the Trip creator (SUC-117)", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0600") });
    const slipId = slipRow().$id;
    for (const who of [guy(), prae()]) expect(await getSlipImageFor(who, bucket.images, tripId, slipId)).toBeInstanceOf(Uint8Array);
    for (const who of [ton(), mint(), stranger(), as(null)]) expect(await getSlipImageFor(who, bucket.images, tripId, slipId)).toBeNull();
    expect(await getSlipImageFor(guy(), bucket.images, "otherTrip", slipId)).toBeNull();
  });

  it("goes by who is Money holder now: a Trip creator who holds the money sees it, an earlier holder does not (SUC-117)", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0601") });
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = memberIdOf("ต้น");
    expect(await getSlipImageFor(ton(), bucket.images, tripId, slipRow().$id)).toBeInstanceOf(Uint8Array);
    expect(await getSlipImageFor(prae(), bucket.images, tripId, slipRow().$id)).toBeNull();
    // Their own Slip stays theirs, whatever their role.
    expect(await getSlipImageFor(guy(), bucket.images, tripId, slipRow().$id)).toBeInstanceOf(Uint8Array);
  });

  it("keeps a draft's image to its sender", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage(null) });
    expect(await getSlipImageFor(guy(), bucket.images, tripId, slipRow().$id)).toBeInstanceOf(Uint8Array);
    expect(await getSlipImageFor(prae(), bucket.images, tripId, slipRow().$id)).toBeNull();
  });

  it("S10 shows the viewer's own latest Slip only", async () => {
    const { tripId, collectionId } = await setup();
    expect((await getSlipPageFor(guy(), tripId, collectionId))!.slip).toEqual({ status: "none" });
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0700") });
    expect((await getSlipPageFor(guy(), tripId, collectionId))!).toMatchObject({
      holderName: "แพร",
      remainingSatang: 1_000_000,
      slip: { status: "waiting", isUnchecked: false, imageSrc: `/api/trips/${tripId}/slips/${slipRow().$id}/image` },
    });
    expect((await getSlipPageFor(mint(), tripId, collectionId))!.slip).toEqual({ status: "none" });
    expect(await getSlipPageFor(stranger(), tripId, collectionId)).toBeNull();
  });
});
