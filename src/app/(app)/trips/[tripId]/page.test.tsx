// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_ANNOUNCE_DELAY } from "@/components/tp/toast";
import type { MaskedBankAccount } from "@/domain/bank-account";
import { formatDayTime } from "@/domain/dates";
import { formatThaiDate } from "@/domain/thai-date";
import type { TripHomeView } from "@/server/data/trip-home";
import { format, getStrings, locales } from "@/strings";
import { StringsProvider } from "@/strings/client";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
// The request's own context: its actor is the signed-in person, as in the app (getReadContext).
let readActor: { userId: string } = { userId: "U1" };
vi.mock("@/server/data", () => ({ getReadContext: async () => ({ actor: readActor }) }));
const getTripHomeFor = vi.fn(async (): Promise<TripHomeView | null> => null);
vi.mock("@/server/data/trip-home", () => ({ getTripHomeFor: () => getTripHomeFor() }));
const getMoneyHolderRequestFor = vi.fn(async (): Promise<{ requestedBy: string; currentHolder: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getMoneyHolderRequestFor: () => getMoneyHolderRequestFor(), getReceivingAccountStatusFor: () => accountStatus(), getWaitingReceivingAccountFor: async () => null }));
const accountStatus = vi.fn(async (): Promise<{ waiting: object | null; recent: object | null }> => ({ waiting: null, recent: null }));
type Queue = Awaited<ReturnType<typeof import("@/server/data/slip-review").listSlipsToReviewFor>>;
const listSlipsToReviewFor = vi.fn(async (): Promise<Queue> => null);
vi.mock("@/server/data/slip-review", () => ({ listSlipsToReviewFor: () => listSlipsToReviewFor() }));
type Rejections = Awaited<ReturnType<typeof import("@/server/data/slips").myRejectionsFor>>;
const myRejectionsFor = vi.fn(async (): Promise<Rejections> => new Map());
vi.mock("@/server/data/slips", () => ({ myRejectionsFor: () => myRejectionsFor() }));
type SideList = Awaited<ReturnType<typeof import("@/server/data/side-expenses").listSideExpensesFor>>;
const listSideExpensesFor = vi.fn(async (): Promise<SideList> => null);
vi.mock("@/server/data/side-expenses", () => ({ listSideExpensesFor: () => listSideExpensesFor() }));
// SUC-85: the Side payment read is covered by side-payment-views.test.ts and the read budget test.
type SideChoices = Awaited<ReturnType<typeof import("@/server/data/side-payment-views").getSidePaymentChoicesFor>>;
const getSidePaymentChoicesFor = vi.fn(async (): Promise<SideChoices> => null);
vi.mock("@/server/data/side-payment-views", () => ({ getSidePaymentChoicesFor: () => getSidePaymentChoicesFor() }));
type Pending = Awaited<ReturnType<typeof import("@/server/data/advances").listPendingAdvancesFor>>;
const listPendingAdvancesFor = vi.fn(async (): Promise<Pending> => null);
type Mine = Awaited<ReturnType<typeof import("@/server/data/advances").listMyAdvancesFor>>;
const listMyAdvancesFor = vi.fn(async (): Promise<Mine> => null);
const canRecordAdvanceFor = vi.fn(async () => false);
vi.mock("@/server/data/advances", () => ({
  listPendingAdvancesFor: () => listPendingAdvancesFor(),
  listMyAdvancesFor: () => listMyAdvancesFor(),
  canRecordAdvanceFor: () => canRecordAdvanceFor(),
}));
type Itinerary = Awaited<ReturnType<typeof import("@/server/data/itinerary").getItineraryFor>>;
const getItineraryFor = vi.fn<(ctx: unknown, tripId: string, today?: string) => Promise<Itinerary>>(async () => null);
vi.mock("@/server/data/itinerary", () => ({
  getItineraryFor: (ctx: unknown, tripId: string, today?: string) => getItineraryFor(ctx, tripId, today),
}));

type Settlement = Awaited<ReturnType<typeof import("@/server/data/settlement").getSettlementFor>>;
const getSettlementFor = vi.fn(async (): Promise<Settlement> => null);
vi.mock("@/server/data/settlement", () => ({
  getSettlementFor: () => getSettlementFor(),
  isTryAgain: (state: object | null) => state !== null && "tryAgain" in state,
}));
type MyAccount = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").getMyPersonalAccountFor>>;
const noPersonalAccount = (): MyAccount => ({ method: null, waiting: null, rowWithNoMethodInUse: false });
const getMyPersonalAccountFor = vi.fn(async (_ctx?: unknown): Promise<MyAccount> => noPersonalAccount());
type PayeeMethod = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").payeeReceivingMethodOf>>;
const payeeMethod = vi.fn<(tripId: string, payeeMemberId: string) => Promise<PayeeMethod>>(async () => null);
vi.mock("@/server/data/account-promptpay", () => ({
  getMyPersonalAccountFor: (ctx: unknown) => getMyPersonalAccountFor(ctx),
  payeeReceivingMethodOf: (_ctx: unknown, tripId: string, payeeMemberId: string) => payeeMethod(tripId, payeeMemberId),
}));
const isClosedTripFor = vi.fn(async () => false);
vi.mock("@/server/data/pool-expenses", () => ({ isClosedTripFor: () => isClosedTripFor() }));
// A QR made for this page would hold its payload, so a test can see one (security's LOW 1 on #284).
const qrSvg = vi.fn((payload: string) => `<svg xmlns="http://www.w3.org/2000/svg" data-made-from="${payload}"/>`);
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => qrSvg(payload) }));
const revealAction = vi.fn();
const loadPayQrAction = vi.fn();
vi.mock("./settlement/actions", () => ({
  startSettlementAction: vi.fn(),
  markTransferSentAction: vi.fn(),
  revealPayeeAccountAction: (...args: unknown[]) => revealAction(...args),
  loadPayQrAction: (...args: unknown[]) => loadPayQrAction(...args),
}));
vi.mock("./settlement/close-actions", () => ({ closeTripAction: vi.fn() }));
// The real sheets in place of the lazy ones, so the page renders them at once here (lazy-sheets.test.ts covers the split).
vi.mock("./_components/trip-home-sheets", async () => ({
  PreloadSheets: () => null,
  AddExpenseSheet: (await import("./_components/add-expense-sheet")).AddExpenseSheet,
  CloseTripSheet: (await import("./_components/close-trip-sheet")).CloseTripSheet,
}));

