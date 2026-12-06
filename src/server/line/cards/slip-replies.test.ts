import { describe, expect, it } from "vitest";
import type { TripColors } from "@/domain/trip-theme";
import type { LineMessage } from "../client";
import { parseSlipPostback, slipPostbackData, slipReply, type SlipCollectionChoice, type SlipGroupCollectionChoice, type SlipReplyInput } from "./slip-replies";

// Made-up example data only: the repo is public.
const COLORS: TripColors = { bg: "#1F4BFF", fg: "#FFFFFF", ac: "#FFD84D", mg: "#FFFFFF" };
const TRIP = { name: "โตเกียว 5 วัน", colors: COLORS };
const LONG = "ชื่อยาวมากๆ ที่ยาวกว่าทุกชื่อในกลุ่มนี้แน่นอน และยาวต่อไปอีก";
const SLIP_URL = "https://liff.example/t/trip1/slips/slip1";
const PICK_URL = "https://liff.example/t/trip1/slips/slip1/pick";
const SIGN_IN = "https://liff.example/signin?next=/trips";

const choice = (n: number, owed = 1_000_000, tripName = "โตเกียว 5 วัน"): SlipCollectionChoice => ({
  collectionId: `col${n}`,
  number: n,
  name: `เก็บเงินรอบที่ ${n}`,
  owed,
  due: "2027-01-15",
  tripName,
});

const groupChoice = (n: number, name = `เก็บเงินรอบที่ ${n}`, due: string | null = "2027-01-15"): SlipGroupCollectionChoice => ({
  collectionId: `col${n}`,
  number: n,
  name,
  due,
});

const examples: Record<string, SlipReplyInput> = {
  receivedDm: {
    kind: "received",
    where: "dm",
    trip: TRIP,
    holderName: "แพร",
    collection: { name: "เก็บเงินรอบที่ 1", owed: 1_000_000 },
    reuseChecked: true,
    links: { slip: SLIP_URL },
  },
  receivedDmUnchecked: {
    kind: "received",
    where: "dm",
    trip: TRIP,
    holderName: "แพร",
    collection: { name: "เก็บเงินรอบที่ 1", owed: 1_000_000 },
    reuseChecked: false,
    links: { slip: SLIP_URL },
  },
  receivedGroup: { kind: "received", where: "group", trip: TRIP, collection: { name: "เก็บเงินรอบที่ 1" } },
  pickDm: { kind: "pickCollection", where: "dm", slipId: "slip1", choices: [choice(1), choice(2, 500_000)] },
  pickGroup: {
    kind: "pickCollection",
    where: "group",
    trip: TRIP,
    slipId: "slip1",
    choices: [groupChoice(1), groupChoice(2)],
    links: { pick: PICK_URL },
  },
  noOpenDm: { kind: "noOpenCollection", where: "dm", trip: TRIP, holderName: "แพร", links: { slip: SLIP_URL } },
  noOpenGroup: { kind: "noOpenCollection", where: "group", trip: TRIP },
  unreadable: { kind: "unreadable", where: "dm", slipId: "slip1", holderName: "แพร" },
  usedDm: { kind: "used", where: "dm", usedIn: { trip: "same", on: "2027-01-03", collectionName: "เก็บเงินรอบที่ 1" } },
  usedDmElsewhere: { kind: "used", where: "dm", usedIn: { trip: "other" } },
  usedGroup: { kind: "used", where: "group", trip: TRIP, usedIn: { trip: "same", on: "2027-01-03", collectionName: "เก็บเงินรอบที่ 1" } },
  usedGroupElsewhere: { kind: "used", where: "group", trip: TRIP, usedIn: { trip: "other" } },
  notLinked: { kind: "notLinked", where: "group", signInUrl: SIGN_IN },
  unknownSenderGroup: { kind: "unknownSender", where: "group", signInUrl: SIGN_IN },
  unknownSenderDm: { kind: "unknownSender", where: "dm", signInUrl: SIGN_IN },
  notMemberGroup: { kind: "notMember", where: "group", signInUrl: SIGN_IN },
  notMemberDm: { kind: "notMember", where: "dm" },
};

