import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { PERSONAL_ACCOUNT_DELAY_MS } from "../data/receiving-account-delay";
import { getMyPersonalAccountFor, setMyPersonalAccount } from "../data/account-promptpay";
import type { MutationContext } from "../data/mutation";
import { acceptMoneyHolder, changeReceivingAccount, proposeMoneyHolder } from "../data/pool-wallets";
import { createTrip } from "../data/trips";
import type { Locale } from "@/strings/locale";
import type { LineClient, LineMessage } from "./client";
import { appLinks } from "./links";
import {
  afterReceivingAccountChange,
  noticeMoneyHolderAccepted,
  noticeOwnAccountChanged,
  noticeReceivingAccountChange,
  type NoticeDeps,
  type NoticeSent,
} from "./receiving-account-notices";

const TON = "U0123456789abcdef0123456789abcdef"; // Trip creator
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";
const GROUP = "C00000000000000000000000000000000";
const OLD = "0812345678";
const NEW = "0898765432";
const NOW = "2026-12-06T07:30:00.000Z";

let fake = fakeTablesDb();
let pushed: { to: string; messages: LineMessage[] }[] = [];
let refuse = new Set<string>();
let locales: Record<string, Locale> = {};
const line: LineClient = {
  reply: async () => undefined,
  content: async () => new Uint8Array(),
  push: async (to, messages) => {
    if (refuse.has(to)) throw new Error("LINE API refused the call: 403");
    pushed.push({ to, messages });
  },
};
const deps = (): NoticeDeps => ({
  db: fake.db,
  line,
  links: appLinks({ liffId: undefined, origin: "https://trippuan.example" }),
  localeOf: async (userId) => locales[userId] ?? "th",
});
const as = (userId: string, name: string): MutationContext => ({ actor: { userId, name, signedInAt: new Date().toISOString() }, db: fake.db });
const ton = () => as(TON, "ต้น");
const prae = () => as(PRAE, "แพร");

async function trip({ linked = true } = {}) {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: OLD,
  });
  fake.tables("members").push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร" });
  fake.tables("members").push({ $id: "m-guy", tripId, userId: GUY, name: "กาย" });
  if (linked) fake.tables("group_links").push({ $id: "gl", tripId, groupId: GROUP });
  return tripId;
}
const someSlip = (tripId: string) => fake.tables("slips").push({ $id: "slip-1", tripId, memberId: "m-guy", status: "waiting" });

/** Every text a person reads in a message: altText and each text component. Never the button's URI. */
function textsOf(message: LineMessage): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (typeof o.altText === "string") found.push(o.altText);
    if (o.type === "text" && typeof o.text === "string") found.push(o.text);
    for (const [key, value] of Object.entries(o)) if (key !== "action") walk(value);
  };
  walk(message);
  return found;
}
const read = (to: string) => pushed.filter((p) => p.to === to).flatMap((p) => p.messages.flatMap(textsOf)).join("\n");
const uris = () => JSON.stringify(pushed).match(/"uri":"[^"]+"/g) ?? [];