const page = await import("./page");
const { default: TripPage } = page;
const strings = getStrings();

const home = (overrides: Partial<TripHomeView> = {}): TripHomeView => ({
  trip: {
    tripId: "t1",
    name: "ญี่ปุ่น",
    destination: "Tokyo",
    startDate: "2027-04-03",
    endDate: "2027-04-07",
    look: { code: "HND", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "tokyo_tower" },
    memberCount: 3,
    archived: false,
  },
  phaseInfo: { phase: "pre-trip", daysToStart: 83 },
  viewer: { memberId: "m1", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true },
  moneyHolderName: "แพร",
  noTripAccount: null,
  holderChanging: false,
  pool: { walletSatang: 1_000_000, collectedSatang: 1_000_000, targetSatang: 3_000_000, spentSatang: 0, shortfallSatang: 0 },
  collections: [
    {
      collectionId: "c1",
      collectionNumber: 1,
      name: "เก็บเงินรอบที่ 1",
      dueDate: "2027-01-15",
      isOverdue: false,
      isEarly: false,
      paidCount: 1,
      memberCount: 3,
      collectedSatang: 1_000_000,
      totalSatang: 3_000_000,
      sharedAmountSatang: 1_000_000,
      latestConfirmation: null,
      viewer: { status: "unpaid", owedSatang: 1_000_000, paidSatang: 0, remainingSatang: 1_000_000 },
      members: [
        { memberId: "m1", displayName: "ต้น", status: "unpaid", isViewer: true },
        { memberId: "m2", displayName: "แพร", status: "paid", isViewer: false },
      ],
    },
  ],
  myBalance: { satang: -25_000, hasShares: true },
  balance: null,
  spending: { categories: [], days: [], beforeTripSatang: 0 },
  recentPoolLog: [
    {
      kind: "collectionPayment",
      entryId: "p1",
      at: "2027-01-03T02:00:00.000Z",
      satang: 1_000_000,
      member: { memberId: "m2", displayName: "แพร", isViewer: false },
      collection: { collectionId: "c1", collectionNumber: 1, name: "เก็บเงินรอบที่ 1" },
      via: "manual",
      method: "cash",
      confirmedByName: "แพร",
      isEdited: false,
      isVoided: false,
      isVoidable: true,
    },
  ],
  ...overrides,
});

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]">;

/** A waiting Advance in the Trip creator's or Money holder's queue. */
const pendingAdvance = (expenseId: string, canDecide: boolean, name: string): NonNullable<Pending>[number] => ({
  expenseId,
  title: "ค่าน้ำแข็ง",
  satang: 50_000,
  spentOn: "2027-01-03",
  category: { categoryId: "drinks", name: "เครื่องดื่ม" },
  paidBy: { memberId: "m3", displayName: name },
  recordedAt: "2027-01-03T07:32:00.000Z",
  shareCount: 2,
  chargedToAll: false,
  canDecide,
  hasReceiptOrWaiver: true,
  shares: [],
  receipt: null,
  receiptWaived: false,
  version: "0123456789abcdef",
});
const slipWaiting: NonNullable<Queue>["slips"][number] = {
  slipId: "s1",
  memberName: "นุ่น",
  collection: { id: "c1", number: 1, name: null },
  owedSatang: 1_000_000,
  sentAt: "2027-01-03T07:32:00.000Z",
  imageSrc: "/api/trips/t1/slips/s1/image",
  isUnchecked: false,
  holderChanged: false,
  needsBankCheck: false,
  isForEarlierHolder: false,
  isFromRemovedMember: false,
  settlingBlocked: false,
};

