// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PoolExpenseView } from "@/server/data/pool-expenses";

class NotFound extends Error {}
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), refresh }),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getPoolExpenseFor = vi.fn<(ctx: unknown, tripId: string, expenseId: string) => Promise<PoolExpenseView | null>>(async () => null);
vi.mock("@/server/data/pool-expenses", () => ({
  getPoolExpenseFor: (ctx: unknown, tripId: string, expenseId: string) => getPoolExpenseFor(ctx, tripId, expenseId),
}));
let answer: unknown = null;
const updatePoolExpenseAction = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => answer);
vi.mock("../actions", () => ({
  addExpenseCategoryAction: async () => null,
  attachReceiptAction: async () => null,
  deletePoolExpenseAction: async () => null,
  updatePoolExpenseAction: (...args: unknown[]) => updatePoolExpenseAction(...args),
  waiveReceiptAction: async () => null,
}));

const { default: ExpensePage } = await import("./page");

const V = "0123456789abcdef";

const view = (manage: boolean): PoolExpenseView => ({
  expense: {
    expenseId: "x1",
    title: "ราเมน",
    satang: 10_000,
    spentOn: "2027-01-01",
    category: { categoryId: "food", name: "อาหาร", defaultKey: "food" },
    recordedBy: { memberId: "m2", displayName: "แพร" },
    recordedAt: "2027-01-01T03:00:00.000Z",
    isEdited: false,
    shares: [
      { member: { memberId: "m1", displayName: "ต้น", isViewer: true }, satang: 5_000 },
      { member: { memberId: "m2", displayName: "แพร" }, satang: 5_000 },
    ],
    chargedToAll: true,
    receipt: null,
    receiptWaiver: null,
    isIncomplete: true,
  },
  canManage: manage,
  canAttachReceipt: manage,
  canWaiveReceipt: manage,
  form: manage
    ? {
        members: [
          { memberId: "m1", displayName: "ต้น", isViewer: true },
          { memberId: "m2", displayName: "แพร" },
        ],
        categories: [{ categoryId: "food", name: "อาหาร", defaultKey: "food" }],
        defaultCategoryId: "food",
        today: "2027-01-02",
        poolSatang: 100_000,
        moneyHolderName: "แพร",
        canAddCategory: false,
        askToSetHolder: false,
        initial: { title: "ราเมน", satang: 10_000, spentOn: "2027-01-01", categoryId: "food", chargedTo: "all" },
      }
    : null,
  version: V,
});

/** The same view with other Receipt facts or permissions. */
const withReceipt = (base: PoolExpenseView, expense: Partial<PoolExpenseView["expense"]>, rights: Partial<PoolExpenseView> = {}): PoolExpenseView => ({
  ...base,
  ...rights,
  expense: { ...base.expense, ...expense },
});

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1", expenseId: "x1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/expenses/[expenseId]">;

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

