import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { at, fake, guy, memberIdOf, prae, resetSlipTrip, send, setup, slipImage, slipRow, ton } from "@/test/slip-trip";
import { findCelebrationToShareFor } from "../data/celebrations-sent";
import { createCollection } from "../data/collections";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { recordPayment } from "../data/payments";
import { confirmSlip } from "../data/slip-review";
import { createTrip } from "../data/trips";
import { celebrateConfirmation, celebrationCardFor } from "./celebrations";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";

// SUC-45: a celebration card pushed into the Trip's group when a confirmation makes a Collection fully
// paid, or the bigger all-paid card when it makes every Collection fully paid. Obviously fake IDs.
const GROUP = "C00000000000000000000000000000000";
const LIFF = "https://liff.line.me/1234567890-AbCdEfGh";
const HERO = "https://trippuan.example/cards/all-paid-v1.png";
const EVERYONE = ["ต้น", "แพร", "กาย", "มิ้นท์", "น้อง"];

let pushes: Array<{ to: string; messages: LineMessage[] }> = [];
let pushFails = false;
const line: LineClient = {
  reply: async () => {},
  push: async (to, messages) => {
    if (pushFails) throw new Error("LINE refused");
    pushes.push({ to, messages });
  },
  content: async () => new Uint8Array(),
};
const deps = () => ({
  db: fake.db,
  line,
  links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }),
  heroImageUrl: HERO,
});
const celebrate = (tripId: string, paymentId: string) => celebrateConfirmation(deps(), { tripId, paymentId });
const altText = () => pushes.at(-1)!.messages[0]!.altText as string;
const json = () => JSON.stringify(pushes.at(-1)!.messages);

async function link(tripId: string) {
  const { code } = await createGroupLinkCode.execute(ton(), { tripId });
  await linkGroup.execute(ton(), { code, groupId: GROUP });
}

/** แพร (the Money holder) records a payment by hand, then the trigger runs, as the action does. */
async function record(tripId: string, collectionId: string, name: string, amount = "10,000") {
  const { paymentId } = await recordPayment.execute(prae(), {
    tripId,
    collectionId,
    memberId: memberIdOf(name),
    amount,
    receivedDate: "2026-12-03",
    method: "cash",
  });
  return { paymentId, outcome: await celebrate(tripId, paymentId) };
}

async function payEveryone(tripId: string, collectionId: string, names: string[], amount?: string) {
  let last;
  for (const name of names) last = await record(tripId, collectionId, name, amount);
  return last!;
}

/** The Slip trip (5 Members, Collection 1 ฿10,000 each) with a second Collection of ฿1,000 each. */
async function twoCollections(options: { linked?: boolean; amounts?: Record<string, string> } = {}) {
  const { tripId, collectionId } = await setup();
  const amounts = Object.fromEntries(Object.entries(options.amounts ?? {}).map(([name, amount]) => [memberIdOf(name), amount]));
  const second = await createCollection.execute(ton(), { tripId, amount: "1,000", dueDate: "2027-02-15", amounts });
  if (options.linked !== false) await link(tripId);
  return { tripId, collectionId, secondId: second.collectionId };
}

