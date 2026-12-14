import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createCollection } from "../data/collections";
import { createMonthlyCollections } from "../data/monthly-collections";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { addNameOnlyMember, joinTrip } from "../data/members";
import type { Actor, MutationContext } from "../data/mutation";
import { recordPayment } from "../data/payments";
import { createTrip } from "../data/trips";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";
import { receiveReminderCron, sendCollectionReminders } from "./reminders";

// SUC-37: the C3 reminder, pushed 3 days and 1 day before a Collection's due date. Obviously fake IDs.
const TON: Actor = { userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" };
const MINT: Actor = { userId: "Ufedcba9876543210fedcba9876543210", name: "มิ้นท์" };
const GROUP = "C00000000000000000000000000000000";
const LIFF = "https://liff.line.me/1234567890-AbCdEfGh";
const DUE = "2027-01-15";
/** 09:00 in Bangkok on a day in January 2027. */
const nineAm = (day: number) => new Date(`2027-01-${String(day).padStart(2, "0")}T02:00:00.000Z`);

let fake = fakeTablesDb();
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
const deps = () => ({ db: fake.db, line, links: appLinks({ liffId: "1234567890-AbCdEfGh", origin: "https://trippuan.example" }) });
const as = (actor: Actor): MutationContext => ({ actor, db: fake.db });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;
const run = (day: number) => sendCollectionReminders(deps(), nineAm(day));
const json = () => JSON.stringify(pushes.at(-1)!.messages);
const altText = () => pushes.at(-1)!.messages[0]!.altText as string;

/** ต้น's Trip with มิ้นท์, name-only กาย and นุ่น; Collection 1 due 15 Jan, ฿1,000 each. */
async function newTrip(options: { link?: boolean; amounts?: Record<string, string>; name?: string } = {}) {
  vi.setSystemTime(nineAm(1));
  const { tripId } = await createTrip.execute(as(TON), {
    details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  await joinTrip.execute(as(MINT), { token: fake.tables("invites")[0]!.token as string });
  await addNameOnlyMember.execute(as(TON), { tripId, name: "กาย" });
  await addNameOnlyMember.execute(as(TON), { tripId, name: "นุ่น" });
  const amounts = Object.fromEntries(Object.entries(options.amounts ?? {}).map(([name, amount]) => [memberIdOf(name), amount]));
  const { collectionId } = await createCollection.execute(as(TON), { tripId, name: options.name ?? "", amount: "1,000", dueDate: DUE, amounts });
  if (options.link !== false) {
    const { code } = await createGroupLinkCode.execute(as(TON), { tripId });
    await linkGroup.execute(as(TON), { code, groupId: GROUP });
  }
  return { tripId, collectionId };
}

const pay = (tripId: string, collectionId: string, name: string, amount = "1,000") =>
  recordPayment.execute(as(TON), { tripId, collectionId, memberId: memberIdOf(name), amount, receivedDate: "2027-01-01", method: "cash" });

const slipWaiting = (tripId: string, collectionId: string, name: string) =>
  fake.tables("payments").push({
    $id: `waiting-${name}`,
    $createdAt: new Date().toISOString(),
    tripId,
    collectionId,
    memberId: memberIdOf(name),
    amountSatang: 100_000,
    status: "waiting",
    via: "slip",
    method: null,
    recordedByMemberId: null,
    confirmedAt: null,
  });

beforeEach(() => {
  fake = fakeTablesDb();
  pushes = [];
  pushFails = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("sendCollectionReminders", () => {
  it("3 days before the due date, pushes C3 to the linked group with who is unpaid and a Pay button", async () => {
    const { tripId, collectionId } = await newTrip();
    await pay(tripId, collectionId, "มิ้นท์");
    slipWaiting(tripId, collectionId, "นุ่น");

    expect(await run(12)).toEqual({ sent: 1, skipped: 0 });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.to).toBe(GROUP);
    expect(altText()).toContain("อีก 3 วันครบกำหนด");
    expect(altText()).toContain("จ่ายแล้ว 1 จาก 4 คน");
    // นุ่น's Slip is waiting: she isn't counted as unpaid. Nobody is named and no amount shows (SUC-77).
    expect(altText()).toContain("ยังไม่จ่าย 2 คน");
    for (const name of ["ต้น", "มิ้นท์", "กาย", "นุ่น"]) expect(json()).not.toContain(name);
    expect(json()).not.toMatch(/฿|คนละ|1,000/);
    expect(json()).toContain(`${LIFF}/trips/${tripId}/collections/${collectionId}/pay`);
    expect(fake.tables("reminders_sent")).toEqual([
      expect.objectContaining({ tripId, collectionId, kind: "3-days", date: "2027-01-12", result: "sent" }),
    ]);
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ recipientCount: 4, messageType: "reminder" })]);
  });

  it("1 day before, says tomorrow", async () => {
    await newTrip();
    await run(14);
    expect(altText()).toContain("พรุ่งนี้ครบกำหนด");
    expect(fake.tables("reminders_sent")).toEqual([expect.objectContaining({ kind: "1-day", date: "2027-01-14" })]);
  });

  // SUC-111: Ch picked one reminder a week for weekly plans, the day before each due date.
  it("a weekly plan's rounds get the 1-day reminder only; a monthly plan's get both", async () => {
    const { tripId } = await newTrip();
    // Weekly: 22 and 29 Jan. Monthly: 22 Jan and 22 Feb. (The one-off Collection is due 15 Jan.)
    await createMonthlyCollections.execute(as(TON), { tripId, name: "", cadence: "weekly", amount: "100", dueDate: "2027-01-22", untilDate: "2027-01-29", target: "" });
    await createMonthlyCollections.execute(as(TON), { tripId, name: "", cadence: "monthly", amount: "100", dueDate: "2027-01-22", untilDate: "2027-02-22", target: "" });
    const planOf = (cadence: "weekly" | "monthly") => {
      const plans = fake.tables("collections").filter((c) => c.planId && c.dueDate === "2027-01-29");
      const weeklyPlan = plans[0]!.planId;
      return fake.tables("collections").filter((c) => (cadence === "weekly" ? c.planId === weeklyPlan : c.planId && c.planId !== weeklyPlan)).map((c) => c.$id);
    };
    await run(19); // 3 days before 22 Jan
    await run(21); // 1 day before 22 Jan
    await run(26); // 3 days before 29 Jan
    await run(28); // 1 day before 29 Jan
    const sent = (ids: string[]) => fake.tables("reminders_sent").filter((r) => ids.includes(r.collectionId as string)).map((r) => [r.kind, r.date]);
    expect(sent(planOf("weekly"))).toEqual([
      ["1-day", "2027-01-21"],
      ["1-day", "2027-01-28"],
    ]);
    expect(sent(planOf("monthly"))).toEqual([
      ["3-days", "2027-01-19"],
      ["1-day", "2027-01-21"],
    ]);
  });

  it("sends nothing on other days: at most 2 reminders per Collection", async () => {
    await newTrip();
    for (const day of [10, 11, 13, 15, 16]) await run(day);
    expect(pushes).toHaveLength(0);
  });

  it("a rerun on the same day never sends twice", async () => {
    await newTrip();
    await run(12);
    expect(await run(12)).toEqual({ sent: 0, skipped: 0 });
    expect(pushes).toHaveLength(1);
  });

  it("sends nothing when nobody is unpaid", async () => {
    const { tripId, collectionId } = await newTrip();
    for (const name of ["ต้น", "มิ้นท์", "กาย"]) await pay(tripId, collectionId, name);
    slipWaiting(tripId, collectionId, "นุ่น");
    await run(12);
    expect(pushes).toHaveLength(0);
    expect(fake.tables("reminders_sent")).toHaveLength(0);
  });

  it("leaves out exempt Members, and shows no amount when Members owe different amounts", async () => {
    await newTrip({ amounts: { กาย: "0", นุ่น: "2,500" } });
    await run(12);
    expect(altText()).toContain("จ่ายแล้ว 0 จาก 3 คน");
    expect(altText()).not.toContain("กาย");
    expect(json()).not.toContain("฿");
  });

  it("for a Collection only one Member owes, shows no amount and no name, in the card or its altText (SUC-55)", async () => {
    // A top-up for นุ่น: everyone else at ฿0. Any amount, or her name as unpaid, would be her own amount.
    await newTrip({ amounts: { ต้น: "0", มิ้นท์: "0", กาย: "0", นุ่น: "1,800" } });
    await run(12);
    expect(pushes).toHaveLength(1);
    expect(altText()).toContain("จ่ายแล้ว 0 จาก 1 คน");
    expect(altText()).not.toContain("นุ่น");
    expect(altText()).toContain("ยังไม่จ่าย 1 คน");
    expect(json()).not.toContain("นุ่น");
    expect(json()).not.toMatch(/฿|1,800|คนละ/);
    expect(json()).toContain("กดจ่ายเลยเพื่อดูว่าคุณต้องจ่ายเท่าไร");
  });

  it("for a Collection only one Member owes, uses the default name, not the typed one (SUC-64)", async () => {
    await newTrip({ name: "ค่าห้องเดี่ยวของนุ่น", amounts: { ต้น: "0", มิ้นท์: "0", กาย: "0", นุ่น: "1,800" } });
    await run(12);
    expect(json()).toContain("เก็บเงินรอบที่ 1");
    expect(json()).not.toContain("ค่าห้องเดี่ยว");
    expect(json()).not.toContain("นุ่น");
  });

  it("for a Collection 2 or more Members owe, keeps the typed name (SUC-64)", async () => {
    await newTrip({ name: "ค่าที่พัก", amounts: { ต้น: "0", มิ้นท์: "0" } });
    await run(12);
    expect(json()).toContain("ค่าที่พัก");
  });

  it("with 2 Members owing the same, shows the counts only: no amount and nobody named (SUC-77)", async () => {
    await newTrip({ amounts: { ต้น: "0", มิ้นท์: "0" } });
    await run(12);
    expect(altText()).toContain("จ่ายแล้ว 0 จาก 2 คน · ยังไม่จ่าย 2 คน");
    expect(json()).not.toMatch(/฿|1,000|กาย|นุ่น/);
  });

  it("only for a Trip linked to a group, and not Closed", async () => {
    const { tripId } = await newTrip({ link: false });
    await run(12);
    expect(pushes).toHaveLength(0);
    expect(fake.tables("reminders_sent")).toHaveLength(0);

    const { code } = await createGroupLinkCode.execute(as(TON), { tripId });
    await linkGroup.execute(as(TON), { code, groupId: GROUP });
    fake.tables("trips")[0]!.closedAt = "2027-01-13T00:00:00.000Z";
    await run(14);
    expect(pushes).toHaveLength(0);
  });

  it("sends nothing for an archived Trip (SUC-46), and again once it is brought back", async () => {
    await newTrip();
    fake.tables("trips")[0]!.archivedAt = "2027-01-10T00:00:00.000Z";
    await run(12);
    expect(pushes).toHaveLength(0);
    expect(fake.tables("reminders_sent")).toHaveLength(0);
    fake.tables("trips")[0]!.archivedAt = null;
    await run(14);
    expect(pushes).toHaveLength(1);
  });

  it("skips the push but leaves its marker when the month's quota would be passed", async () => {
    await newTrip();
    fake.tables("push_log").push({ $id: "earlier", month: "2027-01", recipientCount: 297, messageType: "reminder" });
    expect(await run(12)).toEqual({ sent: 0, skipped: 1 });
    expect(pushes).toHaveLength(0);
    expect(fake.tables("reminders_sent")).toEqual([expect.objectContaining({ kind: "3-days", result: "quota" })]);
    await run(12);
    expect(pushes).toHaveLength(0);
  });

  it("a push LINE refuses is marked and not retried the same day", async () => {
    await newTrip();
    pushFails = true;
    expect(await run(12)).toEqual({ sent: 0, skipped: 1 });
    expect(fake.tables("reminders_sent")).toEqual([expect.objectContaining({ result: "failed" })]);
    pushFails = false;
    await run(12);
    expect(pushes).toHaveLength(0);
  });

  it("logs counts only: no IDs, names or amounts", async () => {
    await newTrip();
    await run(12);
    const logged = JSON.stringify([...vi.mocked(console.info).mock.calls, ...vi.mocked(console.warn).mock.calls]);
    expect(logged).not.toMatch(/U[0-9a-f]{32}|C[0-9a-f]{32}|ต้น|฿|โตเกียว/);
  });
});

describe("receiveReminderCron", () => {
  const request = (authorization?: string) =>
    new Request("https://trippuan.example/api/cron/reminders", { headers: authorization ? { authorization } : {} });
  const job = vi.fn(async () => ({ sent: 0, skipped: 0 }));

  beforeEach(() => {
    job.mockClear();
    vi.stubEnv("CRON_SECRET", "fake-cron-secret-0123456789abcdef");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("runs the job for Vercel Cron's bearer secret", async () => {
    const response = await receiveReminderCron(request("Bearer fake-cron-secret-0123456789abcdef"), job);
    expect(response.status).toBe(200);
    expect(job).toHaveBeenCalledOnce();
  });

  it.each([undefined, "Bearer wrong", "fake-cron-secret-0123456789abcdef", "Bearer fake-cron-secret-0123456789abcdeX"])(
    "refuses %s with 401 and runs nothing",
    async (authorization) => {
      expect((await receiveReminderCron(request(authorization), job)).status).toBe(401);
      expect(job).not.toHaveBeenCalled();
    },
  );

  it("refuses everything when CRON_SECRET isn't set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await receiveReminderCron(request("Bearer "), job)).status).toBe(500);
    expect(job).not.toHaveBeenCalled();
  });
});