describe("Expense page (S13)", () => {
  it("asks for sign-in back to the expense, and is not found for anyone who isn't a Member or another Trip's expense", async () => {
    await expect(ExpensePage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/expenses/x1");
    expect(getPoolExpenseFor).toHaveBeenLastCalledWith({}, "t1", "x1");
  });

  it("shows a Member the expense and its history, with no way to change it, even from the URL", async () => {
    getPoolExpenseFor.mockResolvedValue(view(false));
    render(await ExpensePage(props({ edit: "1", delete: "1" })));
    expect(screen.getByText("ราเมน")).toBeTruthy();
    expect(screen.getByRole("link", { name: /ประวัติการแก้ไข/ }).getAttribute("href")).toBe("/trips/t1/pool-log/history?record=x1");
    expect(screen.queryByRole("link", { name: /แก้ไขรายจ่าย/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives the Trip creator or Money holder the edit and delete sheets", async () => {
    getPoolExpenseFor.mockResolvedValue(view(true));
    render(await ExpensePage(props()));
    expect(screen.getByRole("link", { name: /แก้ไขรายจ่าย/ }).getAttribute("href")).toBe("/trips/t1/expenses/x1?edit=1");
    cleanup();

    render(await ExpensePage(props({ edit: "1" })));
    expect(screen.getByRole("dialog", { name: "แก้ไขรายจ่าย" })).toBeTruthy();
    cleanup();

    render(await ExpensePage(props({ delete: "1" })));
    expect(screen.getByRole("dialog", { name: /ลบรายจ่าย ราเมน/ })).toBeTruthy();
  });

  it("goes Back where the person came from, keeping it through the sheets; anything else goes to the Pool log", async () => {
    getPoolExpenseFor.mockResolvedValue(view(true));
    const backOf = () => screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href");
    render(await ExpensePage(props({ from: "home" })));
    expect(backOf()).toBe("/trips/t1");
    expect(screen.getByRole("link", { name: /แก้ไขรายจ่าย/ }).getAttribute("href")).toBe("/trips/t1/expenses/x1?from=home&edit=1");
    cleanup();
    render(await ExpensePage(props({ from: "balance", member: "m2" })));
    expect(backOf()).toBe("/trips/t1/balance/m2");
    cleanup();
    render(await ExpensePage(props({ from: "balance", member: "../x" })));
    expect(backOf()).toBe("/trips/t1/pool-log");
  });

  describe("Receipt (SUC-21)", () => {
    const attachLink = () => screen.queryByRole("link", { name: /แนบรูปใบเสร็จ/ });
    const waiveLink = () => screen.queryByRole("link", { name: /ยกเว้นใบเสร็จ/ });

    it("marks an expense with neither a Receipt nor a waiver for every Member, with no actions, even from the URL", async () => {
      getPoolExpenseFor.mockResolvedValue(view(false));
      render(await ExpensePage(props({ receipt: "1", waive: "1" })));
      expect(screen.getByText("ขาดใบเสร็จ")).toBeTruthy();
      expect(screen.getByText("รายการนี้ยังไม่ครบ")).toBeTruthy();
      expect(attachLink()).toBeNull();
      expect(waiveLink()).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("offers attach only when canAttachReceipt, through ?receipt=1", async () => {
      getPoolExpenseFor.mockResolvedValue(withReceipt(view(false), {}, { canAttachReceipt: true }));
      render(await ExpensePage(props({ from: "home" })));
      expect(attachLink()?.getAttribute("href")).toBe("/trips/t1/expenses/x1?from=home&receipt=1");
      expect(waiveLink()).toBeNull();
      cleanup();

      render(await ExpensePage(props({ receipt: "1" })));
      const sheet = screen.getByRole("dialog", { name: "แนบรูปใบเสร็จ" });
      expect(sheet.querySelector('input[type="file"][accept="image/*"]')).toBeTruthy();
      expect(screen.getByRole("link", { name: "ปิด" }).getAttribute("href")).toBe("/trips/t1/expenses/x1");
    });

    it("offers waive only when canWaiveReceipt; ?waive=1 opens the confirm with the viewer's name", async () => {
      getPoolExpenseFor.mockResolvedValue(withReceipt(view(true), {}, { canWaiveReceipt: false }));
      render(await ExpensePage(props({ waive: "1" })));
      expect(waiveLink()).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();

      getPoolExpenseFor.mockResolvedValue(view(true));
      render(await ExpensePage(props()));
      const link = waiveLink()!;
      expect(link.getAttribute("href")).toBe("/trips/t1/expenses/x1?waive=1");
      expect(link.id).toBeTruthy();
      cleanup();

      render(await ExpensePage(props({ waive: "1" })));
      expect(screen.getByRole("dialog", { name: "ยกเว้นใบเสร็จรายการนี้?" })).toBeTruthy();
      expect(screen.getByText("ไม่มีใบเสร็จ · ต้น ยกเว้นให้")).toBeTruthy();
    });

    it("shows an attached Receipt from the Members-only image route, and no mark", async () => {
      getPoolExpenseFor.mockResolvedValue(
        withReceipt(view(false), { receipt: { imageSrc: "/api/trips/t1/expenses/x1/receipt" }, isIncomplete: false }),
      );
      render(await ExpensePage(props()));
      const thumb = screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" });
      expect(thumb.querySelector("img")?.getAttribute("src")).toBe("/api/trips/t1/expenses/x1/receipt");
      expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
    });

    it("shows who waived it, with no undo", async () => {
      getPoolExpenseFor.mockResolvedValue(
        withReceipt(view(true), { receiptWaiver: { byName: "แพร", at: "2027-01-01T05:00:00.000Z" }, isIncomplete: false }, { canWaiveReceipt: false }),
      );
      render(await ExpensePage(props()));
      expect(screen.getByText("ไม่มีใบเสร็จ · แพร ยกเว้นให้")).toBeTruthy();
      expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
      expect(screen.queryByRole("button", { name: /ยกเลิกการยกเว้น/ })).toBeNull();
    });

    it("puts the Receipt field in the edit sheet", async () => {
      getPoolExpenseFor.mockResolvedValue(view(true));
      render(await ExpensePage(props({ edit: "1" })));
      const sheet = screen.getByRole("dialog", { name: "แก้ไขรายจ่าย" });
      expect(sheet.querySelector('[role="group"] input[type="file"]')).toBeTruthy();
    });
  });

  it("binds the version into the edit, and says so when someone changed the expense meanwhile (SUC-57 L5)", async () => {
    getPoolExpenseFor.mockResolvedValue(view(true));
    render(await ExpensePage(props({ edit: "1" })));
    answer = { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
    await act(async () => {
      fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    });
    expect(updatePoolExpenseAction.mock.calls[0]!.slice(0, 3)).toEqual(["t1", "x1", V]);
    expect(screen.getByRole("alert").textContent).toContain("มีคนแก้รายจ่ายนี้ก่อนคุณบันทึก");
    answer = null;
  });

  it("the changed notice reloads in place: the sheet fills with the latest, and the notice goes (SUC-76)", async () => {
    getPoolExpenseFor.mockResolvedValue(view(true));
    const { rerender } = render(await ExpensePage(props({ edit: "1" })));
    answer = { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
    await act(async () => {
      fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    });
    answer = null;
    const reload = screen.getByRole("button", { name: "โหลดข้อมูลล่าสุด" });
    expect(document.activeElement).toBe(reload);
    await act(async () => fireEvent.click(reload));
    expect(refresh).toHaveBeenCalled();

    // The refresh renders the page again with the other browser's save.
    const latest = view(true);
    getPoolExpenseFor.mockResolvedValue({ ...latest, version: "fedcba9876543210", form: { ...latest.form!, initial: { ...latest.form!.initial!, title: "ราเมนชุดใหญ่" } } });
    await act(async () => rerender(await ExpensePage(props({ edit: "1" }))));
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("dialog").querySelector('input[name="title"]') as HTMLInputElement).value).toBe("ราเมนชุดใหญ่");
  });

  it("says the edit was saved, once", async () => {
    getPoolExpenseFor.mockResolvedValue(view(true));
    render(await ExpensePage(props({ edited: "1" })));
    expect(await screen.findByText("บันทึกการแก้ไขแล้ว")).toBeTruthy();
  });
});
