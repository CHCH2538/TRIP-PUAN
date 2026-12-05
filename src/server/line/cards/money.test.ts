import { describe, expect, it } from "vitest";
import { groupPayerName } from "@/domain/group-disclosure";
import { contrastRatio, luminance, mixKey, resolveTripColors, TRIP_THEMES } from "@/domain/trip-theme";
import { getStrings } from "@/strings";
import { inLanguage } from "../reply-language";
import type { LineMessage } from "../client";
import {
  balanceReply,
  poolCard,
  statusReply,
  type BalanceGroupInput,
  type BalanceUserInput,
  type PoolCardGroupInput,
  type PoolCardUserInput,
  type PoolLogRowGroup,
  type StatusCollection,
  type StatusGroupInput,
  type StatusUserInput,
} from "./money";

// Sample data only: made-up names, fake URLs.
const LIFF = (path: string) => `https://liff.line.me/fake-liff${path}`;
const TRIP = { name: "โตเกียว 5 วัน", themeKey: "tomato" };
const TODAY = "2027-01-10";
const baht = (n: number) => n * 100;

type Node = Record<string, unknown>;

function walk(node: unknown, visit: (n: Node) => void) {
  if (Array.isArray(node)) return node.forEach((child) => walk(child, visit));
  if (typeof node !== "object" || node === null) return;
  visit(node as Node);
  for (const value of Object.values(node)) walk(value, visit);
}

function all(message: LineMessage, test: (n: Node) => boolean): Node[] {
  const found: Node[] = [];
  walk(message, (n) => test(n) && found.push(n));
  return found;
}

const buttonUris = (message: LineMessage) =>
  all(message, (n) => n.type === "button").map((n) => (n.action as { uri: string }).uri);

/** Every piece of text the person can read: text, spans and the altText. */
const visibleText = (message: LineMessage) =>
  [message.altText as string, ...all(message, (n) => n.type === "text" || n.type === "span").map((n) => n.text as string)]
    .filter(Boolean)
    .join("\n");

// ---------------------------------------------------------------- sample inputs

const collectionOne: StatusCollection = {
  label: "เก็บเงินรอบที่ 1",
  perPersonSatang: baht(10_000),
  collectedSatang: baht(30_000),
  dueDate: "2027-01-15",
  members: [
    { name: "แพร", state: "paid" },
    { name: "ต้น", state: "paid" },
    { name: "บอม", state: "paid" },
    { name: "มิ้นท์", state: "waiting" },
    { name: "นุ่น", state: "rejected" },
    { name: "กาย", state: "unpaid" },
  ],
  latestConfirmation: { by: "แพร", name: "บอม", at: "2027-01-10T07:32:00Z" },
  url: LIFF("/t/trip1/c/col1"),
};

const statusBase = {
  trip: TRIP,
  moneyHolderName: "แพร",
  collections: [collectionOne],
  lastCollection: null,
  today: TODAY,
  links: { trip: LIFF("/t/trip1") },
};
const statusGroup: StatusGroupInput = { ...statusBase, audience: "group" };
const statusHolder: StatusUserInput = {
  ...statusBase,
  audience: "user",
  pendingApprovals: { count: 2, slipsFrom: ["นุ่น", "กาย"], url: LIFF("/t/trip1/approvals") },
};

const poolBase = {
  trip: TRIP,
  poolSatang: baht(50_000),
  collect: {
    kind: "open" as const,
    label: "เก็บเงินรอบที่ 1",
    dueDate: "2027-01-15",
    collectedSatang: baht(50_000),
    targetSatang: baht(60_000),
    paidCount: 5,
    memberCount: 6,
  },
  today: TODAY,
  links: { log: LIFF("/t/trip1/log") },
};
const logRows = [
  { direction: "in" as const, title: "นุ่น จ่ายรอบที่ 1", date: "2027-01-09", satang: baht(10_123) },
  { direction: "in" as const, title: "มิ้นท์ จ่ายรอบที่ 1", date: "2027-01-08", satang: baht(10_000) },
  { direction: "in" as const, title: "บอม จ่ายรอบที่ 1", date: "2027-01-07", satang: baht(10_000) },
  { direction: "in" as const, title: "ต้น จ่ายรอบที่ 1", date: "2027-01-06", satang: baht(10_000) },
  { direction: "in" as const, title: "แพร จ่ายรอบที่ 1", date: "2027-01-05", satang: baht(10_000) },
  { direction: "in" as const, title: "ไม่ควรเห็นแถวที่หก", date: "2027-01-04", satang: baht(1) },
];
/** A Payment row a group may see: its Collection is owed by 6 Members, so the rule names the payer. */
const paidRow = (name: string, date: string): PoolLogRowGroup => ({ kind: "payment", payer: groupPayerName(name, 6), collectionNumber: 1, date });
const poolGroup: PoolCardGroupInput = {
  ...poolBase,
  audience: "group",
  log: [
    paidRow("นุ่น", "2027-01-09"),
    paidRow("มิ้นท์", "2027-01-08"),
    paidRow("บอม", "2027-01-07"),
    paidRow("ต้น", "2027-01-06"),
    paidRow("แพร", "2027-01-05"),
    paidRow("ไม่ควรเห็นแถวที่หก", "2027-01-04"),
  ],
  payerCount: 5,
};
const poolUser: PoolCardUserInput = { ...poolBase, audience: "user", log: logRows };
const poolTrip: PoolCardUserInput = {
  ...poolUser,
  poolSatang: baht(-3_240),
  collect: { kind: "all", collectedSatang: baht(60_000), targetSatang: baht(60_000), paidCount: 6, memberCount: 6 },
  spending: [
    { label: "ที่พัก", satang: baht(24_000) },
    { label: "อาหาร", satang: baht(14_460) },
    { label: "เดินทาง", satang: baht(13_440) },
    { label: "กิจกรรม", satang: baht(5_700) },
    { label: "เครื่องดื่ม", satang: baht(3_480) },
    { label: "ช้อปปิ้ง", satang: baht(2_160) },
  ],
};

