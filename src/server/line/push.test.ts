import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createGroupLinkCode, linkGroup } from "../data/group-links";
import { addNameOnlyMember } from "../data/members";
import type { MutationContext } from "../data/mutation";
import { createTrip } from "../data/trips";
import { createLineClient } from "./client";
import { MONTHLY_PUSH_QUOTA, sendDirectPush, sendPush } from "./push";

const CREATOR_ID = "U0123456789abcdef0123456789abcdef";
const GROUP_ID = "C00000000000000000000000000000000";
const TOKEN = "fake-access-token";
const MESSAGES = [{ type: "text", text: "เตือน" }];

let fake = fakeTablesDb();
let calls: Array<{ url: string; init: RequestInit }> = [];
let status = 200;
const fakeFetch = async (url: string, init: RequestInit) => {
  calls.push({ url, init });
  return new Response("{}", { status });
};
const line = () => createLineClient({ channelAccessToken: TOKEN, fetch: fakeFetch });
const creator = (): MutationContext => ({ actor: { userId: CREATOR_ID, name: "ต้น" }, db: fake.db });

/** A Trip with `members` Members (the creator plus name-only ones), linked to GROUP_ID. */
async function linkedTrip(members: number) {
  const { tripId } = await createTrip.execute(creator(), {
    details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  for (let i = 1; i < members; i++) await addNameOnlyMember.execute(creator(), { tripId, name: `เพื่อน ${i}` });
  const { code } = await createGroupLinkCode.execute(creator(), { tripId });
  await linkGroup.execute(creator(), { code, groupId: GROUP_ID });
  return tripId;
}

const logged = (month: string, recipientCount: number) =>
  fake.tables("push_log").push({ $id: `p${fake.tables("push_log").length}`, month, recipientCount, messageType: "reminder" });

beforeEach(() => {
  fake = fakeTablesDb();
  calls = [];
  status = 200;
  vi.useFakeTimers({ toFake: ["Date"] });
  // 1 Feb 2027, 00:30 in Bangkok: still 31 Jan in UTC.
  vi.setSystemTime(new Date("2027-01-31T17:30:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sendPush", () => {
  it("pushes a reminder to the Trip's group and logs the month, recipients and type", async () => {
    const tripId = await linkedTrip(6);
    const result = await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES });

    expect(result).toEqual({ sent: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.line.me/v2/bot/message/push");
    expect(new Headers(calls[0]!.init.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ to: GROUP_ID, messages: MESSAGES });
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ month: "2027-02", recipientCount: 6, messageType: "reminder" })]);
  });

  it.each(["slip-confirmed", "slip-rejected"] as const)("refuses %s: that message type is switched off", async (type) => {
    const tripId = await linkedTrip(2);
    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type, messages: MESSAGES })).toEqual({ sent: false, reason: "type-off" });
    expect(calls).toHaveLength(0);
    expect(fake.tables("push_log")).toHaveLength(0);
  });

  it("refuses a Trip with no linked group", async () => {
    const tripId = await linkedTrip(2);
    fake.tables("group_links")[0]!.groupId = null;
    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES })).toEqual({ sent: false, reason: "no-group" });
    expect(calls).toHaveLength(0);
  });

  it("counts a push to a 20-person Trip as 20, and refuses one that would pass 300 this month", async () => {
    expect(MONTHLY_PUSH_QUOTA).toBe(300);
    const tripId = await linkedTrip(20);
    logged("2027-02", 281);
    logged("2027-01", 300); // last month doesn't count

    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES })).toEqual({ sent: false, reason: "quota" });
    expect(calls).toHaveLength(0);
    expect(fake.tables("push_log")).toHaveLength(2);

    fake.tables("push_log")[0]!.recipientCount = 280;
    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES })).toEqual({ sent: true });
    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES })).toEqual({ sent: false, reason: "quota" });
    expect(calls).toHaveLength(1);
  });

  it("keeps the log entry when LINE refuses the push, so the count never runs low", async () => {
    const tripId = await linkedTrip(3);
    status = 429;
    expect(await sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES })).toEqual({ sent: false, reason: "failed" });
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ recipientCount: 3 })]);
  });
});

