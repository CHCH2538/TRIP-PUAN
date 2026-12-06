// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PoolExpenseForm } from "@/server/data/pool-expenses";
import type { PoolLogQuery, PoolLogView } from "@/server/data/pool-log";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/trips/t1/pool-log",
  useSearchParams: () => new URLSearchParams(),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getPoolLogFor = vi.fn<(ctx: unknown, tripId: string, query: PoolLogQuery) => Promise<PoolLogView | null>>(async () => null);
vi.mock("@/server/data/pool-log", () => ({
  getPoolLogFor: (ctx: unknown, tripId: string, query: PoolLogQuery) => getPoolLogFor(ctx, tripId, query),
}));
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
  it("asks for sign-in back to the Pool log, and is not found for anyone who isn't a Member", async () => {
    await expect(PoolLogPage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/pool-log");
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

  it("reads the filters from the URL, shape-checked", async () => {
    await expect(PoolLogPage(props({ q: "  นุ่น ", member: "m2", date: "2027-02-30", limit: "60" }))).rejects.toBeInstanceOf(NotFound);
    expect(getPoolLogFor).toHaveBeenLastCalledWith({}, "t1", { q: "นุ่น", member: "m2", limit: 60 });
  });

  it("opens each entry's Collection, links the Change history, and offers more while there is more", async () => {
    getPoolLogFor.mockResolvedValueOnce(view({ hasMore: true, filters: { member: "m2" } }));
    render(await PoolLogPage(props({ member: "m2" })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("บันทึกกองกลาง");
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
    expect(add.parentElement?.className).toContain("mb-space-4");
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
});
