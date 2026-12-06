// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { collection, homeProps } from "./home-fixtures";
import { TripHome } from "./trip-home";
import type { TripHomeProps } from "./types";
import { format, getStrings } from "@/strings";

afterEach(cleanup);

const renderHome = (extra: Partial<TripHomeProps> = {}) => render(<TripHome {...homeProps(extra)} />);
const h2s = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);

// Match Thai text as written: the catalogue's joiners are not part of what these tests pin.
vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));

const payBox = () => screen.queryByRole("region", { name: /ที่ต้อง/ });

describe("TripHome (ของฉัน)", () => {
  // Role × phase: the button shows when the sheet has at least one option (add-expense.test.ts has the options).
  describe("เพิ่มรายจ่าย button", () => {
    const addExpense = () => screen.queryByRole("link", { name: "เพิ่มรายจ่าย" });
    const phases = [
      ["pre-trip", { phase: "pre-trip", daysToStart: 120 }],
      ["trip", { phase: "trip", day: 2, days: 5 }],
      ["settling", { phase: "settling" }],
    ] as const;
    const roles = [
      ["the Trip creator", { isCreator: true }],
      ["the Money holder", { isMoneyHolder: true }],
      ["a plain Member", {}],
    ] as const;
    const viewer = homeProps().viewer;

    it.each(roles.flatMap(([who, v]) => phases.map(([name, phaseInfo]) => [who, v, name, phaseInfo] as const)))(
      "%s, %s phase: a link to ?add=1",
      (_who, v, _name, phaseInfo) => {
        renderHome({ viewer: { ...viewer, ...v }, phaseInfo });
        expect(addExpense()?.getAttribute("href")).toBe("/trips/t1?add=1");
      },
    );

    it("never on a Closed Trip", () => {
      renderHome({ viewer: { ...viewer, isCreator: true, isMoneyHolder: true }, phaseInfo: { phase: "closed", closedOn: "2027-04-12" } });
      expect(addExpense()).toBeNull();
    });

    it("never on an archived Trip", () => {
      renderHome({ viewer: { ...viewer, isCreator: true }, trip: { ...homeProps().trip, archived: true } });
      expect(addExpense()).toBeNull();
    });

    it("never for a Left member", () => {
      renderHome({ viewer: { ...viewer, isCreator: true, isLeft: true } });
      expect(addExpense()).toBeNull();
    });
  });

  it("pre-trip: the pay box, then ยอดของฉัน, and nothing of the Pool wallet, the Collections' who-paid grid or the log", () => {
    renderHome({ balance: { satang: -5_000, hasShares: true } });
    expect(h2s()).toEqual(["ที่ต้องจ่าย"]);
    const text = document.body.textContent ?? "";
    expect(text.indexOf("ที่ต้องจ่าย")).toBeLessThan(text.indexOf("ยอดของฉัน"));
    for (const gone of ["บันทึกกองกลาง", "สำรองจ่ายของฉัน", "จ่ายแยก", "ใช้ไปกับอะไร", "กำหนดการ", "ใครจ่ายแล้ว", "รอบเก็บเงิน"]) {
      expect(screen.queryByRole("heading", { name: new RegExp(gone) })).toBeNull();
    }
    expect(screen.queryByRole("link", { name: /บันทึกจ่ายแยก|บันทึกสำรองจ่าย/ })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("the pay box shows the Collection to pay, and the Side payment owed, with one primary to the pay screen", () => {
    renderHome({ sidePayments: { canPay: true, groups: [{ payee: { memberId: "m3", displayName: "บอม" }, bills: [{ satang: 30_000, paymentId: null }] }] } });
    expect(payBox()!.textContent).toContain("฿10,300");
    expect(within(payBox()!).getByRole("link", { name: "จ่าย ฿10,300" }).getAttribute("href")).toBe("/trips/t1/pay");
  });

  it("gives a Left member (SUC-26) their Collection with no pay action", () => {
    const viewer = homeProps().viewer;
    renderHome({ viewer: { ...viewer, isLeft: true } });
    expect(payBox()).toBeTruthy();
    expect(screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.endsWith("/pay"))).toEqual([]);
    cleanup();
    renderHome();
    expect(screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.endsWith("/pay")).length).toBeGreaterThan(0);
  });

  it("holderChanging: the box says so in place of the Collection row", () => {
    renderHome({ holderChanging: true });
    expect(within(payBox()!).getByRole("status").textContent).toContain("กำลังเปลี่ยนคนถือเงิน");
    expect(within(payBox()!).queryByRole("link", { name: /เก็บเงินรอบที่/ })).toBeNull();
  });

  it("hides the Balance row while the Balance is null (Stage 1)", () => {
    renderHome();
    expect(screen.queryByText("ยอดของฉัน")).toBeNull();
  });

  it("shows the Balance row, which opens the viewer's own Balance breakdown", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, balance: { satang: 27_500, hasShares: true } });
    expect(screen.getByRole("link", { name: /ยอดของฉัน/ }).getAttribute("href")).toBe("/trips/t1/balance/m2");
  });

  describe("the วันนี้ row", () => {
    const TRIP = { phase: "trip" as const, day: 2, days: 5 };
    const today = [
      { itemId: "a", time: "09:00", title: "ดำน้ำ" },
      { itemId: "b", time: "19:00", title: "อาหารเย็น" },
      { itemId: "c", title: "คาเฟ่" },
    ];
    const hrefs = { ...homeProps().hrefs, itinerary: "/trips/t1/itinerary#day-2027-04-04" };
    const row = () => screen.queryByRole("link", { name: /^วันนี้/ });

    it("during the Trip: the title, the first two items with their times, a link to today's day", () => {
      renderHome({ phaseInfo: TRIP, itinerary: today, hrefs });
      expect(row()!.textContent).toBe("วันนี้ดำน้ำ\u00a009:00 · อาหารเย็น\u00a019:00");
      expect(row()!.getAttribute("href")).toBe("/trips/t1/itinerary#day-2027-04-04");
    });

    it("an item with no time shows its title alone", () => {
      renderHome({ phaseInfo: TRIP, itinerary: [today[2]!, today[0]!], hrefs });
      expect(row()!.textContent).toBe("วันนี้คาเฟ่ · ดำน้ำ\u00a009:00");
    });

    it("is left out when today has no items, and in every phase but the Trip", () => {
      renderHome({ phaseInfo: TRIP, itinerary: [], hrefs });
      expect(row()).toBeNull();
      for (const phaseInfo of [{ phase: "pre-trip" as const, daysToStart: 10 }, { phase: "settling" as const }, { phase: "closed" as const, closedOn: "2027-04-12" }]) {
        cleanup();
        renderHome({ phaseInfo, itinerary: today, hrefs });
        expect(row()).toBeNull();
        expect(screen.queryByRole("heading", { name: "กำหนดการ" })).toBeNull();
      }
    });
  });

  it("pre-trip: one waiting banner when a Slip waits for the Money holder", () => {
    renderHome({ collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-03" })] });
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([
      "สลิปรอคนถือเงินตรวจแพรจะเช็กเงินเข้าบัญชีแล้วกดยืนยัน ผลจะขึ้นที่หน้านี้ ไม่ต้องจ่ายซ้ำ",
    ]);
  });

  it("trip: the order is the pay box, ยอดของฉัน, then วันนี้", () => {
    renderHome({
      phaseInfo: { phase: "trip", day: 2, days: 5 },
      balance: { satang: 275_000, hasShares: true },
      itinerary: [{ itemId: "a", time: "09:00", title: "ดำน้ำ" }],
      hrefs: { ...homeProps().hrefs, itinerary: "/trips/t1/itinerary#d" },
    });
    const text = document.body.textContent ?? "";
    const at = ["ที่ต้องจ่าย", "ยอดของฉัน", "วันนี้"].map((w) => text.indexOf(w));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("trip: a Shortfall is not a banner here (it is on the กองกลาง tab), with or without Collections", () => {
    renderHome({
      phaseInfo: { phase: "trip", day: 4, days: 5 },
      pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 },
      collections: [collection(1, { status: "waiting" })],
    });
    expect(document.body.textContent).not.toContain("เงินกองกลางขาด");
    expect(screen.queryByRole("link", { name: "เก็บเงินเพิ่ม" })).toBeNull();
    // The waiting banner, which stays.
    expect(screen.getAllByRole("status").map((s) => s.textContent).join("")).toContain("สลิปรอคนถือเงินตรวจ");
  });

  it("trip, every Collection paid: the box stays, saying nothing is left to pay", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] });
    expect(within(payBox()!).getByText("ไม่มีอะไรต้องจ่ายตอนนี้")).toBeTruthy();
  });

  it("settling: the pay box (my transfers), then the Settlement slot, then ยอดของฉัน", () => {
    renderHome({
      phaseInfo: { phase: "settling" },
      balance: { satang: -5_000, hasShares: true },
      transfers: [
        { transferId: "x1", from: { kind: "member", memberId: "m2", displayName: "นุ่น", isMe: true }, to: { kind: "member", memberId: "m5", displayName: "ต้น", isMe: false }, satang: 77_000, status: "todo", receiverHasPromptPay: true, href: "/trips/t1/settlement?transfer=x1" },
      ],
      settlementSlot: <section><h2>ที่ฉันจะได้รับ</h2></section>,
    });
    expect(h2s()).toEqual(["ที่ต้องโอน", "ที่ฉันจะได้รับ"]);
    const text = document.body.textContent ?? "";
    expect(text.indexOf("ที่ฉันจะได้รับ")).toBeLessThan(text.indexOf("ยอดของฉัน"));
    expect(within(payBox()!).getByRole("link", { name: "โอน ฿770" }).getAttribute("href")).toBe("/trips/t1/settlement?transfer=x1");
    // No Collections, spending or Pool log here.
    expect(screen.queryByRole("heading", { name: "รอบเก็บเงิน" })).toBeNull();
  });

  it("settling before the Settlement starts: its own section takes the box's place", () => {
    renderHome({ phaseInfo: { phase: "settling" }, settlementSlot: <section><h2>เริ่มเคลียร์เงิน</h2></section> });
    expect(payBox()).toBeNull();
    expect(h2s()).toEqual(["เริ่มเคลียร์เงิน"]);
  });

  it("closed: read-only summary with no pay box, no actions and no approvals", () => {
    renderHome({
      phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
      pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 0 },
      approvalsSlot: <p>approvals</p>,
    });
    expect(payBox()).toBeNull();
    expect(screen.getByText("เก็บเข้ากองกลาง")).toBeTruthy();
    expect(screen.getByRole("link", { name: /บันทึกกองกลาง/ }).getAttribute("href")).toBe("/trips/t1/pool-log");
    expect(screen.getByRole("link", { name: /สมาชิกและยอด/ }).getAttribute("href")).toBe("/trips/t1/members");
    expect(screen.getByText("ทริปปิดแล้ว แก้ไขข้อมูลไม่ได้")).toBeTruthy();
    expect(screen.queryByText("approvals")).toBeNull();
    expect(screen.queryByRole("link", { name: /จ่าย/ })).toBeNull();
  });

  it("puts the approvals slot first and its count on the ของฉัน tab", () => {
    renderHome({ approvalsSlot: <p>approvals</p>, tabBadges: { mine: 2 } });
    expect(screen.getByText("approvals")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "เมนูทริป" });
    const mine = within(nav).getByRole("link", { name: /ของฉัน/ });
    expect(mine.getAttribute("aria-current")).toBe("page");
    expect(mine.textContent).toContain("2 รายการรออนุมัติ");
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/trips/t1",
      "/trips/t1/pool-log",
      "/trips/t1/itinerary",
      "/trips/t1/members",
    ]);
  });

  it("the tab bar has แผน before and during the Trip, and three tabs once settling or Closed", () => {
    const tabs = () => within(screen.getByRole("navigation", { name: "เมนูทริป" })).getAllByRole("link").length;
    for (const [phaseInfo, count] of [
      [{ phase: "pre-trip" as const, daysToStart: 10 }, 4],
      [{ phase: "trip" as const, day: 2, days: 5 }, 4],
      [{ phase: "settling" as const }, 3],
      [{ phase: "closed" as const, closedOn: "2027-04-12" }, 3],
    ] as const) {
      cleanup();
      renderHome({ phaseInfo });
      expect(tabs()).toBe(count);
    }
  });

  it("the tab bar has แผน before and during the Trip, and three tabs once settling or Closed", () => {
    const tabs = () => within(screen.getByRole("navigation", { name: "เมนูทริป" })).getAllByRole("link").length;
    for (const [phaseInfo, count] of [
      [{ phase: "pre-trip" as const, daysToStart: 10 }, 4],
      [{ phase: "trip" as const, day: 2, days: 5 }, 4],
      [{ phase: "settling" as const }, 3],
      [{ phase: "closed" as const, closedOn: "2027-04-12" }, 3],
    ] as const) {
      cleanup();
      renderHome({ phaseInfo });
      expect(tabs()).toBe(count);
    }
  });

  it("SUC-85: the confirm section shows while the Trip is open, and not once Closed", () => {
    for (const phaseInfo of [{ phase: "pre-trip" as const, daysToStart: 10 }, { phase: "settling" as const }, { phase: "closed" as const, closedOn: "2027-04-12" }]) {
      const { unmount, container } = render(<TripHome {...homeProps({ phaseInfo, sidePaymentsAwaitingSlot: <p>awaiting</p> })} />);
      expect(container.textContent?.includes("awaiting")).toBe(phaseInfo.phase !== "closed");
      unmount();
    }
  });

  it("a Money holder request is one sun Banner under the hero that links to the request, before the pay box", () => {
    renderHome({
      moneyHolderRequest: { requestedBy: "ต้น", href: "/trips/t1/members#holder-request" },
      collections: [collection(1, { status: "waiting" })],
    });
    const link = screen.getByRole("link", { name: /ต้นขอให้คุณเป็นคนถือเงิน/ });
    expect(link.getAttribute("href")).toBe("/trips/t1/members#holder-request");
    expect(link.textContent).toContain("ดูคำขอ แล้วเลือกรับหรือไม่รับ");
    // It takes the waiting banner's place: one banner per screen.
    expect(screen.queryByText("สลิปรอคนถือเงินตรวจ")).toBeNull();
    expect(link.compareDocumentPosition(payBox()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closed: no Money holder request", () => {
    renderHome({
      phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
      moneyHolderRequest: { requestedBy: "ต้น", href: "/x" },
    });
    expect(screen.queryByRole("link", { name: /ขอให้คุณเป็นคนถือเงิน/ })).toBeNull();
  });

  const CREATOR = { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true };

  it("no Collection yet, Trip creator or Money holder: the empty state with เริ่มเก็บเงิน and ชวนเพื่อน, no box", () => {
    renderHome({ viewer: CREATOR, collections: [] });
    expect(screen.getByRole("link", { name: "เริ่มเก็บเงิน" }).getAttribute("href")).toBe("/trips/t1/collections/new");
    expect(screen.getByRole("link", { name: "ชวนเพื่อน" }).getAttribute("href")).toBe("/trips/t1/invite");
    expect(payBox()).toBeNull();
  });

  it("no Collection yet, everyone else: the wait line inside the box, no buttons", () => {
    renderHome({ collections: [] });
    expect(within(payBox()!).getByText(/รอคนสร้างทริปหรือคนถือเงินเริ่มเก็บเงิน/)).toBeTruthy();
    expect(within(payBox()!).queryByRole("link")).toBeNull();
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
  });

  it("the Trip creator gets no new-Collection link on the home once a Collection exists (it is on the กองกลาง tab)", () => {
    renderHome({ viewer: CREATOR });
    expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
  });

  it("closed: no new Collection entry point, even if a viewer flag says otherwise", () => {
    renderHome({ phaseInfo: { phase: "closed", closedOn: "2027-04-12" }, viewer: CREATOR, collections: [] });
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
    expect(screen.queryAllByRole("link").some((a) => a.getAttribute("href") === homeProps().hrefs.newCollection)).toBe(false);
  });
});

