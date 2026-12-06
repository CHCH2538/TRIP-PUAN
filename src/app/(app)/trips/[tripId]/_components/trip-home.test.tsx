// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { collection, homeProps } from "./home-fixtures";
import { TripHome } from "./trip-home";
import type { TripHomeProps } from "./types";
import { format, getStrings } from "@/strings";

afterEach(cleanup);

const renderHome = (extra: Partial<TripHomeProps> = {}) => render(<TripHome {...homeProps(extra)} />);
const h2s = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);

const RECENT = (
  <ul>
    <li>นุ่น จ่ายรอบที่ 1</li>
  </ul>
);

describe("TripHome", () => {
  it("shows เพิ่มรายจ่าย in the Pool wallet block to the Trip creator and Money holder only, never on a Closed Trip", () => {
    const addExpense = () => screen.queryByRole("link", { name: "เพิ่มรายจ่าย" });
    const viewer = homeProps().viewer;
    renderHome();
    expect(addExpense()).toBeNull();
    cleanup();
    renderHome({ viewer: { ...viewer, isCreator: true } });
    expect(addExpense()?.getAttribute("href")).toBe("/trips/t1/pool-log?expense=new");
    cleanup();
    renderHome({ viewer: { ...viewer, isMoneyHolder: true }, phaseInfo: { phase: "trip", day: 2, days: 5 } });
    expect(addExpense()).toBeTruthy();
    cleanup();
    renderHome({ viewer: { ...viewer, isCreator: true, isMoneyHolder: true }, phaseInfo: { phase: "closed", closedOn: "2027-04-12" } });
    expect(addExpense()).toBeNull();
  });

  it("gives a Left member (SUC-26) their Collections with no pay action", () => {
    const viewer = homeProps().viewer;
    renderHome({ viewer: { ...viewer, isLeft: true } });
    expect(screen.getByRole("heading", { level: 2, name: "รอบเก็บเงิน" })).toBeTruthy();
    expect(screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.endsWith("/pay"))).toEqual([]);
    cleanup();
    renderHome();
    expect(screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.endsWith("/pay")).length).toBeGreaterThan(0);
  });

  it("pre-trip: Collections, who has paid, the Pool log, in that order", () => {
    renderHome({ recentPoolLog: RECENT });
    expect(h2s()).toEqual(["รอบเก็บเงิน", "ใครจ่ายแล้ว · เก็บเงินรอบที่ 1", "บันทึกกองกลาง"]);
    expect(screen.getByText("นุ่น จ่ายรอบที่ 1")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดูทั้งหมด บันทึกกองกลาง" }).getAttribute("href")).toBe("/trips/t1/pool-log");
  });

  it("hides the Balance row while the Balance is null (Stage 1)", () => {
    renderHome();
    expect(screen.queryByText("ยอดของฉัน")).toBeNull();
  });

  it("shows the Balance row when the server sends it", () => {
    renderHome({ balance: { satang: 0, hasShares: false } });
    expect(screen.getByText("ยอดของฉัน")).toBeTruthy();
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

  it("says the Pool log is empty in the phase's words", () => {
    renderHome();
    expect(screen.getByText("ยังไม่มีเงินเข้า พอมีคนจ่าย รายการจะขึ้นที่นี่")).toBeTruthy();
    cleanup();
    renderHome({ phaseInfo: { phase: "trip", day: 1, days: 5 } });
    expect(screen.getByText("ยังไม่มีรายการในกองกลาง")).toBeTruthy();
  });

  it("pre-trip: one waiting banner when a Slip waits for the Money holder", () => {
    renderHome({ collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-03" })] });
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([
      "สลิปรอคนถือเงินตรวจแพรจะเช็กเงินเข้าบัญชีแล้วกดยืนยัน ผลจะขึ้นที่หน้านี้ ไม่ต้องจ่ายซ้ำ",
    ]);
  });

  it("trip: Balance, Collections still owed, the spending slot, then the Pool log", () => {
    renderHome({
      phaseInfo: { phase: "trip", day: 2, days: 5 },
      balance: { satang: 275_000, hasShares: true },
      collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 }), collection(2)],
      spendingSlot: <section><h2>ใช้ไปกับอะไร</h2></section>,
    });
    expect(h2s()).toEqual(["รอบเก็บเงิน", "ใครจ่ายแล้ว · เก็บเงินรอบที่ 2", "ใช้ไปกับอะไร", "บันทึกกองกลาง"]);
    expect(screen.getByText("ยอดของฉัน")).toBeTruthy();
    // Collection 1 is fully paid, so it is not on the home during the Trip.
    expect(screen.queryByText(/เก็บเงินรอบที่ 1/)).toBeNull();
  });

  it("trip: a Shortfall banner beats the waiting banner", () => {
    renderHome({
      phaseInfo: { phase: "trip", day: 4, days: 5 },
      pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 },
      collections: [collection(1, { status: "waiting" })],
    });
    const banners = screen.getAllByRole("status");
    expect(banners).toHaveLength(1);
    expect(banners[0]?.textContent).toContain("เงินกองกลางขาด ฿3,240");
    expect(banners[0]?.textContent).toContain("แพร (คนถือเงิน)");
  });

  it("trip: the Shortfall Banner offers เก็บเงินเพิ่ม to whoever can start a Collection", () => {
    const pool = { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 };
    renderHome({
      phaseInfo: { phase: "trip", day: 4, days: 5 },
      pool,
      viewer: { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true },
      collections: [],
    });
    const topUp = screen.getByRole("link", { name: "เก็บเงินเพิ่ม" });
    expect(topUp.getAttribute("href")).toBe("/trips/t1/collections/new?topUp=1");
    // The action is outside the Banner's status region.
    expect(screen.getByRole("status").contains(topUp)).toBe(false);
    cleanup();
    renderHome({ phaseInfo: { phase: "trip", day: 4, days: 5 }, pool, collections: [] });
    expect(screen.queryByRole("link", { name: "เก็บเงินเพิ่ม" })).toBeNull();
  });

  it("trip: the ยอดของฉัน row opens the viewer's own Balance breakdown", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, balance: { satang: 27_500, hasShares: true } });
    expect(screen.getByRole("link", { name: /ยอดของฉัน/ }).getAttribute("href")).toBe("/trips/t1/balance/m2");
  });

  it("trip: no Collections section when everyone has paid", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, collections: [collection(1, {}, { paidCount: 6 })] });
    expect(h2s()).toEqual(["บันทึกกองกลาง"]);
  });

  it("settling: the Settlement slot and the Pool log; no Collections, วันนี้ row or spending", () => {
    renderHome({
      phaseInfo: { phase: "settling" },
      settlementSlot: <section><h2>ที่ฉันต้องโอน</h2></section>,
      spendingSlot: <p>chart</p>,
    });
    expect(h2s()).toEqual(["ที่ฉันต้องโอน", "บันทึกกองกลาง"]);
    expect(screen.queryByText("chart")).toBeNull();
  });

  it("closed: read-only summary with no actions and no approvals", () => {
    renderHome({
      phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
      pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 0 },
      approvalsSlot: <p>approvals</p>,
    });
    expect(screen.getByText("เก็บเข้ากองกลาง")).toBeTruthy();
    expect(screen.getByRole("link", { name: /บันทึกกองกลาง/ }).getAttribute("href")).toBe("/trips/t1/pool-log");
    expect(screen.getByRole("link", { name: /สมาชิกและยอด/ }).getAttribute("href")).toBe("/trips/t1/members");
    expect(screen.getByText("ทริปปิดแล้ว แก้ไขข้อมูลไม่ได้")).toBeTruthy();
    expect(screen.queryByText("approvals")).toBeNull();
    expect(screen.queryByRole("link", { name: /จ่าย/ })).toBeNull();
  });

  it("puts the approvals slot first and its count on the ของฉัน tab", () => {
    renderHome({ approvalsSlot: <p>approvals</p>, approvalsCount: 2 });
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

  it("SUC-85: the Side payment row sits under the Balance before and during the Trip; the confirm section shows while the Trip is open", () => {
    for (const phaseInfo of [{ phase: "pre-trip" as const, daysToStart: 10 }, { phase: "trip" as const, day: 2, days: 5 }]) {
      const { unmount, container } = render(
        <TripHome {...homeProps({ phaseInfo, balance: { satang: -5_000, hasShares: true }, sidePaymentsOweSlot: <p>owe-row</p>, sidePaymentsAwaitingSlot: <p>awaiting</p> })} />,
      );
      const text = container.textContent ?? "";
      expect(text).toContain("owe-row");
      expect(text.indexOf("ยอดของฉัน")).toBeLessThan(text.indexOf("owe-row"));
      expect(text).toContain("awaiting");
      unmount();
    }
  });

  it("SUC-85: neither Side payment slot shows once the Settling phase or Closed starts", () => {
    for (const phaseInfo of [{ phase: "settling" as const }, { phase: "closed" as const, closedOn: "2027-04-12" }]) {
      const { unmount, container } = render(<TripHome {...homeProps({ phaseInfo, sidePaymentsOweSlot: <p>owe-row</p>, sidePaymentsAwaitingSlot: <p>awaiting</p> })} />);
      expect(container.textContent).not.toContain("owe-row");
      if (phaseInfo.phase === "closed") expect(container.textContent).not.toContain("awaiting");
      unmount();
    }
  });

  it("a Money holder request is one sun Banner under the hero that links to the request", () => {
    renderHome({
      moneyHolderRequest: { requestedBy: "ต้น", href: "/trips/t1/members#holder-request" },
      collections: [collection(1, { status: "waiting" })],
    });
    const link = screen.getByRole("link", { name: /ต้นขอให้คุณเป็นคนถือเงิน/ });
    expect(link.getAttribute("href")).toBe("/trips/t1/members#holder-request");
    expect(link.textContent).toContain("ดูคำขอ แล้วเลือกรับหรือไม่รับ");
    // It takes the waiting banner's place: one banner per screen.
    expect(screen.queryByText("สลิปรอคนถือเงินตรวจ")).toBeNull();
    // It comes before the Collections.
    const collections = screen.getByRole("heading", { name: "รอบเก็บเงิน" });
    expect(link.compareDocumentPosition(collections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closed: no Money holder request", () => {
    renderHome({
      phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
      moneyHolderRequest: { requestedBy: "ต้น", href: "/x" },
    });
    expect(screen.queryByRole("link", { name: /ขอให้คุณเป็นคนถือเงิน/ })).toBeNull();
  });

  it("the Trip creator or Money holder starts another Collection from the Collections head", () => {
    renderHome({ viewer: { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true } });
    const head = screen.getByRole("heading", { name: "รอบเก็บเงิน" }).closest("section")!;
    expect(within(head).getByRole("link", { name: "เก็บเงินรอบใหม่" }).getAttribute("href")).toBe(homeProps().hrefs.newCollection);
    // The empty state's "เริ่มเก็บเงิน" is not shown once a Collection exists.
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
  });

  it("no Collection yet: the empty state's button, and no section link", () => {
    renderHome({ viewer: { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true }, collections: [] });
    expect(screen.getByRole("link", { name: "เริ่มเก็บเงิน" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
  });

  it("closed: no new Collection entry point, even if a viewer flag says otherwise", () => {
    renderHome({
      phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
      viewer: { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true },
      collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })],
    });
    expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
    expect(screen.queryAllByRole("link").some((a) => a.getAttribute("href") === homeProps().hrefs.newCollection)).toBe(false);
  });

  const CREATOR = { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true };
  const ALL_PAID = [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })];

  it("trip, every Collection paid, Trip creator: the Collections head with its link over one muted line", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, viewer: CREATOR, collections: ALL_PAID });
    expect(h2s()).toEqual(["รอบเก็บเงิน", "บันทึกกองกลาง"]);
    const section = screen.getByRole("heading", { name: "รอบเก็บเงิน" }).closest("section")!;
    expect(within(section).getByRole("link", { name: "เก็บเงินรอบใหม่" }).getAttribute("href")).toBe(homeProps().hrefs.newCollection);
    expect(within(section).getByText("ทุกคนจ่ายครบทุกรอบแล้ว")).toBeTruthy();
    // No who-paid grid and no empty-state button.
    expect(screen.queryByRole("link", { name: "เริ่มเก็บเงิน" })).toBeNull();
  });

  it("trip, every Collection paid, plain Member: no Collections section", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, collections: ALL_PAID });
    expect(screen.queryByRole("heading", { name: "รอบเก็บเงิน" })).toBeNull();
    expect(screen.queryByText("ทุกคนจ่ายครบทุกรอบแล้ว")).toBeNull();
  });

  it("trip, a Collection still owed, Trip creator: the Collection with the head link, no all-paid line", () => {
    renderHome({ phaseInfo: { phase: "trip", day: 2, days: 5 }, viewer: CREATOR, collections: [...ALL_PAID, collection(2)] });
    expect(screen.getByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeTruthy();
    expect(screen.queryByText("ทุกคนจ่ายครบทุกรอบแล้ว")).toBeNull();
  });

  it("settling: the Trip creator keeps the Collections head after the Settlement slot; a plain Member does not", () => {
    const settling = { phaseInfo: { phase: "settling" as const }, settlementSlot: <section><h2>ที่ฉันต้องโอน</h2></section>, collections: ALL_PAID };
    renderHome({ ...settling, viewer: CREATOR });
    expect(h2s()).toEqual(["ที่ฉันต้องโอน", "รอบเก็บเงิน", "บันทึกกองกลาง"]);
    expect(screen.getByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeTruthy();
    expect(screen.getByText("ทุกคนจ่ายครบทุกรอบแล้ว")).toBeTruthy();
    cleanup();
    renderHome(settling);
    expect(h2s()).toEqual(["ที่ฉันต้องโอน", "บันทึกกองกลาง"]);
  });

  it("pre-trip, no Collection yet, Trip creator: still the empty state, not the all-paid line", () => {
    renderHome({ viewer: CREATOR, collections: [] });
    expect(screen.getByRole("link", { name: "เริ่มเก็บเงิน" })).toBeTruthy();
    expect(screen.queryByText("ทุกคนจ่ายครบทุกรอบแล้ว")).toBeNull();
  });

  it("a plain Member gets no new Collection link", () => {
    renderHome();
    expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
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
    expect(h2s()).toEqual([n.row.section, "บันทึกกองกลาง"]);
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
      expect(screen.getByText(n.poolSub)).toBeTruthy();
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

  it("trip phase: a Shortfall Banner still wins, with no เก็บเงินเพิ่ม; the Money holder row follows the Balance", () => {
    renderHome({
      ...NONE,
      viewer: CREATOR,
      phaseInfo: { phase: "trip", day: 2, days: 5 },
      pool: { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 90_000, shortfallSatang: 90_000 },
      balance: { satang: -30_000, hasShares: true },
    });
    expect(screen.getByText("เงินกองกลางขาด ฿900")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "เก็บเงินเพิ่ม" })).toBeNull();
    expect(screen.queryByText(n.holdsForNow.creator)).toBeNull();
    expect(holderRow().getByText(n.row.creatorSub)).toBeTruthy();
  });

  it("a Closed Trip shows none of it", () => {
    renderHome({ ...NONE, viewer: CREATOR, phaseInfo: { phase: "closed", closedOn: "2027-04-12" } });
    expect(screen.queryByText(n.holdsForNow.creator)).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: n.row.section })).toBeNull();
    expect(screen.queryByText(n.poolSub)).toBeNull();
  });

  it("a Trip with a Trip account is unchanged: no Money holder row, no such Banner", () => {
    renderHome();
    expect(screen.queryByRole("heading", { level: 2, name: n.row.section })).toBeNull();
    expect(screen.queryByText(n.poolSub)).toBeNull();
  });
});