type Node = Record<string, unknown>;
function walk(node: unknown, visit: (n: Node) => void) {
  if (Array.isArray(node)) node.forEach((x) => walk(x, visit));
  else if (node && typeof node === "object") {
    visit(node as Node);
    Object.values(node).forEach((x) => walk(x, visit));
  }
}
const all = (m: LineMessage) => {
  const nodes: Node[] = [];
  walk(m, (n) => nodes.push(n));
  return nodes;
};
const texts = (m: LineMessage) => all(m).flatMap((n) => (typeof n.text === "string" ? [n.text] : []));
const actions = (m: LineMessage) => all(m).flatMap((n) => (n.action && typeof n.action === "object" ? [n.action as Node] : []));
const quick = (m: LineMessage) => ((m.quickReply as { items: Array<{ action: Node }> } | undefined)?.items ?? []).map((i) => i.action);
const json = (m: LineMessage) => JSON.stringify(m);
const GROUP = Object.entries(examples).filter(([, v]) => v.where === "group");
const STRANGERS = Object.entries(examples).filter(([, v]) => ["notLinked", "unknownSender", "notMember"].includes(v.kind));

describe("slipReply: every reply", () => {
  it.each(Object.entries(examples))("%s: altText within 400 characters, nothing under 13px", (_, input) => {
    const m = slipReply(input);
    expect(m.type).toBe("flex");
    expect((m.altText as string).length).toBeGreaterThan(0);
    expect((m.altText as string).length).toBeLessThanOrEqual(400);
    for (const n of all(m)) {
      if (typeof n.size === "string" && n.size.endsWith("px")) expect(Number.parseInt(n.size, 10)).toBeGreaterThanOrEqual(13);
    }
  });

  it.each(Object.entries(examples))("%s: action and quick reply labels fit LINE's 20 characters", (_, input) => {
    const m = slipReply({ ...input, ...("holderName" in input ? { holderName: LONG } : {}) } as SlipReplyInput);
    for (const a of [...actions(m), ...quick(m)]) if (typeof a.label === "string") expect(a.label.length).toBeLessThanOrEqual(20);
  });

  it("keeps the status pill on one line with a long Money holder name (1:1)", () => {
    const m = slipReply({ ...examples.receivedDm!, holderName: LONG } as SlipReplyInput);
    const pills = all(m).filter((n) => n.borderColor && n.cornerRadius === "14px");
    expect(pills).toHaveLength(1);
    const label = texts(pills[0] as LineMessage)[0]!;
    expect(label.length).toBeLessThanOrEqual(24);
    expect(label).toMatch(/^รอ.+…ตรวจ$/);
  });

  it("keeps the altText within 400 characters with a very long Collection name", () => {
    const m = slipReply({ ...examples.receivedGroup, collection: { name: LONG.repeat(12) } } as SlipReplyInput);
    expect((m.altText as string).length).toBe(400);
  });

  it("matches the snapshots", () => {
    expect(Object.fromEntries(Object.entries(examples).map(([k, v]) => [k, slipReply(v)]))).toMatchSnapshot();
  });
});

describe("slipReply: buttons use the input URLs", () => {
  it("received in 1:1 opens the Slip in the app", () => {
    const uris = actions(slipReply(examples.receivedDm!)).filter((a) => a.type === "uri");
    expect(uris.map((a) => a.uri)).toEqual([SLIP_URL]);
  });
  it("which Collection in the group keeps the app as a fallback", () => {
    const uris = actions(slipReply(examples.pickGroup!)).filter((a) => a.type === "uri");
    expect(uris.map((a) => a.uri)).toEqual([PICK_URL]);
  });
  it.each(STRANGERS)("%s links only to the sign-in URL, and has no button without one", (_, input) => {
    const uris = actions(slipReply(input)).filter((a) => a.type === "uri");
    expect(uris.map((a) => a.uri)).toEqual("signInUrl" in input && input.signInUrl ? [input.signInUrl] : []);
    const bare = slipReply({ kind: input.kind, where: input.where } as SlipReplyInput);
    expect(actions(bare).filter((a) => a.type === "uri")).toEqual([]);
  });
});

describe("slipReply: ADR 0001, never an instant confirmation", () => {
  it.each(Object.entries(examples))("%s never says paid or confirmed", (_, input) => {
    const words = texts(slipReply(input)).join(" ");
    expect(words).not.toMatch(/จ่ายแล้ว|ยืนยันแล้ว|ยอดตรง|บัญชีตรง/);
  });
});