beforeEach(() => {
  fake = fakeTablesDb();
  pushed = [];
  refuse = new Set();
  locales = {};
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

/** The content rules (security 12188): in the group no account digits at all; anywhere at most 4 in a row. */
function expectContentRules() {
  for (const { to, messages } of pushed) {
    const text = messages.flatMap(textsOf).join("\n");
    expect(text).not.toMatch(/\d{5,}/);
    expect(text).not.toMatch(/฿|บาท|QR/);
    if (to === GROUP) {
      expect(text).not.toMatch(/\d{3,}/);
      for (const last4 of ["5678", "5432", "2222"]) expect(text).not.toContain(last4);
    }
  }
  // The only link opens the app: no code, token or cancel link.
  for (const uri of uris()) expect(uri).toMatch(/^"uri":"https:\/\/trippuan\.example\/(trips\/[A-Za-z0-9]+|account\/promptpay)"$/);
}

describe("a receiving-account change that waits 12 hours", () => {
  it("tells the Money holder ('you'), the Trip creator and the group once each; last 4 digits only, none in the group", async () => {
    const tripId = await trip();
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    const sent = await noticeReceivingAccountChange(deps(), tripId);

    expect(sent.map((s) => [s.to, s.result])).toEqual([
      ["holder", { sent: true }],
      ["creator", { sent: true }],
      ["group", { sent: true }],
    ]);
    expect(pushed.map((p) => p.to)).toEqual([PRAE, TON, GROUP]);
    expect(read(PRAE)).toContain("คุณขอเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น”");
    expect(read(PRAE)).toContain("บัญชีใหม่ลงท้าย 5432 จะเริ่มใช้ 7 ธ.ค. 02:30 น. ระหว่างนี้ยังใช้บัญชีเดิมลงท้าย 5678");
    expect(read(PRAE)).toContain("ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน 7 ธ.ค. 02:30 น.");
    expect(read(TON)).toContain("แพรขอเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น”");
    expect(read(TON)).toContain("ถ้าไม่ได้ขอเปลี่ยน เปิดแอปแล้วกดยกเลิกก่อน");
    expect(read(GROUP)).toContain("คนถือเงินขอเปลี่ยนบัญชีรับเงินของทริป เริ่มใช้ 7 ธ.ค. 02:30 น. ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง");
    expect(read(GUY)).toBe("");
    expectContentRules();
  });

  it("speaks each person's own language 1:1, and Thai in the group", async () => {
    const tripId = await trip();
    someSlip(tripId);
    locales[TON] = "en";
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await noticeReceivingAccountChange(deps(), tripId);
    expect(read(TON)).toContain("You asked to change the receiving account for “ญี่ปุ่น”");
    expect(read(TON)).toContain("7 Dec, 02:30");
    expect(read(GROUP)).toContain("ขอเปลี่ยนบัญชีรับเงินของทริป");
    expectContentRules();
  });
});

describe("a receiving-account change with no wait (nothing paid yet)", () => {
  it("tells the holder who is also the Trip creator once, and the group with no digits", async () => {
    const tripId = await trip();
    await changeReceivingAccount.execute(ton(), { tripId, promptPayId: NEW });
    await noticeReceivingAccountChange(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([TON, GROUP]);
    expect(read(TON)).toContain("ต้นเปลี่ยนบัญชีรับเงินของทริป “ญี่ปุ่น” แล้ว");
    expect(read(TON)).toContain("ตอนนี้ใช้บัญชีลงท้าย 5432");
    expect(read(GROUP)).toContain("คนถือเงินเปลี่ยนบัญชีรับเงินของทริปแล้ว ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง");
    expect(read(GROUP)).not.toContain("ต้น");
    expectContentRules();
  });
});

describe("a Trip created with no Trip account, and a Trip account that is a bank account (SUC-86)", () => {
  const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
  async function laterTrip() {
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      tripAccount: "later",
    });
    fake.tables("members").push({ $id: "m-prae", tripId, userId: PRAE, name: "แพร" });
    fake.tables("group_links").push({ $id: "gl", tripId, groupId: GROUP });
    return tripId;
  }

  it("says nothing while there is no Trip account: no notice can name one", async () => {
    const tripId = await laterTrip();
    expect(await noticeReceivingAccountChange(deps(), tripId)).toEqual([]);
    expect(await noticeMoneyHolderAccepted(deps(), tripId)).toEqual([]);
    expect(pushed).toEqual([]);
  });

  it("the first Trip account takes effect at once and its notice still goes out; the group gets no bank, digits or name", async () => {
    const tripId = await laterTrip();
    someSlip(tripId);
    expect(await changeReceivingAccount.execute(ton(), { tripId, ...BANK })).toEqual({ effectiveAt: null, firstSet: true });
    await noticeReceivingAccountChange(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([TON, GROUP]);
    expect(read(TON)).toContain("7890");
    expect(read(GROUP)).not.toMatch(/\d{3,}|บุญมา|สมใจ|กสิกร|KBANK|ต้น/i);
    expect(JSON.stringify(pushed)).not.toMatch(/1234567890|บุญมา|สมใจ/);
    expectContentRules();
  });

  it("a new Money holder accepting with a bank account: the group gets no bank, digits or name", async () => {
    const tripId = await laterTrip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(), { tripId, ...BANK });
    await noticeMoneyHolderAccepted(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([PRAE, TON, GROUP]);
    expect(read(GROUP)).not.toMatch(/\d{3,}|บุญมา|สมใจ|กสิกร|KBANK|แพร/i);
    expect(JSON.stringify(pushed)).not.toMatch(/1234567890|บุญมา|สมใจ/);
    expectContentRules();
  });
});

describe("a new Money holder accepting: the same notice, no wait", () => {
  it("tells the new holder ('you'), the Trip creator, and the group with no digits", async () => {
    const tripId = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: "m-prae" });
    await acceptMoneyHolder.execute(prae(), { tripId, promptPayId: "0822222222" });
    await noticeMoneyHolderAccepted(deps(), tripId);
    expect(pushed.map((p) => p.to)).toEqual([PRAE, TON, GROUP]);
    expect(read(PRAE)).toContain("คุณเป็นคนถือเงินของทริป “ญี่ปุ่น” แล้ว");
    expect(read(PRAE)).toContain("เงินของทริปจะโอนเข้าพร้อมเพย์ลงท้าย 2222");
    expect(read(TON)).toContain("แพรตอบรับเป็นคนถือเงินแล้ว");
    expect(read(GROUP)).toContain("ทริปนี้มีคนถือเงินคนใหม่แล้ว");
    expect(read(GROUP)).not.toContain("แพร");
    expectContentRules();
  });
});

