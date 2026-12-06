// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BalanceBreakdown } from "./balance-breakdown";
import { advance, breakdownProps, ITEMS, payback, payment, share, takeBack } from "./balance-fixtures";
import { StringsProvider } from "@/strings/client";
import { getStrings } from "@/strings";
import { balanceWord } from "./balance-word";
import { BALANCE_EFFECT, type BalanceBreakdownProps, type BalanceItem } from "./types";

// SUC-99: these tests assert the wording on screen, so they read the catalogue as written; the joined text
// is covered by src/strings/keep-together.test.tsx.
vi.mock("@/strings/keep-together", async (original) => ({ ...(await original<typeof import("@/strings/keep-together")>()), keepCatalogueTogether: <T,>(catalogue: T) => catalogue }));

afterEach(cleanup);

const renderBreakdown = (extra: Partial<BalanceBreakdownProps> = {}) =>
  render(<BalanceBreakdown {...breakdownProps(extra)} />);

describe("BalanceBreakdown", () => {
  it("gives a Left member (SUC-26) their banner on their own screen, but not on an Archived Trip (one banner per screen)", () => {
    const left = { memberId: "m4", displayName: "กาย", isLeft: true };
    renderBreakdown({ member: left });
    expect(screen.getByText("คุณออกจากทริปนี้แล้ว")).toBeTruthy();
    cleanup();
    renderBreakdown({ member: left, archived: true });
    expect(screen.queryByText("คุณออกจากทริปนี้แล้ว")).toBeNull();
  });

  it("titles the viewer's own screen ยอดของฉัน and someone else's by name", () => {
    renderBreakdown();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ยอดของฉัน",
    );
    cleanup();
    renderBreakdown({
      isViewer: false,
      member: { memberId: "m0", displayName: "ต้น" },
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ยอดของต้น",
    );
  });

  it.each([
    [27_500, "ได้คืน", "+฿275"],
    [-86_000, "ต้องจ่าย", "−฿860"],
    [0, "ลงตัวแล้ว", "฿0"],
  ])(
    "hero: %i reads with a word, never colour alone",
    (balanceSatang, word, amount) => {
      renderBreakdown({ balanceSatang });
      const hero = screen.getByText(word).closest("div")!;
      expect(hero.textContent).toContain(amount);
    },
  );

  it("paid in with nothing shared yet: no sign and no ได้คืน, as the home row", () => {
    renderBreakdown({ items: [payment(1, "2027-01-03T08:15:00Z", 1_000_000)] });
    const hero =
      screen.getByText("จ่ายเข้าแล้ว").closest("div")!.textContent ?? "";
    expect(hero).toContain("฿10,000");
    expect(hero).toContain("ยังไม่มีรายจ่ายให้หาร");
    expect(hero).not.toContain("+");
    expect(hero).not.toContain("ได้คืน");
  });

  /** The hero's equation: the share rows use the same words, so pick the line that starts with จ่ายเข้า ฿. */
  const equation = () =>
    screen
      .getAllByText(/ส่วนที่ต้องหาร/)
      .map((el) => el.closest("p")?.textContent)
      .find((line) => line?.startsWith("จ่ายเข้า ฿"));

  it("shows the equation line, with a term for each kind of record that moves the Balance", () => {
    renderBreakdown();
    expect(equation()).toBe(
      "จ่ายเข้า ฿18,000 + สำรองจ่าย ฿1,200 + จ่ายแยกแทนคนอื่น ฿200 − ส่วนที่ต้องหาร ฿3,780 + โอนจ่ายแยก ฿45 − คืนก่อนเคลียร์ ฿500 = +฿15,165",
    );
  });

  it("draws a confirmed Side payment as a row with no link, sent as money in and received as money out (SUC-85)", () => {
    renderBreakdown();
    expect(screen.getByText("โอนจ่ายแยกให้กาย")).toBeTruthy();
    expect(screen.getByText("ต้นโอนจ่ายแยกให้คุณ")).toBeTruthy();
    expect(screen.getByText("โอนจ่ายแยกให้กาย").closest("a")).toBeNull();
  });

  it.each([
    ["th", "โอนจ่ายแยก", ["จ่ายเข้า", "ส่วนที่ต้องหาร"]],
    ["en", "Side payment", ["Paid in", "Share of costs"]],
  ] as const)("a Side payment row's word is %s's own word, never the default (SUC-85)", (locale, word, wrong) => {
    render(
      <StringsProvider locale={locale} strings={getStrings(locale)}>
        <BalanceBreakdown {...breakdownProps({ items: ITEMS.filter((i) => i.kind === "sidePaymentSent" || i.kind === "sidePaymentReceived") })} />
      </StringsProvider>,
    );
    const words = screen.getAllByText(word, { selector: "span.text-small.text-ink-muted" });
    expect(words).toHaveLength(2);
    for (const w of wrong) expect(screen.queryByText(w, { selector: "span.text-small.text-ink-muted" })).toBeNull();
  });

  it("leaves out the terms with nothing in them", () => {
    renderBreakdown({ items: ITEMS.filter((i) => ["collectionPayment", "poolPayment", "poolExpenseShare"].includes(i.kind)) });
    expect(equation()).toBe("จ่ายเข้า ฿18,000 − ส่วนที่ต้องหาร ฿3,650 = +฿14,350");
  });

  it("an Advance or a Side expense paid for others is owed money, never 'paid in only'", () => {
    renderBreakdown({ items: [advance("a1", "2027-04-05T10:00:00Z", "ค่าแท็กซี่", 120_000, 1, "เดินทาง")] });
    expect(screen.getByText("ได้คืน")).toBeTruthy();
    expect(screen.queryByText("จ่ายเข้าแล้ว")).toBeNull();
  });

  it("a take-back is one row of its own, taking from the Balance and opening the Pool log (SUC-84)", () => {
    renderBreakdown({ items: [takeBack("tb1", "2027-04-05T12:00:00Z", 25_000)] });
    const row = screen.getByText("เอาเงินคืนจากกองกลาง").closest("a")!;
    expect(row.getAttribute("href")).toBe("/trips/t1/pool-log");
    expect(row.textContent).toContain("คืนก่อนเคลียร์");
    expect(row.textContent).toContain("฿250");
  });

  it("an own-money cost counts like an approved Advance, in its own words (SUC-84)", () => {
    const mine: BalanceItem = {
      kind: "advance",
      itemId: "a1",
      at: "2027-04-05T10:00:00Z",
      satang: 600_000,
      advance: { title: "มัดจำที่พัก", shareCount: 6, categoryName: "ที่พัก", ownMoney: true },
      href: "/trips/t1/advances/a1",
    };
    const theirs = {
      kind: "advanceShare" as const,
      itemId: "s1",
      at: "2027-04-05T09:00:00Z",
      satang: 100_000,
      advance: { title: "ค่าแท็กซี่", satang: 600_000, shareCount: 6, paidByName: "แพร", ownMoney: true as const },
      href: "/trips/t1/advances/a-s1",
    };
    renderBreakdown({ items: [mine, theirs] });
    // Her own cost: the whole amount is owed to her, called own money, not an Advance.
    expect(screen.getByText("จ่ายเงินตัวเอง")).toBeTruthy();
    expect(screen.getByText("แพรจ่ายเงินตัวเอง · ฿6,000 หาร 6 คน")).toBeTruthy();
    expect(screen.queryByText(/สำรองจ่าย · /)).toBeNull();
  });

  it("groups items by Bangkok day, newest first, each row linking to its record", () => {
    renderBreakdown();
    // 2027-04-06T12:30Z is 19:30 in Bangkok, still the 6th; 2027-01-03T08:15Z is the 3rd.
    const days = screen
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(days).toEqual(["6 เม.ย.", "5 เม.ย.", "4 เม.ย.", "10 ม.ค.", "3 ม.ค."]);
    const links = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href")?.startsWith("/trips/t1/"));
    const hrefs = links.map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/trips/t1/expenses/e3");
    expect(hrefs).toContain("/trips/t1/collections/c1");
  });

  it("a payment is + with จ่ายเข้า; a share is − with ส่วนที่ต้องหาร and the split", () => {
    renderBreakdown();
    const paid = screen.getByRole("link", { name: /จ่ายรอบที่\u00a01/ });
    expect(paid.textContent).toContain("+฿10,000");
    expect(paid.textContent).toContain("จ่ายเข้า");
    expect(paid.textContent).toContain("เข้ากองกลาง");
    const ramen = screen.getByRole("link", { name: /ราเมนอิจิรัน/ });
    expect(ramen.textContent).toContain("−฿990");
    expect(ramen.textContent).toContain("ส่วนที่ต้องหาร");
    expect(ramen.textContent).toContain("อาหาร · ฿5,940 หาร 6 คน");
  });

  it("an Advance is + สำรองจ่าย; a share of another is − with who paid it; a pay-back is − คืนก่อนเคลียร์", () => {
    renderBreakdown();
    // Newest first: the pay-back (11:00) comes before the Advance (10:00).
    const [back, own] = screen.getAllByRole("link", { name: /ค่าแท็กซี่ไปสนามบิน/ });
    expect(own!.getAttribute("href")).toBe("/trips/t1/advances/a1");
    expect(own!.textContent).toContain("+฿1,200");
    expect(own!.textContent).toContain("สำรองจ่าย");
    expect(own!.textContent).toContain("เดินทาง · หาร 6 คน");
    const train = screen.getByRole("link", { name: /ค่ารถไฟ/ });
    expect(train.textContent).toContain("−฿100");
    expect(train.textContent).toContain("ต้นสำรองจ่าย · ฿600 หาร 6 คน");
    expect(train.textContent).toContain("ส่วนที่ต้องหาร");
    expect(back!.getAttribute("href")).toBe("/trips/t1/advances/a-pb1");
    expect(back!.textContent).toContain("คืนเงินสำรองจ่าย");
    expect(back!.textContent).toContain("−฿500");
    expect(back!.textContent).toContain("คืนก่อนเคลียร์");
  });

  it("a Side expense she paid is + what the others owe; her share of another's is − with who paid it", () => {
    renderBreakdown();
    const coffee = screen.getByRole("link", { name: /กาแฟ/ });
    expect(coffee.getAttribute("href")).toBe("/trips/t1/side-expenses/sp1");
    expect(coffee.textContent).toContain("+฿200");
    expect(coffee.textContent).toContain("จ่ายแยก · ฿300 หาร 3 คน");
    expect(coffee.textContent).toContain("จ่ายแทน");
    const snack = screen.getByRole("link", { name: /ขนมที่สถานี/ });
    expect(snack.textContent).toContain("−฿30");
    expect(snack.textContent).toContain("กายจ่ายแยก · ฿90 หาร 3 คน");
    expect(snack.textContent).toContain("ส่วนที่ต้องหาร");
  });

  it("a payment with no Collection is โอนเข้ากองกลาง, sent in chat on its day; no link when the viewer can't see the Slip", () => {
    renderBreakdown();
    const chat = screen.getByRole("link", { name: /โอนเข้ากองกลาง/ });
    expect(chat.getAttribute("href")).toBe("/api/trips/t1/slips/sl1/image");
    expect(chat.textContent).toContain("ส่งสลิปในแชท · 10 ม.ค. 2570");
    expect(chat.textContent).toContain("+฿3,000");
    cleanup();
    const { href: _href, ...unlinked } = ITEMS.find((i) => i.kind === "poolPayment")!;
    renderBreakdown({ items: [unlinked as BalanceItem] });
    expect(screen.getByText("โอนเข้ากองกลาง")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /โอนเข้ากองกลาง/ })).toBeNull();
  });

  it("a Collection's own name replaces เข้ากองกลาง", () => {
    renderBreakdown({
      items: [payment(3, "2027-02-01T03:00:00Z", 200_000, "ค่าตั๋วรถไฟ")],
    });
    expect(
      screen.getByRole("link", { name: /จ่ายรอบที่\u00a03/ }).textContent,
    ).toContain("ค่าตั๋วรถไฟ");
  });

  it("notes pending Slips that don't count yet, naming the Money holder", () => {
    renderBreakdown({ pendingSatang: 500_000 });
    expect(screen.getByText("รอยืนยัน ฿5,000 ยังไม่นับ")).toBeTruthy();
    expect(screen.getByText(/รอแพรเช็กเงินเข้าบัญชี/)).toBeTruthy();
    // A note carries a left rule, not a boxed outline that reads like a field or a card (SUC-74).
    expect(screen.getByText("รอยืนยัน ฿5,000 ยังไม่นับ").closest("div")!.className).toContain("border-l-4");
    expect(screen.getByText("รอยืนยัน ฿5,000 ยังไม่นับ").closest("div")!.className).not.toMatch(/border-2|border-dashed/);
  });

  it("no pending note without pending Slips", () => {
    renderBreakdown({ pendingSatang: 0 });
    expect(screen.queryByText(/รอยืนยัน/)).toBeNull();
  });

  it("empty: ยังไม่มีรายการ, worded for the viewer or by name", () => {
    renderBreakdown({ items: [] });
    expect(screen.getByText("ยังไม่มีรายการ")).toBeTruthy();
    // The hero says nothing is recorded instead of ลงตัวแล้ว over zeros.
    expect(screen.getByText("ยังไม่มีรายการเงิน")).toBeTruthy();
    expect(screen.queryByText("ลงตัวแล้ว")).toBeNull();
    expect(screen.queryByText(/ส่วนที่ต้องหาร/)).toBeNull();
    expect(screen.getByText(/พอคุณจ่ายเข้ากองกลาง/)).toBeTruthy();
    cleanup();
    renderBreakdown({
      items: [],
      isViewer: false,
      member: { memberId: "m4", displayName: "บอม" },
    });
    expect(screen.getByText(/พอบอมจ่ายเข้ากองกลาง/)).toBeTruthy();
  });

  it("links back and to the Pool log, and has no share button", () => {
    renderBreakdown();
    expect(
      screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href"),
    ).toBe("/trips/t1");
    const section = screen
      .getByRole("heading", { name: "ที่มาของยอด" })
      .closest("section")!;
    expect(
      within(section)
        .getByRole("link", { name: "บันทึกกองกลาง" })
        .getAttribute("href"),
    ).toBe("/trips/t1/pool-log");
    expect(screen.queryByText(/แชร์/)).toBeNull();
  });

  it.each([
    ["trip", "ยอดเปลี่ยนได้จนจบทริป"],
    ["settling", "ทริปจบแล้ว"],
    ["closed", "ปิดทริปแล้ว ยอดนี้แก้ไขไม่ได้"],
  ] as const)("phase %s has its note", (phase, note) => {
    renderBreakdown({ phase });
    expect(screen.getByText(new RegExp(note))).toBeTruthy();
  });
});