// SUC-84, ADR 0009 section 7 and test 39: the Pool digest is the first push type to stop, at 200 of the 300.
describe("the Pool digest's cap at 200 (SUC-84)", () => {
  const digest = (tripId: string) => sendPush({ db: fake.db, line: line() }, { tripId, type: "pool-digest", messages: MESSAGES });
  const reminder = (tripId: string) => sendPush({ db: fake.db, line: line() }, { tripId, type: "reminder", messages: MESSAGES });

  it("is refused once the month has used 200, while a reminder is still sent", async () => {
    const tripId = await linkedTrip(1);
    logged("2027-02", 200);
    expect(await digest(tripId)).toEqual({ sent: false, reason: "quota" });
    expect(calls).toHaveLength(0);
    // The refused digest took its log entry back.
    expect(fake.tables("push_log")).toHaveLength(1);
    expect(await reminder(tripId)).toEqual({ sent: true });
  });

  it("with 198 used, a digest to a group of 5 is refused; with 195 used, it is sent and the month stands at 200", async () => {
    const tripId = await linkedTrip(5);
    logged("2027-02", 198);
    expect(await digest(tripId)).toEqual({ sent: false, reason: "quota" });
    expect(calls).toHaveLength(0);

    fake.tables("push_log")[0]!.recipientCount = 195;
    expect(await digest(tripId)).toEqual({ sent: true });
    expect(fake.tables("push_log").reduce((sum, row) => sum + (row.recipientCount as number), 0)).toBe(200);
    expect(fake.tables("push_log").at(-1)).toEqual(expect.objectContaining({ recipientCount: 5, messageType: "pool-digest" }));
  });

  it("counts once per Member of the group", async () => {
    const tripId = await linkedTrip(3);
    await digest(tripId);
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ recipientCount: 3, messageType: "pool-digest" })]);
  });

  it("other push types still go to 300", async () => {
    const tripId = await linkedTrip(5);
    logged("2027-02", 291);
    expect(await reminder(tripId)).toEqual({ sent: true });
    expect(await reminder(tripId)).toEqual({ sent: false, reason: "quota" });
  });
});

describe("sendDirectPush (SUC-62: 1:1 notices)", () => {
  it("pushes to one person, counted as one recipient", async () => {
    const result = await sendDirectPush({ db: fake.db, line: line() }, { to: CREATOR_ID, type: "receiving-account", messages: MESSAGES });
    expect(result).toEqual({ sent: true });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ to: CREATOR_ID, messages: MESSAGES });
    expect(fake.tables("push_log")).toEqual([expect.objectContaining({ month: "2027-02", recipientCount: 1, messageType: "receiving-account" })]);
  });

  it("a person who blocked the bot: failed, quietly, and the ID is never logged", async () => {
    status = 403;
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sendDirectPush({ db: fake.db, line: line() }, { to: CREATOR_ID, type: "receiving-account", messages: MESSAGES })).toEqual({ sent: false, reason: "failed" });
    expect(JSON.stringify(error.mock.calls)).not.toContain(CREATOR_ID);
  });

  it("shares the 300 a month with group pushes", async () => {
    logged("2027-02", 300);
    expect(await sendDirectPush({ db: fake.db, line: line() }, { to: CREATOR_ID, type: "receiving-account", messages: MESSAGES })).toEqual({ sent: false, reason: "quota" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a switched-off type", async () => {
    expect(await sendDirectPush({ db: fake.db, line: line() }, { to: CREATOR_ID, type: "slip-confirmed", messages: MESSAGES })).toEqual({ sent: false, reason: "type-off" });
    expect(calls).toHaveLength(0);
  });

  // SUC-91: a 1:1 card may carry names and ฿, so it only ever goes to a LINE user ID.
  it.each([
    ["a group ID", GROUP_ID],
    ["a room ID", "R00000000000000000000000000000000"],
    ["a user ID with a capital hex letter", "U0123456789ABCDEF0123456789abcdef"],
    ["a user ID one character short", "U0123456789abcdef0123456789abcde"],
    ["a user ID with something after it", `${CREATOR_ID}\n`],
    ["junk", "everyone"],
    ["nothing", ""],
  ])("refuses %s: nothing is sent or counted, and one line is logged without the ID", async (_what, to) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await sendDirectPush({ db: fake.db, line: line() }, { to, type: "receiving-account", messages: MESSAGES })).toEqual({ sent: false, reason: "failed" });
    expect(calls).toHaveLength(0);
    expect(fake.tables("push_log")).toHaveLength(0);
    expect(warn.mock.calls).toEqual([["LINE 1:1 push refused: not a LINE user ID (receiving-account)"]]);
    warn.mockRestore();
  });
});
