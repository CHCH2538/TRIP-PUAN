// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HiddenBillView, SideExpenseForm, SideExpenseView } from "@/server/data/side-expenses";
import type { SpendingTabView } from "@/server/data/trip-spending";

class NotFound extends Error {}
const routerReplace = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: routerReplace, refresh: vi.fn() }),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getReadContext: async () => ({}) }));
const getTripSpendingFor = vi.fn<(ctx: unknown, tripId: string) => Promise<SpendingTabView | null>>(async () => null);
vi.mock("@/server/data/trip-spending", () => ({ getTripSpendingFor: (ctx: unknown, tripId: string) => getTripSpendingFor(ctx, tripId) }));
type List = { sideExpenses: SideExpenseView[]; hiddenBills?: HiddenBillView[]; canRecord: boolean };
const listSideExpensesFor = vi.fn<(ctx: unknown, tripId: string) => Promise<List | null>>(async () => null);
const getNewSideExpenseFor = vi.fn<(ctx: unknown, tripId: string) => Promise<SideExpenseForm | null>>(async () => null);
vi.mock("@/server/data/side-expenses", () => ({
  listSideExpensesFor: (ctx: unknown, tripId: string) => listSideExpensesFor(ctx, tripId),
  getNewSideExpenseFor: (ctx: unknown, tripId: string) => getNewSideExpenseFor(ctx, tripId),
}));
vi.mock("./actions", () => ({ recordSideExpenseAction: async () => null, setMyBudgetAction: async () => null }));

// next/dynamic resolves a sheet a moment later: the page tests render it at once.
vi.mock("./_components/list-sheets", async () => ({
  PreloadSheets: () => null,
  SideExpenseForm: (await import("./_components/side-expense-form")).SideExpenseForm,
  MyBudgetSheet: (await import("./_components/my-budget-sheet")).MyBudgetSheet,
}));

const { default: SideExpensesPage } = await import("./page");