const balanceGroup: BalanceGroupInput = { audience: "group", links: { me: LIFF("/t/trip1/me") } };
const balanceOwe: BalanceUserInput = {
  audience: "user",
  trip: TRIP,
  memberName: "นุ่น",
  balance: {
    satang: baht(-770),
    asOf: "2027-04-05",
    paidInSatang: baht(15_000),
    advancesSatang: baht(1_200),
    sideExpensesSatang: 0,
    shareSatang: baht(16_970),
    settlementSatang: 0,
    settledOn: null,
  },
  paidInSatang: baht(15_000),
  collections: [],
  links: { member: LIFF("/t/trip1/members/m1") },
};
const balanceOwed: BalanceUserInput = {
  ...balanceOwe,
  memberName: "บอม",
  balance: { ...balanceOwe.balance!, satang: baht(1_080), advancesSatang: baht(3_840), shareSatang: baht(17_760) },
};
const balanceClear: BalanceUserInput = {
  ...balanceOwe,
  memberName: "มิ้นท์",
  balance: {
    satang: 0,
    asOf: "2027-04-09",
    paidInSatang: baht(15_000),
    advancesSatang: 0,
    sideExpensesSatang: 0,
    shareSatang: baht(15_310),
    settlementSatang: baht(310),
    settledOn: "2027-04-09",
  },
};
const balancePre: BalanceUserInput = {
  ...balanceOwe,
  balance: null,
  paidInSatang: baht(10_000),
  collections: [
    { label: "เก็บเงินรอบที่ 1", dueDate: "2027-01-15", state: "paid", satang: baht(10_000) },
    { label: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01", state: "unpaid", satang: baht(5_000) },
  ],
  links: { member: LIFF("/t/trip1/members/m1"), pay: LIFF("/t/trip1/pay/col2") },
};

const every: Array<[string, LineMessage]> = [
  ["status group", statusReply(statusGroup)],
  ["status holder", statusReply(statusHolder)],
  ["status two", statusReply({ ...statusGroup, collections: [collectionOne, { ...collectionOne, label: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01" }] })],
  ["status none", statusReply({ ...statusGroup, collections: [], lastCollection: { label: "เก็บเงินรอบที่ 2", paidCount: 6, memberCount: 6 } })],
  ["pool group", poolCard(poolGroup)],
  ["pool user", poolCard(poolUser)],
  ["pool shortfall", poolCard(poolTrip)],
  ["balance group", balanceReply(balanceGroup)],
  ["balance owe", balanceReply(balanceOwe)],
  ["balance owed", balanceReply(balanceOwed)],
  ["balance clear", balanceReply(balanceClear)],
  ["balance pre", balanceReply(balancePre)],
];

// ---------------------------------------------------------------- every card

describe.each(every)("%s", (_name, message) => {
  it("is a flex message with altText of at most 400 characters", () => {
    expect(message.type).toBe("flex");
    expect(typeof message.altText).toBe("string");
    expect((message.altText as string).length).toBeLessThanOrEqual(400);
  });

  it("has no size under 13px", () => {
    for (const node of all(message, (n) => typeof n.size === "string" && /px$/.test(n.size as string))) {
      expect(Number.parseFloat(node.size as string)).toBeGreaterThanOrEqual(13);
    }
  });

  it("keeps button labels within LINE's 40 characters", () => {
    for (const node of all(message, (n) => n.type === "button")) {
      expect(((node.action as { label: string }).label).length).toBeLessThanOrEqual(40);
    }
  });

  it("never carries a LINE user id or an @mention", () => {
    const json = JSON.stringify(message);
    expect(json).not.toMatch(/\bU[0-9a-f]{32}\b/);
    expect(json).not.toMatch(/"type":"mention"/);
    expect(visibleText(message)).not.toContain("@");
  });
});

describe.each(every)("%s: Trip name", (name, message) => {
  it("keeps the Trip name on one line with non-breaking spaces", () => {
    if (name === "balance group") return; // names no Trip
    const kicker = all(message, (n) => n.type === "text" && String(n.text).startsWith("ทริปป่วน · "))[0];
    expect(kicker?.text).toBe("ทริปป่วน · โตเกียว\u00A05\u00A0วัน");
    expect(String(kicker?.text).slice("ทริปป่วน · ".length)).not.toContain(" ");
  });
});

// ---------------------------------------------------------------- B: status

describe("statusReply", () => {
  it("groups Members in words with counts, in a fixed order", () => {
    const text = visibleText(statusReply(statusGroup));
    const order = ["ยังไม่จ่าย · 2 คน", "รอแพรตรวจ · 1 คน", "จ่ายแล้ว · 3 คน"].map((label) => text.indexOf(label));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).toContain("จ่ายแล้ว 3 จาก 6 คน");
    expect(text).toContain("ล่าสุด: แพรยืนยันของบอม 14:32 น.");
  });

  /** The names line right after a group's pill. */
  const namesUnder = (message: LineMessage, pill: string) => {
    const texts = all(message, (n) => n.type === "text").map((n) => n.text as string);
    return texts[texts.indexOf(pill) + 1];
  };

  it("group: a rejected Slip never shows; that name sits under ยังไม่จ่าย", () => {
    const message = statusReply(statusGroup);
    expect(visibleText(message)).not.toContain("สลิปไม่ผ่าน");
    expect(namesUnder(message, "ยังไม่จ่าย · 2 คน")).toBe("นุ่น, กาย");
  });

  it("1:1 with a Member who is not the Money holder: the same as the group", () => {
    const message = statusReply({ ...statusBase, audience: "user" });
    expect(visibleText(message)).not.toContain("สลิปไม่ผ่าน");
    expect(namesUnder(message, "ยังไม่จ่าย · 2 คน")).toBe("นุ่น, กาย");
  });

  it("1:1 with the Money holder: the rejected group shows on its own", () => {
    const message = statusReply(statusHolder);
    expect(namesUnder(message, "สลิปไม่ผ่าน ส่งใหม่ได้ · 1 คน")).toBe("นุ่น");
    expect(namesUnder(message, "ยังไม่จ่าย · 1 คน")).toBe("กาย");
    expect(message.altText).toContain("สลิปไม่ผ่าน ส่งใหม่ได้ นุ่น");
  });

  it("1:1 with the Money holder and nothing waiting: still sees the rejected group", () => {
    const message = statusReply({ ...statusHolder, pendingApprovals: { ...statusHolder.pendingApprovals!, count: 0 } });
    expect(visibleText(message)).toContain("สลิปไม่ผ่าน ส่งใหม่ได้ · 1 คน");
  });

  /** นุ่น asks; both นุ่น and กาย have a rejected Slip. */
  const twoRejected: StatusCollection = {
    ...collectionOne,
    members: collectionOne.members.map((m) =>
      m.name === "นุ่น" ? { ...m, isViewer: true } : m.name === "กาย" ? { ...m, state: "rejected" as const } : m,
    ),
  };

  it("1:1 with a Member: they see their own rejected Slip, not anyone else's", () => {
    const message = statusReply({ ...statusBase, audience: "user", collections: [twoRejected] });
    expect(namesUnder(message, "สลิปไม่ผ่าน ส่งใหม่ได้ · 1 คน")).toBe("นุ่น");
    expect(namesUnder(message, "ยังไม่จ่าย · 1 คน")).toBe("กาย");
    expect(message.altText).toContain("สลิปไม่ผ่าน ส่งใหม่ได้ นุ่น");
    expect(message.altText).not.toMatch(/สลิปไม่ผ่าน[^·]*กาย/);
  });

  it("1:1 with the Money holder: every rejected Slip, the viewer flag changes nothing", () => {
    const message = statusReply({ ...statusHolder, collections: [twoRejected] });
    expect(namesUnder(message, "สลิปไม่ผ่าน ส่งใหม่ได้ · 2 คน")).toBe("นุ่น, กาย");
  });

  it("group: never a rejection, even with a viewer flag passed in", () => {
    const message = statusReply({ ...statusGroup, collections: [twoRejected] });
    expect(visibleText(message)).not.toContain("สลิปไม่ผ่าน");
    expect(namesUnder(message, "ยังไม่จ่าย · 2 คน")).toBe("นุ่น, กาย");
  });

  it("shows the amount per person only as the shared amount, else says amounts differ", () => {
    expect(visibleText(statusReply(statusGroup))).toContain("คนละ ฿10,000");
    const varies = visibleText(statusReply({ ...statusGroup, collections: [{ ...collectionOne, perPersonSatang: null }] }));
    expect(varies).toContain("แต่ละคนจ่ายไม่เท่ากัน");
    expect(varies).not.toContain("คนละ");
  });

  it("says ครบกำหนด once the due date has passed, never overdue words", () => {
    const text = visibleText(statusReply({ ...statusGroup, today: "2027-01-20" }));
    expect(text).toContain("ครบกำหนดเมื่อ 15 ม.ค.");
    expect(text).not.toMatch(/เลยกำหนด|ค้าง|สาย/);
  });

  it("group: no approvals box and no Balance", () => {
    const message = statusReply(statusGroup);
    expect(visibleText(message)).not.toContain("รออนุมัติ");
    expect(buttonUris(message)).toEqual([collectionOne.url]);
  });

  it("group input has no pendingApprovals field", () => {
    const input: StatusGroupInput = {
      ...statusBase,
      audience: "group",
      // @ts-expect-error The Money holder's approvals count is 1:1 only.
      pendingApprovals: { count: 2, slipsFrom: ["นุ่น"], url: LIFF("/t/trip1/approvals") },
    };
    // Even if one slips through at runtime, the group reply ignores it.
    expect(visibleText(statusReply(input))).not.toContain("รออนุมัติ");
  });

  it("1:1 with the Money holder: N รออนุมัติ with a button into S14, footer steps down to a link", () => {
    const message = statusReply(statusHolder);
    const text = visibleText(message);
    expect(text).toContain("2 รายการรออนุมัติ");
    expect(text).toContain("สลิปของนุ่น, กาย");
    expect(text).toContain("รอตรวจ · 1 คน");
    expect(text).not.toContain("รอแพรตรวจ");
    expect(buttonUris(message)).toEqual([LIFF("/t/trip1/approvals"), collectionOne.url]);
    expect(all(message, (n) => n.type === "button").map((n) => n.style)).toEqual(["primary", "link"]);
  });

  it("1:1 with nothing waiting: no box", () => {
    const message = statusReply({ ...statusHolder, pendingApprovals: { ...statusHolder.pendingApprovals!, count: 0 } });
    expect(visibleText(message)).not.toContain("รออนุมัติ");
  });

  it("two open Collections: a carousel, earliest due first, every button goes to its Collection", () => {
    const second = { ...collectionOne, label: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01", url: LIFF("/t/trip1/c/col2") };
    const message = statusReply({ ...statusGroup, collections: [second, collectionOne] });
    const contents = message.contents as { type: string; contents: unknown[] };
    expect(contents.type).toBe("carousel");
    expect(buttonUris(message)).toEqual([collectionOne.url, second.url]);
  });

  it("at most 12 bubbles", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ ...collectionOne, label: `รอบ ${i}` }));
    const contents = statusReply({ ...statusGroup, collections: many }).contents as { contents: unknown[] };
    expect(contents.contents).toHaveLength(12);
  });

  it("no open Collection: points at the last one and the Trip home", () => {
    const message = statusReply({ ...statusGroup, collections: [], lastCollection: { label: "เก็บเงินรอบที่ 2", paidCount: 6, memberCount: 6 } });
    expect(visibleText(message)).toContain("ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่");
    expect(buttonUris(message)).toEqual([statusGroup.links.trip]);
  });

  it("20 Members with long names wrap as plain text; altText stays within 400", () => {
    const members = Array.from({ length: 20 }, (_, i) => ({
      name: `สมาชิกชื่อยาวมากเป็นพิเศษคนที่ ${i + 1}`,
      state: (["unpaid", "rejected", "waiting", "paid"] as const)[i % 4]!,
    }));
    const message = statusReply({ ...statusGroup, collections: [{ ...collectionOne, members }] });
    expect((message.altText as string).length).toBeLessThanOrEqual(400);
    const nameLines = all(message, (n) => n.type === "text" && typeof n.text === "string" && (n.text as string).startsWith("สมาชิกชื่อยาว"));
    // Group: rejected folds into unpaid, so three groups of names.
    expect(nameLines).toHaveLength(3);
    for (const line of nameLines) expect(line.wrap).toBe(true);
    expect(visibleText(message)).toContain("จ่ายแล้ว 5 จาก 20 คน");
  });
});

// ---------------------------------------------------------------- A: pool card

describe("poolCard", () => {
  it("shows the Pool wallet amount large, the count in words and the button into the Pool log", () => {
    const message = poolCard(poolUser);
    const text = visibleText(message);
    expect(text).toContain("50,000");
    expect(text).toContain("จ่ายแล้ว 5 จาก 6 คน");
    expect(text).toContain("ยังไม่มีรายจ่าย");
    expect(buttonUris(message)).toEqual([poolUser.links.log]);
    const big = all(message, (n) => n.type === "span" && n.size === "44px");
    expect(big.length).toBeGreaterThan(0);
  });

  it("shows only the 5 newest Pool log rows", () => {
    const text = visibleText(poolCard(poolUser));
    expect(text).toContain("5 รายการ");
    expect(text).not.toContain("ไม่ควรเห็นแถวที่หก");
  });

  it("1:1: Pool log rows carry signed amounts", () => {
    expect(visibleText(poolCard(poolUser))).toContain("+฿10,123");
  });

  it("group: Pool log rows carry no amount, so no name is paired with what they paid", () => {
    const text = visibleText(poolCard(poolGroup));
    // SUC-67 1a: a Collection 2 or more Members owe names its payer, as the status card does.
    expect(text).toContain("นุ่น จ่ายรอบที่ 1");
    expect(text).not.toContain("10,123");
    expect(text).not.toMatch(/\+฿/);
  });

  it("group, open Collection: progress by count and a bar, no Pool amount and no Shortfall, whoever paid (SUC-51)", () => {
    const strings = getStrings().botMoney.pool;
    const shortTitle = strings.shortfallTitle.split("{")[0]!;
    for (const payerCount of [0, 1, 2, 5]) {
      for (const poolSatang of [baht(10_123), baht(-3_240)]) {
        const collect = { ...poolBase.collect, collectedSatang: baht(10_123) };
        const message = poolCard({ ...poolGroup, payerCount, poolSatang, collect, spending: [{ label: "ที่พัก", satang: baht(500) }] });
        const text = visibleText(message);
        expect(text).toContain("เก็บเงินรอบที่ 1");
        expect(text).toContain("จ่ายแล้ว 5 จาก 6 คน");
        expect(text).toContain(strings.amountInApp);
        expect(text).not.toMatch(/10,123|3,240|50,000|จาก ฿/);
        expect(text).not.toContain(shortTitle);
        expect(message.altText).not.toMatch(/10,123|3,240|50,000/);
        expect(message.altText).not.toContain(shortTitle);
        expect(all(message, (n) => n.type === "span" && n.size === "44px")).toHaveLength(0);
      }
    }
  });

  it("group, open Collection: the head's bar fills by Members paid, in the Trip's colours", () => {
    const message = poolCard(poolGroup);
    const fills = all(message, (n) => n.height === "12px" && typeof n.width === "string");
    expect(fills.map((n) => n.width)).toEqual(["83%"]);
    // Paid counts Members paid in full: 0 says so, never "nobody paid", which part payments would contradict.
    expect(visibleText(poolCard({ ...poolGroup, collect: { ...poolBase.collect, paidCount: 0 } }))).toContain("จ่ายแล้ว 0 จาก 6 คน");
  });

  it("group, nobody paid: the head's empty bar never reads as full on any Trip colour (SUC-63)", () => {
    const keys = [...TRIP_THEMES.map((theme) => theme.id), ...(["sod", "pastel", "khem"] as const).flatMap((tone) => Array.from({ length: 36 }, (_, i) => mixKey(i * 10, tone)))];
    for (const themeKey of keys) {
      const colors = resolveTripColors(themeKey);
      const message = poolCard({ ...poolGroup, trip: { ...TRIP, themeKey }, collect: { ...poolBase.collect, paidCount: 0 } });
      const tracks = all(message, (n) => n.height === "12px" && n.width === undefined);
      expect(tracks, themeKey).toHaveLength(1);
      const track = tracks[0]!.backgroundColor as string;
      expect(all(message, (n) => n.height === "12px" && typeof n.width === "string"), themeKey).toHaveLength(0);
      // Not the accent: a solid band in it was read as a full bar on the phone.
      expect(track, themeKey).not.toBe(colors.ac);
      // A step from the head's colour toward the fill's, plainly apart from both.
      expect(contrastRatio(track, colors.bg), themeKey).toBeGreaterThanOrEqual(1.4);
      expect(contrastRatio(track, colors.fg), themeKey).toBeGreaterThanOrEqual(2.5);
      const [low, high] = [luminance(colors.bg), luminance(colors.fg)].sort((a, b) => a - b);
      expect(luminance(track), themeKey).toBeGreaterThan(low!);
      expect(luminance(track), themeKey).toBeLessThan(high!);
    }
  });

  it("the body's bar at 0 is a light track on the white card, apart from the navy fill (SUC-63)", () => {
    const nobody = { ...collectionOne, members: collectionOne.members.map((m) => ({ ...m, state: "unpaid" as const })), latestConfirmation: null };
    const message = statusReply({ ...statusGroup, collections: [nobody] });
    const tracks = all(message, (n) => n.height === "10px" && n.width === undefined);
    expect(tracks).toHaveLength(1);
    const track = tracks[0]!.backgroundColor as string;
    expect(contrastRatio(track, "#FFFFFF")).toBeGreaterThanOrEqual(1.2);
    expect(contrastRatio(track, "#0A0F2C")).toBeGreaterThanOrEqual(2.5);
  });

  it("group, every Collection paid by 3 or more: the Pool amount shows, as on the celebration cards", () => {
    const paid = { kind: "all" as const, collectedSatang: baht(60_000), targetSatang: baht(60_000), paidCount: 6, memberCount: 6 };
    expect(visibleText(poolCard({ ...poolGroup, payerCount: 6, collect: paid }))).toContain("50,000");
  });

  it("group, Pool short: the count only, no Shortfall and no collected amount that gives it with the spending (SUC-57 L9)", () => {
    const strings = getStrings().botMoney.pool;
    const shortTitle = strings.shortfallTitle.split("{")[0]!;
    const paid = { kind: "all" as const, collectedSatang: baht(60_000), targetSatang: baht(60_000), paidCount: 6, memberCount: 6 };
    const message = poolCard({ ...poolGroup, payerCount: 6, collect: paid, poolSatang: baht(-3_240), spending: [{ label: "ที่พัก", satang: baht(63_240) }] });
    const text = visibleText(message);
    expect(text).toContain("จ่ายครบ 6 จาก 6 คน");
    expect(text).toContain(strings.amountInApp);
    expect(text).not.toMatch(/฿3,240|60,000/);
    expect(text).not.toContain(shortTitle);
    expect(message.altText).not.toMatch(/฿3,240|60,000/);
    expect(message.altText).not.toContain(shortTitle);
    // 1:1 keeps it.
    expect(visibleText(poolCard({ ...poolUser, collect: paid, poolSatang: baht(-3_240) }))).toContain("เงินกองกลางขาด ฿3,240");
  });

  it("group with under 3 payers: never an amount, even with every Collection paid (SUC-56 M6)", () => {
    const one = poolCard({ ...poolGroup, payerCount: 1, poolSatang: baht(9_000), collect: { kind: "all", collectedSatang: baht(9_000), targetSatang: baht(9_000), paidCount: 1, memberCount: 1 } });
    expect(visibleText(one)).not.toContain("9,000");
    expect(one.altText).not.toContain("9,000");
    // Two payers: each can work out the other's amount (pool + spent − own), so the group sees counts only.
    const two = poolCard({ ...poolGroup, payerCount: 2, poolSatang: baht(9_000), collect: { kind: "all", collectedSatang: baht(9_000), targetSatang: baht(9_000), paidCount: 2, memberCount: 2 } });
    expect(visibleText(two)).not.toContain("9,000");
    expect(two.altText).not.toContain("9,000");
    expect(visibleText(two)).toContain(getStrings().botMoney.pool.amountInApp);
  });

  it.each([
    ["th", "จ่ายครบ 6 จาก 6 คน", "เก็บเงินทุกรอบ"],
    ["en", "All paid · 6 of 6", "All Collections"],
  ] as const)("group, count-only: each fact once, %s (SUC-57)", (locale, paidCount, collectAll) => {
    const message = inLanguage(locale, () =>
      poolCard({
        ...poolGroup,
        payerCount: 2,
        poolSatang: baht(9_000),
        collect: { kind: "all", collectedSatang: baht(9_000), targetSatang: baht(9_000), paidCount: 6, memberCount: 6 },
      }),
    );
    const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;
    const body = all(message, (n) => n.type === "text" || n.type === "span").map((n) => n.text as string).join("\n");
    expect(occurrences(message.altText as string, paidCount)).toBe(1);
    expect(occurrences(body, paidCount)).toBe(1);
    expect(occurrences(body, collectAll)).toBe(1);
    expect(occurrences(message.altText as string, collectAll)).toBe(1);
  });

  it("group with exactly 3 payers and every Collection paid: the Pool amount shows", () => {
    const paid = { kind: "all" as const, collectedSatang: baht(9_000), targetSatang: baht(9_000), paidCount: 3, memberCount: 3 };
    expect(visibleText(poolCard({ ...poolGroup, payerCount: 3, poolSatang: baht(9_000), collect: paid }))).toContain("9,000");
  });

  it("1:1 keeps the amounts while a Collection is open", () => {
    const text = visibleText(poolCard(poolUser));
    expect(text).toContain("50,000");
    expect(text).toContain("จาก ฿60,000");
  });

  it("group: amounts passed in by mistake are still dropped", () => {
    const leaky = { ...poolGroup, log: poolGroup.log.map((row) => ({ ...row, satang: baht(10_123) })) } as PoolCardGroupInput;
    expect(visibleText(poolCard(leaky))).not.toContain("10,123");
  });

  it("group input: a row can't carry a name the rule didn't pass, nor a name on a pay-back (SUC-67)", () => {
    const rows: PoolLogRowGroup[] = [
      // @ts-expect-error a plain string is not a name groupPayerName passed
      { kind: "payment", payer: "กาย", collectionNumber: 2, date: TODAY },
      // @ts-expect-error a pay-back row has no name field
      { kind: "payBack", name: "กาย", date: TODAY },
    ];
    expect(rows).toHaveLength(2);
  });

  it("group, a top-up one Member owes: the row names nobody, in the card or its alt text (SUC-67 1b)", () => {
    const topUp = { ...poolGroup, log: [{ kind: "payment" as const, payer: groupPayerName("กาย", 1), collectionNumber: 2, date: "2027-01-09" }] };
    const message = poolCard(topUp);
    const text = visibleText(message);
    expect(text).toContain("สมาชิก 1 คนจ่าย เก็บเงินรอบที่ 2");
    expect(text).not.toContain("กาย");
    expect(message.altText).not.toContain("กาย");
    // English uses the default name as well, never a typed one.
    expect(visibleText(inLanguage("en", () => poolCard(topUp)))).toContain("1 Member paid Collection 2");
  });

  it("group, an Advance paid back: the row names nobody and shows no amount (SUC-67 1c)", () => {
    const message = poolCard({ ...poolGroup, log: [{ kind: "payBack", date: "2027-01-09" }] });
    const text = visibleText(message);
    expect(text).toContain("คืนเงินสำรองจ่าย");
    expect(text).not.toMatch(/นุ่น|มิ้นท์|บอม|ต้น|แพร|กาย/);
    expect(text).not.toMatch(/[-−+]฿/);
  });

  it("group, a Pool expense: its title and the ออก tag, no amount (SUC-67 1d)", () => {
    const text = visibleText(poolCard({ ...poolGroup, log: [{ kind: "expense", title: "ตั๋วสกายทรี", date: "2027-01-09" }] }));
    expect(text).toContain("ตั๋วสกายทรี");
    expect(text).toContain("ออก");
  });

  describe("group, Pool short: spending by category name only (SUC-67)", () => {
    const paid = { kind: "all" as const, collectedSatang: baht(60_000), targetSatang: baht(60_000), paidCount: 6, memberCount: 6 };
    const short = (members: number) =>
      poolCard({
        ...poolTrip,
        audience: "group",
        log: [],
        payerCount: members,
        collect: { ...paid, paidCount: members, memberCount: members },
      });

    it.each([2, 3, 6])("%i Members: no spent total, no category amount, no percent, no bar, in the card or its alt text", (members) => {
      const message = short(members);
      const text = visibleText(message);
      expect(text).not.toContain("฿");
      expect(text).not.toMatch(/\d+%/);
      expect(message.altText).not.toMatch(/฿|\d+%/);
      expect(all(message, (n) => n.height === "8px")).toHaveLength(0);
      // The names stay, and the figures are in the app.
      expect(text).toContain("ที่พัก");
      expect(text).toContain("อีก 3 หมวด");
      expect(text).toContain("ดูยอดใช้จ่ายในแอป");
      expect(message.altText).toContain("ดูยอดใช้จ่ายในแอป");
    });

    it("not short: the spent total and the category amounts show, at 2 Members too", () => {
      const message = poolCard({ ...poolTrip, audience: "group", log: [], payerCount: 2, poolSatang: baht(1_000), collect: { ...paid, paidCount: 2, memberCount: 2 } });
      const text = visibleText(message);
      expect(text).toContain("฿63,240");
      expect(text).toContain("฿24,000");
      expect(text).toMatch(/\d+%/);
      expect(message.altText).toContain("฿63,240");
    });

    it("1:1 keeps every figure while short", () => {
      const message = poolCard(poolTrip);
      expect(visibleText(message)).toContain("฿63,240");
      expect(visibleText(message)).toContain("฿24,000");
      expect(message.altText).toContain("฿63,240");
    });
  });

  it("spending: top 3, the rest folded into อีก n หมวด with an outlined bar, percents add up to 100", () => {
    const message = poolCard(poolTrip);
    const text = visibleText(message);
    expect(text).toContain("อีก 3 หมวด");
    expect(text).toContain("กิจกรรม, เครื่องดื่ม, ช้อปปิ้ง");
    expect(text).not.toContain("อื่นๆ");
    const percents = all(message, (n) => n.type === "span" && /%$/.test(String(n.text))).map((n) => Number.parseInt(String(n.text).trim(), 10));
    expect(percents).toHaveLength(4);
    expect(percents.reduce((a, b) => a + b, 0)).toBe(100);
    expect(all(message, (n) => n.borderWidth === "2px" && n.borderColor === "#0A0F2C" && n.height === "8px")).toHaveLength(1);
  });

  it("Shortfall: a true minus in the head and the banner in words", () => {
    const text = visibleText(poolCard(poolTrip));
    expect(text).toContain("−");
    expect(text).toContain("เงินกองกลางขาด ฿3,240");
    expect(text).toContain("กองกลางตอนนี้");
  });

  it("no Collection yet and an empty Pool log read calmly", () => {
    const text = visibleText(poolCard({ ...poolGroup, poolSatang: 0, collect: { kind: "none" }, log: [] }));
    expect(text).toContain("ยังไม่มีรอบเก็บเงิน");
    expect(text).toContain("ยังไม่มีรายการ");
  });

  it("a long title reads whole on up to 2 lines, in 1:1 beside the amount and in a group (SUC-67)", () => {
    const title = "ค่าอาหารเย็นร้านดังริมแม่น้ำสุมิดะกับทุกคนในทริป";
    const user = poolCard({ ...poolUser, log: [{ direction: "out", title, date: "2027-04-05", satang: baht(2_400) }] });
    const group = poolCard({ ...poolGroup, log: [{ kind: "expense", title, date: "2027-04-05" }] });
    for (const message of [user, group]) {
      const [row] = all(message, (n) => n.type === "text" && n.text === title);
      expect(row).toMatchObject({ wrap: true, maxLines: 2 });
    }
  });
});

// ---------------------------------------------------------------- C: Balance

describe("balanceReply", () => {
  it("1:1: the sender's own Balance, signed, with the word", () => {
    expect(visibleText(balanceReply(balanceOwe))).toMatch(/−[\s\S]*770[\s\S]*ต้องจ่าย/);
    expect(visibleText(balanceReply(balanceOwed))).toContain("ได้คืน");
    expect(visibleText(balanceReply(balanceOwed))).toContain("+฿1,080");
    const clear = visibleText(balanceReply(balanceClear));
    expect(clear).toContain("ลงตัวแล้ว");
    expect(clear).toContain("เคลียร์เงินครบเมื่อ 9 เม.ย.");
    expect(clear).toContain("โอนตอนเคลียร์เงิน");
  });

  it("1:1: shows Side expenses paid for others as their own row, only when there are any", () => {
    expect(visibleText(balanceReply(balanceOwe))).not.toContain(getStrings().botMoney.balance.sideExpenses);
    const withSide: BalanceUserInput = { ...balanceOwe, balance: { ...balanceOwe.balance!, satang: baht(-470), sideExpensesSatang: baht(300) } };
    const message = balanceReply(withSide);
    expect(visibleText(message)).toContain(getStrings().botMoney.balance.sideExpenses);
    expect(visibleText(message)).toContain("+฿300");
    expect(message.altText).toContain(`${getStrings().botMoney.balance.sideExpenses} +฿300`);
  });

  it("1:1: names whose Balance it is and opens their Balance in the app", () => {
    const message = balanceReply(balanceOwe);
    expect(visibleText(message)).toContain("ยอดของนุ่น");
    expect(buttonUris(message)).toEqual([balanceOwe.links.member]);
  });

  it("Stage 1 (no Pool expense, Balance null): what they paid in and the next Pay button", () => {
    const message = balanceReply(balancePre);
    const text = visibleText(message);
    expect(text).toContain("จ่ายเข้ากองกลางแล้ว");
    expect(text).toContain("ยังไม่มีรายจ่าย");
    expect(text).toContain("ต้องจ่าย ฿5,000");
    expect(text).not.toContain("ได้คืน ");
    expect(buttonUris(message)).toEqual([balancePre.links.pay]);
  });

  it("Stage 1 with a Slip waiting for the Money holder: says รอตรวจสลิป, never ต้องจ่าย or a due date, and no Pay", () => {
    const withWaiting: BalanceUserInput = {
      ...balancePre,
      collections: [
        { label: "เก็บเงินรอบที่ 1", dueDate: "2027-01-15", state: "paid", satang: baht(10_000) },
        { label: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01", state: "waiting", satang: baht(5_000) },
      ],
    };
    const message = balanceReply(withWaiting);
    const text = visibleText(message);
    expect(text).toContain("รอตรวจสลิป");
    expect(text).not.toContain("ต้องจ่าย ฿5,000");
    expect(text).not.toContain("1 มี.ค.");
    expect(message.altText).toContain("เก็บเงินรอบที่ 2 ส่งสลิปแล้ว รอตรวจ");
    expect(buttonUris(message)).toEqual([withWaiting.links.member]);
  });

  it("Stage 1 with their own rejected Slip: says สลิปไม่ผ่าน and opens S10, Pay steps down to a link", () => {
    const withRejected: BalanceUserInput = {
      ...balancePre,
      collections: [
        { label: "เก็บเงินรอบที่ 1", dueDate: "2027-01-15", state: "rejected", satang: baht(10_000) },
        { label: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01", state: "unpaid", satang: baht(5_000) },
      ],
      links: { ...balancePre.links, slip: LIFF("/t/trip1/slips/s1") },
    };
    const message = balanceReply(withRejected);
    const text = visibleText(message);
    expect(text).toContain("สลิปไม่ผ่าน");
    expect(message.altText).toContain("เก็บเงินรอบที่ 1 สลิปไม่ผ่าน ส่งใหม่ได้");
    expect(buttonUris(message)).toEqual([LIFF("/t/trip1/slips/s1"), balancePre.links.pay]);
    expect(all(message, (n) => n.type === "button").map((n) => n.style)).toEqual(["primary", "link"]);
  });

  it("Stage 1 with everything paid: opens the app instead", () => {
    const message = balanceReply({ ...balancePre, collections: [balancePre.collections[0]!] });
    expect(buttonUris(message)).toEqual([balancePre.links.member]);
  });

  it("group: no amount anywhere, the altText included, and one เปิดในแอป button to /me", () => {
    const message = balanceReply(balanceGroup);
    const text = visibleText(message);
    expect(text).not.toMatch(/฿|\d/);
    expect(buttonUris(message)).toEqual([balanceGroup.links.me]);
    expect(all(message, (n) => n.type === "button").map((n) => (n.action as { label: string }).label)).toEqual(["เปิดในแอป"]);
  });

  it("group input has no amount field", () => {
    const input: BalanceGroupInput = {
      audience: "group",
      links: { me: LIFF("/t/trip1/me") },
      // @ts-expect-error A group Balance reply carries no amount.
      balance: balanceOwe.balance,
    };
    expect(visibleText(balanceReply(input))).not.toMatch(/฿|\d/);
  });
});

// ---------------------------------------------------------------- snapshots

describe("snapshots", () => {
  it("statusReply, 1:1 with the Money holder", () => {
    expect(statusReply(statusHolder)).toMatchSnapshot();
  });
  it("poolCard, group", () => {
    expect(poolCard(poolGroup)).toMatchSnapshot();
  });
  it("balanceReply, 1:1 owes", () => {
    expect(balanceReply(balanceOwe)).toMatchSnapshot();
  });
});