describe("slipReply: group rule (SUC-77), no Member name and no amount", () => {
  it.each(GROUP)("%s shows no amount at all", (_, input) => {
    const m = slipReply(input);
    expect(json(m)).not.toContain("฿");
    expect(json(m)).not.toMatch(/\d{1,3}(,\d{3})+/);
  });

  it.each(GROUP)("%s says คนถือเงิน and คนส่งสลิป, never a name", (_, input) => {
    const s = json(slipReply(input));
    expect(s).not.toContain("นุ่น");
    expect(s).not.toContain("แพร");
  });

  it("received in the group names the Collection and the role, never the sender or the Money holder", () => {
    const m = slipReply(examples.receivedGroup!);
    const words = texts(m).join(" ");
    expect(words).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(words).toContain("เก็บเงินรอบที่ 1");
    expect(m.altText).toBe("ส่งสลิปให้คนถือเงินแล้ว · เก็บเงินรอบที่ 1 · รอคนถือเงินตรวจ ไม่ต้องส่งซ้ำ");
  });

  it("received in 1:1 still names the Money holder", () => {
    expect(texts(slipReply(examples.receivedDm!)).join(" ")).toContain("ส่งสลิปให้แพรแล้ว");
  });

  it("received in 1:1 may show the amount owed", () => {
    expect(texts(slipReply(examples.receivedDm!))).toContain("฿10,000");
  });

  it("already used in the group does not name the sender or the other Trip", () => {
    const words = texts(slipReply(examples.usedGroupElsewhere!)).join(" ");
    expect(words).not.toContain("นุ่น");
    expect(words).toContain("สลิปนี้ใช้ไปแล้ว");
    expect(texts(slipReply(examples.usedGroup!)).join(" ")).toContain("สลิปนี้ส่งไปแล้ว");
  });

  it("type-level: a group reply cannot carry an amount, choices or an unreadable outcome", () => {
    // @ts-expect-error received in a group has no amount owed
    const a: SlipReplyInput = { ...examples.receivedGroup!, collection: { name: "x", owed: 100 } };
    // @ts-expect-error a group's Collection choice has no amount owed
    const b: SlipGroupCollectionChoice = { collectionId: "c", number: 1, name: "x", due: null, owed: 100 };
    // @ts-expect-error an unreadable image never gets a reply in a group
    const c: SlipReplyInput = { kind: "unreadable", where: "group", slipId: "s", holderName: null };
    // @ts-expect-error a group reply has no sender name
    const d: SlipReplyInput = { ...examples.receivedGroup!, senderName: "นุ่น" };
    // @ts-expect-error a group reply has no Money holder name
    const e: SlipReplyInput = { kind: "noOpenCollection", where: "group", trip: TRIP, holderName: "แพร" };
    expect([a, b, c, d, e]).toHaveLength(5);
  });
});

describe("slipReply: strangers get generic replies", () => {
  it.each(STRANGERS)("%s carries no Trip name, Member name, Collection or amount", (_, input) => {
    const s = json(slipReply(input));
    expect(s).not.toContain("โตเกียว");
    expect(s).not.toContain("แพร");
    expect(s).not.toContain("รอบที่");
    expect(s).not.toContain("฿");
    expect(s).not.toContain(COLORS.bg);
  });

  it("type-level: a stranger's input takes no Trip data", () => {
    // @ts-expect-error no Trip on a group that isn't linked
    const a: SlipReplyInput = { kind: "notLinked", where: "group", trip: TRIP };
    // @ts-expect-error no Money holder name for an unknown sender
    const b: SlipReplyInput = { kind: "unknownSender", where: "group", holderName: "แพร" };
    // @ts-expect-error no Collection for someone outside the Trip
    const c: SlipReplyInput = { kind: "notMember", where: "group", collection: { name: "เก็บเงินรอบที่ 1" } };
    expect([a, b, c]).toHaveLength(3);
  });
});

