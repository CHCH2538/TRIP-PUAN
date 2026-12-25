import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSlipImages } from "@/test/fake-slip-images";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { createGroupLinkCode, findLinkedTrip, linkGroup } from "../data/group-links";
import { createInviteLink } from "../data/invites";
import { joinTrip } from "../data/members";
import type { Actor, MutationContext } from "../data/mutation";
import { createTrip } from "../data/trips";
import type { LineMessage } from "./client";
import { appLinks } from "./links";
import { handleLineEvents, type BotDeps } from "./webhook";
import { getStrings } from "@/strings";
import type { Locale } from "@/strings/locale";

// Obviously fake LINE IDs and tokens.
const CREATOR: Actor = { userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" };
const MEMBER: Actor = { userId: "Ufedcba9876543210fedcba9876543210", name: "มิ้นท์" };
const STRANGER_ID = "U99999999999999999999999999999999";
/** Signed in to Trip Puan, but not a Member of the Trip in these tests. */
const OUTSIDER: Actor = { userId: "U22222222222222222222222222222222", name: "นอก" };
const GROUP_A = "C00000000000000000000000000000000";
const GROUP_B = "C11111111111111111111111111111111";
const LIFF = "https://liff.line.me/1234567890-AbCdEfGh";
const NOW = new Date("2027-01-10T03:00:00.000Z");

let fake = fakeTablesDb();
let replies: Array<{ replyToken: string; messages: LineMessage[] }> = [];
const accounts = new Map([CREATOR, MEMBER, OUTSIDER].map((a) => [a.userId, a]));
/** Each person's saved language (SUC-30); Thai when absent. */
let languages = new Map<string, Locale>();

const deps = (withLiff = true): BotDeps => ({
  db: fake.db,
  line: { reply: async (replyToken, messages) => void replies.push({ replyToken, messages }), content: async () => "too_big" },
  findActor: async (lineUserId) => accounts.get(lineUserId) ?? null,
  localeOf: async (lineUserId) => languages.get(lineUserId) ?? "th",
  links: appLinks({ liffId: withLiff ? "1234567890-AbCdEfGh" : undefined, origin: "https://trippuan.example" }),
  slips: { images: fakeSlipImages().images, check: async () => ({ qr: "unreadable" }) },
  slipSent: () => {},
});
const as = (actor: Actor): MutationContext => ({ actor, db: fake.db });

const text = (value: string, source: { userId?: string; groupId?: string }, replyToken = "reply-1") => ({
  type: "message",
  replyToken,
  source: source.groupId ? { type: "group", ...source } : { type: "user", ...source },
  message: { type: "text", id: "1", text: value },
});

async function newTrip(name = "โตเกียว 5 วัน") {
  const { tripId } = await createTrip.execute(as(CREATOR), {
    details: { name, destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  return tripId;
}

async function addMember(tripId: string, actor: Actor) {
  await createInviteLink.execute(as(CREATOR), { tripId });
  const token = fake.tables("invites").find((row) => row.tripId === tripId)!.token as string;
  await joinTrip.execute(as(actor), { token });
}

const codeFor = async (tripId: string) => (await createGroupLinkCode.execute(as(CREATOR), { tripId })).code;
const lastReply = () => replies.at(-1)!;
const altText = () => lastReply().messages[0]!.altText as string;
const json = () => JSON.stringify(lastReply().messages);

beforeEach(() => {
  fake = fakeTablesDb();
  replies = [];
  languages = new Map();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("bot added to a group", () => {
  it("replies with how to link the group", async () => {
    await handleLineEvents(deps(), [{ type: "join", replyToken: "join-1", source: { type: "group", groupId: GROUP_A } }]);
    expect(replies).toHaveLength(1);
    expect(lastReply().replyToken).toBe("join-1");
    expect(altText()).toContain("ทริปป่วนเข้ากลุ่มแล้ว");
  });

  it("offers สร้างทริป and ผูกทริป as equal choices, and never names the group (SUC-47)", async () => {
    await handleLineEvents(deps(), [{ type: "join", replyToken: "join-1", source: { type: "group", groupId: GROUP_A } }]);
    type Button = { style: string; action: { label: string; uri: string } };
    const footer = (lastReply().messages[0] as unknown as { contents: { footer: { contents: [{ layout: string; contents: Button[] }] } } }).contents.footer;
    const row = footer.contents[0];
    expect(row.layout).toBe("horizontal");
    expect(row.contents.map((b) => [b.style, b.action.label, b.action.uri])).toEqual([
      ["primary", "สร้างทริป", `${LIFF}/trips/new`],
      ["primary", "ผูกทริป", `${LIFF}/link-trip`],
    ]);
    expect(json()).not.toContain(GROUP_A);
    expect(json()).not.toContain("เปิดแอป");
    expect(altText()).toContain("กดสร้างทริป หรือผูกทริป");
  });

  it("links to the website's create-Trip without a LIFF ID", async () => {
    await handleLineEvents(deps(false), [{ type: "join", replyToken: "join-1", source: { type: "group", groupId: GROUP_A } }]);
    expect(json()).toContain("https://trippuan.example/trips/new");
    expect(json()).toContain("https://trippuan.example/link-trip");
  });
});

describe("linking a group with the one-time code", () => {
  it("links the group when the Trip creator types the code, and confirms with the Trip", async () => {
    const tripId = await newTrip();
    const code = await codeFor(tripId);

    await handleLineEvents(deps(), [text(`  ผูกทริป ${code} `, { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect((await findLinkedTrip(fake.db, GROUP_A))?.id).toBe(tripId);
    expect(altText()).toContain("ผูกกลุ่มนี้กับทริป “โตเกียว 5 วัน” แล้ว");
    expect(json()).toContain(`${LIFF}/trips/${tripId}`);
  });

  it("also accepts link CODE, in any case and without a space", async () => {
    const tripId = await newTrip();
    await handleLineEvents(deps(), [text(`LINK${await codeFor(tripId)}`, { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect((await findLinkedTrip(fake.db, GROUP_A))?.id).toBe(tripId);
  });

  it("a replayed event finds the code used up and changes nothing", async () => {
    const tripId = await newTrip();
    const event = text(`ผูกทริป ${await codeFor(tripId)}`, { userId: CREATOR.userId, groupId: GROUP_A });
    await handleLineEvents(deps(), [event]);
    await handleLineEvents(deps(), [{ ...event, source: { type: "group", userId: CREATOR.userId, groupId: GROUP_B } }]);

    expect((await findLinkedTrip(fake.db, GROUP_A))?.id).toBe(tripId);
    expect(await findLinkedTrip(fake.db, GROUP_B)).toBeNull();
    expect(altText()).toContain("รหัสนี้ใช้ไม่ได้");
  });

  it("tells a Member who isn't the Trip creator to ask them, with the minutes left", async () => {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    const code = await codeFor(tripId);
    vi.setSystemTime(NOW.getTime() + 2 * 60_000 + 1);

    await handleLineEvents(deps(), [text(`ผูกทริป ${code}`, { userId: MEMBER.userId, groupId: GROUP_A })]);
    expect(await findLinkedTrip(fake.db, GROUP_A)).toBeNull();
    expect(altText()).toContain("เฉพาะคนสร้างทริปผูกกลุ่มได้");
    expect(json()).toContain("รหัสยังใช้ได้อีก 8 นาที");
  });

  it("never names the Trip to a signed-in person who isn't its Member", async () => {
    const tripId = await newTrip();
    await handleLineEvents(deps(), [text(`ผูกทริป ${await codeFor(tripId)}`, { userId: OUTSIDER.userId, groupId: GROUP_A })]);
    expect(await findLinkedTrip(fake.db, GROUP_A)).toBeNull();
    expect(altText()).toContain("รหัสนี้ใช้ไม่ได้");
    expect(json()).not.toContain("โตเกียว");
  });

  it("replies with what is stored when another link won at the same moment", async () => {
    const tripId = await newTrip();
    const otherTripId = await newTrip();
    const code = await codeFor(tripId);
    const realExecute = linkGroup.execute;
    vi.spyOn(linkGroup, "execute").mockImplementationOnce(async (ctx, input) => {
      const result = await realExecute(ctx, input);
      // Another Trip takes the group right after this write.
      const row = fake.tables("group_links").find((r) => r.tripId === tripId)!;
      row.groupId = null;
      fake.tables("group_links").find((r) => r.tripId === otherTripId)!.groupId = GROUP_A;
      return result;
    });
    await codeFor(otherTripId);

    await handleLineEvents(deps(), [text(`ผูกทริป ${code}`, { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).not.toContain("ผูกกลุ่มนี้กับทริป");
  });

  it("sends someone who never signed in the sign-in link, and links nothing", async () => {
    const tripId = await newTrip();
    await handleLineEvents(deps(), [text(`ผูกทริป ${await codeFor(tripId)}`, { userId: STRANGER_ID, groupId: GROUP_A })]);
    expect(await findLinkedTrip(fake.db, GROUP_A)).toBeNull();
    expect(altText()).toContain("เข้าสู่ระบบ");
    expect(json()).toContain(`${LIFF}/sign-in?returnTo=%2F`);
  });

  it("refuses a wrong or expired code", async () => {
    const tripId = await newTrip();
    const code = await codeFor(tripId);
    await handleLineEvents(deps(), [text("ผูกทริป 000000", { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("รหัสนี้ใช้ไม่ได้");

    vi.setSystemTime(NOW.getTime() + 10 * 60_000);
    await handleLineEvents(deps(), [text(`ผูกทริป ${code}`, { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("รหัสนี้ใช้ไม่ได้");
    expect(await findLinkedTrip(fake.db, GROUP_A)).toBeNull();
  });

  it("refuses a group already linked to another Trip, naming it", async () => {
    const khaoYai = await newTrip("เขาใหญ่ 2 วัน");
    await linkGroup.execute(as(CREATOR), { code: await codeFor(khaoYai), groupId: GROUP_A });
    const tokyo = await newTrip("โตเกียว 5 วัน");

    await handleLineEvents(deps(), [text(`ผูกทริป ${await codeFor(tokyo)}`, { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect((await findLinkedTrip(fake.db, GROUP_A))?.id).toBe(khaoYai);
    expect(altText()).toContain("กลุ่มนี้ผูกกับทริป “เขาใหญ่ 2 วัน” อยู่แล้ว");
  });

  it("refuses a group already linked to someone else's Trip without naming it (SUC-57 L4)", async () => {
    const khaoYai = await newTrip("เขาใหญ่ 2 วัน");
    await linkGroup.execute(as(CREATOR), { code: await codeFor(khaoYai), groupId: GROUP_A });
    const { tripId: own } = await createTrip.execute(as(OUTSIDER), {
      details: { name: "ภูเก็ต", destination: "Phuket", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HKT", theme: { kind: "preset", id: "tomato" }, sticker: "luggage" },
      promptPayId: "0898765432",
    });
    const { code } = await createGroupLinkCode.execute(as(OUTSIDER), { tripId: own });

    await handleLineEvents(deps(), [text(`ผูกทริป ${code}`, { userId: OUTSIDER.userId, groupId: GROUP_A })]);
    expect((await findLinkedTrip(fake.db, GROUP_A))?.id).toBe(khaoYai);
    expect(altText()).toContain("กลุ่มนี้ผูกกับทริปอื่นอยู่แล้ว");
    expect(json()).not.toContain("เขาใหญ่");
  });
});

describe("app link", () => {
  it('answers "แอป" or "app" in a linked group with a link that opens the Trip in LINE, and no money', async () => {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });

    for (const word of ["แอป", " App "]) {
      await handleLineEvents(deps(), [text(word, { userId: MEMBER.userId, groupId: GROUP_A })]);
      expect(altText()).toBe("เปิดทริป “โตเกียว 5 วัน” ในแอป (3–7 เม.ย. · 2 คน)");
      expect(json()).toContain(`${LIFF}/trips/${tripId}`);
      // SUC-77: a group never reads who the Money holder is.
      expect(json()).not.toMatch(/ต้น|คนถือเงิน/);
      expect(json()).not.toMatch(/฿|บาท/);
    }
  });

  it("links to the website when no LIFF ID is set", async () => {
    const tripId = await newTrip();
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    await handleLineEvents(deps(false), [text("app", { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(json()).toContain(`https://trippuan.example/trips/${tripId}`);
  });

  it("in a group that isn't linked yet, says so and how to link it", async () => {
    await handleLineEvents(deps(), [text("แอป", { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");
    expect(json()).toContain("ตั้งค่าทริป > ผูกกลุ่ม LINE");
  });

  it("names the Trip to no one in the group who isn't its Member", async () => {
    const tripId = await newTrip();
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    await handleLineEvents(deps(), [text("แอป", { userId: OUTSIDER.userId, groupId: GROUP_A })]);
    expect(replies).toHaveLength(0);
  });

  it("sends someone who never signed in the sign-in link back to the group's Trip", async () => {
    const tripId = await newTrip();
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    await handleLineEvents(deps(), [text("แอป", { userId: STRANGER_ID, groupId: GROUP_A })]);
    expect(json()).toContain(`${LIFF}/sign-in?returnTo=%2Ftrips%2F${tripId}`);
  });

  it("stays silent on any other text in a group", async () => {
    const tripId = await newTrip();
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    await handleLineEvents(deps(), [
      text("ไปกินอะไรดี", { userId: CREATOR.userId, groupId: GROUP_A }),
      text("แอปไหนดี", { userId: CREATOR.userId, groupId: GROUP_A }),
      text("ผูกทริป 12345", { userId: CREATOR.userId, groupId: GROUP_A }),
    ]);
    expect(replies).toHaveLength(0);
  });

  it('in a 1:1 chat, "app" opens the one Trip, or lists several', async () => {
    const tokyo = await newTrip("โตเกียว 5 วัน");
    await handleLineEvents(deps(), [text("app", { userId: CREATOR.userId })]);
    expect(json()).toContain(`${LIFF}/trips/${tokyo}`);
    expect(altText()).toContain("เปิดทริป “โตเกียว 5 วัน” ในแอป");

    const khaoYai = await newTrip("เขาใหญ่ 2 วัน");
    await handleLineEvents(deps(), [text("แอป", { userId: CREATOR.userId })]);
    expect(altText()).toContain("ทริปของฉัน 2 ทริป");
    expect(json()).toContain(`${LIFF}/trips/${khaoYai}`);
  });

  it("in a 1:1 chat, answers anything else with the words it knows and a link to the app", async () => {
    await handleLineEvents(deps(), [text("ไปกินอะไรดี", { userId: CREATOR.userId })]);
    expect(altText()).toBe("บอทตอบได้แค่คำเหล่านี้: กองกลาง, ใครจ่ายแล้ว, ยอดของฉัน, แอป");
    expect(json()).toContain(`${LIFF}/`);
  });

  it("in a 1:1 chat, sends someone who never signed in the sign-in link", async () => {
    await handleLineEvents(deps(), [text("app", { userId: STRANGER_ID })]);
    expect(altText()).toContain("เข้าสู่ระบบ");
  });
});

describe("reply language (SUC-30)", () => {
  async function englishMemberInLinkedTrip() {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    languages.set(MEMBER.userId, "en");
    return tripId;
  }

  it("answers a 1:1 keyword in the sender's language, with English dates, and takes the English keyword", async () => {
    await englishMemberInLinkedTrip();
    for (const word of ["App", "แอป"]) {
      await handleLineEvents(deps(), [text(word, { userId: MEMBER.userId })]);
      expect(altText()).toBe("Open “โตเกียว 5 วัน” in the app (3–7 Apr · 2 people)");
    }
  });

  it("answers a 1:1 message it doesn't know in the sender's language, naming the English keywords", async () => {
    await englishMemberInLinkedTrip();
    await handleLineEvents(deps(), [text("hello?", { userId: MEMBER.userId })]);
    expect(altText()).toMatch(/^The bot only answers these words: /);
    expect(altText()).toContain("Pool wallet");
  });

  it("keeps a group reply Thai, even to someone who reads the app in English", async () => {
    await englishMemberInLinkedTrip();
    await handleLineEvents(deps(), [text("แอป", { userId: MEMBER.userId, groupId: GROUP_A })]);
    expect(altText()).toBe("เปิดทริป “โตเกียว 5 วัน” ในแอป (3–7 เม.ย. · 2 คน)");
  });

  it("answers each person in their own language when their events arrive together", async () => {
    await englishMemberInLinkedTrip();
    await handleLineEvents(deps(), [text("hello?", { userId: MEMBER.userId }, "r-en"), text("hello?", { userId: CREATOR.userId }, "r-th")]);
    const alt = (token: string) => replies.find((r) => r.replyToken === token)!.messages[0]!.altText as string;
    expect(alt("r-en")).toMatch(/^The bot only answers these words: /);
    expect(alt("r-th")).not.toMatch(/^The bot/);
  });
});

describe("help word (SUC-49)", () => {
  const HELP_WORDS = ["ทริปป่วน", "ช่วยด้วย", "ทริปป่วนช่วยด้วย", "เมนู", "คำสั่ง", "วิธีใช้", "help", "menu"];
  const helpAlt = "ทริปป่วนตอบคำเหล่านี้: กองกลาง, ใครจ่ายแล้ว, ยอดของฉัน, แอป · ส่งรูปสลิปแล้วบอทส่งให้คนถือเงินตรวจ";

  async function linkedTrip() {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    return tripId;
  }

  it("in a linked group, answers every help word, folded, with the help card that opens the Trip", async () => {
    const tripId = await linkedTrip();
    for (const word of [...HELP_WORDS, "  HELP ", "Menu"]) {
      replies = [];
      await handleLineEvents(deps(), [text(word, { userId: MEMBER.userId, groupId: GROUP_A })]);
      expect(replies).toHaveLength(1);
      expect(altText()).toBe(helpAlt);
      expect(json()).toContain("ตอบในแชตส่วนตัวกับบอท");
      expect(json()).toContain(`${LIFF}/trips/${tripId}`);
    }
  });

  it("in a linked group, answers anyone, signed in or not, with no money, no Trip name and no Member's name", async () => {
    await linkedTrip();
    for (const userId of [OUTSIDER.userId, STRANGER_ID, undefined]) {
      replies = [];
      await handleLineEvents(deps(), [text("ทริปป่วน", { userId, groupId: GROUP_A })]);
      expect(altText()).toBe(helpAlt);
      expect(json()).not.toMatch(/฿|บาท|\d+\.\d{2}/);
      for (const name of ["โตเกียว", CREATOR.name, MEMBER.name]) expect(json()).not.toContain(name);
    }
  });

  it("in a group, stays silent on a sentence that only contains a help word", async () => {
    await linkedTrip();
    await handleLineEvents(deps(), [
      text("ทริปป่วนช่วยด้วยหน่อย", { userId: MEMBER.userId, groupId: GROUP_A }),
      text("help me", { userId: MEMBER.userId, groupId: GROUP_A }),
      text("เมนูอาหาร", { userId: MEMBER.userId, groupId: GROUP_A }),
    ]);
    expect(replies).toHaveLength(0);
  });

  it("in a group that isn't linked, answers with the welcome card every time, not held back by the daily notice", async () => {
    await handleLineEvents(deps(), [text("แอป", { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");

    for (const word of ["ทริปป่วน", "help"]) {
      replies = [];
      await handleLineEvents(deps(), [text(word, { userId: STRANGER_ID, groupId: GROUP_A })]);
      expect(altText()).toContain("ทริปป่วนเข้ากลุ่มแล้ว");
      expect(json()).toContain(`${LIFF}/trips/new`);
      expect(json()).toContain(`${LIFF}/link-trip`);
    }
  });

  it("in a group that isn't linked, doesn't use up the daily not-linked notice", async () => {
    await handleLineEvents(deps(), [text("ทริปป่วน", { userId: CREATOR.userId, groupId: GROUP_A })]);
    replies = [];
    await handleLineEvents(deps(), [text("แอป", { userId: CREATOR.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("กลุ่มนี้ยังไม่ได้ผูกกับทริป");
  });

  it("in a 1:1 chat, answers every help word with the list, ยอดของฉัน answered here, and a link to the app", async () => {
    await newTrip();
    for (const word of HELP_WORDS) {
      replies = [];
      await handleLineEvents(deps(), [text(word, { userId: CREATOR.userId })]);
      expect(altText()).toBe(helpAlt);
      expect(json()).toContain("ดูยอดของตัวเอง ตอบในแชตนี้");
      expect(json()).toContain(`"uri":"${LIFF}/"`);
      expect(json()).not.toMatch(/฿|บาท|\d+\.\d{2}/);
      expect(json()).not.toContain("โตเกียว");
    }
  });

  it("in a 1:1 chat, sends someone who never signed in the sign-in link", async () => {
    await handleLineEvents(deps(), [text("ทริปป่วน", { userId: STRANGER_ID })]);
    expect(altText()).toContain("เข้าสู่ระบบ");
  });

  it("in a 1:1 chat, tells someone with no Trip yet how to get one", async () => {
    await handleLineEvents(deps(), [text("ทริปป่วน", { userId: OUTSIDER.userId })]);
    expect(json()).toContain("ยังไม่มีทริป สร้างทริปหรือกดลิงก์เชิญจากเพื่อนในแอป");
    expect(json()).not.toContain(helpAlt);
  });
});

describe("someone adds the bot as a friend, or unblocks it (SUC-69)", () => {
  const follow = (userId: string, replyToken = "follow-1", isUnblocked = false) => ({
    type: "follow",
    replyToken,
    source: { type: "user", userId },
    follow: { isUnblocked },
  });
  type Card = {
    altText: string;
    contents: { size: string; body: unknown; footer: unknown };
    quickReply: { items: Array<{ type: string; action: { type: string; label: string; text: string } }> };
  };
  const card = () => lastReply().messages[0] as unknown as Card;
  const quickWords = () => card().quickReply.items.map((item) => [item.type, item.action.type, item.action.label, item.action.text]);
  const strings = (node: unknown): string[] => {
    if (Array.isArray(node)) return node.flatMap(strings);
    if (node && typeof node === "object") {
      const o = node as Record<string, unknown>;
      return [...(o.type === "text" && typeof o.text === "string" ? [o.text] : []), ...Object.values(o).flatMap(strings)];
    }
    return [];
  };

  it("replies once with a title, three lines, an open-the-app button and the keywords as quick replies", async () => {
    await handleLineEvents(deps(), [follow(STRANGER_ID)]);
    expect(replies).toHaveLength(1);
    expect(lastReply().replyToken).toBe("follow-1");
    expect(lastReply().messages).toHaveLength(1);
    expect(card().contents.size).toBe("mega");
    expect(strings(card().contents.body)).toEqual([
      "บอททริปป่วนช่วยเรื่องเงินในทริป",
      "พิมพ์ ยอดของฉัน ดูยอดของตัวเอง",
      "ส่งรูปสลิปในแชตนี้ บอทส่งให้คนถือเงินตรวจ",
      "สร้างทริปหรือดูทริปทั้งหมดในแอป",
    ]);
    expect(json()).toContain(`"label":"เปิดแอป","uri":"${LIFF}/"`);
    expect(card().altText).toBe("ทริปป่วน: ดูยอด ส่งสลิป หรือเปิดแอป · พิมพ์ ทริปป่วน เพื่อดูคำที่บอทตอบ");
    expect(quickWords()).toEqual(
      ["ยอดของฉัน", "กองกลาง", "ใครจ่ายแล้ว", "แอป", "ทริปป่วน"].map((word) => ["action", "message", word, word]),
    );
  });

  it("sends the same card on unblock", async () => {
    await handleLineEvents(deps(), [follow(STRANGER_ID, "follow-2", true)]);
    expect(lastReply().replyToken).toBe("follow-2");
    expect(card().altText).toContain("ทริปป่วน: ดูยอด");
  });

  it("goes out in English when the person saved English", async () => {
    languages.set(MEMBER.userId, "en");
    await handleLineEvents(deps(), [follow(MEMBER.userId)]);
    expect(strings(card().contents.body)).toEqual([
      "The Trip Puan bot helps with Trip money",
      "Type “My Balance” to see your own Balance.",
      "Send a Slip photo in this chat. The bot passes it to the Money holder to check.",
      "Start a Trip or see all your Trips in the app.",
    ]);
    expect(json()).toContain(`"label":"Open the app","uri":"${LIFF}/"`);
    expect(card().altText).toBe("Trip Puan: see your Balance, send a Slip, or open the app · Type “help” to see what the bot answers");
    expect(quickWords()).toEqual(["My Balance", "Pool wallet", "Who paid", "App", "help"].map((word) => ["action", "message", word, word]));
  });

  it("names no Trip, no Member and no amount, even for a Member of a Trip", async () => {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    await handleLineEvents(deps(), [follow(MEMBER.userId)]);
    const sent = json();
    expect(sent).not.toContain("โตเกียว");
    expect(sent).not.toContain(MEMBER.name);
    expect(sent).not.toContain(CREATOR.name);
    expect(sent).not.toContain(tripId);
    expect(sent).not.toMatch(/฿|บาท|\d+\.\d{2}/);
  });

  it("each quick reply is a word the bot answers", async () => {
    await handleLineEvents(deps(), [follow(MEMBER.userId)]);
    const words = card().quickReply.items.map((item) => item.action.text);
    replies = [];
    await handleLineEvents(deps(), words.map((word, i) => text(word, { userId: MEMBER.userId }, `kw-${i}`)));
    expect(replies.map((r) => r.replyToken)).toEqual(words.map((_, i) => `kw-${i}`));
    for (const r of replies) expect(JSON.stringify(r.messages)).not.toContain("พิมพ์คำเหล่านี้ได้เลย");
  });

  it("ignores a follow event that isn't from a 1:1 chat", async () => {
    await handleLineEvents(deps(), [{ ...follow(STRANGER_ID), source: { type: "group", groupId: GROUP_A, userId: STRANGER_ID } }]);
    expect(replies).toHaveLength(0);
  });
});

describe("malformed or unknown events", () => {
  it("are skipped without a reply and without throwing", async () => {
    await handleLineEvents(deps(), [
      null,
      { type: "message" },
      { type: "unfollow", source: { type: "user", userId: CREATOR.userId } },
      { type: "follow", source: { type: "user", userId: CREATOR.userId } },
      { ...text("app", { userId: CREATOR.userId }), replyToken: undefined },
      text("app", { groupId: "not-a-group", userId: CREATOR.userId }),
      { type: "message", replyToken: "r", source: { type: "user", userId: CREATOR.userId }, message: { type: "image", id: "1" } },
    ]);
    expect(replies).toHaveLength(0);
  });

  it("one failing event doesn't stop the others", async () => {
    const failing: BotDeps = { ...deps(), findActor: async () => Promise.reject(new Error("appwrite down")) };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await handleLineEvents(failing, [
      text("app", { userId: CREATOR.userId }),
      { type: "join", replyToken: "join-1", source: { type: "group", groupId: GROUP_A } },
    ]);
    expect(replies.map((r) => r.replyToken)).toEqual(["join-1"]);
    expect(errors.mock.calls.flat().join(" ")).not.toContain(CREATOR.userId);
  });
});

describe("a group linked to an archived Trip (SUC-46)", () => {
  async function archivedTrip() {
    const tripId = await newTrip();
    await addMember(tripId, MEMBER);
    await linkGroup.execute(as(CREATOR), { code: await codeFor(tripId), groupId: GROUP_A });
    fake.tables("trips").find((row) => row.$id === tripId)!.archivedAt = "2027-01-09T00:00:00.000Z";
    return tripId;
  }

  it("answers a Member's keyword with the archived line: no Trip name, no money, no link", async () => {
    await archivedTrip();
    for (const word of ["แอป", "กองกลาง", "ใครจ่ายแล้ว", "ยอดของฉัน"]) {
      replies = [];
      await handleLineEvents(deps(), [text(word, { userId: MEMBER.userId, groupId: GROUP_A })]);
      expect(lastReply().messages).toEqual([{ type: "text", text: getStrings().tripLifecycle.bot.archived }]);
      expect(json()).not.toMatch(/โตเกียว|฿|https?:/);
    }
  });

  it("says nothing to someone who isn't a Member or never signed in", async () => {
    await archivedTrip();
    await handleLineEvents(deps(), [
      text("แอป", { userId: OUTSIDER.userId, groupId: GROUP_A }),
      text("กองกลาง", { userId: STRANGER_ID, groupId: GROUP_A }),
    ]);
    expect(replies).toHaveLength(0);
  });

  it("answers the help word with the same archived line for a Member, and nothing for anyone else", async () => {
    await archivedTrip();
    await handleLineEvents(deps(), [text("ทริปป่วน", { userId: MEMBER.userId, groupId: GROUP_A })]);
    expect(lastReply().messages).toEqual([{ type: "text", text: getStrings().tripLifecycle.bot.archived }]);
    replies = [];
    await handleLineEvents(deps(), [
      text("help", { userId: OUTSIDER.userId, groupId: GROUP_A }),
      text("ทริปป่วน", { userId: STRANGER_ID, groupId: GROUP_A }),
    ]);
    expect(replies).toHaveLength(0);
  });

  it("answers as before once the Trip creator brings it back", async () => {
    const tripId = await archivedTrip();
    fake.tables("trips").find((row) => row.$id === tripId)!.archivedAt = null;
    await handleLineEvents(deps(), [text("แอป", { userId: MEMBER.userId, groupId: GROUP_A })]);
    expect(altText()).toContain("เปิดทริป “โตเกียว 5 วัน” ในแอป");
  });
});