describe("TripHome while the Trip has no Trip account yet (SUC-86)", () => {
  const n = getStrings().noTripAccount;
  const CREATOR = { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: true, canCreateCollection: false };
  const MEMBER = { memberId: "m2", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false };
  const NONE = { collections: [], pool: { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 0, shortfallSatang: 0 }, noTripAccount: { creatorName: "ต้น" } };
  const holderRow = () => within(screen.getByRole("heading", { level: 2, name: n.row.section }).closest("section")!);
  const payLinks = () => screen.queryAllByRole("link").filter((a) => /\/pay$|\/collections\/new/.test(a.getAttribute("href") ?? ""));

  it("the Trip creator: one sun Banner saying they hold the money for now, with the way to choose a Money holder", () => {
    renderHome({ ...NONE, viewer: CREATOR });
    const banner = screen.getByText(n.holdsForNow.creator).closest("[role=status]")!;
    expect(banner.textContent).toContain(n.banner.creatorBody);
    expect(screen.getByRole("link", { name: n.banner.choose }).getAttribute("href")).toBe("/trips/t1/members");
    // The Money holder row stands where the Collections would be, and opens the Members screen.
    expect(h2s()).toEqual([n.row.section]);
    const row = holderRow().getByRole("link");
    // The viewer's own row carries "(ฉัน)", as every other row that names them.
    expect(row.textContent).toContain(format(n.holdsForNow.short, { creator: "ต้น (ฉัน)" }));
    expect(row.textContent).toContain(n.row.creatorSub);
    expect(row.getAttribute("href")).toBe("/trips/t1/members");
  });

  it("after a Pool expense the role is locked: the Banner says so, with no button, and the row opens nothing", () => {
    const locked = { creatorName: "ต้น", locked: true };
    renderHome({ ...NONE, viewer: CREATOR, noTripAccount: locked });
    const banner = screen.getByText(n.locked.creatorTitle).closest("[role=status]")!;
    expect(banner.textContent).toContain(n.locked.creatorBody);
    expect(banner.textContent).not.toContain("ใส่บัญชีทริปก่อน");
    expect(screen.queryByRole("link", { name: n.banner.choose })).toBeNull();
    expect(screen.queryByText(n.holdsForNow.creator)).toBeNull();
    expect(holderRow().getByText(format(n.locked.rowTitle, { creator: "ต้น (ฉัน)" }))).toBeTruthy();
    expect(holderRow().getByText(n.locked.rowSub)).toBeTruthy();
    expect(holderRow().queryByRole("link")).toBeNull();
    cleanup();
    renderHome({ ...NONE, viewer: MEMBER, noTripAccount: locked });
    const memberBanner = screen.getByText(format(n.locked.memberTitle, { creator: "ต้น" })).closest("[role=status]")!;
    expect(memberBanner.textContent).toContain(n.locked.memberBody);
    expect(holderRow().getByText(format(n.locked.rowTitle, { creator: "ต้น" }))).toBeTruthy();
  });

  it("offers nobody a Collection, a payment or a QR, and the hero wears no Money holder pill", () => {
    for (const viewer of [CREATOR, MEMBER]) {
      renderHome({ ...NONE, viewer });
      expect(payLinks()).toEqual([]);
      for (const name of ["เริ่มเก็บเงิน", "เก็บเงินรอบใหม่", "บันทึก QR"]) expect(screen.queryByRole("link", { name })).toBeNull();
      expect(screen.queryByRole("heading", { name: "รอบเก็บเงิน" })).toBeNull();
      // The role is not chosen yet: the "คนถือเงิน" pill would say it is.
      expect(screen.queryAllByText("คนถือเงิน").map((el) => el.tagName)).toEqual(["H2"]);
      expect(payBox()).toBeNull();
      expect(document.body.textContent).not.toMatch(/xxx-|···|พร้อมเพย์/);
      cleanup();
    }
  });

  it("any other Member: who holds the money for now and that there is nothing to pay; no button, and a plain row", () => {
    renderHome({ ...NONE, viewer: MEMBER });
    const banner = screen.getByText(format(n.holdsForNow.member, { creator: "ต้น" })).closest("[role=status]")!;
    expect(banner.textContent).toContain(format(n.banner.memberBody, { creator: "ต้น" }));
    expect(screen.queryByRole("link", { name: n.banner.choose })).toBeNull();
    expect(holderRow().queryByRole("link")).toBeNull();
    expect(holderRow().getByText(format(n.holdsForNow.short, { creator: "ต้น" }))).toBeTruthy();
    expect(holderRow().getByText(n.row.memberSub)).toBeTruthy();
  });

  it("a Member was asked: everyone else waits for them by name, and the row shows who", () => {
    for (const viewer of [CREATOR, MEMBER]) {
      renderHome({ ...NONE, viewer, noTripAccount: { creatorName: "ต้น", askedName: "แพร" } });
      const banner = screen.getByText(format(n.banner.askedTitle, { name: "แพร" })).closest("[role=status]")!;
      expect(banner.textContent).toContain(format(n.banner.askedBody, { name: "แพร" }));
      expect(screen.queryByRole("link", { name: n.banner.choose })).toBeNull();
      expect(holderRow().getByText("แพร")).toBeTruthy();
      expect(holderRow().getByText(n.row.askedSub)).toBeTruthy();
      // The Trip creator can still open the Members screen (to cancel the request); a Member has nothing to open.
      expect(holderRow().queryAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(viewer.isCreator ? ["/trips/t1/members"] : []);
      cleanup();
    }
  });

  it("the asked Member keeps their own request Banner: it is theirs to answer", () => {
    renderHome({
      ...NONE,
      viewer: { ...MEMBER, displayName: "แพร" },
      noTripAccount: { creatorName: "ต้น", askedName: "แพร" },
      moneyHolderRequest: { requestedBy: "ต้น", href: "/trips/t1/members#holder-request" },
    });
    expect(screen.getByRole("link", { name: /ต้นขอให้คุณเป็นคนถือเงิน/ })).toBeTruthy();
    expect(screen.queryByText(format(n.banner.askedTitle, { name: "แพร" }))).toBeNull();
    expect(holderRow().getByText(n.row.askedSub)).toBeTruthy();
  });

  it("trip phase: the Money holder row follows the Balance, with no box", () => {
    renderHome({
      ...NONE,
      viewer: CREATOR,
      phaseInfo: { phase: "trip", day: 2, days: 5 },
      balance: { satang: -30_000, hasShares: true },
    });
    expect(payBox()).toBeNull();
    expect(holderRow().getByText(n.row.creatorSub)).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text.indexOf(n.row.section)).toBeLessThan(text.indexOf("ยอดของฉัน"));
  });

  it("a Closed Trip shows none of it", () => {
    renderHome({ ...NONE, viewer: CREATOR, phaseInfo: { phase: "closed", closedOn: "2027-04-12" } });
    expect(screen.queryByText(n.holdsForNow.creator)).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: n.row.section })).toBeNull();
  });

  it("a Trip with a Trip account is unchanged: no Money holder row, no such Banner", () => {
    renderHome();
    expect(screen.queryByRole("heading", { level: 2, name: n.row.section })).toBeNull();
  });
});
