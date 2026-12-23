// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { getSideExpenseFor as GetSideExpenseFor, SideExpenseView } from "@/server/data/side-expenses";

type View = Awaited<ReturnType<typeof GetSideExpenseFor>>;

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getSideExpenseFor = vi.fn<(ctx: unknown, tripId: string, sideExpenseId: string) => Promise<View>>(async () => null);
vi.mock("@/server/data/side-expenses", () => ({
  getSideExpenseFor: (ctx: unknown, tripId: string, sideExpenseId: string) => getSideExpenseFor(ctx, tripId, sideExpenseId),
}));
vi.mock("../actions", () => ({ deleteSideExpenseAction: async () => null, updateSideExpenseAction: async () => null }));

// next/dynamic resolves a sheet a moment later: the page tests render it at once.
vi.mock("../_components/detail-sheets", async () => ({
  PreloadSheets: () => null,
  SideExpenseForm: (await import("../_components/side-expense-form")).SideExpenseForm,
  DeleteSideExpenseSheet: (await import("../_components/delete-side-expense-sheet")).DeleteSideExpenseSheet,
}));

const { default: SideExpensePage } = await import("./page");

const sideExpense = (recorder: boolean, open = true): SideExpenseView => ({
  sideExpenseId: "s1",
  title: "ค่านวด",
  satang: 90_000,
  spentOn: "2027-04-04",
  category: { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  paidBy: { memberId: "m2", displayName: "แพร", ...(recorder ? { isViewer: true } : {}) },
  recordedAt: "2027-04-04T10:00:00.000Z",
  isEdited: false,
  shares: [
    { member: { memberId: "m1", displayName: "ต้น", ...(recorder ? {} : { isViewer: true }) }, satang: 45_000 },
    { member: { memberId: "m2", displayName: "แพร", ...(recorder ? { isViewer: true } : {}) }, satang: 45_000 },
  ],
  shareCount: 2,
  forViewer: recorder ? { role: "paid", owedBackSatang: 45_000 } : { role: "share", satang: 45_000 },
  chargedToAll: false,
  canManage: recorder && open,
});

/** As the data layer gives it: the edit form only for the recorder while the Trip accepts changes. */
const view = (recorder: boolean, open = true): View => ({
  sideExpense: sideExpense(recorder, open),
  canRecord: open,
  form:
    recorder && open
      ? {
          members: [
            { memberId: "m1", displayName: "ต้น" },
            { memberId: "m2", displayName: "แพร", isViewer: true },
          ],
          categories: [{ categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" }],
          defaultCategoryId: "activities",
          today: "2027-04-05",
          noPool: null,
          initial: { title: "ค่านวด", satang: 90_000, spentOn: "2027-04-04", categoryId: "activities", memberIds: ["m1", "m2"] },
        }
      : null,
});

const props = (query: Record<string, string> = {}) =>
  ({
    params: Promise.resolve({ tripId: "t1", sideExpenseId: "s1" }),
    searchParams: Promise.resolve(query),
  }) as PageProps<"/trips/[tripId]/side-expenses/[sideExpenseId]">;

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

describe("Side expense page (SUC-23)", () => {
  it("asks for sign-in back to it, and is not found for anyone who isn't a Member or another Trip's Side expense", async () => {
    await expect(SideExpensePage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/side-expenses/s1");
    expect(getSideExpenseFor).toHaveBeenLastCalledWith({}, "t1", "s1");
  });

  it("shows any other Member the Side expense with no way to change it, even from the URL", async () => {
    getSideExpenseFor.mockResolvedValue(view(false));
    render(await SideExpensePage(props({ edit: "1", delete: "1" })));
    expect(screen.getByRole("heading", { name: "ค่านวด" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /แก้ไขจ่ายแยก/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /ลบจ่ายแยก/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("เฉพาะแพรที่บันทึกรายการนี้แก้ไขหรือลบได้")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1/side-expenses");
  });

  it("gives the Member who recorded it the edit and delete sheets", async () => {
    getSideExpenseFor.mockResolvedValue(view(true));
    render(await SideExpensePage(props()));
    expect(screen.getByRole("link", { name: /แก้ไขจ่ายแยก/ }).getAttribute("href")).toBe("/trips/t1/side-expenses/s1?edit=1");
    expect(screen.getByRole("link", { name: /ลบจ่ายแยก/ }).getAttribute("href")).toBe("/trips/t1/side-expenses/s1?delete=1");
    cleanup();

    render(await SideExpensePage(props({ edit: "1" })));
    const dialog = screen.getByRole("dialog", { name: "แก้ไขจ่ายแยก" });
    expect((dialog.querySelector('input[name="title"]') as HTMLInputElement).value).toBe("ค่านวด");
    expect([...dialog.querySelectorAll<HTMLInputElement>('input[name="member"]')].map((i) => i.value)).toEqual(["m1", "m2"]);
    cleanup();

    render(await SideExpensePage(props({ delete: "1" })));
    expect(screen.getByRole("dialog", { name: /ลบจ่ายแยก “ค่านวด”/ })).toBeTruthy();
  });

  it("gives even the recorder nothing to change once the Trip is Closed", async () => {
    getSideExpenseFor.mockResolvedValue(view(true, false));
    render(await SideExpensePage(props({ edit: "1", delete: "1" })));
    expect(screen.queryByRole("link", { name: /แก้ไขจ่ายแยก/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("ทริปปิดแล้ว แก้ไขหรือลบรายการนี้ไม่ได้")).toBeTruthy();
  });

  it("goes Back to the Trip home when it came from there, keeping that through the sheets", async () => {
    getSideExpenseFor.mockResolvedValue(view(true));
    render(await SideExpensePage(props({ from: "home" })));
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1");
    expect(screen.getByRole("link", { name: /แก้ไขจ่ายแยก/ }).getAttribute("href")).toBe("/trips/t1/side-expenses/s1?from=home&edit=1");
  });

  it("says the edit was saved, once", async () => {
    getSideExpenseFor.mockResolvedValue(view(true));
    render(await SideExpensePage(props({ edited: "1" })));
    expect(await screen.findByText("บันทึกการแก้ไขแล้ว")).toBeTruthy();
  });

  it("after the receiver cancelled a Side payment from here (SUC-85): the toast says it can be edited again", async () => {
    getSideExpenseFor.mockResolvedValue(view(true));
    render(await SideExpensePage(props({ cancelled: "1" })));
    expect(await screen.findByText("ยกเลิกแล้ว แก้รายการนี้ได้อีกครั้ง")).toBeTruthy();
  });
});