const massage: SideExpenseView = {
  sideExpenseId: "s1",
  title: "ค่านวด",
  satang: 160_000,
  spentOn: "2027-04-04",
  category: { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  paidBy: { memberId: "m1", displayName: "ต้น", isViewer: true },
  recordedAt: "2027-04-04T10:00:00.000Z",
  isEdited: false,
  shares: [
    { member: { memberId: "m1", displayName: "ต้น", isViewer: true }, satang: 40_000 },
    { member: { memberId: "m2", displayName: "แพร" }, satang: 40_000 },
    { member: { memberId: "m3", displayName: "กาย" }, satang: 40_000 },
    { member: { memberId: "m4", displayName: "นุ่น" }, satang: 40_000 },
  ],
  shareCount: 4,
  forViewer: { role: "paid", owedBackSatang: 120_000 },
  chargedToAll: true,
  canManage: true,
};

const form: SideExpenseForm = {
  members: [
    { memberId: "m1", displayName: "ต้น", isViewer: true },
    { memberId: "m2", displayName: "แพร" },
  ],
  categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
  defaultCategoryId: "food",
  today: "2027-04-05",
  noPool: null,
};

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/side-expenses">;

beforeAll(() => {
  // The sheets (vaul) ask for these; jsdom has neither.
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
afterEach(cleanup);

describe("Side expenses page (SUC-23)", () => {
  it("asks for sign-in back to the list, and is not found for anyone who isn't a Member", async () => {
    await expect(SideExpensesPage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/side-expenses");
    expect(listSideExpensesFor).toHaveBeenLastCalledWith({}, "t1");
  });

  it("lists every Side expense, each opening its detail, with what it means for the viewer", async () => {
    listSideExpensesFor.mockResolvedValue({ sideExpenses: [massage], canRecord: true });
    render(await SideExpensesPage(props()));
    const row = screen.getByRole("link", { name: /ค่านวด/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/side-expenses/s1");
    expect(row.textContent).toContain("ได้คืน ฿1,200");
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1");
  });

  it("offers the form to any Member of an open Trip, and opens it only when the server gives its form", async () => {
    listSideExpensesFor.mockResolvedValue({ sideExpenses: [massage], canRecord: true });
    render(await SideExpensesPage(props()));
    expect(screen.getByRole("link", { name: "บันทึกจ่ายแยก" }).getAttribute("href")).toBe("/trips/t1/side-expenses?side=new");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getNewSideExpenseFor).not.toHaveBeenCalled();
    cleanup();

    getNewSideExpenseFor.mockResolvedValueOnce(form);
    render(await SideExpensesPage(props({ side: "new" })));
    expect(screen.getByRole("dialog", { name: "บันทึกจ่ายแยก" })).toBeTruthy();
    cleanup();

    // Closed meanwhile: the server gives no form, so `?side=new` opens nothing.
    listSideExpensesFor.mockResolvedValue({ sideExpenses: [massage], canRecord: false });
    render(await SideExpensesPage(props({ side: "new" })));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: "บันทึกจ่ายแยก" })).toBeNull();
    expect(screen.getByText("ทริปปิดแล้ว ดูได้อย่างเดียว")).toBeTruthy();
  });

  it("says once that one was recorded or deleted", async () => {
    listSideExpensesFor.mockResolvedValue({ sideExpenses: [], canRecord: true });
    render(await SideExpensesPage(props({ added: "1" })));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("บันทึกจ่ายแยกแล้ว"));
    cleanup();
    render(await SideExpensesPage(props({ deletedSide: "1" })));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("ลบจ่ายแยกแล้ว"));
  });

  // SUC-104: a form opened from the Trip home's เพิ่มรายจ่าย sheet closes back to the Trip home.
  describe("from=mine (SUC-104)", () => {
    it.each([
      ["from=mine", { side: "new", from: "mine" }, "/trips/t1"],
      ["no from", { side: "new" }, "/trips/t1/side-expenses"],
      ["another word", { side: "new", from: "pay" }, "/trips/t1/side-expenses"],
    ])("closes the form to the right place with %s", async (_name, query, closesTo) => {
      listSideExpensesFor.mockResolvedValue({ sideExpenses: [massage], canRecord: true });
      getNewSideExpenseFor.mockResolvedValueOnce(form);
      render(await SideExpensesPage(props(query)));
      routerReplace.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "ปิด" }));
      expect(routerReplace).toHaveBeenCalledWith(closesTo, { scroll: false });
    });

    it("returns focus to the เพิ่มรายจ่าย button on the Trip home when the form goes", async () => {
      listSideExpensesFor.mockResolvedValue({ sideExpenses: [massage], canRecord: true });
      getNewSideExpenseFor.mockResolvedValueOnce(form);
      const { unmount } = render(await SideExpensesPage(props({ side: "new", from: "mine" })));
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
    });
  });
});