beforeEach(() => {
  resetSlipTrip();
  pushes = [];
  pushFails = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("celebrateConfirmation", () => {
  it("pushes card A to the group when a payment by hand makes the Collection fully paid", async () => {
    const { tripId, collectionId } = await twoCollections();
    for (const name of EVERYONE.slice(0, 4)) expect((await record(tripId, collectionId, name)).outcome).toBe("none");
    expect(pushes).toHaveLength(0);

    const { paymentId, outcome } = await record(tripId, collectionId, "น้อง");
    expect(outcome).toBe("sent");
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.to).toBe(GROUP);
    expect(altText()).toBe("เก็บเงินรอบที่ 1 ครบแล้ว ทุกคนจ่ายครบ 5 คน");
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}`);
    // Group rule (SUC-77): no Member name and no ฿ figure, the Pool total included.
    for (const name of EVERYONE) expect(json()).not.toContain(name);
    expect(json()).not.toMatch(/฿|50,000|10,000/);
    expect(fake.tables("celebrations_sent")).toEqual([
      expect.objectContaining({ tripId, collectionId, kind: "collection", paymentId, result: "sent" }),
    ]);
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ recipientCount: 5, messageType: "celebration" })]);
  });

  it("sends no card for an archived Trip (SUC-46)", async () => {
    const { tripId, collectionId } = await twoCollections();
    for (const name of EVERYONE.slice(0, 4)) await record(tripId, collectionId, name);
    const { paymentId } = await recordPayment.execute(prae(), {
      tripId,
      collectionId,
      memberId: memberIdOf("น้อง"),
      amount: "10,000",
      receivedDate: "2026-12-03",
      method: "cash",
    });
    // Archived between the confirmation and the trigger.
    fake.tables("trips")[0]!.archivedAt = "2026-12-03T04:00:00.000Z";
    expect(await celebrate(tripId, paymentId)).toBe("none");
    expect(pushes).toHaveLength(0);
    expect(fake.tables("celebrations_sent")).toHaveLength(0);
  });

  it("leaves exempt (฿0) Members out of fully paid and out of the count", async () => {
    const { tripId, secondId } = await twoCollections({ amounts: { น้อง: "0" } });
    const { outcome } = await payEveryone(tripId, secondId, EVERYONE.slice(0, 4), "1,000");
    expect(outcome).toBe("sent");
    expect(altText()).toContain("ครบ 4 คน");
  });

  it("celebrates a Slip the Money holder confirms", async () => {
    const { tripId, collectionId } = await twoCollections();
    await payEveryone(tripId, collectionId, ["ต้น", "แพร", "มิ้นท์", "น้อง"]);
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0200") });
    const { paymentId } = await confirmSlip.execute(prae(), { tripId, slipId: slipRow().$id, amount: "10,000" });

    expect(await celebrate(tripId, paymentId)).toBe("sent");
    expect(altText()).toContain("ครบ 5 คน");
  });

  it("sends once only: not again for the same confirmation, nor for a later extra payment", async () => {
    const { tripId, collectionId } = await twoCollections();
    const { paymentId } = await payEveryone(tripId, collectionId, EVERYONE);
    expect(await celebrate(tripId, paymentId)).toBe("none");
    expect((await record(tripId, collectionId, "กาย", "500")).outcome).toBe("none");
    expect(pushes).toHaveLength(1);
    expect(fake.tables("celebrations_sent")).toHaveLength(1);
  });

  it("sends only the all-paid card when the confirmation makes every Collection fully paid", async () => {
    const { tripId, collectionId, secondId } = await twoCollections();
    await payEveryone(tripId, collectionId, EVERYONE);
    expect(pushes).toHaveLength(1);

    const { outcome } = await payEveryone(tripId, secondId, EVERYONE, "1,000");
    expect(outcome).toBe("sent");
    expect(pushes).toHaveLength(2);
    expect(pushes[1]!.messages).toHaveLength(1);
    expect(altText()).toBe("เงินกองกลางครบทุกรอบแล้ว เก็บเงิน 2 รอบ ทุกคนจ่ายครบ 5 คน");
    expect(json()).toContain(HERO);
    expect(json()).not.toMatch(/฿|55,000/);
    expect(json()).toContain(`"uri":"${LIFF}/trips/${tripId}"`);
    expect(fake.tables("celebrations_sent").map((r) => [r.kind, r.collectionId, r.result])).toEqual([
      ["collection", collectionId, "sent"],
      ["all", null, "sent"],
      ["collection", secondId, "sent"],
    ]);
  });

  it("sends the all-paid card for a Trip's only Collection", async () => {
    const { tripId, collectionId } = await setup();
    await link(tripId);
    expect((await payEveryone(tripId, collectionId, EVERYONE)).outcome).toBe("sent");
    expect(pushes).toHaveLength(1);
    expect(altText()).toContain("ครบทุกรอบ");
  });

  it("pushes nothing past the month's quota, and offers the share to the Member who confirmed", async () => {
    const { tripId, collectionId } = await twoCollections();
    fake.tables("push_log").push({ $id: "full", month: "2026-12", recipientCount: 300, messageType: "reminder" });
    const { paymentId, outcome } = await payEveryone(tripId, collectionId, EVERYONE);

    expect(outcome).toBe("quota");
    expect(pushes).toHaveLength(0);
    expect(fake.tables("celebrations_sent")).toEqual([expect.objectContaining({ kind: "collection", result: "quota" })]);
    const share = await findCelebrationToShareFor(prae(), tripId, paymentId);
    expect(share).toEqual({ kind: "collection", collectionId });
    expect(await findCelebrationToShareFor(guy(), tripId, paymentId)).toBeNull();
    expect(await findCelebrationToShareFor(ton(), tripId, paymentId)).toBeNull();

    const card = await celebrationCardFor(deps(), tripId, share!);
    expect(card?.altText).toBe("เก็บเงินรอบที่ 1 ครบแล้ว ทุกคนจ่ายครบ 5 คน");
    // Still once only: a retry pushes nothing.
    expect(await celebrate(tripId, paymentId)).toBe("none");
  });

  it("pushes nothing when the Trip has no linked group, and offers the share", async () => {
    const { tripId, collectionId } = await twoCollections({ linked: false });
    const { paymentId, outcome } = await payEveryone(tripId, collectionId, EVERYONE);

    expect(outcome).toBe("no-group");
    expect(pushes).toHaveLength(0);
    expect(fake.tables("push_log")).toHaveLength(0);
    expect(await findCelebrationToShareFor(prae(), tripId, paymentId)).toEqual({ kind: "collection", collectionId });
  });

  it("offers nothing to share once the card was pushed", async () => {
    const { tripId, collectionId } = await twoCollections();
    const { paymentId } = await payEveryone(tripId, collectionId, EVERYONE);
    expect(await findCelebrationToShareFor(prae(), tripId, paymentId)).toBeNull();
  });

  it("sends nothing for a Collection only one Member owes", async () => {
    const { tripId, secondId } = await twoCollections({ amounts: { ต้น: "0", แพร: "0", มิ้นท์: "0", น้อง: "0" } });
    expect((await record(tripId, secondId, "กาย", "1,000")).outcome).toBe("none");
    expect(pushes).toHaveLength(0);
    expect(fake.tables("celebrations_sent")).toHaveLength(0);
  });

  it("sends nothing for a Trip with one Member", async () => {
    at("2026-12-01T03:00:00.000Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "เดี่ยว", destination: "Chiang Mai", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      promptPayId: "0812345678",
    });
    await link(tripId);
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "1,000", dueDate: "2027-01-15" });
    const { paymentId } = await recordPayment.execute(ton(), {
      tripId,
      collectionId,
      memberId: memberIdOf("ต้น"),
      amount: "1,000",
      receivedDate: "2026-12-01",
      method: "cash",
    });
    expect(await celebrate(tripId, paymentId)).toBe("none");
    expect(pushes).toHaveLength(0);
    expect(fake.tables("celebrations_sent")).toHaveLength(0);
  });

  it("never fails the confirmation: LINE refusing the push leaves the payment confirmed and offers the share", async () => {
    const { tripId, collectionId } = await twoCollections();
    pushFails = true;
    const { paymentId, outcome } = await payEveryone(tripId, collectionId, EVERYONE);

    expect(outcome).toBe("failed");
    expect(fake.tables("payments").find((p) => p.$id === paymentId)).toMatchObject({ status: "confirmed" });
    expect(await findCelebrationToShareFor(prae(), tripId, paymentId)).toEqual({ kind: "collection", collectionId });
  });

  it("never throws, and logs no values, when the database fails", async () => {
    const { tripId, collectionId } = await twoCollections();
    const { paymentId } = await recordPayment.execute(prae(), {
      tripId,
      collectionId,
      memberId: memberIdOf("กาย"),
      amount: "10,000",
      receivedDate: "2026-12-03",
      method: "cash",
    });
    const broken = { ...fake.db, listRows: () => Promise.reject(new Error(`down ${tripId}`)) } as unknown as typeof fake.db;

    expect(await celebrateConfirmation({ ...deps(), db: broken }, { tripId, paymentId })).toBe("error");
    expect(console.error).toHaveBeenCalledWith("Celebration failed:", "Error");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(tripId);
  });
});

describe("no Pool total on a celebration card (SUC-77)", () => {
  it("card A and card C carry no ฿ figure, whoever paid what", async () => {
    const { tripId, collectionId, secondId } = await twoCollections();
    await payEveryone(tripId, collectionId, EVERYONE.slice(0, 4));
    expect((await record(tripId, collectionId, "น้อง", "10,123")).outcome).toBe("sent");
    expect(altText()).toContain("ครบ 5 คน");
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);

    expect((await payEveryone(tripId, secondId, EVERYONE, "1,000")).outcome).toBe("sent");
    expect(altText()).toContain("ครบทุกรอบ");
    expect(json()).not.toMatch(/฿|บาท|\d,\d{3}/);
  });

  it("a Collection 2 Members owe still gets its card, by count alone", async () => {
    // Collection 2: only กาย and น้อง owe.
    const { tripId, secondId } = await twoCollections({ amounts: { ต้น: "0", แพร: "0", มิ้นท์: "0", น้อง: "1,500" } });
    await record(tripId, secondId, "กาย", "1,000");
    expect((await record(tripId, secondId, "น้อง", "1,500")).outcome).toBe("sent");
    expect(altText()).toContain("ครบ 2 คน");
    expect(json()).not.toMatch(/฿|\d,\d{3}/);
  });
});