describe("slipReply: which Collection (group)", () => {
  it("asks with one postback quick reply per Collection, labelled without amounts", () => {
    const m = slipReply(examples.pickGroup!);
    const q = quick(m);
    expect(q.map((a) => a.label)).toEqual(["รอบที่\u00a01", "รอบที่\u00a02"]);
    for (const [i, a] of q.entries()) {
      expect(a.type).toBe("postback");
      expect(parseSlipPostback(a.data as string)).toEqual({ a: "slip_collection", slipId: "slip1", collectionId: `col${i + 1}` });
    }
    expect(m.altText).toBe("ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน: รอบที่\u00a01, รอบที่\u00a02");
  });

  it("posts nothing into the group on a tap: no displayText or inputOption on any group postback", () => {
    for (const [, input] of GROUP) {
      for (const a of [...actions(slipReply(input)), ...quick(slipReply(input))].filter((x) => x.type === "postback")) {
        expect(a).not.toHaveProperty("displayText");
        expect(a).not.toHaveProperty("inputOption");
      }
    }
    expect(quick(slipReply(examples.pickGroup!)).every((a) => a.type === "postback")).toBe(true);
  });

  it("keeps displayText on the 1:1 postbacks", () => {
    for (const a of quick(slipReply(examples.pickDm!))) expect(a.displayText).toBe(`สลิปนี้จ่ายรอบที่\u00a0${a.label === "รอบที่\u00a01 · ฿10,000" ? 1 : 2}`);
  });

  it("uses a custom name cut to 20 characters, and adds the due date when two labels clash", () => {
    const choices = [
      groupChoice(1, "ค่าที่พักเกียวโต 3 คืน และรถไฟชินคันเซ็น", "2027-01-15"),
      groupChoice(2, "ค่าที่พักเกียวโต 3 คืน และรถไฟชินคันเซ็น", "2027-02-01"),
      groupChoice(3, "ค่ารถ"),
    ];
    const labels = quick(slipReply({ ...examples.pickGroup!, choices } as SlipReplyInput)).map((a) => a.label as string);
    for (const l of labels) expect(l.length).toBeLessThanOrEqual(20);
    expect(labels[0]).toMatch(/… · 15 ม\.ค\.$/);
    expect(labels[1]).toMatch(/… · 1 ก\.พ\.$/);
    expect(labels[2]).toBe("ค่ารถ");
  });
});

describe("slipReply: no open Collection", () => {
  it("in 1:1 says so, names the Money holder and opens the Slip in the app", () => {
    const m = slipReply(examples.noOpenDm!);
    expect(texts(m)).toContain("ตอนนี้ไม่มีรอบที่ต้องจ่าย ส่งให้แพรดูแล้ว");
    expect(actions(m).filter((a) => a.type === "uri").map((a) => a.uri)).toEqual([SLIP_URL]);
  });
  it("in the group names nobody and has no button", () => {
    const m = slipReply(examples.noOpenGroup!);
    expect(texts(m)).toContain("ส่งสลิปให้คนถือเงินแล้ว");
    expect(m.altText).toBe("ส่งสลิปให้คนถือเงินแล้ว · ตอนนี้ไม่มีรอบที่ต้องจ่าย คนถือเงินจะดูเอง");
    expect(actions(m).filter((a) => a.type === "uri")).toEqual([]);
  });
});

describe("slipReply: group not linked", () => {
  it("says how the Trip creator links the group, in the words of bot E", () => {
    const words = texts(slipReply(examples.notLinked!));
    expect(words).toContain("1. คนสร้างทริปเปิดแอป ที่ ตั้งค่าทริป > ผูกกลุ่ม LINE");
    expect(words.some((w) => w.startsWith("2. พิมพ์ข้อความที่ได้ในกลุ่มนี้"))).toBe(true);
  });
});