describe("the รายจ่าย tab of a no-pool Trip (SUC-113)", () => {
  const spending: SpendingTabView = {
    totalSatang: 200_000,
    budget: { type: "trip", satang: 2_000_000, spentSatang: 200_000 },
    charts: { categories: [{ categoryId: "activities", name: "กิจกรรม", satang: 160_000 }], days: [{ date: "2027-04-04", satang: 160_000 }], beforeTripSatang: 0, personalSatang: 40_000 },
    phase: "trip",
    canSetOwnBudget: false,
  };
  const list = { sideExpenses: [massage], hiddenBills: [{ satang: 40_000, owner: null }], canRecord: true };
  const open = async (view: Partial<SpendingTabView> = {}, query: Record<string, string> = {}, bills: List = list) => {
    getTripSpendingFor.mockResolvedValueOnce({ ...spending, ...view });
    listSideExpensesFor.mockResolvedValue(bills);
    return render(await SideExpensesPage(props(query)));
  };

  it("shows the budget line, the bills by day, and another Member's hidden bill as an amount that opens nothing", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("รายจ่าย");
    expect(screen.getByText("งบ ฿20,000")).toBeTruthy();
    expect(screen.getByText("เหลือ ฿18,000")).toBeTruthy();
    expect(screen.getByRole("link", { name: /ค่านวด/ }).getAttribute("href")).toBe("/trips/t1/side-expenses/s1");
    const hidden = screen.getByText("ไม่บอกว่าใครจ่ายหรือจ่ายค่าอะไร").closest("li")!;
    expect(hidden.textContent).toContain("฿400");
    expect(hidden.querySelector("a")).toBeNull();
    // Nothing on it speaks of a Pool wallet, and the bar's middle tab is this screen.
    expect(document.body.textContent).not.toContain("กองกลาง");
    expect(document.body.textContent).not.toContain("จ่ายแยก");
    expect(screen.getByRole("link", { name: "เพิ่มรายจ่าย" }).getAttribute("href")).toBe("/trips/t1/side-expenses?side=new");
  });

  it("says it when the budget is passed, and blocks nothing", async () => {
    await open({ totalSatang: 2_050_000, budget: { type: "trip", satang: 2_000_000, spentSatang: 2_050_000 } });
    expect(screen.getByText("เกินงบ ฿500")).toBeTruthy();
    expect(screen.getByRole("link", { name: "เพิ่มรายจ่าย" })).toBeTruthy();
  });

  it("the chart is one tap away: hidden bills are one row that opens nothing, and no category links to a Pool log", async () => {
    await open({}, { view: "chart" });
    expect(screen.queryByRole("link", { name: /ค่านวด/ })).toBeNull();
    expect(screen.getByRole("link", { name: "กราฟ" }).getAttribute("aria-current")).toBe("true");
    expect(document.querySelector('a[href*="pool-log"]')).toBeNull();
    expect(screen.getAllByText("รายจ่ายส่วนตัว").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("1 หมวด · รวม ฿2,000");
  });

  it("a split budget shows the viewer's own part first, and everyone's with the chart", async () => {
    const budget: SpendingTabView["budget"] = {
      type: "split",
      satang: 1_000_000,
      spentSatang: 200_000,
      members: [
        { member: { memberId: "m1", displayName: "ต้น", isViewer: true }, satang: 500_000, spentSatang: 40_000 },
        { member: { memberId: "m2", displayName: "แพร" }, satang: 500_000, spentSatang: 520_000 },
      ],
      personalSatang: 40_000,
    };
    await open({ budget });
    expect(screen.getByText("ใช้ไป ฿400 จาก ฿5,000")).toBeTruthy();
    cleanup();
    await open({ budget }, { view: "chart" });
    expect(screen.getByRole("heading", { name: "งบรายคน" })).toBeTruthy();
    expect(screen.getByText("เกินงบ ฿200")).toBeTruthy();
    expect(screen.getByText("รายจ่ายส่วนตัวที่ไม่บอกว่าของใคร")).toBeTruthy();
  });

  it("a private budget is set here, by the viewer for themselves", async () => {
    const mine = { budget: { type: "private" as const, satang: null, spentSatang: 40_000 }, canSetOwnBudget: true };
    await open(mine);
    expect(screen.getByRole("link", { name: "ตั้งงบของฉัน" }).getAttribute("href")).toBe("/trips/t1/side-expenses?mybudget=1");
    cleanup();
    await open(mine, { mybudget: "1" });
    expect(screen.getByRole("dialog", { name: "งบส่วนตัวของฉัน" })).toBeTruthy();
    cleanup();
    await open({ ...mine, canSetOwnBudget: false }, { mybudget: "1" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: "ตั้งงบของฉัน" })).toBeNull();
  });

  it("an empty one asks for the first bill", async () => {
    await open({ totalSatang: 0, budget: null }, {}, { sideExpenses: [], canRecord: true });
    expect(screen.getByRole("link", { name: "จดรายจ่ายแรก" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "กราฟ" })).toBeNull();
  });
});
