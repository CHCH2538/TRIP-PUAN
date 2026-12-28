// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PoolExpenseForm } from "@/server/data/pool-expenses";
import type { PoolLogQuery, PoolLogView } from "@/server/data/pool-log";

class NotFound extends Error {}
const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  usePathname: () => "/trips/t1/pool-log",
  useSearchParams: () => new URLSearchParams(),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getReadContext: async () => ({}) }));
vi.mock("@/domain/trip-phase", async (original) => ({ ...(await original<typeof import("@/domain/trip-phase")>()), bangkokToday: () => "2027-01-05" }));
type TripHome = Awaited<ReturnType<typeof import("@/server/data/trip-home").getTripHomeFor>>;
const getTripHomeFor = vi.fn<(ctx: unknown, tripId: string, today: string) => Promise<TripHome>>(async () => homeView());
const tabBadges = vi.fn(async () => ({ mine: 0, members: 0 }));
vi.mock("@/server/data/trip-tab-badges", () => ({ getTripTabBadgesFor: () => tabBadges() }));
vi.mock("@/server/data/trip-home", () => ({ getTripHomeFor: (ctx: unknown, tripId: string, today: string) => getTripHomeFor(ctx, tripId, today) }));
type SideList = Awaited<ReturnType<typeof import("@/server/data/side-expenses").listSideExpensesFor>>;
const listSideExpensesFor = vi.fn<() => Promise<SideList>>(async () => ({ sideExpenses: [], canRecord: true }));
vi.mock("@/server/data/side-expenses", () => ({ listSideExpensesFor: () => listSideExpensesFor() }));
const getPoolLogFor = vi.fn<(ctx: unknown, tripId: string, query: PoolLogQuery) => Promise<PoolLogView | null>>(async () => null);
vi.mock("@/server/data/pool-log", () => ({
  getPoolLogFor: (ctx: unknown, tripId: string, query: PoolLogQuery) => getPoolLogFor(ctx, tripId, query),
}));
const listConfirmedSlipsFor = vi.fn<() => Promise<{ paymentId: string; memberId: string; collectionId: string | null; imageSrc: string }[]>>(async () => []);
vi.mock("@/server/data/confirmed-slips", () => ({ listConfirmedSlipsFor: () => listConfirmedSlipsFor() }));
const canRecord = vi.fn(async () => false);
const getNewPoolExpenseFor = vi.fn<() => Promise<PoolExpenseForm | null>>(async () => null);
vi.mock("@/server/data/pool-expenses", () => ({
  canRecordPoolExpenseFor: () => canRecord(),
  getNewPoolExpenseFor: () => getNewPoolExpenseFor(),
}));
vi.mock("../expenses/actions", () => ({ recordPoolExpenseAction: async () => null, addExpenseCategoryAction: async () => null }));
type NewAdvance = Awaited<ReturnType<typeof import("@/server/data/advances").getNewAdvanceFor>>;
const getNewAdvanceFor = vi.fn<() => Promise<NewAdvance>>(async () => null);
type TakeBack = Awaited<ReturnType<typeof import("@/server/data/advances").getTakeBackFor>>;
const getTakeBackFor = vi.fn<() => Promise<TakeBack>>(async () => null);
vi.mock("@/server/data/advances", () => ({ getNewAdvanceFor: () => getNewAdvanceFor(), getTakeBackFor: () => getTakeBackFor() }));
const recordOwnMoneyCostAction = vi.fn<(...args: unknown[]) => Promise<null>>(async () => null);
vi.mock("../advances/actions", () => ({ recordAdvanceAction: async () => null, recordOwnMoneyCostAction: (...args: unknown[]) => recordOwnMoneyCostAction(...args) }));
const acceptsSlips = vi.fn(async () => true);
vi.mock("@/server/data/settlement", () => ({ acceptsSlips: () => acceptsSlips() }));
type VoidView = Awaited<ReturnType<typeof import("@/server/data/payments").getVoidPaymentFor>>;
const canVoid = vi.fn(async () => false);
const getVoidPaymentFor = vi.fn<(ctx: unknown, tripId: string, paymentId: string) => Promise<VoidView>>(async () => null);
vi.mock("@/server/data/payments", () => ({
  canVoidPaymentsFor: () => canVoid(),
  getVoidPaymentFor: (ctx: unknown, tripId: string, paymentId: string) => getVoidPaymentFor(ctx, tripId, paymentId),
}));
const takeBackFromPoolAction = vi.fn<(...args: unknown[]) => Promise<null>>(async () => null);
vi.mock("./actions", () => ({ voidPaymentAction: async () => null, takeBackFromPoolAction: (...args: unknown[]) => takeBackFromPoolAction(...args) }));

const { default: PoolLogPage } = await import("./page");

const entry = (n: number): PoolLogView["entries"][number] => ({
  kind: "collectionPayment",
  entryId: `p${n}`,
  at: "2027-01-03T02:00:00.000Z",
  satang: 100_000 * n,
  member: { memberId: "m2", displayName: `คน${n}`, isViewer: false },
  collection: { collectionId: "c1", collectionNumber: 1, name: "เก็บเงินรอบที่ 1" },
  via: "slip",
  confirmedByName: "แพร",
  isEdited: false,
  isVoided: false,
  isVoidable: false,
});