describe("BALANCE_EFFECT and balanceWord", () => {
  it("money paid in or for others adds; a share or a pay-back takes away", () => {
    expect(BALANCE_EFFECT).toEqual({
      collectionPayment: "plus",
      poolPayment: "plus",
      poolExpenseShare: "minus",
      advance: "plus",
      advanceShare: "minus",
      payback: "minus",
      takeBack: "minus",
      sideExpensePaid: "plus",
      sideExpenseShare: "minus",
      sidePaymentSent: "plus",
      sidePaymentReceived: "minus",
    });
  });

  it("the fixtures' items cover every kind", () => {
    const kinds = new Set([...ITEMS, takeBack("tb1", "2027-04-05T12:00:00Z", 25_000)].map((i) => i.kind));
    expect([...kinds].sort()).toEqual(Object.keys(BALANCE_EFFECT).sort());
    expect(share("x", "2027-04-04T00:00:00Z", "x", 100, 3, "อื่นๆ").satang).toBe(
      34,
    );
  });

  it.each([
    [1, "owed"],
    [-1, "owes"],
    [0, "even"],
  ] as const)("%i is %s", (satang, word) => {
    expect(balanceWord(satang)).toBe(word);
  });
});

// SUC-97: a row whose Advance or own-money cost was deleted at the same moment still reads as a row.
describe("BalanceBreakdown, rows whose record was deleted (SUC-97)", () => {
  const renderIn = (locale: "th" | "en", items: BalanceItem[]) =>
    render(
      <StringsProvider locale={locale} strings={getStrings(locale)}>
        <BalanceBreakdown {...breakdownProps({ items })} />
      </StringsProvider>,
    );
  const gonePayback = payback("pb1", "2027-04-05T11:00:00Z", 30_000, "");
  const goneTakeBack = { ...takeBack("tb1", "2027-04-05T12:00:00Z", 20_000), costGone: true } as BalanceItem;

  it.each([
    ["th", "สำรองจ่ายที่ลบไปแล้ว"],
    ["en", "Deleted Advance"],
  ] as const)("a pay-back whose Advance is gone shows %s fallback title in the sub line, in muted ink", (locale, words) => {
    renderIn(locale, [gonePayback]);
    const sub = screen.getByText(words);
    expect(sub.closest("a")!.textContent).toContain("฿300");
    expect(sub.className).toContain("text-ink-muted");
  });

  it.each([
    ["th", "รายจ่ายเงินตัวเองที่ลบไปแล้ว", "ค่าที่จ่ายเงินตัวเองไปก่อน"],
    ["en", "Deleted own-money cost", "For costs paid with own money"],
  ] as const)("a take-back whose own-money cost is gone shows %s fallback title instead of the usual sub line", (locale, words, usual) => {
    renderIn(locale, [goneTakeBack]);
    const sub = screen.getByText(words);
    expect(sub.closest("a")!.textContent).toContain("฿200");
    expect(sub.className).toContain("text-ink-muted");
    expect(screen.queryByText(usual)).toBeNull();
  });

  it("a pay-back with its Advance, and a take-back with its costs, keep their usual sub lines", () => {
    renderIn("th", [payback("pb2", "2027-04-05T11:00:00Z", 30_000, "ค่าแท็กซี่"), takeBack("tb2", "2027-04-05T12:00:00Z", 20_000)]);
    expect(screen.getByText("ค่าแท็กซี่")).toBeTruthy();
    expect(screen.getByText("ค่าที่จ่ายเงินตัวเองไปก่อน")).toBeTruthy();
    expect(screen.queryByText("สำรองจ่ายที่ลบไปแล้ว")).toBeNull();
  });
});