afterEach(cleanup);
// The close sheet (SUC-28) is a Sheet: jsdom has neither of these.
beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe("Trip home page (S06)", () => {
  it("asks for sign-in back to the Trip, and is not found for anyone who isn't a Member", async () => {
    await expect(TripPage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1");
  });

  it("shows the Trip home: the pay box with its one primary to the Collection's pay sheet, and none of the Pool log", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    render(await TripPage(props()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("ญี่ปุ่น");
    expect(screen.getByRole("heading", { level: 2, name: strings.payScreen.box.title })).toBeTruthy();
    expect(screen.getByRole("link", { name: "จ่าย ฿10,000" }).getAttribute("href")).toBe("/trips/t1/collections/c1/pay");
    // The Pool log, who-paid grid and previews moved to the กองกลาง tab: not here, and not read here.
    expect(screen.queryByRole("heading", { name: strings.tripHome.poolLog.title })).toBeNull();
    expect(screen.queryByRole("link", { name: /แพร จ่ายรอบที่/ })).toBeNull();
    expect(screen.getByRole("link", { name: strings.trip.settings.title }).getAttribute("href")).toBe("/trips/t1/settings");
    // The viewer's own Balance opens their breakdown.
    expect(screen.getByRole("link", { name: new RegExp(strings.tripHome.balance.title) }).getAttribute("href")).toBe("/trips/t1/balance/m1");
  });

  it("with no Collection yet, lets the Trip creator or Money holder start one; the head link for another is on the กองกลาง tab", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    render(await TripPage(props()));
    expect(screen.queryByRole("link", { name: strings.tripHome.collections.newRound })).toBeNull();
    cleanup();
    getTripHomeFor.mockResolvedValueOnce(home({ collections: [] }));
    render(await TripPage(props()));
    expect(screen.getByRole("link", { name: strings.tripHome.collections.empty.start }).getAttribute("href")).toBe("/trips/t1/collections/new");
  });

  it("offers a plain Member no new Collection", async () => {
    getTripHomeFor.mockResolvedValueOnce(
      home({ viewer: { memberId: "m3", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false } }),
    );
    render(await TripPage(props()));
    expect(screen.queryByRole("link", { name: strings.tripHome.collections.newRound })).toBeNull();
  });

  it("tells every Member about a receiving account that waits, with the Money holder's request banner still there (SUC-62 §4b)", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    getMoneyHolderRequestFor.mockResolvedValueOnce({ requestedBy: "ต้น", currentHolder: "แพร" });
    accountStatus.mockResolvedValueOnce({
      waiting: {
        last4: "5432",
        oldLast4: "5678",
        effectiveAt: "2027-01-10T19:30:00.000Z",
        requestedAt: "2027-01-10T07:30:00.000Z",
        requestedByName: "แพร",
        holderName: "แพร",
        creatorName: "ต้น",
        holderIsCreator: false,
        canCancel: false,
      },
      recent: null,
    });
    render(await TripPage(props()));
    expect(screen.getByText("บัญชีรับเงินกำลังจะเปลี่ยน")).toBeTruthy();
    expect(document.body.textContent).toContain("บอกแพรหรือต้นให้กดยกเลิก");
    expect(screen.getByRole("link", { name: /ต้นขอให้คุณเป็นคนถือเงิน/ })).toBeTruthy();
  });

  it("a Trip with no Trip account yet (SUC-86): says who holds the money for now, and offers no Collection, payment or QR", async () => {
    const n = strings.noTripAccount;
    const none = {
      collections: [],
      recentPoolLog: [],
      pool: { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 0, shortfallSatang: 0 },
      noTripAccount: { creatorName: "ต้น", askedName: null, locked: false },
    };
    getTripHomeFor.mockResolvedValueOnce(home({ ...none, viewer: { memberId: "m1", displayName: "ต้น", isCreator: true, isMoneyHolder: true, canCreateCollection: false } }));
    render(await TripPage(props()));
    expect(screen.getByText(n.holdsForNow.creator)).toBeTruthy();
    expect(screen.getByRole("link", { name: n.banner.choose }).getAttribute("href")).toBe("/trips/t1/members/holder");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => /\/pay$|\/collections\/new|\/slip/.test(href))).toEqual([]);
    expect(screen.queryByRole("button", { name: strings.pay.saveQr })).toBeNull();
    cleanup();

    // A Member who was asked sees their own request; everyone else waits for them by name.
    getTripHomeFor.mockResolvedValueOnce(
      home({ ...none, noTripAccount: { creatorName: "ต้น", askedName: "แพร", locked: false }, viewer: { memberId: "m3", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false } }),
    );
    render(await TripPage(props()));
    expect(screen.getByText(format(n.banner.askedTitle, { name: "แพร" }))).toBeTruthy();
    expect(screen.queryByRole("link", { name: n.banner.choose })).toBeNull();
  });

  it("links the Member asked to become Money holder to the request", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    getMoneyHolderRequestFor.mockResolvedValueOnce({ requestedBy: "ต้น", currentHolder: "แพร" });
    render(await TripPage(props()));
    expect(screen.getByRole("link", { name: /ต้นขอให้คุณเป็นคนถือเงิน/ }).getAttribute("href")).toBe("/trips/t1/members#holder-request");
  });

  it("shows the Money holder the Slips waiting, with the count on the tab, and links to S14", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    listSlipsToReviewFor.mockResolvedValueOnce({
      holderName: "แพร",
      isHolderChanging: false,
      slips: [
        {
          slipId: "s1",
          memberName: "นุ่น",
          collection: { id: "c1", number: 1, name: null },
          owedSatang: 1_000_000,
          sentAt: "2027-01-03T07:32:00.000Z",
          imageSrc: "/api/trips/t1/slips/s1/image",
          isUnchecked: false,
          holderChanged: false,
          needsBankCheck: false,
          isForEarlierHolder: false,
          isFromRemovedMember: false,
          settlingBlocked: false,
        },
      ],
    });
    render(await TripPage(props()));
    expect(screen.getByRole("heading", { name: "รออนุมัติ 1 รายการ" })).toBeTruthy();
    expect(screen.getByText("สลิปของนุ่น")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ตรวจสลิป" }).getAttribute("href")).toBe("/trips/t1/approvals");
  });

  it("counts the Advances waiting for the viewer with the Slips, but not their own (SUC-22)", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance("x1", true, "บีม"), pendingAdvance("x2", false, "ต้น")]);
    render(await TripPage(props()));
    expect(screen.getByRole("heading", { name: "รออนุมัติ 1 รายการ" })).toBeTruthy();
    expect(screen.getByText("สำรองจ่ายของบีม")).toBeTruthy();
    expect(screen.queryByText("สำรองจ่ายของต้น")).toBeNull();
    // Advances only: the button names them.
    expect(screen.getByRole("link", { name: "ตรวจสำรองจ่าย" }).getAttribute("href")).toBe("/trips/t1/approvals");
  });

  describe("the badges on the bar (SUC-104)", () => {
    const bar = () => within(screen.getByRole("navigation", { name: "เมนูทริป" })).getAllByRole("link");
    const waiting = () => {
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance("x1", true, "บีม")]);
      getMoneyHolderRequestFor.mockResolvedValueOnce({ requestedBy: "ต้น", currentHolder: "แพร" });
    };

    it("puts the waiting count on ของฉัน and the Money holder request on สมาชิก, from what the page reads already", async () => {
      getTripHomeFor.mockResolvedValueOnce(home());
      waiting();
      render(await TripPage(props()));
      expect(bar().map((a) => a.textContent?.match(/(\d+) รายการรอ(อนุมัติ|คุณตอบ)/)?.[0] ?? null)).toEqual(["1 รายการรออนุมัติ", null, null, "1 รายการรอคุณตอบ"]);
    });

    it("shows no badge on a Closed Trip, an archived one, or for a Left member", async () => {
      const cases = [
        home({ phaseInfo: { phase: "closed", closedOn: "2027-04-12" } }),
        home({ trip: { ...home().trip, archived: true } }),
        home({ viewer: { ...home().viewer, isLeft: true } }),
      ];
      for (const one of cases) {
        getTripHomeFor.mockResolvedValueOnce(one);
        waiting();
        render(await TripPage(props()));
        expect(bar().some((a) => /รอ(อนุมัติ|คุณตอบ)/.test(a.textContent ?? ""))).toBe(false);
        cleanup();
      }
    });
  });

  it("names both on the review button when Slips and Advances wait (SUC-22)", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    listSlipsToReviewFor.mockResolvedValueOnce({ holderName: "แพร", isHolderChanging: false, slips: [slipWaiting] });
    listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance("x1", true, "บีม")]);
    render(await TripPage(props()));
    expect(screen.getByRole("heading", { name: "รออนุมัติ 2 รายการ" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ตรวจทั้งหมด" }).getAttribute("href")).toBe("/trips/t1/approvals");
  });

  it("shows the viewer their own rejected Slip and a new Slip link", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    myRejectionsFor.mockResolvedValueOnce(new Map([["c1", { byName: "แพร", reason: "ยอดไม่ตรง", rejectedAt: "2027-01-03T08:00:00.000Z" }]]));
    render(await TripPage(props()));
    // The pay box keeps the pill and turns its action into sending a new Slip.
    expect(screen.getByText(strings.tripHome.collections.pill.rejected)).toBeTruthy();
    expect(screen.getByRole("link", { name: strings.tripHome.collections.resend }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip?new=1");
    expect(screen.queryByRole("heading", { name: /รออนุมัติ/ })).toBeNull();
  });

  it("takes holderChanging from the Trip home view, with no read of its own", async () => {
    getTripHomeFor.mockResolvedValueOnce(home({ holderChanging: true }));
    render(await TripPage(props()));
    expect(screen.getByText(strings.pay.holderChangingTitle)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "จ่าย ฿10,000" })).toBeNull();
  });

  it("puts the Side expenses the viewer owes in the box, from the read the page already makes (SUC-85)", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    getSidePaymentChoicesFor.mockResolvedValueOnce({
      canPay: true,
      awaitingMe: [],
      groups: [{ payee: { memberId: "m2", displayName: "แพร" }, bills: [{ satang: 30_000, paymentId: null }] }],
    } as unknown as SideChoices);
    render(await TripPage(props()));
    expect(screen.getByText("จ่ายแยกคืนแพร")).toBeTruthy();
    expect(screen.getByRole("link", { name: "จ่าย ฿10,300" }).getAttribute("href")).toBe("/trips/t1/pay");
  });

  it("no longer reads or shows the Pool log, Advances, Side expenses or spending: they moved to the กองกลาง tab", async () => {
    getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo: { phase: "trip", day: 2, days: 5 } }));
    render(await TripPage(props()));
    expect(listSideExpensesFor).not.toHaveBeenCalled();
    expect(listMyAdvancesFor).not.toHaveBeenCalled();
    expect(canRecordAdvanceFor).not.toHaveBeenCalled();
    for (const title of [strings.spending.title, strings.sideExpenses.section.title, strings.advances.mine.title, strings.tripHome.poolLog.title]) {
      expect(screen.queryByRole("heading", { name: title })).toBeNull();
    }
  });

  it("confirms a deleted Collection once, only for a real Collection number", async () => {
    getTripHomeFor.mockResolvedValueOnce(home());
    render(await TripPage(props({ deleted: "2" })));
    // The toast arrives with the page, so its words go in just after mount (Toast, C-6).
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("ลบเก็บเงินรอบที่\u00a02 แล้ว"));
    cleanup();

    for (const deleted of ["0", "-1", "2.5", "<b>x</b>", "99999"]) {
      getTripHomeFor.mockResolvedValueOnce(home());
      render(await TripPage(props({ deleted })));
      await new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 20));
      expect(screen.queryByText(/ลบเก็บเงินรอบที่/)).toBeNull();
      cleanup();
    }
  });

  describe("the วันนี้ row (SUC-19, SUC-102)", () => {
    // The Trip runs 3 to 7 Apr 2027.
    const itinerary = (over: Partial<NonNullable<Itinerary>> = {}): NonNullable<Itinerary> => ({
      phase: "trip",
      startDate: "2027-04-03",
      endDate: "2027-04-07",
      today: "2027-04-04",
      items: [
        { itemId: "i1", date: "2027-04-03", time: "14:00", title: "เช็กอิน" },
        { itemId: "i2", date: "2027-04-04", title: "ตลาดเย็น" },
        { itemId: "i3", date: "2027-04-04", time: "19:00", title: "อาหารเย็น" },
        { itemId: "i4", date: "2027-04-04", time: "09:00", title: "ดำน้ำ" },
        { itemId: "i5", date: "2027-04-05", time: "10:00", title: "ช้อปปิ้ง" },
      ],
      canEdit: true,
      ...over,
    });
    const tripHome = () => home({ phaseInfo: { phase: "trip", day: 2, days: 5 } });
    const row = () => screen.queryByRole("link", { name: /^วันนี้/ });

    it("during the Trip, shows up to two of today's items, earliest first, each time kept with its title", async () => {
      getTripHomeFor.mockResolvedValueOnce(tripHome());
      getItineraryFor.mockResolvedValueOnce(itinerary());
      render(await TripPage(props()));
      expect(getItineraryFor).toHaveBeenLastCalledWith(expect.anything(), "t1", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
      expect(row()!.textContent).toBe("วันนี้ดำน้ำ\u00a009:00 · อาหารเย็น\u00a019:00");
      expect(row()!.getAttribute("href")).toBe("/trips/t1/itinerary#day-2027-04-04");
      expect(screen.queryByRole("heading", { name: "กำหนดการ" })).toBeNull();
    });

    it("shows nothing when today has no items, however much is planned on other days", async () => {
      getTripHomeFor.mockResolvedValueOnce(tripHome());
      getItineraryFor.mockResolvedValueOnce(itinerary({ today: "2027-04-06" }));
      render(await TripPage(props()));
      expect(row()).toBeNull();
      expect(screen.queryByRole("heading", { name: "กำหนดการ" })).toBeNull();
    });

    it("is for the Trip phase only: not before the Trip, not once settling, not when Closed", async () => {
      for (const phaseInfo of [
        { phase: "pre-trip" as const, daysToStart: 10 },
        { phase: "settling" as const },
        { phase: "closed" as const, closedOn: "2027-04-12" },
      ]) {
        getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo }));
        getItineraryFor.mockClear();
        render(await TripPage(props()));
        // The Itinerary is not even read outside the Trip phase.
        expect(getItineraryFor).not.toHaveBeenCalled();
        expect(row()).toBeNull();
        expect(screen.queryByRole("heading", { name: "กำหนดการ" })).toBeNull();
        cleanup();
      }
    });
  });
});