const view = (overrides: Partial<PoolLogView> = {}): PoolLogView => ({
  phase: "trip",
  totals: { inSatang: 300_000, outSatang: 0, poolSatang: 300_000, shortfallSatang: 0 },
  entries: [entry(1), entry(2)],
  filters: {},
  filterOptions: { members: [], collections: [], days: ["2027-01-03"], directions: ["in"], categories: [] },
  owed: [],
  hasMore: false,
  ...overrides,
});

/** The Trip menu's links in order: [href, aria-current]. Independent of the labels' catalogue joiners. */
const tabLinks = () =>
  [...screen.getByRole("navigation", { name: "เมนูทริป" }).querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")]);

const homeView = (overrides: Partial<NonNullable<TripHome>> = {}): NonNullable<TripHome> => ({
  trip: {
    tripId: "t1",
    name: "โตเกียว",
    destination: "Tokyo",
    startDate: "2027-04-03",
    endDate: "2027-04-07",
    look: { code: "HND", theme: { kind: "mix", hue: 200, tone: "pastel" }, sticker: "tokyo_tower" },
    memberCount: 3,
    archived: false,
  },
  phaseInfo: { phase: "pre-trip", daysToStart: 90 },
  viewer: { memberId: "m1", displayName: "แพร", isCreator: false, isMoneyHolder: false, canCreateCollection: false, isLeft: false },
  moneyHolderName: "แพร",
  noTripAccount: null,
  holderChanging: false,
  pool: { walletSatang: 300_000, collectedSatang: 300_000, targetSatang: 1_500_000, spentSatang: 0, shortfallSatang: 0 },
  collections: [],
  myBalance: { satang: 0, hasShares: false },
  balance: null,
  recentPoolLog: [],
  spending: { categories: [{ categoryId: "food", name: "อาหาร", satang: 120_000 }], days: [{ date: "2027-04-03", satang: 120_000 }], beforeTripSatang: 0 },
  ...overrides,
});

const round = (n: number, dueDate: string, paidCount: number, memberCount: number) => ({
  collectionId: `c${n}`,
  collectionNumber: n,
  name: `เก็บเงินรอบที่ ${n}`,
  dueDate,
  isOverdue: false,
  isEarly: false,
  paidCount,
  memberCount,
  collectedSatang: 0,
  totalSatang: 0,
  sharedAmountSatang: null,
  latestConfirmation: null,
  viewer: { status: "unpaid" as const, owedSatang: 0, paidSatang: 0, remainingSatang: 0 },
  members: [],
});

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/pool-log">;

afterEach(cleanup);

beforeAll(() => {
  // The S11 sheet (vaul) asks for these; jsdom has neither.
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

describe("Pool log page (S12)", () => {
  it("puts the eye on the payments whose Slip the viewer may open, matched by payment (SUC-117)", async () => {
    getPoolLogFor.mockResolvedValueOnce(view());
    listConfirmedSlipsFor.mockResolvedValueOnce([{ paymentId: "p2", memberId: "m2", collectionId: "c1", imageSrc: "/api/trips/t1/slips/s2/image" }]);
    render(await PoolLogPage({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve({}) } as PageProps<"/trips/[tripId]/pool-log">));
    expect(screen.getAllByRole("button", { name: /^ดูสลิปของ/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["ดูสลิปของคน2"]);
  });

  it("asks for sign-in back to the Pool log, and is not found for anyone who isn't a Member", async () => {
    await expect(PoolLogPage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/pool-log");
  });

  it("SUC-113: sends an old link on a no-pool Trip to รายจ่าย", async () => {
    getPoolLogFor.mockResolvedValueOnce(view());
    getTripHomeFor.mockResolvedValueOnce(homeView({ noPool: { moneyMode: "log", totalSatang: 0, budget: null } as unknown as NonNullable<TripHome>["noPool"] }));
    await expect(PoolLogPage(props())).rejects.toThrow("redirect /trips/t1/side-expenses");
  });

  it("shows the Trip's tabs with กองกลาง the current one, and no แผน once settling", async () => {
    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props()));
    expect(tabLinks()).toEqual([
      ["/trips/t1", null],
      ["/trips/t1/pool-log", "page"],
      ["/trips/t1/itinerary", null],
      ["/trips/t1/members", null],
    ]);
    cleanup();
    getPoolLogFor.mockResolvedValueOnce(view({ phase: "settling" }));
    render(await PoolLogPage(props()));
    expect(tabLinks().map(([href]) => href)).toEqual(["/trips/t1", "/trips/t1/pool-log", "/trips/t1/members"]);
  });

  it("shows what waits on the viewer on สมาชิก, and never a badge on กองกลาง (SUC-104)", async () => {
    tabBadges.mockResolvedValueOnce({ mine: 5, members: 2 });
    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props()));
    const links = within(screen.getByRole("navigation", { name: "เมนูทริป" })).getAllByRole("link");
    const text = (name: string) => links.find((a) => a.textContent?.startsWith(name))!.textContent;
    expect(text("สมาชิก")).toContain("2 รายการรอคุณตอบ");
    expect(text("กองกลาง")).not.toMatch(/รอ/);
    // This page does not read the approvals queue, so it shows no count on ของฉัน.
    expect(text("ของฉัน")).not.toMatch(/รอ/);
  });

  it("reads the filters from the URL, shape-checked", async () => {
    await expect(PoolLogPage(props({ q: "  นุ่น ", member: "m2", date: "2027-02-30", limit: "60" }))).rejects.toBeInstanceOf(NotFound);
    expect(getPoolLogFor).toHaveBeenLastCalledWith({}, "t1", { q: "นุ่น", member: "m2", limit: 60 });
  });

  it("opens each entry's Collection, links the Change history, and offers more while there is more", async () => {
    getPoolLogFor.mockResolvedValueOnce(view({ hasMore: true, filters: { member: "m2" } }));
    render(await PoolLogPage(props({ member: "m2" })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("กองกลาง");
    expect(screen.getByRole("link", { name: /คน1 จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
    expect(screen.getByRole("link", { name: "ดูเพิ่ม" }).getAttribute("href")).toBe("/trips/t1/pool-log?member=m2&limit=60");
  });

  it("offers no more at the last page or at the 300-entry cap", async () => {
    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props()));
    expect(screen.queryByRole("link", { name: "ดูเพิ่ม" })).toBeNull();
    expect(screen.getByRole("link", { name: /ประวัติการแก้ไข/ }).getAttribute("href")).toBe("/trips/t1/pool-log/history");
    cleanup();

    getPoolLogFor.mockResolvedValueOnce(view({ hasMore: true, filters: { limit: 300 } }));
    render(await PoolLogPage(props({ limit: "300" })));
    expect(screen.queryByRole("link", { name: "ดูเพิ่ม" })).toBeNull();
  });

  it("opens a Pool expense's detail (S13)", async () => {
    const expense: PoolLogView["entries"][number] = {
      kind: "poolExpense",
      entryId: "x1",
      at: "2027-01-03T05:00:00.000Z",
      satang: 594_000,
      expenseId: "x1",
      title: "ราเมน",
      category: { categoryId: "food", name: "อาหาร" },
      shareCount: 6,
      isAdvance: false,
      isEdited: false,
      isIncomplete: false,
    };
    getPoolLogFor.mockResolvedValueOnce(view({ entries: [expense] }));
    render(await PoolLogPage(props()));
    expect(screen.getByRole("link", { name: /ราเมน/ }).getAttribute("href")).toBe("/trips/t1/expenses/x1");
    expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
  });

  it("marks a Pool expense with neither a Receipt nor a waiver ขาดใบเสร็จ (SUC-21)", async () => {
    getPoolLogFor.mockResolvedValueOnce(
      view({
        entries: [
          {
            kind: "poolExpense",
            entryId: "x1",
            at: "2027-01-03T05:00:00.000Z",
            satang: 594_000,
            expenseId: "x1",
            title: "ราเมน",
            category: { categoryId: "food", name: "อาหาร" },
            shareCount: 6,
            isAdvance: false,
            isEdited: false,
            isIncomplete: true,
          },
        ],
      }),
    );
    render(await PoolLogPage(props()));
    expect(screen.getByRole("link", { name: /ราเมน/ }).textContent).toContain("ขาดใบเสร็จ");
  });

  it("offers เพิ่มรายจ่าย only to whoever may record, and opens S11 only when the server gives its form", async () => {
    getPoolLogFor.mockResolvedValue(view());
    render(await PoolLogPage(props({ expense: "new" })));
    expect(screen.queryByRole("link", { name: "เพิ่มรายจ่าย" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    canRecord.mockResolvedValue(true);
    getNewPoolExpenseFor.mockClear();
    render(await PoolLogPage(props()));
    const add = screen.getByRole("link", { name: "เพิ่มรายจ่าย" });
    expect(add.getAttribute("href")).toBe("/trips/t1/pool-log?expense=new");
    // A round secondary in its own spaced row: no offset block to run into the totals below.
    expect(add.className).toContain("rounded-full");
    expect(add.className).not.toContain("shadow-offset");
    // Inside the hero, under the figures: its own spaced row, clear of the log below.
    expect(screen.getAllByText("กองกลาง").map((el) => el.closest("section"))).toContain(add.closest("section"));
    expect(getNewPoolExpenseFor).not.toHaveBeenCalled();
    cleanup();

    getNewPoolExpenseFor.mockResolvedValueOnce({
      members: [{ memberId: "m1", displayName: "ต้น" }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      poolSatang: 300_000,
      moneyHolderName: "แพร",
      canAddCategory: false,
      askToSetHolder: false,
    });
    render(await PoolLogPage(props({ expense: "new" })));
    expect(screen.getByRole("dialog", { name: "เพิ่มรายจ่าย" })).toBeTruthy();
    canRecord.mockResolvedValue(false);
    getPoolLogFor.mockReset();
  });

  it("lists an early Advance pay-back as money out, opening the Advance (SUC-22)", async () => {
    getPoolLogFor.mockResolvedValueOnce(
      view({
        entries: [
          {
            kind: "advanceRepayment",
            entryId: "r1",
            at: "2027-01-03T05:00:00.000Z",
            satang: 10_000,
            expenseId: "x1",
            title: "ค่าน้ำแข็ง",
            member: { memberId: "m3", displayName: "บีม", isViewer: false },
            recordedByName: "แพร",
            isEdited: false,
          },
        ],
      }),
    );
    render(await PoolLogPage(props()));
    const row = screen.getByRole("link", { name: /คืนเงินสำรองจ่ายให้ บีม/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/advances/x1?from=pool-log");
    expect(row.textContent).toContain("“ค่าน้ำแข็ง”");
  });

  it("opens the Advance sheet at ?advance=new, and S11's who-paid switch leads the Trip creator to it (SUC-22)", async () => {
    getPoolLogFor.mockResolvedValue(view());
    // The way in is the Trip home's "สำรองจ่ายของฉัน" now: the Pool log offers a plain Member no link.
    render(await PoolLogPage(props()));
    expect(screen.queryByRole("link", { name: "บันทึกสำรองจ่าย" })).toBeNull();
    cleanup();

    getNewAdvanceFor.mockResolvedValueOnce({
      members: [
        { memberId: "m1", displayName: "ต้น" },
        { memberId: "m3", displayName: "บีม", isViewer: true },
      ],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      approvers: { kind: "holder", name: "แพร" },
      isCreatorOrHolder: false,
      isHolder: false,
    });
    render(await PoolLogPage(props({ advance: "new" })));
    const sheet = screen.getByRole("dialog", { name: "บันทึกสำรองจ่าย" });
    expect(sheet.textContent).toContain("นับเมื่อแพร (คนถือเงิน) อนุมัติ");
    expect(screen.queryByRole("group", { name: "ใครจ่าย" })).toBeNull();
    cleanup();

    canRecord.mockResolvedValue(true);
    getNewPoolExpenseFor.mockResolvedValueOnce({
      members: [{ memberId: "m1", displayName: "ต้น" }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      poolSatang: 300_000,
      moneyHolderName: "แพร",
      canAddCategory: false,
      askToSetHolder: false,
    });
    render(await PoolLogPage(props({ expense: "new" })));
    expect(screen.queryByRole("link", { name: "บันทึกสำรองจ่าย" })).toBeNull();
    expect(screen.getByRole("link", { name: "ฉันจ่ายเงินตัวเองไปก่อน" }).getAttribute("href")).toBe("/trips/t1/pool-log?advance=new");
    canRecord.mockResolvedValue(false);
    getPoolLogFor.mockReset();
  });

  it("gives the Money holder the own-money form, with the take-back line for before or after the Settlement (SUC-84)", async () => {
    const holderForm = {
      members: [{ memberId: "m1", displayName: "แพร", isViewer: true }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" as const }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      approvers: { kind: "payerHoldsMoney" as const },
      isCreatorOrHolder: true,
      isHolder: true,
    };
    getPoolLogFor.mockResolvedValue(view());
    getNewAdvanceFor.mockResolvedValueOnce(holderForm);
    render(await PoolLogPage(props({ advance: "new" })));
    const sheet = screen.getByRole("dialog", { name: "เพิ่มรายจ่าย" });
    expect(sheet.textContent).toContain("นับทันที ไม่ต้องรออนุมัติ");
    expect(sheet.textContent).toContain("กองกลางติดเงินคุณ เอาคืนได้ก่อนเริ่มเคลียร์เงิน");
    expect(sheet.textContent).not.toContain("เอาคืนได้ทุกเมื่อ");
    expect(sheet.textContent).not.toContain("อนุมัติ แล้วกองกลางจะติดเงินคุณ");
    expect(screen.getByRole("group", { name: "จ่ายจาก" })).toBeTruthy();
    cleanup();

    // The Settlement has started: it is paid back in the Settlement.
    acceptsSlips.mockResolvedValueOnce(false);
    getNewAdvanceFor.mockResolvedValueOnce(holderForm);
    render(await PoolLogPage(props({ advance: "new" })));
    expect(screen.getByRole("dialog", { name: "เพิ่มรายจ่าย" }).textContent).toContain("กองกลางติดเงินคุณ คืนให้ในรายการเคลียร์เงิน");
    cleanup();

    // S11 for the holder says "จ่ายจาก: กองกลาง / เงินตัวเอง".
    canRecord.mockResolvedValue(true);
    getNewPoolExpenseFor.mockResolvedValueOnce({
      members: [{ memberId: "m1", displayName: "แพร" }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      poolSatang: 300_000,
      moneyHolderName: "แพร",
      canAddCategory: false,
      askToSetHolder: false,
    });
    getNewAdvanceFor.mockResolvedValueOnce(holderForm);
    render(await PoolLogPage(props({ expense: "new" })));
    expect(screen.getByRole("link", { name: "เงินตัวเอง" }).getAttribute("href")).toBe("/trips/t1/pool-log?advance=new");
    expect(screen.getByText("เงินออกจากกองกลางทันที")).toBeTruthy();
    canRecord.mockResolvedValue(false);
    getPoolLogFor.mockReset();
  });

  it("tells the Trip creator, above the save button, to set the Money holder first while no Trip account is set (SUC-86, designer 12322)", async () => {
    getPoolLogFor.mockResolvedValue(view());
    canRecord.mockResolvedValue(true);
    const form = {
      members: [{ memberId: "m1", displayName: "ต้น" }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" as const }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      poolSatang: 0,
      moneyHolderName: "ต้น",
      canAddCategory: true,
    };
    getNewPoolExpenseFor.mockResolvedValueOnce({ ...form, askToSetHolder: true });
    render(await PoolLogPage(props({ expense: "new" })));
    const sheet = screen.getByRole("dialog", { name: "เพิ่มรายจ่าย" });
    expect(sheet.textContent).toContain("ถ้าจะให้คนอื่นถือเงิน ตั้งคนถือเงินก่อนบันทึก หลังมีเงินเข้าออกกองกลางแล้วจะเปลี่ยนคนถือเงินไม่ได้");
    expect(within(sheet).getByRole("link", { name: "ตั้งคนถือเงิน" }).getAttribute("href")).toBe("/trips/t1/members/holder");
    cleanup();

    getNewPoolExpenseFor.mockResolvedValueOnce({ ...form, askToSetHolder: false });
    render(await PoolLogPage(props({ expense: "new" })));
    expect(screen.queryByRole("link", { name: "ตั้งคนถือเงิน" })).toBeNull();
    canRecord.mockResolvedValue(false);
    getPoolLogFor.mockReset();
  });

  it("saves an own-money cost once: the save button is busy and inert while it is pending (security #292)", async () => {
    getPoolLogFor.mockResolvedValue(view());
    getNewAdvanceFor.mockResolvedValueOnce({
      members: [{ memberId: "m1", displayName: "แพร", isViewer: true }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      approvers: { kind: "payerHoldsMoney" },
      isCreatorOrHolder: true,
      isHolder: true,
    });
    let finish: () => void = () => {};
    recordOwnMoneyCostAction.mockClear();
    recordOwnMoneyCostAction.mockImplementation(() => new Promise<null>((resolve) => (finish = () => resolve(null))));
    render(await PoolLogPage(props({ advance: "new" })));
    const save = screen.getByRole("button", { name: "บันทึกรายจ่าย" });
    expect(save.getAttribute("aria-busy")).toBeNull();
    await act(async () => {
      fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    });
    const busy = screen.getByRole("button", { name: /กำลังบันทึก/ });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    // A press while pending is ignored: it is not a submit button any more.
    expect(busy.getAttribute("type")).toBe("button");
    expect(recordOwnMoneyCostAction).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    recordOwnMoneyCostAction.mockImplementation(async () => null);
    getPoolLogFor.mockReset();
  });

  it("lists an own-money cost with its no-Receipt pill, and the box of what the Pool owes (SUC-84)", async () => {
    getPoolLogFor.mockResolvedValueOnce(
      view({
        entries: [
          {
            kind: "ownMoneyCost",
            entryId: "x7",
            at: "2027-01-03T02:00:00.000Z",
            satang: 60_000,
            expenseId: "x7",
            title: "มัดจำที่พัก",
            category: { categoryId: "stay", name: "ที่พัก" },
            shareCount: 4,
            payer: { memberId: "m1", displayName: "แพร", isViewer: false },
            hasNoReceipt: true,
            isEdited: false,
          },
        ],
        owed: [{ member: { memberId: "m1", displayName: "แพร", isViewer: false }, satang: 60_000, costCount: 1, noReceiptCount: 1, isHolder: true }],
      }),
    );
    render(await PoolLogPage(props()));
    const row = screen.getByRole("link", { name: /มัดจำที่พัก/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/advances/x7?from=pool-log");
    expect(row.textContent).toContain("ไม่มีใบเสร็จ");
    expect(row.textContent).toContain("แพร จ่ายเงินตัวเอง");
    // Neither money in nor out: the row has no "เงินเข้า" or "เงินออก".
    expect(row.textContent).not.toContain("เงินออก");
    expect(screen.getByText("กองกลางติดเงินแพร")).toBeTruthy();
    expect(screen.getByText("ไม่มีใบเสร็จ 1 รายการ")).toBeTruthy();
  });

  // SUC-84 PR 3: the take-back. The data layer says who may (getTakeBackFor is null for anyone but the Money holder).
  describe("the take-back (SUC-84)", () => {
    const holderBox = (isViewer: boolean) => [
      { member: { memberId: "m1", displayName: "แพร", isViewer }, satang: 60_000, costCount: 1, noReceiptCount: 0, isHolder: true },
    ];
    const take = (mostSatang: number): NonNullable<TakeBack> => ({ owedSatang: 60_000, walletSatang: mostSatang, mostSatang, limit: "owed", version: "v1" });

    it("gives the Money holder the button in their own box, opening the sheet", async () => {
      getPoolLogFor.mockResolvedValueOnce(view({ owed: holderBox(true) }));
      getTakeBackFor.mockResolvedValueOnce(take(60_000));
      render(await PoolLogPage(props()));
      expect(screen.getByText("จ่ายเงินตัวเอง 1 รายการ · ยังไม่ออกจากกองกลาง")).toBeTruthy();
      expect(screen.getByRole("link", { name: "เอาคืนจากกองกลาง" }).getAttribute("href")).toBe("/trips/t1/pool-log?takeback=1");
    });

    it("shows no button to anyone else: the box is the same, with no button, and the data layer gave them nothing", async () => {
      getPoolLogFor.mockResolvedValueOnce(view({ owed: holderBox(false) }));
      render(await PoolLogPage(props()));
      expect(screen.getByText("กองกลางติดเงินแพร")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "เอาคืนจากกองกลาง" })).toBeNull();
      expect(screen.queryByRole("button", { name: "เอาคืนจากกองกลาง" })).toBeNull();
      // Even a (wrongly) given figure shows no button in a box that is not the viewer's.
      cleanup();
      getPoolLogFor.mockResolvedValueOnce(view({ owed: holderBox(false) }));
      getTakeBackFor.mockResolvedValueOnce(take(60_000));
      render(await PoolLogPage(props()));
      expect(screen.queryByRole("link", { name: "เอาคืนจากกองกลาง" })).toBeNull();
    });

    it("turns the button off, with its reason, when the Pool wallet holds nothing", async () => {
      getPoolLogFor.mockResolvedValueOnce(view({ owed: holderBox(true) }));
      getTakeBackFor.mockResolvedValueOnce(take(0));
      render(await PoolLogPage(props()));
      expect(screen.getByRole("button", { name: "เอาคืนจากกองกลาง" }).getAttribute("aria-disabled")).toBe("true");
      expect(screen.getByText("กองกลางไม่มีเงินให้เอาคืนตอนนี้")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "เอาคืนจากกองกลาง" })).toBeNull();
    });

    it("says the Settlement has started instead of offering the button", async () => {
      getPoolLogFor.mockResolvedValueOnce(view({ owed: holderBox(true) }));
      getTakeBackFor.mockResolvedValueOnce(take(60_000));
      acceptsSlips.mockResolvedValueOnce(false);
      render(await PoolLogPage(props()));
      expect(screen.getByText("เริ่มเคลียร์เงินแล้ว ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "เอาคืนจากกองกลาง" })).toBeNull();
    });

    it("opens the sheet on ?takeback=1 with the version it read, and not once the Settlement has started", async () => {
      getPoolLogFor.mockResolvedValue(view({ owed: holderBox(true) }));
      getTakeBackFor.mockResolvedValueOnce(take(60_000));
      render(await PoolLogPage(props({ takeback: "1" })));
      expect(screen.getByRole("dialog", { name: "เอาเงินคืนจากกองกลาง" })).toBeTruthy();
      expect(takeBackFromPoolAction.mock.calls).toEqual([]);
      cleanup();
      getTakeBackFor.mockResolvedValueOnce(take(60_000));
      acceptsSlips.mockResolvedValueOnce(false);
      render(await PoolLogPage(props({ takeback: "1" })));
      expect(screen.queryByRole("dialog", { name: "เอาเงินคืนจากกองกลาง" })).toBeNull();
      getPoolLogFor.mockReset();
    });

    it("lists a take-back as one money-out row that opens nothing", async () => {
      getPoolLogFor.mockResolvedValueOnce(
        view({
          entries: [{ kind: "takeBack", entryId: "m1-t0", at: "2027-01-03T02:00:00.000Z", satang: 25_000, member: { memberId: "m1", displayName: "แพร", isViewer: false }, isEdited: false }],
        }),
      );
      render(await PoolLogPage(props()));
      const row = screen.getByText("แพร เอาเงินคืนจากกองกลาง").closest("li")!;
      expect(row.querySelector("a")).toBeNull();
      expect(row.textContent).toContain("เงินออก");
      expect(row.textContent).toContain("฿250");
    });
  });

  // SUC-102 slice 2: the กองกลาง tab around the log.
  describe("the กองกลาง tab (SUC-102)", () => {
    const tripPhase = { phase: "trip" as const, day: 2, days: 5 };
    // The tab's own sections; the log's day headings are h2 too.
    const sections = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent).filter((t) => ["รอบเก็บเงิน", "ใช้ไปกับอะไร", "นอกกองกลาง"].includes(t ?? ""));

    it("reads the Trip home's figures through the one request context, with today's date", async () => {
      getPoolLogFor.mockResolvedValueOnce(view());
      await PoolLogPage(props());
      expect(getTripHomeFor).toHaveBeenLastCalledWith({}, "t1", "2027-01-05");
    });

    it("is not found when the Trip home says the viewer is no Member, whatever else loaded", async () => {
      getPoolLogFor.mockResolvedValueOnce(view());
      getTripHomeFor.mockResolvedValueOnce(null);
      await expect(PoolLogPage(props())).rejects.toBeInstanceOf(NotFound);
    });

    it("Pre-trip: the hero shows collected of the target, then the Collections, the log and what sits outside the Pool wallet", async () => {
      getPoolLogFor.mockResolvedValueOnce(view());
      getTripHomeFor.mockResolvedValueOnce(
        homeView({ collections: [round(1, "2027-01-15", 1, 3), round(2, "2027-02-01", 0, 3)] }),
      );
      render(await PoolLogPage(props()));
      const hero = screen.getByText("กองกลาง", { selector: "p" }).closest("section")!;
      expect(hero.textContent).toContain("เก็บแล้ว ฿3,000 จากเป้า ฿15,000");
      expect(screen.getByRole("progressbar", { name: /เก็บเงินเข้ากองกลาง/ })).toBeTruthy();
      expect(sections()).toEqual(["รอบเก็บเงิน", "นอกกองกลาง"]);
      const first = screen.getByRole("link", { name: /เก็บเงินรอบที่ 1/ });
      expect(first.getAttribute("href")).toBe("/trips/t1/collections/c1");
      expect(first.textContent).toContain("จ่ายแล้ว 1 จาก 3\u00a0คน");
      expect(screen.getByRole("link", { name: /เก็บเงินรอบที่ 2/ }).getAttribute("href")).toBe("/trips/t1/collections/c2");
      // The log is where it was, between the two.
      const log = screen.getByRole("link", { name: /คน1 จ่ายรอบที่\u00a01/ });
      const rounds = first.compareDocumentPosition(log);
      expect(rounds & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(log.compareDocumentPosition(screen.getByRole("heading", { name: "นอกกองกลาง" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("Trip phase: what is left and spent, then ใช้ไปกับอะไร with its categories linking to the filtered log", async () => {
      getPoolLogFor.mockResolvedValueOnce(view());
      getTripHomeFor.mockResolvedValueOnce(
        homeView({ phaseInfo: tripPhase, pool: { walletSatang: 180_000, collectedSatang: 300_000, targetSatang: 300_000, spentSatang: 120_000, shortfallSatang: 0 } }),
      );
      render(await PoolLogPage(props()));
      const hero = screen.getByText("กองกลางเหลือ").closest("section")!;
      expect(hero.textContent).toContain("ใช้ไป ฿1,200 จาก ฿3,000");
      expect(sections()).toContain("ใช้ไปกับอะไร");
      expect(sections().indexOf("รอบเก็บเงิน")).toBeLessThan(sections().indexOf("ใช้ไปกับอะไร"));
      expect(screen.getByRole("link", { name: /อาหาร/ }).getAttribute("href")).toBe("/trips/t1/pool-log?category=food");
    });

    it.each([
      ["Settling", { phase: "settling" as const }],
      ["Closed", { phase: "closed" as const, closedOn: "2027-04-20" }],
    ])("%s: the same left and spent figures, never the viewer's Balance, and no ใช้ไปกับอะไร", async (_name, phaseInfo) => {
      getPoolLogFor.mockResolvedValueOnce(view());
      getTripHomeFor.mockResolvedValueOnce(
        homeView({
          phaseInfo,
          balance: { satang: 50_000, asOf: "2027-04-10", paidInSatang: 0, advancesSatang: 0, sideExpensesSatang: 0, shareSatang: 0, settlementSatang: 0, settledOn: null },
          myBalance: { satang: 50_000, hasShares: true },
          pool: { walletSatang: 180_000, collectedSatang: 300_000, targetSatang: 300_000, spentSatang: 120_000, shortfallSatang: 0 },
        }),
      );
      render(await PoolLogPage(props()));
      expect(screen.getByText("กองกลางเหลือ")).toBeTruthy();
      expect(screen.queryByText("ยอดของฉัน")).toBeNull();
      expect(sections()).not.toContain("ใช้ไปกับอะไร");
    });

    it("shows the Shortfall banner to everyone in the Trip phase, with เก็บเงินเพิ่ม only for whoever may start a Collection", async () => {
      const short = { walletSatang: 0, collectedSatang: 300_000, targetSatang: 300_000, spentSatang: 450_000, shortfallSatang: 150_000 };
      getPoolLogFor.mockResolvedValue(view());
      getTripHomeFor.mockResolvedValueOnce(homeView({ phaseInfo: tripPhase, pool: short }));
      render(await PoolLogPage(props()));
      expect(screen.getByText("เงินกองกลางขาด ฿1,500")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "เก็บเงินเพิ่ม" })).toBeNull();
      cleanup();

      getTripHomeFor.mockResolvedValueOnce(
        homeView({ phaseInfo: tripPhase, pool: short, viewer: { ...homeView().viewer, isMoneyHolder: true, canCreateCollection: true } }),
      );
      render(await PoolLogPage(props()));
      expect(screen.getByRole("link", { name: "เก็บเงินเพิ่ม" }).getAttribute("href")).toBe("/trips/t1/collections/new?topUp=1");
      cleanup();

      // The home shows it in the Trip phase only: not before the Trip.
      getTripHomeFor.mockResolvedValueOnce(homeView({ pool: short }));
      render(await PoolLogPage(props()));
      expect(screen.queryByText(/เงินกองกลางขาด/)).toBeNull();
      getPoolLogFor.mockReset();
    });

    it("offers เก็บเงินรอบใหม่ only to whoever the Trip home offers a new Collection", async () => {
      getPoolLogFor.mockResolvedValue(view());
      render(await PoolLogPage(props()));
      expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
      expect(screen.getByText("ยังไม่มีรอบเก็บเงิน")).toBeTruthy();
      cleanup();

      getTripHomeFor.mockResolvedValueOnce(homeView({ viewer: { ...homeView().viewer, isCreator: true, canCreateCollection: true } }));
      render(await PoolLogPage(props()));
      expect(screen.getByRole("link", { name: "เก็บเงินรอบใหม่" }).getAttribute("href")).toBe("/trips/t1/collections/new");
      getPoolLogFor.mockReset();
    });

    it("links จ่ายแยก with its count and สำรองจ่ายของฉัน to their lists", async () => {
      getPoolLogFor.mockResolvedValueOnce(view());
      listSideExpensesFor.mockResolvedValueOnce({ sideExpenses: [{}, {}] as never, canRecord: true });
      render(await PoolLogPage(props()));
      const side = screen.getByRole("link", { name: /จ่ายแยก/ });
      expect(side.getAttribute("href")).toBe("/trips/t1/side-expenses");
      expect(side.textContent).toContain("2 รายการ");
      expect(screen.getByRole("link", { name: /สำรองจ่ายของฉัน/ }).getAttribute("href")).toBe("/trips/t1/advances");
    });

    it("puts the filtered log first: a search or filter drops the tab's sections, and the query sheets still open", async () => {
      getPoolLogFor.mockResolvedValueOnce(view({ filters: { category: "food" } }));
      canRecord.mockResolvedValue(true);
      render(await PoolLogPage(props({ category: "food" })));
      expect(screen.queryByRole("heading", { name: "รอบเก็บเงิน" })).toBeNull();
      expect(screen.queryByRole("heading", { name: "นอกกองกลาง" })).toBeNull();
      expect(screen.queryByText("กองกลาง", { selector: "p" })).toBeNull();
      // The add link stays, in its own row as before.
      expect(screen.getByRole("link", { name: "เพิ่มรายจ่าย" }).getAttribute("href")).toBe("/trips/t1/pool-log?category=food&expense=new");
      canRecord.mockResolvedValue(false);
    });
  });

  it("opens the void sheet from a payment recorded by hand, for the Money holder only, keeping the filters (SUC-56 M5)", async () => {
    const manual = { ...entry(1), via: "manual" as const, isVoidable: true };
    const voided = { ...entry(2), via: "manual" as const, isVoided: true };
    getPoolLogFor.mockResolvedValueOnce(view({ entries: [manual, voided, entry(3)], filters: { member: "m2" } }));
    canVoid.mockResolvedValueOnce(true);
    render(await PoolLogPage(props({ member: "m2" })));
    expect(screen.getByRole("link", { name: /คน1 จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/pool-log?member=m2&void=p1");
    // A voided payment and a Slip's keep opening their Collection.
    expect(screen.getByRole("link", { name: /คน2 จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
    expect(screen.getByRole("link", { name: /คน3 จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
    cleanup();

    // Anyone else: the Collection, as before.
    getPoolLogFor.mockResolvedValueOnce(view({ entries: [manual] }));
    render(await PoolLogPage(props()));
    expect(screen.getByRole("link", { name: /คน1 จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
  });

  it("opens the void sheet at ?void=<id> when the server gives it, and the toast after", async () => {
    getPoolLogFor.mockResolvedValueOnce(view());
    getVoidPaymentFor.mockResolvedValueOnce({ paymentId: "p1", memberName: "กาย", collectionId: "c1", collectionNumber: 1, satang: 100_000, method: "cash", receivedDate: "2027-01-03" });
    render(await PoolLogPage(props({ void: "p1" })));
    expect(getVoidPaymentFor).toHaveBeenLastCalledWith(expect.anything(), "t1", "p1");
    expect(screen.getByRole("dialog", { name: "กาย จ่ายรอบที่\u00a01" })).toBeTruthy();
    cleanup();

    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props({ void: "p9" })));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props({ voided: "1" })));
    expect(await screen.findByText("ยกเลิกรายการแล้ว")).toBeTruthy();
  });

  it("keeps the search and filters on the เพิ่มรายจ่าย link", async () => {
    canRecord.mockResolvedValue(true);
    getPoolLogFor.mockResolvedValueOnce(view({ filters: { q: "ราเมน", dir: "out" } }));
    render(await PoolLogPage(props({ q: "ราเมน", dir: "out" })));
    expect(screen.getByRole("link", { name: "เพิ่มรายจ่าย" }).getAttribute("href")).toBe(
      `/trips/t1/pool-log?${new URLSearchParams({ q: "ราเมน", dir: "out" })}&expense=new`,
    );
    canRecord.mockResolvedValue(false);
  });

  it.each([
    [{ added: "1" }, "บันทึกรายจ่ายแล้ว"],
    [{ deletedExpense: "1" }, "ลบรายจ่ายแล้ว"],
  ])("shows the one-time toast for %o", async (query, message) => {
    getPoolLogFor.mockResolvedValueOnce(view());
    render(await PoolLogPage(props(query)));
    expect(await screen.findByText(message)).toBeTruthy();
  });

  // SUC-104: a form opened from the Trip home's เพิ่มรายจ่าย sheet closes back to the Trip home.
  describe("from=mine (SUC-104)", () => {
    const poolForm = {
      members: [{ memberId: "m1", displayName: "ต้น" }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" as const }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      poolSatang: 300_000,
      moneyHolderName: "แพร",
      canAddCategory: false,
      askToSetHolder: false,
    };
    const advanceForm = {
      members: [{ memberId: "m3", displayName: "บีม", isViewer: true }],
      categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" as const }],
      defaultCategoryId: "food",
      today: "2027-01-03",
      approvers: { kind: "holder" as const, name: "แพร" },
      isCreatorOrHolder: false,
      isHolder: false,
    };
    const open = async (query: Record<string, string>) => {
      canRecord.mockResolvedValue(true);
      getPoolLogFor.mockResolvedValue(view());
      getNewPoolExpenseFor.mockResolvedValueOnce(poolForm);
      getNewAdvanceFor.mockResolvedValueOnce(advanceForm);
      return render(await PoolLogPage(props(query)));
    };
    afterEach(() => {
      canRecord.mockResolvedValue(false);
      getPoolLogFor.mockReset();
    });

    it.each([
      ["expense", { expense: "new", from: "mine" }, "/trips/t1"],
      ["advance", { advance: "new", from: "mine" }, "/trips/t1"],
      ["expense without it", { expense: "new" }, "/trips/t1/pool-log"],
      ["advance without it", { advance: "new" }, "/trips/t1/pool-log"],
      ["expense, another word", { expense: "new", from: "pay" }, "/trips/t1/pool-log"],
    ])("the %s form closes to %s", async (_name, query, closesTo) => {
      await open(query);
      routerPush.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "ปิด" }));
      expect(routerPush).toHaveBeenCalledWith(closesTo);
    });

    it("keeps from=mine on the who-paid switch between the two forms", async () => {
      await open({ expense: "new", from: "mine" });
      expect(screen.getByRole("link", { name: "ฉันจ่ายเงินตัวเองไปก่อน" }).getAttribute("href")).toBe("/trips/t1/pool-log?advance=new&from=mine");
    });

    it.each<Record<string, string>>([{ expense: "new", from: "mine" }, { advance: "new", from: "mine" }])(
      "returns focus to the เพิ่มรายจ่าย button on the Trip home when the form goes: %o",
      async (query) => {
        const { unmount } = await open(query);
        vi.useFakeTimers();
        const opener = document.createElement("a");
        opener.id = "add-expense";
        opener.href = "/trips/t1?add=1";
        document.body.append(opener);
        unmount();
        vi.runAllTimers();
        expect(document.activeElement).toBe(opener);
        opener.remove();
        vi.useRealTimers();
      },
    );
  });
});