describe("changing one's own PromptPay (security 12172)", () => {
  it("tells only that person, with the last 4 digits: what waits, with nobody owing them too", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: OLD });
    expect(await setMyPersonalAccount.execute(prae(), { promptPayId: NEW })).toBe("waiting");
    await noticeOwnAccountChanged(deps(), PRAE);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read(PRAE)).toContain("คุณขอเปลี่ยนบัญชีส่วนตัว");
    expect(read(PRAE)).toContain("พร้อมเพย์ลงท้าย 5432");
    expect(read(PRAE)).toContain("ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน");
    expect(read(PRAE)).not.toContain("5678");
    expectContentRules();
  });

  it("a notice that goes out once nothing waits any more names the account in use", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: OLD });
    await setMyPersonalAccount.execute(prae(), { promptPayId: NEW });
    vi.setSystemTime(new Date(Date.now() + PERSONAL_ACCOUNT_DELAY_MS));
    await noticeOwnAccountChanged(deps(), PRAE);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read(PRAE)).toContain("เปลี่ยนพร้อมเพย์ของคุณแล้ว");
    expect(read(PRAE)).toContain("ตอนนี้ใช้พร้อมเพย์ลงท้าย 5432");
    expectContentRules();
  });
});

describe("replacing one's own Personal account (ADR 0008 §6 and §8)", () => {
  // Obviously fake values only: the repo is public.
  const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
  /** กาย owes แพร ฿500 in a Trip that is in its Settling phase. (A replace waits either way.) */
  async function owedInSettling() {
    const tripId = await trip();
    fake.tables("side_expenses").push({ $id: "se-1", $createdAt: "2027-04-05T03:00:00.000Z", tripId, title: "ค่านวด", amountSatang: 50_000, spentOn: "2027-04-05", categoryId: "other", note: null, paidByMemberId: "m-prae" });
    fake.tables("side_expense_shares").push({ $id: "se-1-s", tripId, sideExpenseId: "se-1", memberId: "m-guy", amountSatang: 50_000 });
    vi.setSystemTime(new Date("2027-04-10T03:00:00.000Z"));
  }
  const noAccountDetail = () => {
    const everything = JSON.stringify(pushed);
    expect(everything).not.toContain("1234567890");
    expect(everything).not.toContain("บุญมา");
    expect(everything).not.toContain("สมใจ");
  };

  it("a bank account once it is in use: tells only that person, by the bank's short name and the last 4 digits", async () => {
    await setMyPersonalAccount.execute(prae(), { promptPayId: OLD });
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    vi.setSystemTime(new Date(Date.now() + PERSONAL_ACCOUNT_DELAY_MS));
    await noticeOwnAccountChanged(deps(), PRAE);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read(PRAE)).toContain("เปลี่ยนบัญชีส่วนตัวของคุณแล้ว");
    expect(read(PRAE)).toContain("ตอนนี้ใช้กสิกรไทย ลงท้าย 7890");
    noAccountDetail();
    expectContentRules();
  });

  it("a replace that waits: tells only that person what waits and until when, and that they can cancel", async () => {
    await owedInSettling();
    await setMyPersonalAccount.execute(prae(), { promptPayId: OLD });
    expect(await setMyPersonalAccount.execute(prae(), BANK)).toBe("waiting");
    await noticeOwnAccountChanged(deps(), PRAE);
    expect(pushed.map((p) => p.to)).toEqual([PRAE]);
    expect(read(PRAE)).toContain("คุณขอเปลี่ยนบัญชีส่วนตัว");
    // 03:00 UTC + 1 hour is 11:00 in Bangkok.
    expect(read(PRAE)).toMatch(/บัญชีใหม่ กสิกรไทย ลงท้าย 7890 จะเริ่มใช้ .*11:00/);
    expect(read(PRAE)).toMatch(/ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน .*11:00/);
    // Not the account still in use, and nothing of the new one beyond the bank and 4 digits.
    expect(read(PRAE)).not.toContain("5678");
    noAccountDetail();
    expectContentRules();
  });

  it("a waiting PromptPay ID is named by its last 4 digits, in the person's own language", async () => {
    await owedInSettling();
    locales[PRAE] = "en";
    await setMyPersonalAccount.execute(prae(), BANK);
    expect(await setMyPersonalAccount.execute(prae(), { receivingMethod: "promptpay", promptPayId: NEW })).toBe("waiting");
    await noticeOwnAccountChanged(deps(), PRAE);
    expect(read(PRAE)).toContain("You asked to change your Personal account");
    expect(read(PRAE)).toContain("PromptPay ending 5432");
    expect(read(PRAE)).not.toContain("KBank");
    noAccountDetail();
    expectContentRules();
  });

  it("says nothing when there is no account to name", async () => {
    expect(await noticeOwnAccountChanged(deps(), PRAE)).toEqual([]);
    expect(pushed).toEqual([]);
  });
});