describe("the Settlement (SUC-27, Settling phase)", () => {
  type View = Extract<NonNullable<Settlement>, { started: boolean }>;
  const settlementView = (overrides: Partial<View> = {}): View => ({
    tripName: "ญี่ปุ่น",
    started: true,
    startedAt: "2027-04-08T03:00:00.000Z",
    settled: false,
    settledAt: null,
    recalculatedOn: null,
    version: "0123456789abcdef",
    canStart: false,
    starterNames: ["ต้น", "แพร"],
    transfers: [
      {
        transferId: "aaaaaaaaaaaaaaaaaaaaaaaa",
        from: { kind: "member", memberId: "m2", displayName: "แพร", isMe: false },
        to: { kind: "member", memberId: "m1", displayName: "ต้น", isMe: true },
        satang: 25_000 as never,
        status: "todo",
        receiverHasPromptPay: false,
      },
    ],
    ...overrides,
  });
  const settling = () => getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo: { phase: "settling" } }));

  it("is not read outside the Settling phase", async () => {
    getSettlementFor.mockClear();
    getTripHomeFor.mockResolvedValueOnce(home());
    render(await TripPage(props()));
    expect(getSettlementFor).not.toHaveBeenCalled();
  });

  it("before it starts: the Trip creator or Money holder gets the button, everyone else whom it waits for", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView({ started: false, canStart: true, transfers: [] }));
    render(await TripPage(props()));
    expect(screen.getByRole("button", { name: strings.settlement.start.button })).toBeTruthy();
    cleanup();
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView({ started: false, canStart: false, transfers: [] }));
    render(await TripPage(props()));
    expect(screen.queryByRole("button", { name: strings.settlement.start.button })).toBeNull();
  });

  it("once started: the viewer's transfers link to their sheet, and a receiver with no PromptPay gets the way in to add one", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props()));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/trips/t1/settlement?transfer=aaaaaaaaaaaaaaaaaaaaaaaa");
    expect(hrefs).toContain("/account/promptpay?from=t1");
  });

  it("SUC-87: a receiver with a bank account on file is not asked to add one: they see what payers see, and the way to change it", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView());
    // Example values only.
    getMyPersonalAccountFor.mockResolvedValueOnce({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount }, waiting: null, rowWithNoMethodInUse: false });
    render(await TripPage(props()));
    expect(screen.queryByText(strings.settlement.section.addAccount)).toBeNull();
    expect(screen.getByText("คนที่โอนให้คุณเห็น กสิกรไทย ···· 7890")).toBeTruthy();
    expect(screen.getByRole("link", { name: strings.settlement.section.change }).getAttribute("href")).toBe("/account/promptpay?from=t1");
    // A receiver pays nobody: no account of anyone else's is read.
    expect(payeeMethod).not.toHaveBeenCalled();
  });

  describe("SUC-102: what the viewer pays is the pay box", () => {
    // ต้น (the viewer) pays แพร ฿250 and กาย ฿100. Example values only.
    const paying = () =>
      settlementView({
        transfers: [
          { transferId: "aaaaaaaaaaaaaaaaaaaaaaaa", from: { kind: "member", memberId: "m1", displayName: "ต้น", isMe: true }, to: { kind: "member", memberId: "m2", displayName: "แพร", isMe: false }, satang: 25_000 as never, status: "todo", receiverHasPromptPay: false },
          {
            transferId: "bbbbbbbbbbbbbbbbbbbbbbbb",
            from: { kind: "member", memberId: "m1", displayName: "ต้น", isMe: true },
            to: { kind: "member", memberId: "m3", displayName: "กาย", isMe: false },
            satang: 10_000 as never,
            status: "todo",
            receiverHasPromptPay: true,
            qr: { masked: "xxx-xxx-0001" as never, last4: "0001", payload: "PAYLOAD-WITH-0800000001" },
          },
        ],
      });

    it("two transfers: the box lists them, with the total and one button to the pay screen; the old pay cards are gone", async () => {
      settling();
      getSettlementFor.mockResolvedValueOnce(paying());
      render(await TripPage(props()));
      expect(screen.getByRole("heading", { level: 2, name: strings.payScreen.box.titleSettling })).toBeTruthy();
      expect(screen.getByRole("link", { name: "โอน ฿350" }).getAttribute("href")).toBe("/trips/t1/pay");
      expect(screen.getByRole("link", { name: /^แพร/ }).getAttribute("href")).toBe("/trips/t1/settlement?transfer=aaaaaaaaaaaaaaaaaaaaaaaa");
      expect(screen.queryByRole("button", { name: "โอนให้แพรแล้ว" })).toBeNull();
      expect(screen.queryByRole("button", { name: "บันทึก QR" })).toBeNull();
    });

    it("one transfer: the button opens that transfer", async () => {
      settling();
      getSettlementFor.mockResolvedValueOnce(settlementView({ transfers: [paying().transfers[0]!] }));
      render(await TripPage(props()));
      expect(screen.getByRole("link", { name: "โอน ฿250" }).getAttribute("href")).toBe("/trips/t1/settlement?transfer=aaaaaaaaaaaaaaaaaaaaaaaa");
    });

    it("§10.2: the page reads no receiver's account, holds no payload and makes no QR (the transfer's own sheet does)", async () => {
      settling();
      getSettlementFor.mockResolvedValueOnce(paying());
      payeeMethod.mockClear();
      const { container } = render(await TripPage(props()));
      expect(payeeMethod).not.toHaveBeenCalled();
      expect(isClosedTripFor).not.toHaveBeenCalled();
      expect(container.ownerDocument.body.innerHTML).not.toContain("PAYLOAD");
      expect(container.ownerDocument.body.innerHTML).not.toContain("0800000001");
      expect(revealAction).not.toHaveBeenCalled();
      expect(qrSvg).not.toHaveBeenCalled();
      expect(loadPayQrAction).not.toHaveBeenCalled();
    });
  });

  it("says when the transfers were worked out again, only when the data layer gives a day", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props()));
    expect(screen.queryByText(strings.settlement.recalculated.body)).toBeNull();
    cleanup();
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView({ recalculatedOn: "2027-04-10" }));
    render(await TripPage(props()));
    expect(screen.getByText(format(strings.settlement.recalculated.title, { date: formatThaiDate("2027-04-10") }))).toBeTruthy();
  });

  it("asks to try again when the reads disagreed", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce({ tryAgain: true });
    render(await TripPage(props()));
    expect(screen.getByText(strings.settlement.tryAgain.title)).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.settlement.tryAgain.action })).toBeTruthy();
  });

  it("SUC-28: the Trip creator gets \"ปิดทริป\" under it; anyone else no link", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props()));
    expect(screen.getByRole("link", { name: strings.closeTrip.section.button }).getAttribute("href")).toBe("/trips/t1?close=1");
    cleanup();
    getTripHomeFor.mockResolvedValueOnce(
      home({ phaseInfo: { phase: "settling" }, viewer: { memberId: "m3", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false } }),
    );
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props()));
    expect(screen.queryByRole("link", { name: strings.closeTrip.section.button })).toBeNull();
  });

  it("SUC-28: `?close=1` opens the close sheet for the Trip creator only, listing the open transfers and binding the version", async () => {
    settling();
    getSettlementFor.mockResolvedValueOnce(settlementView());
    const { container } = render(await TripPage(props({ close: "1" })));
    expect(screen.getByText(strings.closeTrip.unsettled.title)).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('input[name="version"]')?.value).toBe("0123456789abcdef");
    expect(container.ownerDocument.body.textContent).toContain("แพร → ต้น (ฉัน)");
    cleanup();
    getTripHomeFor.mockResolvedValueOnce(
      home({ phaseInfo: { phase: "settling" }, viewer: { memberId: "m3", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false } }),
    );
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props({ close: "1" })));
    expect(screen.queryByText(strings.closeTrip.unsettled.title)).toBeNull();
  });

  describe("SUC-102: `?add=1` opens the เพิ่มรายจ่าย sheet", () => {
    const a = strings.tripHome.addExpense;
    const member = { memberId: "m3", displayName: "กาย", isCreator: false, isMoneyHolder: false, canCreateCollection: false };

    it("the Trip creator: all three options, each to its own form, and no Money holder line", async () => {
      getTripHomeFor.mockResolvedValueOnce(home());
      render(await TripPage(props({ add: "1" })));
      expect(screen.getByRole("dialog", { name: a.title })).toBeTruthy();
      const hrefOf = (title: string) => screen.getByRole("link", { name: new RegExp(title) }).getAttribute("href");
      expect(hrefOf(a.pool.title)).toBe("/trips/t1/pool-log?expense=new&from=mine");
      expect(hrefOf(a.advance.title)).toBe("/trips/t1/pool-log?advance=new&from=mine");
      expect(hrefOf(a.side.title)).toBe("/trips/t1/side-expenses?side=new&from=mine");
      expect(screen.queryByText(format(a.poolByHolder, { holder: "แพร" }))).toBeNull();
    });

    it("a plain Member: no Pool option, and the line names the Money holder", async () => {
      getTripHomeFor.mockResolvedValueOnce(home({ viewer: member }));
      render(await TripPage(props({ add: "1" })));
      expect(screen.queryByRole("link", { name: new RegExp(a.pool.title) })).toBeNull();
      expect(screen.getByRole("link", { name: new RegExp(a.advance.title) })).toBeTruthy();
      expect(screen.getByText(format(a.poolByHolder, { holder: "แพร" }))).toBeTruthy();
    });

    it("no Trip account: the line names the Trip creator, without the Money holder role (SUC-86)", async () => {
      getTripHomeFor.mockResolvedValueOnce(
        home({ viewer: member, noTripAccount: { creatorName: "ต้น", askedName: null, locked: false } }),
      );
      render(await TripPage(props({ add: "1" })));
      expect(screen.getByText(format(a.poolByCreator, { creator: "ต้น" }))).toBeTruthy();
      expect(screen.queryByText(format(a.poolByHolder, { holder: "ต้น" }))).toBeNull();
    });

    it("without ?add=1 there is no sheet, only the button", async () => {
      getTripHomeFor.mockResolvedValueOnce(home());
      render(await TripPage(props()));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByRole("link", { name: a.button }).getAttribute("href")).toBe("/trips/t1?add=1");
    });

    it("a Closed Trip, an archived Trip and a Left member get no sheet, even with ?add=1", async () => {
      getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo: { phase: "closed", closedOn: "2027-04-10" } }));
      getSettlementFor.mockResolvedValueOnce(settlementView());
      render(await TripPage(props({ add: "1" })));
      expect(screen.queryByRole("dialog", { name: a.title })).toBeNull();
      cleanup();
      getTripHomeFor.mockResolvedValueOnce(home({ trip: { ...home().trip, archived: true } }));
      render(await TripPage(props({ add: "1" })));
      expect(screen.queryByRole("dialog", { name: a.title })).toBeNull();
      cleanup();
      getTripHomeFor.mockResolvedValueOnce(home({ viewer: { ...member, isLeft: true } }));
      render(await TripPage(props({ add: "1" })));
      expect(screen.queryByRole("dialog", { name: a.title })).toBeNull();
      expect(screen.queryByRole("link", { name: a.button })).toBeNull();
    });
  });

  it("SUC-28: a Closed Trip's home has the row into its Settlement, with how many were received, and the one-time toast", async () => {
    getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo: { phase: "closed", closedOn: "2027-04-10" } }));
    getSettlementFor.mockResolvedValueOnce(settlementView());
    render(await TripPage(props({ closed: "1" })));
    expect(screen.getByRole("link", { name: new RegExp(strings.closeTrip.closed.settlement) }).getAttribute("href")).toBe("/trips/t1/settlement");
    expect(screen.getByText("ปิดตอนได้รับ 0 จาก 1 รายการ")).toBeTruthy();
    expect(screen.queryByRole("link", { name: strings.closeTrip.section.button })).toBeNull();
    expect(await screen.findByText(strings.closeTrip.toast)).toBeTruthy();
  });
});