describe("slipReply: which Collection (1:1)", () => {
  it("has one row and one quick reply per Collection, each a postback with the parseable data", () => {
    const m = slipReply(examples.pickDm!);
    const q = quick(m);
    expect(q.map((a) => a.label)).toEqual(["รอบที่\u00a01 · ฿10,000", "รอบที่\u00a02 · ฿5,000"]);
    for (const [i, a] of q.entries()) {
      expect(a.type).toBe("postback");
      expect(parseSlipPostback(a.data as string)).toEqual({ a: "slip_collection", slipId: "slip1", collectionId: `col${i + 1}` });
    }
    const rows = actions(m).filter((a) => a.type === "postback");
    expect(rows).toHaveLength(4); // two rows in the card, two quick replies
  });

  it("drops the amount from a quick reply label that would pass 20 characters", () => {
    const q = quick(slipReply({ ...examples.pickDm!, choices: [choice(12, 123_456_789)] } as SlipReplyInput));
    expect(q[0]!.label).toBe("รอบที่\u00a012");
  });

  it("names the Trip on each row only when the choices span Trips", () => {
    const one = texts(slipReply(examples.pickDm!)).join(" ");
    expect(one.match(/โตเกียว/g)).toHaveLength(1); // the kicker
    const two = texts(slipReply({ ...examples.pickDm!, choices: [choice(1), choice(1, 300_000, "เชียงใหม่")] } as SlipReplyInput));
    expect(two).toContain("โตเกียว 5 วัน · ภายใน 15 ม.ค.");
    expect(two).toContain("เชียงใหม่ · ภายใน 15 ม.ค.");
  });

  it("keeps at most 13 quick replies with many Collections, and every row in the card", () => {
    const choices = Array.from({ length: 20 }, (_, i) => choice(i + 1));
    const m = slipReply({ ...examples.pickDm!, choices } as SlipReplyInput);
    expect(quick(m)).toHaveLength(13);
    expect(actions(m).filter((a) => a.type === "postback")).toHaveLength(20 + 13);
  });
});

describe("slipReply: QR unreadable (1:1)", () => {
  it("offers a new photo first, then a send-anyway postback, also as a button", () => {
    const m = slipReply(examples.unreadable!);
    expect(quick(m).map((a) => a.type)).toEqual(["cameraRoll", "camera", "postback"]);
    const posts = actions(m).filter((a) => a.type === "postback");
    expect(posts.length).toBeGreaterThanOrEqual(2);
    for (const p of posts) expect(parseSlipPostback(p.data as string)).toEqual({ a: "slip_send_unchecked", slipId: "slip1" });
  });

  it("cuts a long Money holder name to keep ส่งให้…ดูเอง within 20 characters", () => {
    const label = quick(slipReply({ ...examples.unreadable!, holderName: LONG } as SlipReplyInput))[2]!.label as string;
    expect(label.length).toBeLessThanOrEqual(20);
    expect(label.startsWith("ส่งให้")).toBe(true);
    expect(label.endsWith("…ดูเอง")).toBe(true);
  });

  it("says คนถือเงิน when the bot doesn't know who holds the money", () => {
    expect(texts(slipReply({ ...examples.unreadable!, holderName: null } as SlipReplyInput)).join(" ")).toContain("ส่งให้คนถือเงินดูเอง");
  });
});

describe("slipReply: already used", () => {
  it("in 1:1 says when and for what", () => {
    const m = slipReply(examples.usedDm!);
    expect(m.altText).toContain("ใช้ไปแล้วเมื่อ 3 ม.ค.");
    expect(texts(m)).toEqual(expect.arrayContaining(["3 ม.ค.", "เก็บเงินรอบที่ 1"]));
  });
  it("in another Trip shows ทริปอื่น and no date", () => {
    const m = slipReply(examples.usedDmElsewhere!);
    expect(texts(m)).toContain("ทริปอื่น");
    expect(json(m)).not.toContain("ม.ค.");
  });
});

describe("slip postback data", () => {
  it("round-trips both shapes", () => {
    const a = { a: "slip_send_unchecked", slipId: "s1" } as const;
    const b = { a: "slip_collection", slipId: "s1", collectionId: "c1" } as const;
    expect(slipPostbackData(a)).toBe("a=slip_send_unchecked&slip=s1");
    expect(slipPostbackData(b)).toBe("a=slip_collection&slip=s1&c=c1");
    expect(parseSlipPostback(slipPostbackData(a))).toEqual(a);
    expect(parseSlipPostback(slipPostbackData(b))).toEqual(b);
  });
  it("returns null for anything else", () => {
    expect(parseSlipPostback("")).toBeNull();
    expect(parseSlipPostback("a=slip_collection&slip=s1")).toBeNull();
    expect(parseSlipPostback("a=other&slip=s1")).toBeNull();
    expect(parseSlipPostback("a=slip_send_unchecked")).toBeNull();
  });
  it("stays within LINE's 300 characters for 36-character ids", () => {
    expect(slipPostbackData({ a: "slip_collection", slipId: "x".repeat(36), collectionId: "y".repeat(36) }).length).toBeLessThanOrEqual(300);
  });
});