// SUC-95 (security's MEDIUM on #297): at most 5 own-account notices a person a Bangkok day.
describe("the per-person cap on own-account notices (SUC-95)", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const waitingAccount = async (as: () => MutationContext) => {
    await setMyPersonalAccount.execute(as(), { promptPayId: OLD });
    expect(await setMyPersonalAccount.execute(as(), { promptPayId: NEW })).toBe("waiting");
  };
  const noticesTo = async (userId: string, n: number) => {
    const results: NoticeSent[] = [];
    for (let i = 0; i < n; i++) results.push(...(await noticeOwnAccountChanged(deps(), userId)));
    return results;
  };

  it("(a) the 6th notice to one person in a day is not sent, and the change is saved and still waits", async () => {
    await waitingAccount(prae);
    const results = await noticesTo(PRAE, 6);
    expect(results.map((r) => r.result)).toEqual([
      { sent: true }, { sent: true }, { sent: true }, { sent: true }, { sent: true },
      { sent: false, reason: "quota" },
    ]);
    expect(pushed).toHaveLength(5);
    const mine = await getMyPersonalAccountFor(prae());
    expect(mine?.waiting).not.toBeNull();
  });

  it("(b) the next Bangkok day the count starts again", async () => {
    await waitingAccount(prae);
    await noticesTo(PRAE, 6);
    vi.setSystemTime(new Date(Date.parse(NOW) + DAY));
    expect((await noticesTo(PRAE, 1))[0]!.result).toEqual({ sent: true });
    expect(pushed).toHaveLength(6);
  });

  it("the day is the Bangkok day: 16:59 UTC and 17:01 UTC fall on different days", async () => {
    await waitingAccount(prae);
    vi.setSystemTime(new Date("2026-12-06T16:59:00.000Z"));
    await noticesTo(PRAE, 6);
    expect(pushed).toHaveLength(5);
    vi.setSystemTime(new Date("2026-12-06T17:01:00.000Z"));
    expect((await noticesTo(PRAE, 1))[0]!.result).toEqual({ sent: true });
  });

  it("(c) after one person hits 5, a Trip account notice to that person and to others is still sent", async () => {
    const tripId = await trip();
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await waitingAccount(prae);
    await noticesTo(PRAE, 6);
    pushed = [];
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    const sent = await noticeReceivingAccountChange(deps(), tripId);
    expect(sent.map((s) => [s.to, s.result])).toEqual([
      ["holder", { sent: true }],
      ["creator", { sent: true }],
      ["group", { sent: true }],
    ]);
    expect(pushed.map((p) => p.to).sort()).toEqual([GROUP, PRAE, TON].sort());
  });

  it("(d) one person's notices don't use up another person's cap", async () => {
    await waitingAccount(prae);
    await waitingAccount(ton);
    await noticesTo(PRAE, 6);
    const results = await noticesTo(TON, 5);
    expect(results.map((r) => r.result)).toEqual(Array(5).fill({ sent: true }));
    expect(pushed.filter((p) => p.to === TON)).toHaveLength(5);
  });

  it("stores no LINE user ID in the log", async () => {
    await waitingAccount(prae);
    await noticesTo(PRAE, 1);
    const key = fake.tables("push_log")[0]!.ownAccountKey as string;
    expect(key).toMatch(/^2026-12-06:[0-9a-f]{64}$/);
    expect(JSON.stringify(fake.tables("push_log"))).not.toContain(PRAE);
  });
});

describe("a notice that can't go out is skipped quietly", () => {
  it("a blocked bot or no linked group skips that one; the others still go", async () => {
    const tripId = await trip({ linked: false });
    fake.tables("pool_wallets")[0]!.moneyHolderMemberId = "m-prae";
    someSlip(tripId);
    await changeReceivingAccount.execute(prae(), { tripId, promptPayId: NEW });
    refuse.add(PRAE);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent = await noticeReceivingAccountChange(deps(), tripId);
    expect(sent.map((s) => [s.to, s.result])).toEqual([
      ["holder", { sent: false, reason: "failed" }],
      ["creator", { sent: true }],
      ["group", { sent: false, reason: "no-group" }],
    ]);
    expect(pushed.map((p) => p.to)).toEqual([TON]);
    // The wait still runs.
    expect(fake.tables("pool_wallets")[0]!.pendingPromptPayId).toBe(NEW);
  });

  it("never throws from the server action's call, even with the bot not configured", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(afterReceivingAccountChange("t1")).resolves.toBeUndefined();
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/\d{5,}/);
  });
});