// SUC-63 item 5: back to the Trip home from one of its screens (a Link, not the browser's back) reused
// nothing, so every back showed the skeleton for seconds. The page now asks the browser to keep it for a
// short while. Short: another Member's change shows within it; this person's own changes clear it at once
// (every Server Action revalidates: server-actions-revalidate.test.ts).
describe("Trip home on back navigation (SUC-63)", () => {
  it("is kept in the browser for about 30 seconds, never more than a minute", () => {
    expect(page.unstable_dynamicStaleTime).toBeGreaterThanOrEqual(15);
    expect(page.unstable_dynamicStaleTime).toBeLessThanOrEqual(60);
    expect(Number.isInteger(page.unstable_dynamicStaleTime)).toBe(true);
  });

  it("uses a page option this Next.js still reads (an upgrade that drops it turns this red)", async () => {
    const { parseAppSegmentConfig } = await import("next/dist/build/segment-config/app/app-segment-config");
    const read = parseAppSegmentConfig({ unstable_dynamicStaleTime: page.unstable_dynamicStaleTime }, "/trips/[tripId]");
    expect(read.unstable_dynamicStaleTime).toBe(page.unstable_dynamicStaleTime);
  });
});

// SUC-95 (designer 7455160405): LINE notices can be skipped, so a waiting Personal account change shows
// on the Trip home too, to the person whose change it is and nobody else. Security: no digits, bank or
// account name on this screen (it gets screenshotted into the group), and worked out per request from the
// session's own user, never cached or shared.
describe("Trip home: a Personal account change that waits (SUC-95)", () => {
  // Example values only. The new account is a bank account, so its masked form carries a short name.
  const EFFECTIVE_AT = "2027-01-02T01:15:00.000Z"; // 08:15 in Bangkok
  const waitingFor = (): MyAccount => ({
    method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" } as never,
    waiting: { method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount }, effectiveAt: EFFECTIVE_AT },
    rowWithNoMethodInUse: false,
  });
  /** Each person's own Personal account, as getMyPersonalAccountFor reads it for the actor in the request's context. */
  const accounts: Record<string, MyAccount> = {};
  beforeEach(() => {
    readActor = { userId: "U1" };
    for (const key of Object.keys(accounts)) delete accounts[key];
    getMyPersonalAccountFor.mockImplementation(async (ctx) => accounts[(ctx as { actor: { userId: string } }).actor.userId] ?? noPersonalAccount());
  });
  afterEach(() => {
    readActor = { userId: "U1" };
    getMyPersonalAccountFor.mockImplementation(async () => noPersonalAccount());
  });

  const t = locales.th.myPromptPay.homeWaiting;
  const banner = () => screen.queryByRole("link", { name: new RegExp(t.title) });
  const renderHome = async (phase: "pre-trip" | "trip" | "settling" | "closed" = "pre-trip", overrides: Partial<TripHomeView> = {}) => {
    getTripHomeFor.mockResolvedValueOnce(home({ phaseInfo: (phase === "pre-trip" ? { phase, daysToStart: 83 } : phase === "closed" ? { phase, closedOn: "2027-04-10" } : { phase }) as TripHomeView["phaseInfo"], ...overrides }));
    return render(await TripPage(props()));
  };

  it("shows the person whose change waits one banner: the title, when it starts, and the way to see or cancel it", async () => {
    accounts.U1 = waitingFor();
    await renderHome();
    const link = banner()!;
    expect(link.getAttribute("href")).toBe("/account/promptpay");
    expect(link.textContent).toContain(format(t.body, { when: "2 ม.ค. 08:15\u00a0น." }));
    expect(link.textContent!.endsWith(t.action)).toBe(true);
  });

  it("shows it in every phase a Trip takes changes, the Settling one too", async () => {
    accounts.U1 = waitingFor();
    for (const phase of ["pre-trip", "trip", "settling"] as const) {
      await renderHome(phase);
      expect(banner()).not.toBeNull();
      cleanup();
    }
  });

  it("security: another Member of the same Trip sees nothing, from the same page", async () => {
    accounts.U1 = waitingFor();
    readActor = { userId: "U2" };
    await renderHome();
    expect(banner()).toBeNull();
    expect(document.body.textContent).not.toContain(t.title);
    // It is read for the viewer's own context only.
    expect(getMyPersonalAccountFor).toHaveBeenLastCalledWith(expect.objectContaining({ actor: { userId: "U2" } }));
  });

  it("security: worked out on each request, never kept between viewers: the person sees it only while their own change waits", async () => {
    accounts.U1 = waitingFor();
    await renderHome();
    expect(banner()).not.toBeNull();
    cleanup();
    // Someone else, then the person again after cancelling (nothing waits any more).
    readActor = { userId: "U2" };
    await renderHome();
    expect(banner()).toBeNull();
    cleanup();
    readActor = { userId: "U1" };
    accounts.U1 = noPersonalAccount();
    await renderHome();
    expect(banner()).toBeNull();
    cleanup();
    accounts.U1 = waitingFor();
    await renderHome();
    expect(banner()).not.toBeNull();
  });

  it.each(["th", "en"] as const)("security: no number of any account, no bank and no account name, in %s", async (locale) => {
    accounts.U1 = waitingFor();
    getTripHomeFor.mockResolvedValueOnce(home());
    render(<StringsProvider locale={locale} strings={locales[locale]}>{await TripPage(props())}</StringsProvider>);
    const words = locales[locale].myPromptPay.homeWaiting;
    const link = screen.getByRole("link", { name: new RegExp(words.title) });
    // Only its own words, and the time its `when` stands for: that is the one place a number may be.
    const when = formatDayTime(EFFECTIVE_AT, locale);
    expect(link.textContent!.replace(when, "")).not.toMatch(/\d/);
    expect(link.textContent).toBe(`${words.title}${format(words.body, { when })}${words.action}`);
    for (const secret of ["7890", "5432", "บุญมา", "กสิกร", "Kasikorn", "xxx"]) expect(link.textContent).not.toContain(secret);
  });

  it("English: the words from the design", async () => {
    accounts.U1 = waitingFor();
    getTripHomeFor.mockResolvedValueOnce(home());
    render(<StringsProvider locale="en" strings={locales.en}>{await TripPage(props())}</StringsProvider>);
    const link = screen.getByRole("link", { name: /You asked to change your Personal account/ });
    expect(link.textContent).toContain("If you didn't ask for this, cancel before then.");
    expect(link.textContent!.endsWith("See or cancel")).toBe(true);
  });

  it("sits above the Trip's own receiving-account status", async () => {
    accounts.U1 = waitingFor();
    accountStatus.mockResolvedValueOnce({
      waiting: { last4: "5432", oldLast4: "5678", effectiveAt: "2027-01-10T19:30:00.000Z", requestedAt: "2027-01-10T07:30:00.000Z", requestedByName: "แพร", holderName: "แพร", creatorName: "ต้น", holderIsCreator: false, canCancel: false },
      recent: null,
    });
    await renderHome();
    const status = screen.getByText("บัญชีรับเงินกำลังจะเปลี่ยน");
    expect(banner()!.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is left out of a Closed or Archived Trip, and where the Left-member banner already shows (one banner per screen)", async () => {
    accounts.U1 = waitingFor();
    await renderHome("closed");
    expect(banner()).toBeNull();
    cleanup();
    await renderHome("trip", { trip: { ...home().trip, archived: true } });
    expect(banner()).toBeNull();
    cleanup();
    await renderHome("trip", { viewer: { ...home().viewer, isLeft: true } });
    expect(banner()).toBeNull();
  });
});
